import { supabase } from './supabase.js';

function calculatePoints(score, focusLostCount = 0) {
  if (score <= 0) return 0;
  const basePoints = score * 2;
  const penaltyPct = Math.min(focusLostCount * 10, 30);
  const penalty = Math.round(basePoints * (penaltyPct / 100));
  return Math.max(basePoints - penalty, 0);
}

async function resolveMyEmployee(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id')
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

/**
 * Active quizzes for ESS — PersolHR GET /quizzes/today
 */
export async function fetchQuizzesToday(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const me = userId ? await resolveMyEmployee(tenantId, userId) : null;

  const { data: quizzes, error } = await supabase
    .from('quizzes')
    .select('id, title, description, is_active, created_at')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;

  const quizIds = (quizzes ?? []).map((q) => q.id);
  if (!quizIds.length) {
    return { myEmployeeId: me?.id ?? null, quizzes: [] };
  }

  const [{ data: questions, error: qErr }, attemptsRes] = await Promise.all([
    supabase
      .from('quiz_questions')
      .select('id, quiz_id, type, question, explanation, correct_answer, sort_order')
      .in('quiz_id', quizIds)
      .order('sort_order', { ascending: true }),
    me
      ? supabase
          .from('quiz_attempts')
          .select('id, quiz_id, score, total_questions, points_earned, completed_at')
          .eq('employee_id', me.id)
          .in('quiz_id', quizIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (qErr) throw qErr;
  if (attemptsRes.error) throw attemptsRes.error;

  const questionIds = (questions ?? []).map((q) => q.id);
  let options = [];
  if (questionIds.length) {
    const { data: opts, error: oErr } = await supabase
      .from('quiz_options')
      .select('id, question_id, label, text, sort_order')
      .in('question_id', questionIds)
      .order('sort_order', { ascending: true });
    if (oErr) throw oErr;
    options = opts ?? [];
  }

  const optionsByQ = new Map();
  for (const o of options) {
    if (!optionsByQ.has(o.question_id)) optionsByQ.set(o.question_id, []);
    optionsByQ.get(o.question_id).push({
      id: o.id,
      label: o.label,
      text: o.text,
    });
  }

  const attemptByQuiz = new Map(
    (attemptsRes.data ?? []).map((a) => [a.quiz_id, a]),
  );
  const questionsByQuiz = new Map();
  for (const q of questions ?? []) {
    if (!questionsByQuiz.has(q.quiz_id)) questionsByQuiz.set(q.quiz_id, []);
    questionsByQuiz.get(q.quiz_id).push(q);
  }

  const mapped = (quizzes ?? [])
    .map((quiz) => {
      const qs = questionsByQuiz.get(quiz.id) ?? [];
      if (!qs.length) return null;
      const attempt = attemptByQuiz.get(quiz.id);
      const completed = Boolean(attempt && attempt.total_questions > 0);

      return {
        id: quiz.id,
        title: quiz.title,
        description: quiz.description,
        questionCount: qs.length,
        completed,
        attempt: completed
          ? {
              score: attempt.score,
              totalQuestions: attempt.total_questions,
              pointsEarned: attempt.points_earned,
              completedAt: attempt.completed_at,
            }
          : null,
        questions: qs.map((q) => ({
          id: q.id,
          type: q.type,
          question: q.question,
          options: optionsByQ.get(q.id) ?? [],
          ...(completed
            ? {
                correctAnswer: q.correct_answer,
                explanation: q.explanation,
              }
            : {}),
        })),
      };
    })
    .filter(Boolean);

  return { myEmployeeId: me?.id ?? null, quizzes: mapped };
}

/**
 * Submit quiz attempt — PersolHR POST /quizzes/[id]/attempt
 */
export async function submitQuizAttempt({
  tenantId,
  userId,
  quizId,
  responses,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!responses?.length) throw new Error('Please answer the questions.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data: existing } = await supabase
    .from('quiz_attempts')
    .select('id, total_questions')
    .eq('employee_id', me.id)
    .eq('quiz_id', quizId)
    .maybeSingle();
  if (existing && existing.total_questions > 0) {
    throw new Error('You have already completed this quiz.');
  }

  const questionIds = responses.map((r) => r.questionId);
  const { data: questions, error: qErr } = await supabase
    .from('quiz_questions')
    .select('id, correct_answer, explanation')
    .in('id', questionIds)
    .eq('quiz_id', quizId);
  if (qErr) throw qErr;

  const questionMap = new Map((questions ?? []).map((q) => [q.id, q]));
  let score = 0;
  const scored = responses.map((r) => {
    const q = questionMap.get(r.questionId);
    const answer = String(r.answer || '');
    const isCorrect = q
      ? answer.toLowerCase().trim() ===
        String(q.correct_answer || '')
          .toLowerCase()
          .trim()
      : false;
    if (isCorrect) score += 1;
    return {
      questionId: r.questionId,
      answer,
      isCorrect,
      correctAnswer: q?.correct_answer ?? null,
      explanation: q?.explanation ?? null,
    };
  });

  const pointsEarned = calculatePoints(score, 0);
  const today = new Date().toISOString().slice(0, 10);

  let attemptId = existing?.id ?? null;
  if (existing) {
    const { error } = await supabase
      .from('quiz_attempts')
      .update({
        score,
        total_questions: responses.length,
        points_earned: pointsEarned,
        completed_at: new Date().toISOString(),
      })
      .eq('id', existing.id);
    if (error) throw error;
  } else {
    const { data: created, error } = await supabase
      .from('quiz_attempts')
      .insert({
        tenant_id: tenantId,
        quiz_id: quizId,
        employee_id: me.id,
        attempt_date: today,
        score,
        total_questions: responses.length,
        points_earned: pointsEarned,
      })
      .select('id')
      .single();
    if (error) throw error;
    attemptId = created.id;
  }

  const { error: respErr } = await supabase.from('quiz_responses').insert(
    scored.map((r) => ({
      attempt_id: attemptId,
      question_id: r.questionId,
      answer: r.answer,
      is_correct: r.isCorrect,
    })),
  );
  if (respErr) throw respErr;

  if (pointsEarned > 0) {
    try {
      await supabase.from('points_ledger').insert({
        tenant_id: tenantId,
        employee_id: me.id,
        points: pointsEarned,
        source: 'QUIZ_COMPLETED',
        reference_id: attemptId,
        note: `Quiz completed: ${score}/${responses.length} correct`,
      });
      await bumpTier(tenantId, me.id, pointsEarned);
    } catch (ptsErr) {
      console.error('[quiz] points award failed', ptsErr);
    }
  }

  return {
    score,
    totalQuestions: responses.length,
    pointsEarned,
    attemptId,
    responses: scored,
  };
}
