import { supabase } from './supabase.js';

function num(value) {
  if (value == null) return 0;
  return Number(value);
}

export function formatPHP(amount) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
  }).format(num(amount));
}

function formatPeriod(start, end) {
  if (!start || !end) return '—';
  const opts = { month: 'short', day: 'numeric', year: 'numeric' };
  const a = new Date(start).toLocaleDateString('en-PH', opts);
  const b = new Date(end).toLocaleDateString('en-PH', opts);
  return `${a} – ${b}`;
}

function mapPayslip(row, period) {
  const transport = num(row.transport_allowance);
  const meal = num(row.meal_allowance);
  const rice = num(row.rice_subsidy);
  const other = num(row.other_allowances);
  return {
    id: row.id,
    payrollPeriodId: row.payroll_period_id,
    employeeId: row.employee_id,
    status: row.status,
    isReleased: row.is_released,
    releasedAt: row.released_at,
    basicSalary: num(row.basic_salary),
    daysWorked: num(row.days_worked),
    regularPay: num(row.regular_pay),
    overtimePay: num(row.overtime_pay),
    holidayPay: num(row.holiday_pay),
    nightDiffPay: num(row.night_diff_pay),
    transportAllowance: transport,
    mealAllowance: meal,
    riceSubsidy: rice,
    otherAllowances: other,
    totalAllowances: transport + meal + rice + other,
    grossPay: num(row.gross_pay),
    sssDeduction: num(row.sss_deduction),
    philhealthDeduction: num(row.philhealth_deduction),
    pagibigDeduction: num(row.pagibig_deduction),
    withholdingTax: num(row.withholding_tax),
    lateDeduction: num(row.late_deduction),
    undertimeDeduction: num(row.undertime_deduction),
    totalDeductions: num(row.total_deductions),
    netPay: num(row.net_pay),
    periodLabel: formatPeriod(period?.period_start, period?.period_end),
    periodStart: period?.period_start ?? null,
    periodEnd: period?.period_end ?? null,
    payDate: period?.pay_date ?? null,
  };
}

async function resolveMyEmployeeId(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * My Payslips — PersolHR GET /payroll/payslips?mine=1
 * Filters to RELEASED for ESS (product intent).
 */
export async function fetchMyPayslips(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId || !userId) throw new Error('Missing tenant or user.');

  const employee = await resolveMyEmployeeId(tenantId, userId);
  if (!employee) {
    return { payslips: [], employee: null };
  }

  const { data, error } = await supabase
    .from('payslips')
    .select(
      `
      id, payroll_period_id, employee_id, status, is_released, released_at,
      basic_salary, days_worked, regular_pay, overtime_pay, holiday_pay, night_diff_pay,
      transport_allowance, meal_allowance, rice_subsidy, other_allowances, gross_pay,
      sss_deduction, philhealth_deduction, pagibig_deduction, withholding_tax,
      late_deduction, undertime_deduction, total_deductions, net_pay, created_at
    `,
    )
    .eq('tenant_id', tenantId)
    .eq('employee_id', employee.id)
    .or('status.eq.RELEASED,is_released.eq.true')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;

  const periodIds = [...new Set((data ?? []).map((p) => p.payroll_period_id))];
  let periodMap = new Map();
  if (periodIds.length) {
    const { data: periods, error: pErr } = await supabase
      .from('payroll_periods')
      .select('id, period_start, period_end, pay_date')
      .in('id', periodIds);
    if (pErr) throw pErr;
    periodMap = new Map((periods ?? []).map((p) => [p.id, p]));
  }

  return {
    employee: {
      id: employee.id,
      name: `${employee.first_name} ${employee.last_name}`.trim(),
      employeeNo: employee.employee_no,
    },
    payslips: (data ?? []).map((row) =>
      mapPayslip(row, periodMap.get(row.payroll_period_id)),
    ),
  };
}

/** Client-side print HTML (desktop stand-in for GET .../payslips/[id]/print). */
export function buildPayslipPrintHtml(ps, { employeeName, employeeNo, tenantName }) {
  const money = (n) => formatPHP(n);
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Payslip</title>
<style>
  body{font-family:system-ui,sans-serif;padding:24px;color:#111}
  h1{font-size:18px;margin:0 0 4px} .muted{color:#666;font-size:12px}
  table{width:100%;border-collapse:collapse;margin-top:16px;font-size:13px}
  th,td{padding:6px 0;border-bottom:1px solid #eee;text-align:left}
  td:last-child,th:last-child{text-align:right}
  .net{font-size:18px;font-weight:700;margin-top:16px}
</style></head><body>
  <h1>${esc(tenantName || 'Payslip')}</h1>
  <p class="muted">${esc(employeeName || '')} · ${esc(employeeNo || '')} · ${esc(ps.periodLabel || '')}</p>
  <table>
    <tr><th>Earnings</th><th>Amount</th></tr>
    <tr><td>Basic Salary</td><td>${money(ps.basicSalary)}</td></tr>
    <tr><td>Days Worked</td><td>${esc(String(ps.daysWorked))}</td></tr>
    <tr><td>Regular Pay</td><td>${money(ps.regularPay)}</td></tr>
    ${ps.overtimePay > 0 ? `<tr><td>Overtime Pay</td><td>${money(ps.overtimePay)}</td></tr>` : ''}
    ${ps.totalAllowances > 0 ? `<tr><td>Total Allowances</td><td>${money(ps.totalAllowances)}</td></tr>` : ''}
    <tr><td><strong>Gross Pay</strong></td><td><strong>${money(ps.grossPay)}</strong></td></tr>
  </table>
  <table>
    <tr><th>Deductions</th><th>Amount</th></tr>
    <tr><td>SSS</td><td>-${money(ps.sssDeduction)}</td></tr>
    <tr><td>PhilHealth</td><td>-${money(ps.philhealthDeduction)}</td></tr>
    <tr><td>Pag-IBIG</td><td>-${money(ps.pagibigDeduction)}</td></tr>
    ${ps.withholdingTax > 0 ? `<tr><td>Withholding Tax</td><td>-${money(ps.withholdingTax)}</td></tr>` : ''}
    ${ps.lateDeduction + ps.undertimeDeduction > 0 ? `<tr><td>Late / Undertime</td><td>-${money(ps.lateDeduction + ps.undertimeDeduction)}</td></tr>` : ''}
    <tr><td><strong>Total Deductions</strong></td><td><strong>-${money(ps.totalDeductions)}</strong></td></tr>
  </table>
  <p class="net">Net Pay: ${money(ps.netPay)}</p>
  <script>window.onload=function(){window.print()}</script>
</body></html>`;
}

export function openPayslipPrint(ps, meta) {
  const html = buildPayslipPrintHtml(ps, meta);
  const win = window.open('', '_blank', 'noopener,noreferrer,width=800,height=900');
  if (!win) throw new Error('Pop-up blocked. Allow pop-ups to print payslips.');
  win.document.write(html);
  win.document.close();
}
