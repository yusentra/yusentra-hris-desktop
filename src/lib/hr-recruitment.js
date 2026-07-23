import { supabase } from './supabase.js';

const VIEW_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'RECRUITER',
  'MANAGER',
  'AUDITOR',
]);
const MANAGE_ROLES = new Set(['OWNER', 'HR_ADMIN', 'RECRUITER']);
const APPROVE_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canViewRecruitment(role) {
  return VIEW_ROLES.has(role);
}

export function canManageRecruitment(role) {
  return MANAGE_ROLES.has(role);
}

export function canApproveRequisitions(role) {
  return APPROVE_ROLES.has(role);
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function resolveEmployeeId(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.id || null;
}

async function deptNameMap(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase
    .from('departments')
    .select('id, name')
    .in('id', unique);
  if (error) throw error;
  return new Map((data ?? []).map((d) => [d.id, d.name]));
}

async function positionTitleMap(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase
    .from('positions')
    .select('id, title')
    .in('id', unique);
  if (error) throw error;
  return new Map((data ?? []).map((p) => [p.id, p.title]));
}

async function employeeNameMap(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no')
    .in('id', unique);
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

export async function fetchDepartmentsLookup(tenantId) {
  const { data, error } = await supabase
    .from('departments')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .eq('status', 'ACTIVE')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchPositionsLookup(tenantId) {
  const { data, error } = await supabase
    .from('positions')
    .select('id, title')
    .eq('tenant_id', tenantId)
    .eq('status', 'ACTIVE')
    .order('title');
  if (error) throw error;
  return data ?? [];
}

/* ─── Requisitions ──────────────────────────────────────────────────────── */

export async function fetchRequisitions(tenantId, { status } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('job_requisitions')
    .select(
      'id, title, department_id, position_id, headcount, employment_category, justification, salary_range_min, salary_range_max, status, requested_by_id, approved_at, rejection_reason, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (status) q = q.eq('status', status);

  const { data, error } = await q;
  if (error) throw error;

  const [deptMap, posMap, empMap, { data: postings }] = await Promise.all([
    deptNameMap((data ?? []).map((r) => r.department_id)),
    positionTitleMap((data ?? []).map((r) => r.position_id)),
    employeeNameMap((data ?? []).map((r) => r.requested_by_id)),
    supabase
      .from('job_postings')
      .select('id, requisition_id')
      .eq('tenant_id', tenantId)
      .in(
        'requisition_id',
        (data ?? []).map((r) => r.id).filter(Boolean).length
          ? (data ?? []).map((r) => r.id)
          : ['00000000-0000-0000-0000-000000000000'],
      ),
  ]);

  const postingCount = new Map();
  for (const p of postings ?? []) {
    if (!p.requisition_id) continue;
    postingCount.set(p.requisition_id, (postingCount.get(p.requisition_id) || 0) + 1);
  }

  return (data ?? []).map((r) => ({
    id: r.id,
    title: r.title,
    departmentId: r.department_id,
    departmentName: deptMap.get(r.department_id) || null,
    positionId: r.position_id,
    positionTitle: posMap.get(r.position_id) || null,
    headcount: r.headcount,
    employmentCategory: r.employment_category,
    justification: r.justification,
    salaryRangeMin: num(r.salary_range_min),
    salaryRangeMax: num(r.salary_range_max),
    status: r.status,
    requestedById: r.requested_by_id,
    requesterName: empMap.get(r.requested_by_id)?.name || '—',
    approvedAt: r.approved_at,
    rejectionReason: r.rejection_reason,
    postingCount: postingCount.get(r.id) || 0,
    createdAt: r.created_at,
  }));
}

export async function createRequisition({
  tenantId,
  userId,
  title,
  departmentId = null,
  positionId = null,
  headcount = 1,
  employmentCategory = 'FULL_TIME',
  justification = null,
  salaryRangeMin = null,
  salaryRangeMax = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!title?.trim()) throw new Error('Title is required.');
  const employeeId = await resolveEmployeeId(tenantId, userId);
  if (!employeeId) {
    throw new Error('Your account is not linked to an employee record. Link it in PersolHR to create requisitions.');
  }

  const { data, error } = await supabase
    .from('job_requisitions')
    .insert({
      tenant_id: tenantId,
      title: title.trim(),
      department_id: departmentId || null,
      position_id: positionId || null,
      headcount: Number(headcount) || 1,
      employment_category: employmentCategory,
      justification: justification?.trim() || null,
      salary_range_min: num(salaryRangeMin),
      salary_range_max: num(salaryRangeMax),
      status: 'DRAFT',
      requested_by_id: employeeId,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function transitionRequisition({
  id,
  tenantId,
  userId,
  action,
  rejectionReason,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: existing, error: findErr } = await supabase
    .from('job_requisitions')
    .select('id, status')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (findErr) throw findErr;
  if (!existing) throw new Error('Requisition not found.');

  const now = new Date().toISOString();
  let patch = {};

  if (action === 'submit') {
    if (existing.status !== 'DRAFT') throw new Error('Only drafts can be submitted.');
    patch = { status: 'PENDING_APPROVAL' };
  } else if (action === 'approve') {
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new Error('Only pending requisitions can be approved.');
    }
    patch = {
      status: 'APPROVED',
      approved_by_id: userId,
      approved_at: now,
      rejection_reason: null,
    };
  } else if (action === 'reject') {
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new Error('Only pending requisitions can be rejected.');
    }
    patch = {
      status: 'REJECTED',
      approved_by_id: userId,
      approved_at: now,
      rejection_reason: rejectionReason?.trim() || null,
    };
  } else if (action === 'cancel') {
    if (!['DRAFT', 'APPROVED', 'PENDING_APPROVAL'].includes(existing.status)) {
      throw new Error('This requisition cannot be cancelled.');
    }
    patch = { status: 'CANCELLED' };
  } else if (action === 'revert') {
    if (existing.status !== 'REJECTED') throw new Error('Only rejected requisitions can revert to draft.');
    patch = { status: 'DRAFT', rejection_reason: null, approved_by_id: null, approved_at: null };
  } else {
    throw new Error('Invalid action.');
  }

  const { error } = await supabase
    .from('job_requisitions')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/* ─── Job postings ──────────────────────────────────────────────────────── */

export async function fetchJobPostings(tenantId, { status, publicOnly = false } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('job_postings')
    .select(
      'id, requisition_id, title, description, requirements, responsibilities, department_id, position_id, employment_category, salary_range_min, salary_range_max, show_salary, location, is_remote, status, is_internal, published_at, closing_date, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (status) q = q.eq('status', status);
  if (publicOnly) {
    q = q.eq('status', 'ACTIVE').eq('is_internal', false);
  }

  const { data, error } = await q;
  if (error) throw error;

  const [deptMap, posMap, { data: candidates }] = await Promise.all([
    deptNameMap((data ?? []).map((p) => p.department_id)),
    positionTitleMap((data ?? []).map((p) => p.position_id)),
    supabase
      .from('candidates')
      .select('id, job_posting_id')
      .eq('tenant_id', tenantId)
      .in(
        'job_posting_id',
        (data ?? []).map((p) => p.id).length
          ? (data ?? []).map((p) => p.id)
          : ['00000000-0000-0000-0000-000000000000'],
      ),
  ]);

  const candCount = new Map();
  for (const c of candidates ?? []) {
    candCount.set(c.job_posting_id, (candCount.get(c.job_posting_id) || 0) + 1);
  }

  return (data ?? []).map((p) => ({
    id: p.id,
    requisitionId: p.requisition_id,
    title: p.title,
    description: p.description,
    requirements: p.requirements,
    responsibilities: p.responsibilities,
    departmentId: p.department_id,
    departmentName: deptMap.get(p.department_id) || null,
    positionId: p.position_id,
    positionTitle: posMap.get(p.position_id) || null,
    employmentCategory: p.employment_category,
    salaryRangeMin: num(p.salary_range_min),
    salaryRangeMax: num(p.salary_range_max),
    showSalary: p.show_salary,
    location: p.location,
    isRemote: p.is_remote,
    status: p.status,
    isInternal: p.is_internal,
    publishedAt: p.published_at,
    closingDate: p.closing_date,
    candidateCount: candCount.get(p.id) || 0,
    createdAt: p.created_at,
  }));
}

export async function createJobPosting({
  tenantId,
  userId,
  requisitionId,
  description,
  requirements = null,
  responsibilities = null,
  location = null,
  isRemote = false,
  isInternal = false,
  showSalary = false,
  closingDate = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!requisitionId) throw new Error('Approved requisition is required.');
  if (!description?.trim()) throw new Error('Description is required.');

  const { data: req, error: rErr } = await supabase
    .from('job_requisitions')
    .select(
      'id, title, department_id, position_id, employment_category, salary_range_min, salary_range_max, status',
    )
    .eq('id', requisitionId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!req) throw new Error('Requisition not found.');
  if (req.status !== 'APPROVED') {
    throw new Error('Only approved requisitions can become job postings.');
  }

  const { data, error } = await supabase
    .from('job_postings')
    .insert({
      tenant_id: tenantId,
      requisition_id: requisitionId,
      title: req.title,
      description: description.trim(),
      requirements: requirements?.trim() || null,
      responsibilities: responsibilities?.trim() || null,
      department_id: req.department_id,
      position_id: req.position_id,
      employment_category: req.employment_category,
      salary_range_min: req.salary_range_min,
      salary_range_max: req.salary_range_max,
      show_salary: Boolean(showSalary),
      location: location?.trim() || null,
      is_remote: Boolean(isRemote),
      is_internal: Boolean(isInternal),
      closing_date: closingDate || null,
      status: 'DRAFT',
      created_by_id: userId,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function transitionJobPosting({ id, tenantId, status }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: existing, error: findErr } = await supabase
    .from('job_postings')
    .select('id, status')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (findErr) throw findErr;
  if (!existing) throw new Error('Job posting not found.');

  const transitions = {
    DRAFT: ['ACTIVE', 'CLOSED'],
    ACTIVE: ['PAUSED', 'CLOSED', 'FILLED'],
    PAUSED: ['ACTIVE', 'CLOSED'],
  };
  const allowed = transitions[existing.status] ?? [];
  if (!allowed.includes(status)) {
    throw new Error(`Cannot move from ${existing.status} to ${status}.`);
  }

  const patch = { status };
  if (status === 'ACTIVE') patch.published_at = new Date().toISOString();
  if (status === 'FILLED') patch.filled_at = new Date().toISOString();

  const { error } = await supabase
    .from('job_postings')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/* ─── Candidates ────────────────────────────────────────────────────────── */

export async function fetchCandidates(tenantId, { stage, source } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('candidates')
    .select(
      'id, job_posting_id, first_name, last_name, email, phone, stage, source, rating, tags, rejection_reason, hired_at, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(150);
  if (stage) q = q.eq('stage', stage);
  if (source) q = q.eq('source', source);

  const { data, error } = await q;
  if (error) throw error;

  const postingIds = [...new Set((data ?? []).map((c) => c.job_posting_id))];
  let postingMap = new Map();
  if (postingIds.length) {
    const { data: postings } = await supabase
      .from('job_postings')
      .select('id, title')
      .in('id', postingIds);
    postingMap = new Map((postings ?? []).map((p) => [p.id, p.title]));
  }

  return (data ?? []).map((c) => ({
    id: c.id,
    jobPostingId: c.job_posting_id,
    jobTitle: postingMap.get(c.job_posting_id) || '—',
    firstName: c.first_name,
    lastName: c.last_name,
    fullName: `${c.first_name} ${c.last_name}`.trim(),
    email: c.email,
    phone: c.phone,
    stage: c.stage,
    source: c.source,
    rating: c.rating,
    tags: c.tags ?? [],
    rejectionReason: c.rejection_reason,
    hiredAt: c.hired_at,
    createdAt: c.created_at,
  }));
}

export async function createCandidate({
  tenantId,
  jobPostingId,
  firstName,
  lastName,
  email,
  phone = null,
  source = 'DIRECT',
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!jobPostingId) throw new Error('Job posting is required.');
  if (!firstName?.trim() || !lastName?.trim()) throw new Error('Name is required.');
  if (!email?.trim()) throw new Error('Email is required.');

  const { data, error } = await supabase
    .from('candidates')
    .insert({
      tenant_id: tenantId,
      job_posting_id: jobPostingId,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone?.trim() || null,
      stage: 'APPLIED',
      source: source || 'DIRECT',
      tags: [],
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') throw new Error('A candidate with this email already applied to this posting.');
    throw error;
  }
  return data;
}

export async function updateCandidateStage(id, tenantId, stage, rejectionReason) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const patch = { stage };
  if (stage === 'HIRED') patch.hired_at = new Date().toISOString();
  if (stage === 'REJECTED') {
    patch.rejection_reason = rejectionReason?.trim() || null;
  }
  const { error } = await supabase
    .from('candidates')
    .update(patch)
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/* ─── Referrals ─────────────────────────────────────────────────────────── */

export async function fetchReferrals(tenantId, { bonusStatus } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  let q = supabase
    .from('referrals')
    .select(
      'id, referrer_id, candidate_id, job_posting_id, bonus_status, bonus_points, note, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (bonusStatus) q = q.eq('bonus_status', bonusStatus);

  const { data, error } = await q;
  if (error) throw error;

  const [empMap, candMap, postingMap] = await Promise.all([
    employeeNameMap((data ?? []).map((r) => r.referrer_id)),
    (async () => {
      const ids = [...new Set((data ?? []).map((r) => r.candidate_id))];
      if (!ids.length) return new Map();
      const { data: cands } = await supabase
        .from('candidates')
        .select('id, first_name, last_name, email')
        .in('id', ids);
      return new Map(
        (cands ?? []).map((c) => [
          c.id,
          {
            name: `${c.first_name} ${c.last_name}`.trim(),
            email: c.email,
          },
        ]),
      );
    })(),
    (async () => {
      const ids = [...new Set((data ?? []).map((r) => r.job_posting_id))];
      if (!ids.length) return new Map();
      const { data: posts } = await supabase
        .from('job_postings')
        .select('id, title')
        .in('id', ids);
      return new Map((posts ?? []).map((p) => [p.id, p.title]));
    })(),
  ]);

  return (data ?? []).map((r) => ({
    id: r.id,
    referrerId: r.referrer_id,
    referrerName: empMap.get(r.referrer_id)?.name || '—',
    referrerNo: empMap.get(r.referrer_id)?.employeeNo || null,
    candidateId: r.candidate_id,
    candidateName: candMap.get(r.candidate_id)?.name || '—',
    candidateEmail: candMap.get(r.candidate_id)?.email || null,
    jobPostingId: r.job_posting_id,
    jobTitle: postingMap.get(r.job_posting_id) || '—',
    bonusStatus: r.bonus_status,
    bonusPoints: r.bonus_points,
    note: r.note,
    createdAt: r.created_at,
  }));
}

export async function createReferral({
  tenantId,
  userId,
  jobPostingId,
  firstName,
  lastName,
  email,
  phone = null,
  note = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const referrerId = await resolveEmployeeId(tenantId, userId);
  if (!referrerId) {
    throw new Error('Your account must be linked to an employee to submit referrals.');
  }
  if (!jobPostingId) throw new Error('Job posting is required.');

  const { data: posting, error: pErr } = await supabase
    .from('job_postings')
    .select('id, status')
    .eq('id', jobPostingId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!posting || posting.status !== 'ACTIVE') {
    throw new Error('Referrals require an active job posting.');
  }

  const { data: candidate, error: cErr } = await supabase
    .from('candidates')
    .insert({
      tenant_id: tenantId,
      job_posting_id: jobPostingId,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone?.trim() || null,
      stage: 'APPLIED',
      source: 'REFERRAL',
      tags: [],
    })
    .select('id')
    .single();
  if (cErr) {
    if (cErr.code === '23505') throw new Error('This email already applied to that posting.');
    throw cErr;
  }

  const { data, error } = await supabase
    .from('referrals')
    .insert({
      tenant_id: tenantId,
      referrer_id: referrerId,
      candidate_id: candidate.id,
      job_posting_id: jobPostingId,
      bonus_status: 'PENDING_REFERRAL',
      bonus_points: 300,
      note: note?.trim() || null,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}
