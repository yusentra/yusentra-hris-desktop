import { supabase } from './supabase.js';

const VIEW_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'AUDITOR',
]);
const MANAGE_ROLES = new Set(['OWNER', 'HR_ADMIN', 'PAYROLL_ADMIN']);

export function canViewPayroll(role) {
  return VIEW_ROLES.has(role);
}

export function canManagePayroll(role) {
  return MANAGE_ROLES.has(role);
}

function num(value) {
  if (value == null || value === '') return 0;
  return Number(value);
}

function formatMoney(value) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 2,
  }).format(num(value));
}

export { formatMoney, num };

async function employeeNameMap(employeeIds) {
  const ids = [...new Set(employeeIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no')
    .in('id', ids);
  if (error) throw error;
  return new Map(
    (data ?? []).map((e) => [
      e.id,
      {
        name: `${e.first_name} ${e.last_name}`.trim(),
        employeeNo: e.employee_no,
      },
    ]),
  );
}

/** PersolHR GET /payroll/periods */
export async function fetchPayrollPeriods(tenantId, { year } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const y = year ?? new Date().getFullYear();

  const { data, error } = await supabase
    .from('payroll_periods')
    .select(
      'id, period_start, period_end, pay_date, status, run_type, selection_label, notes, created_at, processed_at, approved_at, released_at',
    )
    .eq('tenant_id', tenantId)
    .gte('period_start', `${y}-01-01`)
    .lte('period_start', `${y}-12-31`)
    .order('period_start', { ascending: false });

  if (error) throw error;

  const periodIds = (data ?? []).map((p) => p.id);
  let payslipAgg = new Map();
  let selectedCount = new Map();

  if (periodIds.length) {
    const [{ data: slips }, { data: selected }] = await Promise.all([
      supabase
        .from('payslips')
        .select('payroll_period_id, gross_pay, net_pay, total_deductions')
        .eq('tenant_id', tenantId)
        .in('payroll_period_id', periodIds),
      supabase
        .from('payroll_period_employees')
        .select('payroll_period_id')
        .in('payroll_period_id', periodIds),
    ]);

    for (const s of slips ?? []) {
      const cur = payslipAgg.get(s.payroll_period_id) || {
        count: 0,
        gross: 0,
        net: 0,
        deductions: 0,
      };
      cur.count += 1;
      cur.gross += num(s.gross_pay);
      cur.net += num(s.net_pay);
      cur.deductions += num(s.total_deductions);
      payslipAgg.set(s.payroll_period_id, cur);
    }
    for (const row of selected ?? []) {
      selectedCount.set(
        row.payroll_period_id,
        (selectedCount.get(row.payroll_period_id) || 0) + 1,
      );
    }
  }

  return (data ?? []).map((p) => {
    const agg = payslipAgg.get(p.id) || {
      count: 0,
      gross: 0,
      net: 0,
      deductions: 0,
    };
    return {
      id: p.id,
      periodStart: p.period_start,
      periodEnd: p.period_end,
      payDate: p.pay_date,
      status: p.status,
      runType: p.run_type,
      selectionLabel: p.selection_label,
      notes: p.notes,
      createdAt: p.created_at,
      processedAt: p.processed_at,
      approvedAt: p.approved_at,
      releasedAt: p.released_at,
      payslipCount: agg.count,
      employeeCount: selectedCount.get(p.id) || agg.count,
      totalGross: agg.gross,
      totalNet: agg.net,
      totalDeductions: agg.deductions,
    };
  });
}

export async function fetchPeriodPayslips(tenantId, periodId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('payslips')
    .select(
      'id, employee_id, days_worked, regular_pay, gross_pay, total_deductions, net_pay, status, is_released',
    )
    .eq('tenant_id', tenantId)
    .eq('payroll_period_id', periodId)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  return (data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      daysWorked: num(r.days_worked),
      regularPay: num(r.regular_pay),
      grossPay: num(r.gross_pay),
      totalDeductions: num(r.total_deductions),
      netPay: num(r.net_pay),
      status: r.status,
      isReleased: r.is_released,
    };
  });
}

/** Create draft period + select all active employees */
export async function createPayrollPeriod({
  tenantId,
  periodStart,
  periodEnd,
  payDate,
  runType = 'REGULAR',
  notes = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!periodStart || !periodEnd) throw new Error('Period dates are required.');
  if (periodStart > periodEnd) {
    throw new Error('Period start must be on or before period end.');
  }

  const { data: employees, error: eErr } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .in('employment_status', ['PROBATIONARY', 'REGULAR', 'CONTRACTUAL']);
  if (eErr) throw eErr;

  const count = employees?.length ?? 0;
  if (!count) throw new Error('No active employees to include in this pay run.');

  const { data: period, error } = await supabase
    .from('payroll_periods')
    .insert({
      tenant_id: tenantId,
      period_start: periodStart,
      period_end: periodEnd,
      pay_date: payDate || null,
      run_type: runType || 'REGULAR',
      status: 'DRAFT',
      selection_label: `All active employees (${count})`,
      notes: notes?.trim() || null,
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error('A payroll period with these dates already exists.');
    }
    throw error;
  }

  const rows = (employees ?? []).map((e) => ({
    payroll_period_id: period.id,
    employee_id: e.id,
  }));
  const chunk = 100;
  for (let i = 0; i < rows.length; i += chunk) {
    const { error: selErr } = await supabase
      .from('payroll_period_employees')
      .insert(rows.slice(i, i + chunk));
    if (selErr) throw selErr;
  }

  return period;
}

export async function transitionPayrollPeriod({
  id,
  tenantId,
  userId,
  action,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!['approve', 'release'].includes(action)) {
    throw new Error('Invalid action.');
  }

  const { data: existing, error: findErr } = await supabase
    .from('payroll_periods')
    .select('id, status')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (findErr) throw findErr;
  if (!existing) throw new Error('Payroll period not found.');

  const now = new Date().toISOString();

  if (action === 'approve') {
    if (existing.status !== 'PROCESSED') {
      throw new Error('Only processed periods can be approved. Compute the run in PersolHR web first.');
    }
    const { error } = await supabase
      .from('payroll_periods')
      .update({
        status: 'APPROVED',
        approved_by: userId,
        approved_at: now,
      })
      .eq('id', id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
    return;
  }

  if (existing.status !== 'APPROVED') {
    throw new Error('Only approved periods can be released.');
  }

  const { error } = await supabase
    .from('payroll_periods')
    .update({
      status: 'RELEASED',
      released_by: userId,
      released_at: now,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;

  const { error: slipErr } = await supabase
    .from('payslips')
    .update({
      status: 'RELEASED',
      is_released: true,
      released_at: now,
    })
    .eq('payroll_period_id', id)
    .eq('tenant_id', tenantId);
  if (slipErr) throw slipErr;
}

/** PersolHR GET /payroll/contributions/summary */
export async function fetchGovernmentContributions(tenantId, periodId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!periodId) return { rows: [], totals: emptyContribTotals() };

  const { data, error } = await supabase
    .from('government_contributions')
    .select(
      'id, employee_id, sss_ee, sss_er, sss_mpf_ee, sss_mpf_er, sss_ec_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, total_ee, total_er',
    )
    .eq('tenant_id', tenantId)
    .eq('payroll_period_id', periodId);
  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  const rows = (data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      sssEe: num(r.sss_ee),
      sssEr: num(r.sss_er),
      sssMpfEe: num(r.sss_mpf_ee),
      sssMpfEr: num(r.sss_mpf_er),
      sssEcEr: num(r.sss_ec_er),
      philhealthEe: num(r.philhealth_ee),
      philhealthEr: num(r.philhealth_er),
      pagibigEe: num(r.pagibig_ee),
      pagibigEr: num(r.pagibig_er),
      totalEe: num(r.total_ee),
      totalEr: num(r.total_er),
    };
  });
  rows.sort((a, b) => a.employeeName.localeCompare(b.employeeName));

  const totals = emptyContribTotals();
  for (const r of rows) {
    totals.sssEe += r.sssEe;
    totals.sssEr += r.sssEr;
    totals.sssMpfEe += r.sssMpfEe;
    totals.sssMpfEr += r.sssMpfEr;
    totals.philhealthEe += r.philhealthEe;
    totals.philhealthEr += r.philhealthEr;
    totals.pagibigEe += r.pagibigEe;
    totals.pagibigEr += r.pagibigEr;
    totals.totalEe += r.totalEe;
    totals.totalEr += r.totalEr;
  }

  return { rows, totals };
}

function emptyContribTotals() {
  return {
    sssEe: 0,
    sssEr: 0,
    sssMpfEe: 0,
    sssMpfEr: 0,
    philhealthEe: 0,
    philhealthEr: 0,
    pagibigEe: 0,
    pagibigEr: 0,
    totalEe: 0,
    totalEr: 0,
  };
}

/** PersolHR GET /payroll/loans */
export async function fetchLoans(tenantId, { status, loanType } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('employee_loans')
    .select(
      'id, employee_id, loan_type, reference_no, principal_amount, interest_rate, total_amount, monthly_amortization, total_paid, remaining_balance, start_date, end_date, total_installments, paid_installments, status, notes, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (status) q = q.eq('status', status);
  if (loanType) q = q.eq('loan_type', loanType);

  const { data, error } = await q;
  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  return (data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      loanType: r.loan_type,
      referenceNo: r.reference_no,
      principalAmount: num(r.principal_amount),
      interestRate: num(r.interest_rate),
      totalAmount: num(r.total_amount),
      monthlyAmortization: num(r.monthly_amortization),
      totalPaid: num(r.total_paid),
      remainingBalance: num(r.remaining_balance),
      startDate: r.start_date,
      endDate: r.end_date,
      totalInstallments: r.total_installments,
      paidInstallments: r.paid_installments,
      status: r.status,
      notes: r.notes,
      createdAt: r.created_at,
    };
  });
}

export async function fetchActiveEmployeesForLoan(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no')
    .eq('tenant_id', tenantId)
    .in('employment_status', ['PROBATIONARY', 'REGULAR', 'CONTRACTUAL'])
    .order('last_name', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((e) => ({
    id: e.id,
    name: `${e.first_name} ${e.last_name}`.trim(),
    employeeNo: e.employee_no,
  }));
}

export async function createLoan({
  tenantId,
  userId,
  employeeId,
  loanType,
  principalAmount,
  monthlyAmortization,
  startDate,
  totalInstallments,
  referenceNo = null,
  interestRate = 0,
  endDate = null,
  notes = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!employeeId) throw new Error('Employee is required.');
  if (!['SSS', 'PAGIBIG', 'COMPANY'].includes(loanType)) {
    throw new Error('Invalid loan type.');
  }
  const principal = num(principalAmount);
  const amort = num(monthlyAmortization);
  const installments = Number(totalInstallments);
  if (principal <= 0) throw new Error('Principal must be greater than zero.');
  if (amort <= 0) throw new Error('Monthly amortization must be greater than zero.');
  if (!startDate) throw new Error('Start date is required.');
  if (!Number.isFinite(installments) || installments < 1) {
    throw new Error('Total installments must be at least 1.');
  }

  const totalAmount = principal; // simplified — matches common company-loan create without interest compounding
  const { data, error } = await supabase
    .from('employee_loans')
    .insert({
      tenant_id: tenantId,
      employee_id: employeeId,
      loan_type: loanType,
      reference_no: referenceNo?.trim() || null,
      principal_amount: principal,
      interest_rate: num(interestRate),
      total_amount: totalAmount,
      monthly_amortization: amort,
      total_paid: 0,
      remaining_balance: totalAmount,
      start_date: startDate,
      end_date: endDate || null,
      total_installments: installments,
      paid_installments: 0,
      status: 'ACTIVE',
      notes: notes?.trim() || null,
      created_by: userId,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function updateLoanStatus(id, tenantId, status, notes) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const valid = ['ACTIVE', 'FULLY_PAID', 'DEFAULTED', 'CANCELLED'];
  if (!valid.includes(status)) throw new Error('Invalid loan status.');

  const patch = { status };
  if (notes !== undefined) patch.notes = notes?.trim() || null;
  if (status === 'FULLY_PAID') {
    const { data: existing, error: findErr } = await supabase
      .from('employee_loans')
      .select('total_amount, total_paid, total_installments')
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (findErr) throw findErr;
    if (existing) {
      patch.remaining_balance = 0;
      patch.total_paid = num(existing.total_amount);
      patch.paid_installments = existing.total_installments;
    }
  }

  const { error } = await supabase
    .from('employee_loans')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

const OUTSOURCING_TRANSITIONS = {
  INQUIRY: ['DATA_EXPORTED', 'CANCELLED'],
  DATA_EXPORTED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['RESULTS_UPLOADED', 'CANCELLED'],
  RESULTS_UPLOADED: ['REVIEWED', 'CANCELLED'],
  REVIEWED: ['CONFIRMED', 'CANCELLED'],
};

export function nextOutsourcingStatuses(status) {
  return OUTSOURCING_TRANSITIONS[status] ?? [];
}

/** PersolHR GET /payroll/outsourcing */
export async function fetchOutsourcingRequests(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('payroll_outsourcing')
    .select(
      'id, payroll_period_id, provider_name, contact_email, contact_phone, status, notes, data_exported_at, results_uploaded_at, confirmed_at, created_by, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const periodIds = [
    ...new Set((data ?? []).map((r) => r.payroll_period_id).filter(Boolean)),
  ];
  let periodMap = new Map();
  if (periodIds.length) {
    const { data: periods } = await supabase
      .from('payroll_periods')
      .select('id, period_start, period_end')
      .in('id', periodIds);
    periodMap = new Map(
      (periods ?? []).map((p) => [
        p.id,
        `${p.period_start} – ${p.period_end}`,
      ]),
    );
  }

  return (data ?? []).map((r) => ({
    id: r.id,
    payrollPeriodId: r.payroll_period_id,
    periodLabel: periodMap.get(r.payroll_period_id) || null,
    providerName: r.provider_name,
    contactEmail: r.contact_email,
    contactPhone: r.contact_phone,
    status: r.status,
    notes: r.notes,
    dataExportedAt: r.data_exported_at,
    resultsUploadedAt: r.results_uploaded_at,
    confirmedAt: r.confirmed_at,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}

export async function createOutsourcingRequest({
  tenantId,
  userId,
  providerName,
  contactEmail = null,
  contactPhone = null,
  payrollPeriodId = null,
  notes = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!providerName?.trim()) throw new Error('Provider name is required.');

  const { data, error } = await supabase
    .from('payroll_outsourcing')
    .insert({
      tenant_id: tenantId,
      provider_name: providerName.trim(),
      contact_email: contactEmail?.trim() || null,
      contact_phone: contactPhone?.trim() || null,
      payroll_period_id: payrollPeriodId || null,
      notes: notes?.trim() || null,
      status: 'INQUIRY',
      created_by: userId,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function transitionOutsourcingRequest({
  id,
  tenantId,
  userId,
  status,
  notes,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data: existing, error: findErr } = await supabase
    .from('payroll_outsourcing')
    .select('id, status')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (findErr) throw findErr;
  if (!existing) throw new Error('Outsourcing request not found.');

  const allowed = OUTSOURCING_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(status)) {
    throw new Error(`Cannot transition from ${existing.status} to ${status}.`);
  }

  const now = new Date().toISOString();
  const patch = { status };
  if (notes !== undefined) patch.notes = notes?.trim() || null;
  if (status === 'DATA_EXPORTED') patch.data_exported_at = now;
  if (status === 'RESULTS_UPLOADED') patch.results_uploaded_at = now;
  if (status === 'CONFIRMED') {
    patch.confirmed_at = now;
    patch.confirmed_by = userId;
  }

  const { error } = await supabase
    .from('payroll_outsourcing')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** PersolHR compliance calendar (client-side rules) */
export function buildComplianceCalendar({ year, month } = {}) {
  const now = new Date();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth() + 1;

  const defs = [
    {
      agency: 'SSS',
      reportType: 'SSS_R3',
      description: 'SSS Monthly Contribution Report (R-3)',
      frequency: 'MONTHLY',
      deadlineDay: 15,
    },
    {
      agency: 'PHILHEALTH',
      reportType: 'PHILHEALTH_RF1',
      description: 'PhilHealth Monthly Remittance Report (RF-1)',
      frequency: 'MONTHLY',
      deadlineDay: 15,
    },
    {
      agency: 'PAGIBIG',
      reportType: 'PAGIBIG_MCRF',
      description: 'Pag-IBIG Monthly Contribution Remittance Form',
      frequency: 'MONTHLY',
      deadlineDay: 15,
    },
    {
      agency: 'BIR',
      reportType: 'BIR_1601C',
      description: 'BIR Monthly Remittance Return of Income Taxes Withheld (1601-C)',
      frequency: 'MONTHLY',
      deadlineDay: 10,
    },
    {
      agency: 'BIR',
      reportType: 'BIR_1604C',
      description: 'BIR Annual Information Return (1604-C / Alphalist)',
      frequency: 'ANNUAL',
      deadlineDay: 31,
      annualMonth: 1,
    },
    {
      agency: 'BIR',
      reportType: 'BIR_2316',
      description: 'BIR Certificate of Compensation Payment/Tax Withheld (2316)',
      frequency: 'ANNUAL',
      deadlineDay: 31,
      annualMonth: 1,
    },
  ];

  const deadlines = [];
  let idCounter = 0;

  for (let offset = 0; offset < 3; offset += 1) {
    const targetMonth = m + offset;
    const targetYear = y + Math.floor((targetMonth - 1) / 12);
    const adjustedMonth = ((targetMonth - 1) % 12) + 1;

    for (const def of defs) {
      if (def.frequency === 'ANNUAL' && adjustedMonth !== (def.annualMonth ?? 1)) {
        continue;
      }
      const dueDate = new Date(
        targetYear,
        adjustedMonth - 1,
        Math.min(def.deadlineDay, daysInMonth(targetYear, adjustedMonth)),
      );
      const daysUntilDue = Math.ceil(
        (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      let urgency = 'OK';
      if (daysUntilDue < 0) urgency = 'OVERDUE';
      else if (daysUntilDue <= 1) urgency = 'URGENT';
      else if (daysUntilDue <= 7) urgency = 'WARNING';

      deadlines.push({
        id: `deadline-${++idCounter}`,
        agency: def.agency,
        reportType: def.reportType,
        description: def.description,
        frequency: def.frequency,
        dueDate: dueDate.toISOString().slice(0, 10),
        daysUntilDue,
        urgency,
      });
    }
  }

  deadlines.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    deadlines,
    summary: {
      total: deadlines.length,
      overdue: deadlines.filter((d) => d.urgency === 'OVERDUE').length,
      urgent: deadlines.filter((d) => d.urgency === 'URGENT').length,
      warning: deadlines.filter((d) => d.urgency === 'WARNING').length,
    },
  };
}

export function downloadCsv(filename, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const value = cell == null ? '' : String(cell);
          if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
          return value;
        })
        .join(','),
    )
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** PersolHR GET/PATCH payroll-settings */
export async function fetchPayrollSettings(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('tenant_payroll_settings')
    .select(
      'id, frequency, cutoff_day_1, cutoff_day_2, pay_day_1, pay_day_2, sss_er_rate, sss_ee_rate, philhealth_er_rate, philhealth_ee_rate, pagibig_er_rate, pagibig_ee_rate',
    )
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error) throw error;

  if (!data) {
    const { data: created, error: createErr } = await supabase
      .from('tenant_payroll_settings')
      .insert({
        tenant_id: tenantId,
        frequency: 'SEMI_MONTHLY',
        cutoff_day_1: 15,
        cutoff_day_2: 30,
        pay_day_1: 15,
        pay_day_2: 30,
      })
      .select(
        'id, frequency, cutoff_day_1, cutoff_day_2, pay_day_1, pay_day_2, sss_er_rate, sss_ee_rate, philhealth_er_rate, philhealth_ee_rate, pagibig_er_rate, pagibig_ee_rate',
      )
      .single();
    if (createErr) throw createErr;
    return mapSettings(created);
  }
  return mapSettings(data);
}

function mapSettings(row) {
  return {
    id: row.id,
    frequency: row.frequency,
    cutoffDay1: row.cutoff_day_1,
    cutoffDay2: row.cutoff_day_2,
    payDay1: row.pay_day_1,
    payDay2: row.pay_day_2,
    sssErRate: num(row.sss_er_rate) * 100,
    sssEeRate: num(row.sss_ee_rate) * 100,
    philhealthErRate: num(row.philhealth_er_rate) * 100,
    philhealthEeRate: num(row.philhealth_ee_rate) * 100,
    pagibigErRate: num(row.pagibig_er_rate) * 100,
    pagibigEeRate: num(row.pagibig_ee_rate) * 100,
  };
}

export async function updatePayrollSettings(tenantId, settings) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const patch = {
    frequency: settings.frequency,
    cutoff_day_1: Number(settings.cutoffDay1),
    cutoff_day_2:
      settings.cutoffDay2 === '' || settings.cutoffDay2 == null
        ? null
        : Number(settings.cutoffDay2),
    pay_day_1: Number(settings.payDay1),
    pay_day_2:
      settings.payDay2 === '' || settings.payDay2 == null
        ? null
        : Number(settings.payDay2),
    sss_er_rate: num(settings.sssErRate) / 100,
    sss_ee_rate: num(settings.sssEeRate) / 100,
    philhealth_er_rate: num(settings.philhealthErRate) / 100,
    philhealth_ee_rate: num(settings.philhealthEeRate) / 100,
    pagibig_er_rate: num(settings.pagibigErRate) / 100,
    pagibig_ee_rate: num(settings.pagibigEeRate) / 100,
  };

  const { error } = await supabase
    .from('tenant_payroll_settings')
    .update(patch)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/** PersolHR GET /pay-templates */
export async function fetchPayTemplates(tenantId, { includeInactive = false } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('pay_templates')
    .select(
      'id, name, description, is_default, is_active, basic_salary, working_days_per_month, working_hours_per_day, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });
  if (!includeInactive) q = q.eq('is_active', true);

  const { data, error } = await q;
  if (error) throw error;

  const ids = (data ?? []).map((t) => t.id);
  let allowanceMap = new Map();
  if (ids.length) {
    const { data: allowances } = await supabase
      .from('pay_template_allowances')
      .select('id, pay_template_id, type, label, amount, is_taxable')
      .in('pay_template_id', ids);
    for (const a of allowances ?? []) {
      if (!allowanceMap.has(a.pay_template_id)) allowanceMap.set(a.pay_template_id, []);
      allowanceMap.get(a.pay_template_id).push({
        id: a.id,
        type: a.type,
        label: a.label,
        amount: num(a.amount),
        isTaxable: a.is_taxable,
      });
    }
  }

  return (data ?? []).map((t) => {
    const allowances = allowanceMap.get(t.id) || [];
    const basic = num(t.basic_salary);
    const days = Number(t.working_days_per_month) || 22;
    const hours = num(t.working_hours_per_day) || 8;
    const totalAllowances = allowances.reduce((sum, a) => sum + a.amount, 0);
    return {
      id: t.id,
      name: t.name,
      description: t.description,
      isDefault: t.is_default,
      isActive: t.is_active,
      basicSalary: basic,
      workingDaysPerMonth: days,
      workingHoursPerDay: hours,
      dailyRate: days ? basic / days : 0,
      hourlyRate: days && hours ? basic / days / hours : 0,
      totalAllowances,
      grossPay: basic + totalAllowances,
      allowances,
      createdAt: t.created_at,
    };
  });
}

export async function createPayTemplate({
  tenantId,
  name,
  description = null,
  basicSalary,
  workingDaysPerMonth = 22,
  workingHoursPerDay = 8,
  isDefault = false,
  allowances = [],
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!name?.trim()) throw new Error('Name is required.');
  const basic = num(basicSalary);
  if (basic < 0) throw new Error('Basic salary is required.');

  if (isDefault) {
    await supabase
      .from('pay_templates')
      .update({ is_default: false })
      .eq('tenant_id', tenantId)
      .eq('is_default', true);
  }

  const { data, error } = await supabase
    .from('pay_templates')
    .insert({
      tenant_id: tenantId,
      name: name.trim(),
      description: description?.trim() || null,
      basic_salary: basic,
      working_days_per_month: Number(workingDaysPerMonth) || 22,
      working_hours_per_day: num(workingHoursPerDay) || 8,
      is_default: Boolean(isDefault),
      is_active: true,
    })
    .select('id')
    .single();
  if (error) throw error;

  if (allowances.length) {
    const rows = allowances
      .filter((a) => a.type && num(a.amount) > 0)
      .map((a) => ({
        pay_template_id: data.id,
        type: a.type,
        label: a.label?.trim() || null,
        amount: num(a.amount),
        is_taxable: Boolean(a.isTaxable),
      }));
    if (rows.length) {
      const { error: aErr } = await supabase
        .from('pay_template_allowances')
        .insert(rows);
      if (aErr) throw aErr;
    }
  }
  return data;
}

export async function setPayTemplateActive(id, tenantId, isActive) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('pay_templates')
    .update({ is_active: Boolean(isActive) })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}
