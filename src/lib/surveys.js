import { supabase } from './supabase.js';

export const SURVEY_TYPE_LABELS = {
  ENGAGEMENT_PULSE: 'Engagement Pulse',
  ENPS: 'eNPS',
  EVENT_FEEDBACK: 'Event Feedback',
  MANAGER_CHECK_IN: 'Manager Check-in',
  CUSTOM: 'Custom',
  EXIT: 'Exit',
  ONBOARDING: 'Onboarding',
};

async function resolveMyEmployee(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id, department_id, team_id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function bumpTier(tenantId, employeeId, points) {
  const { data: existing, error } = await supabase
    .from('employee_tiers')
    .select('id, total_points')
    .eq('employee_id', employeeId)
    .maybeSingle();
  if (error) throw error;
  if (existing) {
    const { error: uErr } = await supabase
      .from('employee_tiers')
      .update({ total_points: Number(existing.total_points || 0) + points })
      .eq('id', existing.id);
    if (uErr) throw uErr;
    return;
  }
  const { error: iErr } = await supabase.from('employee_tiers').insert({
    tenant_id: tenantId,
    employee_id: employeeId,
    total_points: points,
    tier: 'BRONZE',
  });
  if (iErr) throw iErr;
}

function targetsEmployee(survey, employee) {
  if (!survey.target_dept_id && !survey.target_team_id) return true;
  if (survey.target_dept_id && survey.target_dept_id === employee.department_id) {
    return true;
  }
  if (survey.target_team_id && survey.target_team_id === employee.team_id) {
    return true;
  }
  return false;
}

/**
 * Active surveys for ESS — PersolHR GET /surveys/active (+ questions)
 */
export async function fetchSurveysPage(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const me = userId ? await resolveMyEmployee(tenantId, userId) : null;
  if (!me) {
    return { myEmployeeId: null, pending: [], completed: [] };
  }

  const { data: surveys, error } = await supabase
    .from('surveys')
    .select(
      'id, title, description, type, status, is_anonymous, target_dept_id, target_team_id, ends_at, created_at',
    )
    .eq('tenant_id', tenantId)
    .eq('status', 'ACTIVE')
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) throw error;

  const now = Date.now();
  const openSurveys = (surveys ?? []).filter(
    (s) => !s.ends_at || new Date(s.ends_at).getTime() >= now,
  );
  const targeted = openSurveys.filter((s) => targetsEmployee(s, me));
  const surveyIds = targeted.map((s) => s.id);

  const { data: responses, error: rErr } = surveyIds.length
    ? await supabase
        .from('survey_responses')
        .select('id, survey_id, submitted_at')
        .eq('employee_id', me.id)
        .in('survey_id', surveyIds)
    : { data: [], error: null };
  if (rErr) throw rErr;

  const responded = new Map(
    (responses ?? []).map((r) => [r.survey_id, r.submitted_at]),
  );

  let questions = [];
  let options = [];
  if (surveyIds.length) {
    const { data: qs, error: qErr } = await supabase
      .from('survey_questions')
      .select('id, survey_id, type, question, is_required, sort_order')
      .in('survey_id', surveyIds)
      .order('sort_order', { ascending: true });
    if (qErr) throw qErr;
    questions = qs ?? [];

    const qIds = questions.map((q) => q.id);
    if (qIds.length) {
      const { data: opts, error: oErr } = await supabase
        .from('survey_options')
        .select('id, question_id, text, value, sort_order')
        .in('question_id', qIds)
        .order('sort_order', { ascending: true });
      if (oErr) throw oErr;
      options = opts ?? [];
    }
  }

  const optionsByQ = new Map();
  for (const o of options) {
    if (!optionsByQ.has(o.question_id)) optionsByQ.set(o.question_id, []);
    optionsByQ.get(o.question_id).push({
      id: o.id,
      text: o.text,
      value: o.value,
    });
  }

  const questionsBySurvey = new Map();
  for (const q of questions) {
    if (!questionsBySurvey.has(q.survey_id)) {
      questionsBySurvey.set(q.survey_id, []);
    }
    questionsBySurvey.get(q.survey_id).push({
      id: q.id,
      type: q.type,
      question: q.question,
      isRequired: q.is_required,
      options: optionsByQ.get(q.id) ?? [],
    });
  }

  const pending = [];
  const completed = [];
  for (const s of targeted) {
    const item = {
      id: s.id,
      title: s.title,
      description: s.description,
      type: s.type,
      endsAt: s.ends_at,
      isAnonymous: s.is_anonymous,
      questions: questionsBySurvey.get(s.id) ?? [],
      submittedAt: responded.get(s.id) ?? null,
    };
    if (responded.has(s.id)) completed.push(item);
    else pending.push(item);
  }

  return { myEmployeeId: me.id, pending, completed };
}

/**
 * Submit survey — PersolHR POST /surveys/[id]/respond
 */
export async function submitSurveyResponse({
  tenantId,
  userId,
  surveyId,
  answers,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!answers?.length) throw new Error('Please answer the survey questions.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data: survey, error: sErr } = await supabase
    .from('surveys')
    .select('id, status')
    .eq('id', surveyId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (sErr) throw sErr;
  if (!survey) throw new Error('Survey not found.');
  if (survey.status !== 'ACTIVE') {
    throw new Error('This survey is not currently active.');
  }

  const { data: existing } = await supabase
    .from('survey_responses')
    .select('id')
    .eq('survey_id', surveyId)
    .eq('employee_id', me.id)
    .maybeSingle();
  if (existing) throw new Error('You have already responded to this survey.');

  const { data: questions, error: qErr } = await supabase
    .from('survey_questions')
    .select('id, is_required')
    .eq('survey_id', surveyId);
  if (qErr) throw qErr;

  const answeredIds = new Set(answers.map((a) => a.questionId));
  for (const q of questions ?? []) {
    if (q.is_required && !answeredIds.has(q.id)) {
      throw new Error('Please answer all required questions.');
    }
  }

  const { data: response, error: rErr } = await supabase
    .from('survey_responses')
    .insert({
      tenant_id: tenantId,
      survey_id: surveyId,
      employee_id: me.id,
    })
    .select('id')
    .single();
  if (rErr) throw rErr;

  const { error: aErr } = await supabase.from('survey_answers').insert(
    answers.map((a) => ({
      response_id: response.id,
      question_id: a.questionId,
      value: a.value ?? null,
      numeric_val: a.numericVal ?? null,
    })),
  );
  if (aErr) throw aErr;

  try {
    await supabase.from('points_ledger').insert({
      tenant_id: tenantId,
      employee_id: me.id,
      points: 15,
      source: 'SURVEY_COMPLETED',
      reference_id: response.id,
      note: 'Survey completed',
    });
    await bumpTier(tenantId, me.id, 15);
  } catch (ptsErr) {
    console.error('[survey] points award failed', ptsErr);
  }

  return response;
}
