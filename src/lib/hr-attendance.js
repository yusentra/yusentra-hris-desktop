import { supabase } from './supabase.js';

const HR_VIEW_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'AUDITOR',
]);
const HR_APPROVE_ROLES = new Set(['OWNER', 'HR_ADMIN', 'MANAGER']);
const HR_MANAGE_SHIFTS_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canViewAttendanceAdmin(role) {
  return HR_VIEW_ROLES.has(role);
}

export function canApproveAttendance(role) {
  return HR_APPROVE_ROLES.has(role);
}

export function canManageShifts(role) {
  return HR_MANAGE_SHIFTS_ROLES.has(role);
}

function monthRange(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  const from = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  return { from, to };
}

function formatMinutes(mins) {
  if (mins == null || Number.isNaN(Number(mins))) return '—';
  const n = Number(mins);
  const h = Math.floor(n / 60);
  const m = n % 60;
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function formatClock(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export { formatMinutes, formatClock, monthRange };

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

async function shiftNameMap(shiftIds) {
  const ids = [...new Set(shiftIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from('shifts')
    .select('id, name')
    .in('id', ids);
  if (error) throw error;
  return new Map((data ?? []).map((s) => [s.id, s.name]));
}

/** Org timesheet — PersolHR GET /attendance/records */
export async function fetchTimesheet(tenantId, { dateFrom, dateTo, limit = 100 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const range = dateFrom && dateTo ? { from: dateFrom, to: dateTo } : monthRange();

  const { data, error } = await supabase
    .from('attendance_records')
    .select(
      'id, employee_id, shift_id, date, status, clock_in_at, clock_out_at, total_worked_minutes, late_minutes, overtime_minutes, is_holiday, is_rest_day',
    )
    .eq('tenant_id', tenantId)
    .gte('date', range.from)
    .lte('date', range.to)
    .order('date', { ascending: false })
    .limit(limit);

  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  const shMap = await shiftNameMap((data ?? []).map((r) => r.shift_id));

  return {
    dateFrom: range.from,
    dateTo: range.to,
    records: (data ?? []).map((r) => {
      const emp = empMap.get(r.employee_id);
      return {
        id: r.id,
        employeeId: r.employee_id,
        employeeName: emp?.name ?? '—',
        employeeNo: emp?.employeeNo ?? '—',
        date: r.date,
        status: r.status,
        clockInAt: r.clock_in_at,
        clockOutAt: r.clock_out_at,
        totalWorkedMinutes: r.total_worked_minutes,
        lateMinutes: r.late_minutes,
        overtimeMinutes: r.overtime_minutes,
        shiftName: shMap.get(r.shift_id) ?? null,
        isHoliday: r.is_holiday,
        isRestDay: r.is_rest_day,
      };
    }),
  };
}

/** Shift library — PersolHR GET /attendance/shifts */
export async function fetchShifts(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('shifts')
    .select(
      'id, name, type, start_time, end_time, break_duration_minutes, break_is_paid, grace_period_minutes, has_night_differential, is_active',
    )
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    startTime: s.start_time,
    endTime: s.end_time,
    breakDurationMinutes: s.break_duration_minutes,
    breakIsPaid: s.break_is_paid,
    gracePeriodMinutes: s.grace_period_minutes,
    hasNightDifferential: s.has_night_differential,
    isActive: s.is_active,
  }));
}

export async function createShift({
  tenantId,
  name,
  type = 'FIXED',
  startTime = null,
  endTime = null,
  breakDurationMinutes = 60,
  breakIsPaid = false,
  gracePeriodMinutes = 0,
  hasNightDifferential = false,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!name?.trim()) throw new Error('Name is required.');
  const shiftType = type === 'FLEXIBLE' ? 'FLEXIBLE' : 'FIXED';
  if (shiftType === 'FIXED' && (!startTime || !endTime)) {
    throw new Error('Start and end time are required for fixed shifts.');
  }

  const { data, error } = await supabase
    .from('shifts')
    .insert({
      tenant_id: tenantId,
      name: name.trim(),
      type: shiftType,
      start_time: shiftType === 'FIXED' ? startTime : null,
      end_time: shiftType === 'FIXED' ? endTime : null,
      break_duration_minutes: Number(breakDurationMinutes) || 0,
      break_is_paid: Boolean(breakIsPaid),
      grace_period_minutes: Number(gracePeriodMinutes) || 0,
      has_night_differential: Boolean(hasNightDifferential),
      is_active: true,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function setShiftActive(id, tenantId, isActive) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('shifts')
    .update({ is_active: Boolean(isActive) })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

export async function fetchOvertimeRequests(tenantId, { status } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('overtime_requests')
    .select(
      'id, employee_id, date, overtime_type, requested_minutes, approved_minutes, status, reason, approved_at, rejection_reason, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (status) q = q.eq('status', status);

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
      date: r.date,
      overtimeType: r.overtime_type,
      requestedMinutes: r.requested_minutes,
      approvedMinutes: r.approved_minutes,
      status: r.status,
      reason: r.reason,
      approvedAt: r.approved_at,
      rejectionReason: r.rejection_reason,
      createdAt: r.created_at,
    };
  });
}

export async function reviewOvertimeRequest({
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
    .from('overtime_requests')
    .select('id, status, requested_minutes')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) throw new Error('Overtime request not found.');
  if (existing.status !== 'PENDING') {
    throw new Error('Only pending requests can be reviewed.');
  }

  const now = new Date().toISOString();
  const patch =
    action === 'approve'
      ? {
          status: 'APPROVED',
          approved_minutes: existing.requested_minutes,
          approved_by: userId,
          approved_at: now,
          rejection_reason: null,
        }
      : {
          status: 'REJECTED',
          approved_by: userId,
          approved_at: now,
          rejection_reason: rejectionReason?.trim() || null,
        };

  const { error } = await supabase
    .from('overtime_requests')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) throw error;
}

export async function fetchCorrectionRequests(tenantId, { status } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('attendance_correction_requests')
    .select(
      'id, employee_id, attendance_record_id, date, status, corrected_clock_in, corrected_clock_out, reason, reviewed_at, review_notes, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (status) q = q.eq('status', status);

  const { data, error } = await q;
  if (error) throw error;

  const empMap = await employeeNameMap((data ?? []).map((r) => r.employee_id));
  return (data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      employeeId: r.employee_id,
      attendanceRecordId: r.attendance_record_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      date: r.date,
      status: r.status,
      correctedClockIn: r.corrected_clock_in,
      correctedClockOut: r.corrected_clock_out,
      reason: r.reason,
      reviewedAt: r.reviewed_at,
      reviewNotes: r.review_notes,
      createdAt: r.created_at,
    };
  });
}

export async function reviewCorrectionRequest({
  id,
  tenantId,
  userId,
  action,
  reviewNotes,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!['approve', 'reject'].includes(action)) {
    throw new Error('Invalid action.');
  }

  const { data: existing, error: findErr } = await supabase
    .from('attendance_correction_requests')
    .select(
      'id, status, attendance_record_id, corrected_clock_in, corrected_clock_out',
    )
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) throw new Error('Correction request not found.');
  if (existing.status !== 'PENDING') {
    throw new Error('Only pending requests can be reviewed.');
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('attendance_correction_requests')
    .update({
      status: action === 'approve' ? 'APPROVED' : 'REJECTED',
      reviewed_by: userId,
      reviewed_at: now,
      review_notes: reviewNotes?.trim() || null,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) throw error;

  if (
    action === 'approve' &&
    existing.attendance_record_id &&
    (existing.corrected_clock_in || existing.corrected_clock_out)
  ) {
    const attendancePatch = {};
    if (existing.corrected_clock_in) {
      attendancePatch.clock_in_at = existing.corrected_clock_in;
    }
    if (existing.corrected_clock_out) {
      attendancePatch.clock_out_at = existing.corrected_clock_out;
    }
    const { error: attErr } = await supabase
      .from('attendance_records')
      .update(attendancePatch)
      .eq('id', existing.attendance_record_id)
      .eq('tenant_id', tenantId);
    if (attErr) throw attErr;
  }
}
