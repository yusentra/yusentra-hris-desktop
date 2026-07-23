import { supabase } from './supabase.js';

const ORG_ADMIN_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canManageOrgStructure(tenantRole) {
  return ORG_ADMIN_ROLES.has(tenantRole);
}

async function fetchProfileNames(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();

  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, full_name')
    .in('user_id', ids);
  if (!error && data?.length) {
    return new Map(data.map((p) => [p.user_id, p.full_name]));
  }

  // Fallback: employees linked to those user accounts
  const { data: emps, error: eErr } = await supabase
    .from('employees')
    .select('user_id, first_name, last_name')
    .in('user_id', ids);
  if (eErr) return new Map();
  return new Map(
    (emps ?? []).map((e) => [
      e.user_id,
      `${e.first_name} ${e.last_name}`.trim(),
    ]),
  );
}

function countActiveEmployees(employees, departmentId = null, teamId = null) {
  return (employees ?? []).filter((e) => {
    if (['RESIGNED', 'TERMINATED'].includes(e.employment_status)) return false;
    if (departmentId && e.department_id !== departmentId) return false;
    if (teamId && e.team_id !== teamId) return false;
    return true;
  }).length;
}

/**
 * Org chart tree — PersolHR GET /org-chart
 */
export async function fetchOrgChart(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const [
    { data: departments, error: dErr },
    { data: teams, error: tErr },
    { data: employees, error: eErr },
  ] = await Promise.all([
    supabase
      .from('departments')
      .select(
        'id, name, cost_center_code, parent_id, department_head_user_id, status, sort_order',
      )
      .eq('tenant_id', tenantId)
      .eq('status', 'ACTIVE')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('teams')
      .select('id, name, department_id, team_leader_user_id, status')
      .eq('tenant_id', tenantId)
      .eq('status', 'ACTIVE')
      .order('name', { ascending: true }),
    supabase
      .from('employees')
      .select(
        'id, employee_no, first_name, last_name, department_id, team_id, position_id, employment_status',
      )
      .eq('tenant_id', tenantId),
  ]);

  if (dErr) throw dErr;
  if (tErr) throw tErr;
  if (eErr) throw eErr;

  const positionIds = [
    ...new Set((employees ?? []).map((e) => e.position_id).filter(Boolean)),
  ];
  let positionMap = new Map();
  if (positionIds.length) {
    const { data: positions } = await supabase
      .from('positions')
      .select('id, title')
      .in('id', positionIds);
    positionMap = new Map((positions ?? []).map((p) => [p.id, p.title]));
  }

  const headIds = [
    ...(departments ?? []).map((d) => d.department_head_user_id),
    ...(teams ?? []).map((t) => t.team_leader_user_id),
  ];
  const nameMap = await fetchProfileNames(headIds);

  const activeEmps = (employees ?? []).filter(
    (e) => !['RESIGNED', 'TERMINATED'].includes(e.employment_status),
  );

  const teamsByDept = new Map();
  for (const team of teams ?? []) {
    if (!teamsByDept.has(team.department_id)) {
      teamsByDept.set(team.department_id, []);
    }
    const members = activeEmps
      .filter((e) => e.team_id === team.id)
      .map((e) => ({
        id: e.id,
        employeeNo: e.employee_no,
        fullName: `${e.first_name} ${e.last_name}`.trim(),
        positionTitle: positionMap.get(e.position_id) || null,
      }));
    teamsByDept.get(team.department_id).push({
      id: team.id,
      name: team.name,
      teamLeaderName: nameMap.get(team.team_leader_user_id) || null,
      memberCount: members.length,
      members,
    });
  }

  const deptRows = (departments ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    costCenterCode: d.cost_center_code,
    parentId: d.parent_id,
    departmentHeadName: nameMap.get(d.department_head_user_id) || null,
    teamCount: (teamsByDept.get(d.id) || []).length,
    employeeCount: countActiveEmployees(activeEmps, d.id),
    teams: teamsByDept.get(d.id) || [],
  }));

  function buildTree(parentId = null) {
    return deptRows
      .filter((d) => d.parentId === parentId)
      .map((d) => ({
        ...d,
        children: buildTree(d.id),
      }));
  }

  return { departments: buildTree(null) };
}

/**
 * Departments list — PersolHR GET /departments
 */
export async function fetchDepartments(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const [{ data, error }, { data: teams }, { data: employees }] =
    await Promise.all([
      supabase
        .from('departments')
        .select(
          'id, name, cost_center_code, cost_center_label, parent_id, department_head_user_id, status, sort_order, created_at',
        )
        .eq('tenant_id', tenantId)
        .order('name', { ascending: true }),
      supabase
        .from('teams')
        .select('id, department_id, status')
        .eq('tenant_id', tenantId),
      supabase
        .from('employees')
        .select('id, department_id, employment_status')
        .eq('tenant_id', tenantId),
    ]);
  if (error) throw error;

  const nameMap = await fetchProfileNames(
    (data ?? []).map((d) => d.department_head_user_id),
  );
  const parentNames = new Map((data ?? []).map((d) => [d.id, d.name]));

  return {
    departments: (data ?? []).map((d) => ({
      id: d.id,
      name: d.name,
      costCenterCode: d.cost_center_code,
      costCenterLabel: d.cost_center_label,
      parentId: d.parent_id,
      parentName: d.parent_id ? parentNames.get(d.parent_id) || null : null,
      departmentHeadUserId: d.department_head_user_id,
      departmentHeadName: nameMap.get(d.department_head_user_id) || null,
      status: d.status,
      teamCount: (teams ?? []).filter(
        (t) => t.department_id === d.id && t.status === 'ACTIVE',
      ).length,
      employeeCount: countActiveEmployees(employees, d.id),
      createdAt: d.created_at,
    })),
  };
}

export async function createDepartment({
  tenantId,
  name,
  costCenterCode,
  costCenterLabel,
  parentId = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!name?.trim()) throw new Error('Name is required.');
  if (!costCenterCode?.trim()) throw new Error('Cost center code is required.');
  if (!costCenterLabel?.trim()) throw new Error('Cost center label is required.');

  const { data, error } = await supabase
    .from('departments')
    .insert({
      tenant_id: tenantId,
      name: name.trim(),
      cost_center_code: costCenterCode.trim().toUpperCase(),
      cost_center_label: costCenterLabel.trim(),
      parent_id: parentId || null,
      status: 'ACTIVE',
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error('A department with this name or cost center already exists.');
    }
    throw error;
  }
  return data;
}

export async function setDepartmentStatus(id, tenantId, status) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('departments')
    .update({ status })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/**
 * Teams list — PersolHR GET /teams
 */
export async function fetchTeams(tenantId, { departmentId = null } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('teams')
    .select(
      'id, name, department_id, team_leader_user_id, status, sort_order, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });
  if (departmentId) q = q.eq('department_id', departmentId);

  const [{ data, error }, { data: depts }, { data: employees }] =
    await Promise.all([
      q,
      supabase.from('departments').select('id, name').eq('tenant_id', tenantId),
      supabase
        .from('employees')
        .select('id, team_id, employment_status')
        .eq('tenant_id', tenantId),
    ]);
  if (error) throw error;

  const deptMap = new Map((depts ?? []).map((d) => [d.id, d.name]));
  const nameMap = await fetchProfileNames(
    (data ?? []).map((t) => t.team_leader_user_id),
  );

  return {
    teams: (data ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      departmentId: t.department_id,
      departmentName: deptMap.get(t.department_id) || '—',
      teamLeaderUserId: t.team_leader_user_id,
      teamLeaderName: nameMap.get(t.team_leader_user_id) || null,
      status: t.status,
      memberCount: countActiveEmployees(employees, null, t.id),
      createdAt: t.created_at,
    })),
    departments: (depts ?? []).map((d) => ({ id: d.id, name: d.name })),
  };
}

export async function createTeam({ tenantId, name, departmentId }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!name?.trim()) throw new Error('Name is required.');
  if (!departmentId) throw new Error('Department is required.');

  const { data, error } = await supabase
    .from('teams')
    .insert({
      tenant_id: tenantId,
      name: name.trim(),
      department_id: departmentId,
      status: 'ACTIVE',
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error('A team with this name already exists in that department.');
    }
    throw error;
  }
  return data;
}

export async function setTeamStatus(id, tenantId, status) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('teams')
    .update({ status })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/**
 * Positions list — PersolHR GET /positions
 */
export async function fetchPositions(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const [{ data, error }, { data: employees }] = await Promise.all([
    supabase
      .from('positions')
      .select(
        'id, title, job_grade, pay_grade, salary_band_min, salary_band_max, status, created_at',
      )
      .eq('tenant_id', tenantId)
      .order('title', { ascending: true }),
    supabase
      .from('employees')
      .select('id, position_id, employment_status')
      .eq('tenant_id', tenantId),
  ]);
  if (error) throw error;

  return {
    positions: (data ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      jobGrade: p.job_grade,
      payGrade: p.pay_grade,
      salaryBandMin: p.salary_band_min != null ? Number(p.salary_band_min) : null,
      salaryBandMax: p.salary_band_max != null ? Number(p.salary_band_max) : null,
      status: p.status,
      headcount: (employees ?? []).filter(
        (e) =>
          e.position_id === p.id &&
          !['RESIGNED', 'TERMINATED'].includes(e.employment_status),
      ).length,
      createdAt: p.created_at,
    })),
  };
}

export async function createPosition({
  tenantId,
  title,
  jobGrade = null,
  payGrade = null,
  salaryBandMin = null,
  salaryBandMax = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!title?.trim()) throw new Error('Title is required.');

  const { data, error } = await supabase
    .from('positions')
    .insert({
      tenant_id: tenantId,
      title: title.trim(),
      job_grade: jobGrade?.trim() || null,
      pay_grade: payGrade?.trim() || null,
      salary_band_min: salaryBandMin === '' || salaryBandMin == null ? null : Number(salaryBandMin),
      salary_band_max: salaryBandMax === '' || salaryBandMax == null ? null : Number(salaryBandMax),
      status: 'ACTIVE',
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error('A position with this title already exists.');
    }
    throw error;
  }
  return data;
}

export async function setPositionStatus(id, tenantId, status) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('positions')
    .update({ status })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}
