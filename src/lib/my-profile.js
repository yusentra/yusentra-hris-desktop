import { supabase } from './supabase.js';

/** Editable fields on PersolHR My Profile (camelCase keys stored in changes JSON). */
export const PROFILE_EDIT_FIELDS = [
  'firstName',
  'lastName',
  'middleName',
  'mobileNumber',
  'personalEmail',
  'addressLine1',
  'city',
  'province',
  'postalCode',
];

const EMPLOYEE_SELECT = [
  'id',
  'employee_no',
  'first_name',
  'middle_name',
  'last_name',
  'personal_email',
  'mobile_number',
  'address_line1',
  'city',
  'province',
  'postal_code',
  'birth_place',
  'nationality',
].join(', ');

function mapEmployee(row) {
  if (!row) return null;
  return {
    id: row.id,
    employeeNo: row.employee_no,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    personalEmail: row.personal_email,
    mobileNumber: row.mobile_number,
    addressLine1: row.address_line1,
    city: row.city,
    province: row.province,
    postalCode: row.postal_code,
    birthPlace: row.birth_place,
    nationality: row.nationality,
  };
}

function mapUpdateRequest(row) {
  return {
    id: row.id,
    status: row.status,
    changes: row.changes ?? {},
    reason: row.reason,
    reviewedBy: row.reviewed_by,
    reviewerName: null,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    createdAt: row.created_at,
  };
}

export function formatEmployeeFullName(employee) {
  if (!employee) return '';
  return [employee.firstName, employee.middleName, employee.lastName]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatEmployeeAddress(employee) {
  if (!employee) return '';
  return [
    employee.addressLine1,
    employee.city,
    employee.province,
    employee.postalCode,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * Own employee row for the current tenant (PersolHR GET /employees/me).
 */
export async function fetchMyEmployeeProfile(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId || !userId) {
    throw new Error('Missing tenant or user for profile.');
  }

  const { data, error } = await supabase
    .from('employees')
    .select(EMPLOYEE_SELECT)
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return mapEmployee(data);
}

/**
 * Own profile update requests (PersolHR GET /profile-update-requests?mine=1).
 */
export async function fetchMyProfileUpdateRequests(employeeId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!employeeId) return [];

  const { data, error } = await supabase
    .from('profile_update_requests')
    .select(
      'id, status, changes, reason, reviewed_by, reviewed_at, review_note, created_at',
    )
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map(mapUpdateRequest);
}

export async function fetchMyProfilePage(tenantId, userId) {
  const employee = await fetchMyEmployeeProfile(tenantId, userId);
  const requests = employee
    ? await fetchMyProfileUpdateRequests(employee.id)
    : [];
  return { employee, requests };
}

/**
 * Submit a profile update request (PersolHR POST /profile-update-requests).
 * Stores camelCase field keys in `changes` for HR approval compatibility.
 */
export async function submitProfileUpdateRequest({
  tenantId,
  employee,
  values,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId || !employee?.id) {
    throw new Error('Missing tenant or employee for update request.');
  }

  const changes = {};
  for (const field of PROFILE_EDIT_FIELDS) {
    const from = String(employee[field] ?? '');
    const to = String(values[field] ?? '');
    if (from !== to) {
      changes[field] = { from, to };
    }
  }

  if (Object.keys(changes).length === 0) {
    throw new Error('No changes detected.');
  }

  const { data, error } = await supabase
    .from('profile_update_requests')
    .insert({
      tenant_id: tenantId,
      employee_id: employee.id,
      changes,
      reason: values.reason?.trim() ? values.reason.trim() : null,
      status: 'PENDING',
    })
    .select('id, status')
    .single();

  if (error) throw error;
  return data;
}
