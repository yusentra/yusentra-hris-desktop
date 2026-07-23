import { supabase } from './supabase.js';

export const EMPLOYMENT_STATUSES = [
  'ALL',
  'REGULAR',
  'PROBATIONARY',
  'CONTRACTUAL',
  'RESIGNED',
  'TERMINATED',
];

const HR_EMPLOYEE_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'TEAM_LEADER',
]);

export function canViewEmployeesAdmin(tenantRole) {
  return HR_EMPLOYEE_ROLES.has(tenantRole);
}

function mapEmployee(row, deptMap, teamMap, positionMap) {
  return {
    id: row.id,
    employeeNo: row.employee_no,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    preferredName: row.preferred_name,
    fullName: `${row.first_name} ${row.last_name}`.trim(),
    personalEmail: row.personal_email,
    mobileNumber: row.mobile_number,
    employmentStatus: row.employment_status,
    hiredAt: row.hired_at,
    regularizedAt: row.regularized_at,
    separatedAt: row.separated_at,
    departmentId: row.department_id,
    departmentName: deptMap.get(row.department_id) || null,
    teamId: row.team_id,
    teamName: teamMap.get(row.team_id) || null,
    positionId: row.position_id,
    positionTitle: positionMap.get(row.position_id) || null,
    workArrangement: row.work_arrangement,
    costCenterCode: row.cost_center_code,
    userId: row.user_id,
  };
}

/**
 * HR Employees directory — PersolHR GET /employees
 */
export async function fetchEmployeesDirectory(tenantId, { limit = 500 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId) throw new Error('Missing tenant.');

  const { data, error } = await supabase
    .from('employees')
    .select(
      `
      id, employee_no, first_name, middle_name, last_name, preferred_name,
      personal_email, mobile_number, employment_status,
      hired_at, regularized_at, separated_at,
      department_id, team_id, position_id,
      work_arrangement, cost_center_code, user_id, created_at
    `,
    )
    .eq('tenant_id', tenantId)
    .order('last_name', { ascending: true })
    .order('first_name', { ascending: true })
    .limit(limit);

  if (error) throw error;
  const rows = data ?? [];

  const deptIds = [...new Set(rows.map((r) => r.department_id).filter(Boolean))];
  const teamIds = [...new Set(rows.map((r) => r.team_id).filter(Boolean))];
  const positionIds = [...new Set(rows.map((r) => r.position_id).filter(Boolean))];

  const [deptsRes, teamsRes, positionsRes] = await Promise.all([
    deptIds.length
      ? supabase.from('departments').select('id, name').in('id', deptIds)
      : Promise.resolve({ data: [], error: null }),
    teamIds.length
      ? supabase.from('teams').select('id, name').in('id', teamIds)
      : Promise.resolve({ data: [], error: null }),
    positionIds.length
      ? supabase.from('positions').select('id, title').in('id', positionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (deptsRes.error) throw deptsRes.error;
  if (teamsRes.error) throw teamsRes.error;
  // Positions may not be granted yet — soft-fail.
  if (positionsRes.error) {
    console.error('[hr-employees] positions', positionsRes.error);
  }

  const deptMap = new Map((deptsRes.data ?? []).map((d) => [d.id, d.name]));
  const teamMap = new Map((teamsRes.data ?? []).map((t) => [t.id, t.name]));
  const positionMap = new Map(
    (positionsRes.data ?? []).map((p) => [p.id, p.title]),
  );

  const employees = rows.map((row) =>
    mapEmployee(row, deptMap, teamMap, positionMap),
  );

  const { data: allDepts, error: allDeptErr } = await supabase
    .from('departments')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });
  if (allDeptErr) throw allDeptErr;

  return {
    employees,
    total: employees.length,
    departments: (allDepts ?? []).map((d) => ({ id: d.id, name: d.name })),
  };
}

export function filterEmployees(
  employees,
  { search = '', status = 'ALL', departmentId = '' } = {},
) {
  const q = search.trim().toLowerCase();
  return (employees ?? []).filter((e) => {
    if (status && status !== 'ALL' && e.employmentStatus !== status) {
      return false;
    }
    if (departmentId && e.departmentId !== departmentId) return false;
    if (!q) return true;
    const hay = [
      e.fullName,
      e.preferredName,
      e.employeeNo,
      e.personalEmail,
      e.departmentName,
      e.teamName,
      e.positionTitle,
      e.mobileNumber,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}
