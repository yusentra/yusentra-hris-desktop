import { supabase } from './supabase.js';

const HR_VIEW_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'AUDITOR',
]);
const HR_APPROVE_ROLES = new Set(['OWNER', 'HR_ADMIN', 'MANAGER']);
const HR_EDIT_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canViewLeaveAdmin(role) {
  return HR_VIEW_ROLES.has(role);
}

export function canApproveLeave(role) {
  return HR_APPROVE_ROLES.has(role);
}

export function canEditLeavePolicy(role) {
  return HR_EDIT_ROLES.has(role);
}

export function canSyncLeaveBalances(role) {
  return HR_EDIT_ROLES.has(role);
}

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

function num(value) {
  if (value == null) return 0;
  return Number(value);
}

/** Match PersolHR prorateLeaveAllocation */
export function prorateLeaveAllocation(daysPerYear, hiredAt, year) {
  if (!hiredAt) return daysPerYear;
  const hired = hiredAt instanceof Date ? hiredAt : new Date(hiredAt);
  if (Number.isNaN(hired.getTime())) return daysPerYear;
  const hiredYear = hired.getUTCFullYear();
  if (hiredYear < year) return daysPerYear;
  if (hiredYear > year) return 0;
  const monthsRemaining = 12 - hired.getUTCMonth();
  const prorated = daysPerYear * (monthsRemaining / 12);
  return Math.round(prorated * 2) / 2;
}

function remainingDays({ allocated, used, pending, carryOver }) {
  // PersolHR formula — does not subtract forfeited
  return allocated + carryOver - used - pending;
}

/** Leave requests — PersolHR GET /leave/requests */
export async function fetchLeaveRequests(tenantId, { status, year } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('leave_requests')
    .select(
      'id, employee_id, leave_type, status, day_type, start_date, end_date, total_days, is_lwop, reason, approved_at, rejection_reason, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (status) q = q.eq('status', status);
  if (year) {
    q = q
      .gte('start_date', `${year}-01-01`)
      .lte('start_date', `${year}-12-31`);
  }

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
      leaveType: r.leave_type,
      status: r.status,
      dayType: r.day_type,
      startDate: r.start_date,
      endDate: r.end_date,
      totalDays: num(r.total_days),
      isLwop: r.is_lwop,
      reason: r.reason,
      approvedAt: r.approved_at,
      rejectionReason: r.rejection_reason,
      createdAt: r.created_at,
    };
  });
}

/**
 * Approve/reject leave — simplified PersolHR PATCH /leave/requests/[id]
 * Updates request status + leave_balances used/pending.
 */
export async function reviewLeaveRequest({
  id,
  tenantId,
  userId,
  action,
  rejectionReason,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!['approve', 'reject'].includes(action)) {
    throw new Error('Invalid action.');
  }

  const { data: existing, error: findErr } = await supabase
    .from('leave_requests')
    .select('id, status, employee_id, leave_type, start_date, total_days')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) throw new Error('Leave request not found.');
  if (existing.status !== 'PENDING') {
    throw new Error('Only pending requests can be reviewed.');
  }

  const now = new Date().toISOString();
  const totalDays = num(existing.total_days);
  const year = new Date(existing.start_date).getUTCFullYear();

  const { error: updErr } = await supabase
    .from('leave_requests')
    .update({
      status: action === 'approve' ? 'APPROVED' : 'REJECTED',
      approver_id: userId,
      approved_at: action === 'approve' ? now : null,
      rejection_reason:
        action === 'reject' ? rejectionReason?.trim() || null : null,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (updErr) throw updErr;

  const { data: balance, error: balErr } = await supabase
    .from('leave_balances')
    .select('id, used, pending')
    .eq('tenant_id', tenantId)
    .eq('employee_id', existing.employee_id)
    .eq('leave_type', existing.leave_type)
    .eq('year', year)
    .maybeSingle();

  if (balErr) throw balErr;

  if (action === 'approve') {
    if (balance) {
      const { error } = await supabase
        .from('leave_balances')
        .update({
          used: num(balance.used) + totalDays,
          pending: Math.max(0, num(balance.pending) - totalDays),
        })
        .eq('id', balance.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('leave_balances').insert({
        tenant_id: tenantId,
        employee_id: existing.employee_id,
        leave_type: existing.leave_type,
        year,
        used: totalDays,
        pending: 0,
      });
      if (error) throw error;
    }
  } else if (balance) {
    const { error } = await supabase
      .from('leave_balances')
      .update({
        pending: Math.max(0, num(balance.pending) - totalDays),
      })
      .eq('id', balance.id);
    if (error) throw error;
  }
}

export async function fetchLeaveBalances(tenantId, { year } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const y = year ?? new Date().getFullYear();

  const { data, error } = await supabase
    .from('leave_balances')
    .select(
      'id, employee_id, leave_type, year, allocated, used, pending, carry_over, forfeited',
    )
    .eq('tenant_id', tenantId)
    .eq('year', y)
    .order('leave_type', { ascending: true })
    .limit(500);

  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  const rows = (data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    const allocated = num(r.allocated);
    const used = num(r.used);
    const pending = num(r.pending);
    const carryOver = num(r.carry_over);
    const forfeited = num(r.forfeited);
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      leaveType: r.leave_type,
      year: r.year,
      allocated,
      used,
      pending,
      carryOver,
      forfeited,
      remaining: remainingDays({ allocated, used, pending, carryOver }),
    };
  });

  rows.sort((a, b) => {
    const nameCmp = a.employeeName.localeCompare(b.employeeName);
    if (nameCmp !== 0) return nameCmp;
    return a.leaveType.localeCompare(b.leaveType);
  });

  return rows;
}

/**
 * Sync balances from active policies — PersolHR POST /leave/balances
 * Upserts allocated + carryOver only; preserves used/pending.
 */
export async function syncLeaveBalancesFromPolicy(tenantId, year) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const y = year ?? new Date().getFullYear();

  const [
    { data: employees, error: eErr },
    { data: policies, error: pErr },
    { data: prevBalances, error: prevErr },
  ] = await Promise.all([
    supabase
      .from('employees')
      .select('id, employment_status, hired_at')
      .eq('tenant_id', tenantId)
      .in('employment_status', ['PROBATIONARY', 'REGULAR', 'CONTRACTUAL']),
    supabase
      .from('leave_policy_defaults')
      .select(
        'id, employment_type, leave_type, days_per_year, is_carry_over, max_carry_over_days, is_active',
      )
      .eq('tenant_id', tenantId)
      .eq('is_active', true),
    supabase
      .from('leave_balances')
      .select('employee_id, leave_type, allocated, carry_over, used')
      .eq('tenant_id', tenantId)
      .eq('year', y - 1),
  ]);

  if (eErr) throw eErr;
  if (pErr) throw pErr;
  if (prevErr) throw prevErr;

  const prevMap = new Map(
    (prevBalances ?? []).map((b) => [
      `${b.employee_id}:${b.leave_type}`,
      b,
    ]),
  );

  const rows = [];
  for (const emp of employees ?? []) {
    const empPolicies = (policies ?? []).filter(
      (p) => p.employment_type === emp.employment_status,
    );
    for (const policy of empPolicies) {
      const allocated = prorateLeaveAllocation(
        num(policy.days_per_year),
        emp.hired_at,
        y,
      );
      let carryOver = 0;
      if (policy.is_carry_over) {
        const prev = prevMap.get(`${emp.id}:${policy.leave_type}`);
        if (prev) {
          const prevRemaining =
            num(prev.allocated) + num(prev.carry_over) - num(prev.used);
          const cap =
            policy.max_carry_over_days != null
              ? num(policy.max_carry_over_days)
              : prevRemaining;
          carryOver = Math.min(Math.max(0, prevRemaining), cap);
        }
      }
      rows.push({
        tenant_id: tenantId,
        employee_id: emp.id,
        leave_type: policy.leave_type,
        year: y,
        allocated,
        carry_over: carryOver,
      });
    }
  }

  // Upsert in chunks — conflict on (employee_id, leave_type, year)
  const chunkSize = 80;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from('leave_balances').upsert(chunk, {
      onConflict: 'employee_id,leave_type,year',
      ignoreDuplicates: false,
    });
    if (error) throw error;
  }

  return { synced: rows.length, year: y };
}

export async function fetchLeavePolicies(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('leave_policy_defaults')
    .select(
      'id, employment_type, leave_type, days_per_year, is_paid, is_carry_over, max_carry_over_days, is_mandated, requires_document, is_active',
    )
    .eq('tenant_id', tenantId)
    .order('employment_type', { ascending: true })
    .order('leave_type', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: p.id,
    employmentType: p.employment_type,
    leaveType: p.leave_type,
    daysPerYear: num(p.days_per_year),
    isPaid: p.is_paid,
    isCarryOver: p.is_carry_over,
    maxCarryOverDays: p.max_carry_over_days,
    isMandated: p.is_mandated,
    requiresDocument: p.requires_document,
    isActive: p.is_active,
  }));
}

/** PATCH leave policy defaults — PersolHR PATCH /leave-policy */
export async function updateLeavePolicies(tenantId, updates) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!Array.isArray(updates) || !updates.length) {
    throw new Error('No policy updates provided.');
  }

  for (const u of updates) {
    if (!u?.id) continue;
    const patch = {};
    if (u.daysPerYear != null) patch.days_per_year = Number(u.daysPerYear);
    if (u.isPaid != null) patch.is_paid = Boolean(u.isPaid);
    if (u.isCarryOver != null) patch.is_carry_over = Boolean(u.isCarryOver);
    if (u.maxCarryOverDays !== undefined) {
      patch.max_carry_over_days =
        u.maxCarryOverDays === '' || u.maxCarryOverDays == null
          ? null
          : Number(u.maxCarryOverDays);
    }
    if (u.requiresDocument != null) {
      patch.requires_document = Boolean(u.requiresDocument);
    }
    if (u.isActive != null) patch.is_active = Boolean(u.isActive);

    if (!Object.keys(patch).length) continue;

    const { error } = await supabase
      .from('leave_policy_defaults')
      .update(patch)
      .eq('id', u.id)
      .eq('tenant_id', tenantId);
    if (error) throw error;
  }
}
