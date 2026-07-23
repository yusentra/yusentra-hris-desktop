import { supabase } from './supabase.js';

const VIEW_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'MANAGER',
  'AUDITOR',
  'PAYROLL_ADMIN',
]);
const REVIEW_ROLES = new Set(['OWNER', 'HR_ADMIN']);

const PROFILE_FIELD_MAP = {
  firstName: 'first_name',
  lastName: 'last_name',
  middleName: 'middle_name',
  preferredName: 'preferred_name',
  mobileNumber: 'mobile_number',
  phoneNumber: 'phone_number',
  personalEmail: 'personal_email',
  addressLine1: 'address_line1',
  addressLine2: 'address_line2',
  city: 'city',
  province: 'province',
  postalCode: 'postal_code',
  birthPlace: 'birth_place',
  nationality: 'nationality',
  religion: 'religion',
};

export function canViewHrRequests(role) {
  return VIEW_ROLES.has(role);
}

export function canReviewHrRequests(role) {
  return REVIEW_ROLES.has(role);
}

export function humanizeProfileField(field) {
  return String(field ?? '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

async function employeeNameMap(employeeIds) {
  const ids = [...new Set(employeeIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no, department_id')
    .in('id', ids);
  if (error) throw error;

  const deptIds = [
    ...new Set((data ?? []).map((e) => e.department_id).filter(Boolean)),
  ];
  let deptMap = new Map();
  if (deptIds.length) {
    const { data: depts } = await supabase
      .from('departments')
      .select('id, name')
      .in('id', deptIds);
    deptMap = new Map((depts ?? []).map((d) => [d.id, d.name]));
  }

  return new Map(
    (data ?? []).map((e) => [
      e.id,
      {
        name: `${e.first_name} ${e.last_name}`.trim(),
        employeeNo: e.employee_no,
        departmentName: deptMap.get(e.department_id) || null,
      },
    ]),
  );
}

function normalizeChanges(raw) {
  if (!raw || typeof raw !== 'object') return {};
  return raw;
}

/** PersolHR GET /profile-update-requests */
export async function fetchProfileUpdateRequests(tenantId, { status } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('profile_update_requests')
    .select(
      'id, employee_id, status, changes, reason, reviewed_by, reviewed_at, review_note, created_at',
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
    const changes = normalizeChanges(r.changes);
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeName: emp?.name ?? '—',
      employeeNo: emp?.employeeNo ?? '—',
      status: r.status,
      changes,
      fieldCount: Object.keys(changes).length,
      reason: r.reason,
      reviewedBy: r.reviewed_by,
      reviewedAt: r.reviewed_at,
      reviewNote: r.review_note,
      createdAt: r.created_at,
    };
  });
}

/** PersolHR PATCH /profile-update-requests/[id] */
export async function reviewProfileUpdateRequest({
  id,
  tenantId,
  userId,
  action,
  reviewNote,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!['approve', 'reject'].includes(action)) {
    throw new Error('Invalid action.');
  }

  const { data: existing, error: findErr } = await supabase
    .from('profile_update_requests')
    .select('id, status, employee_id, changes')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) throw new Error('Profile request not found.');
  if (existing.status !== 'PENDING') {
    throw new Error('Only pending requests can be reviewed.');
  }

  const now = new Date().toISOString();

  if (action === 'approve') {
    const changes = normalizeChanges(existing.changes);
    const patch = {};
    for (const [field, change] of Object.entries(changes)) {
      const column = PROFILE_FIELD_MAP[field];
      if (!column) continue;
      const value =
        change && typeof change === 'object' && 'to' in change
          ? change.to
          : change;
      patch[column] = value ?? null;
    }

    if (Object.keys(patch).length) {
      const { error: empErr } = await supabase
        .from('employees')
        .update(patch)
        .eq('id', existing.employee_id)
        .eq('tenant_id', tenantId);
      if (empErr) throw empErr;
    }
  }

  const { error } = await supabase
    .from('profile_update_requests')
    .update({
      status: action === 'approve' ? 'APPROVED' : 'REJECTED',
      reviewed_by: userId,
      reviewed_at: now,
      review_note: reviewNote?.trim() || null,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) throw error;
}

/** PersolHR GET /document-requests */
export async function fetchDocumentRequests(tenantId, { status } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('document_requests')
    .select(
      'id, employee_id, type, requested_year, purpose, status, notes, file_key, processed_at, processed_by, created_at',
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
      departmentName: emp?.departmentName ?? null,
      type: r.type,
      requestedYear: r.requested_year,
      purpose: r.purpose,
      status: r.status,
      notes: r.notes,
      hasFile: Boolean(r.file_key),
      processedAt: r.processed_at,
      processedBy: r.processed_by,
      createdAt: r.created_at,
    };
  });
}

/**
 * PersolHR PATCH /document-requests/[id]
 * status: PROCESSING | READY | REJECTED
 */
export async function processDocumentRequest({
  id,
  tenantId,
  userId,
  status,
  notes,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const valid = ['PROCESSING', 'READY', 'REJECTED'];
  if (!valid.includes(status)) {
    throw new Error(`Status must be one of: ${valid.join(', ')}.`);
  }

  const { data: existing, error: findErr } = await supabase
    .from('document_requests')
    .select('id, status, notes')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (findErr) throw findErr;
  if (!existing) throw new Error('Document request not found.');

  const isResolved = status === 'READY' || status === 'REJECTED';
  const patch = {
    status,
    notes: notes !== undefined ? notes?.trim() || null : existing.notes,
  };
  if (isResolved) {
    patch.processed_at = new Date().toISOString();
    patch.processed_by = userId;
  }

  const { error } = await supabase
    .from('document_requests')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) throw error;
}
