import { icons } from './icons.js';
import { fetchQuizzesToday, submitQuizAttempt } from '../lib/quizzes.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderQuestion(q, index, completed) {
  const name = `q_${q.id}`;
  if (q.type === 'IDENTIFICATION' || (!q.options?.length && q.type !== 'TRUE_FALSE')) {
    return `
      <div class="quiz-question" data-question-id="${escapeHtml(q.id)}">
        <p class="quiz-question__n">Question ${index + 1}</p>
        <h3>${escapeHtml(q.question)}</h3>
        ${
          completed
            ? `<p class="quiz-question__answer">Your answer was submitted.</p>
               ${q.correctAnswer ? `<p class="quiz-question__correct">Correct: ${escapeHtml(q.correctAnswer)}</p>` : ''}
               ${q.explanation ? `<p class="quiz-question__explain">${escapeHtml(q.explanation)}</p>` : ''}`
            : `<input class="quiz-input" name="${escapeHtml(name)}" data-qid="${escapeHtml(q.id)}" maxlength="500" required placeholder="Type your answer" />`
        }
      </div>
    `;
  }

  const options =
    q.type === 'TRUE_FALSE' && !q.options?.length
      ? [
          { id: 'true', label: 'T', text: 'True' },
          { id: 'false', label: 'F', text: 'False' },
        ]
      : q.options;

  return `
    <div class="quiz-question" data-question-id="${escapeHtml(q.id)}">
      <p class="quiz-question__n">Question ${index + 1}</p>
      <h3>${escapeHtml(q.question)}</h3>
      <div class="quiz-options" role="radiogroup">
        ${options
          .map((o) => {
            const value = o.label || o.text;
            return `
              <label class="quiz-option">
                <input type="radio" name="${escapeHtml(name)}" value="${escapeHtml(value)}" data-qid="${escapeHtml(q.id)}" ${completed ? 'disabled' : 'required'} />
                <span>${escapeHtml(o.text || o.label)}</span>
              </label>
            `;
          })
          .join('')}
      </div>
      ${
        completed && q.correctAnswer
          ? `<p class="quiz-question__correct">Correct: ${escapeHtml(q.correctAnswer)}</p>`
          : ''
      }
      ${
        completed && q.explanation
          ? `<p class="quiz-question__explain">${escapeHtml(q.explanation)}</p>`
          : ''
      }
    </div>
  `;
}

function renderQuizCard(quiz) {
  if (quiz.completed) {
    return `
      <article class="card quiz-card" data-quiz-id="${escapeHtml(quiz.id)}">
        <p class="quiz-card__label">${escapeHtml(quiz.title)}</p>
        <h2>Completed</h2>
        <p>Score ${escapeHtml(String(quiz.attempt?.score ?? 0))}/${escapeHtml(String(quiz.attempt?.totalQuestions ?? quiz.questionCount))}
          · +${escapeHtml(String(quiz.attempt?.pointsEarned ?? 0))} pts</p>
        <div class="quiz-review">
          ${quiz.questions.map((q, i) => renderQuestion(q, i, true)).join('')}
        </div>
      </article>
    `;
  }

  return `
    <article class="card quiz-card" data-quiz-id="${escapeHtml(quiz.id)}">
      <p class="quiz-card__label">${escapeHtml(quiz.title)}</p>
      ${quiz.description ? `<p class="quiz-card__desc">${escapeHtml(quiz.description)}</p>` : ''}
      <form class="quiz-form" data-quiz-form="${escapeHtml(quiz.id)}">
        ${quiz.questions.map((q, i) => renderQuestion(q, i, false)).join('')}
        <p class="form-error" data-quiz-error="${escapeHtml(quiz.id)}" hidden></p>
        <button type="submit" class="ui-btn ui-btn--primary">Submit answers</button>
      </form>
    </article>
  `;
}

export function renderQuizPage({
  isLoading = false,
  error = null,
  quizzes = [],
  canTake = false,
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `<div class="card quiz-card"><div class="skeleton-line skeleton-line--title"></div><div class="skeleton-line" style="margin-top:1rem"></div></div>`;
  } else if (!quizzes.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No active quizzes</p>
          <p class="empty-state__desc">When HR publishes a quiz, it will appear here.</p>
        </div>
      </div>
    `;
  } else if (!canTake) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">Employee profile required</p>
          <p class="empty-state__desc">Link an employee record to take quizzes and earn points.</p>
        </div>
      </div>
    `;
  } else {
    body += `<div class="list-stack">${quizzes.map(renderQuizCard).join('')}</div>`;
  }

  return `
    <div class="page-stack page-stack--narrow">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title"><span class="page-title__icon">${icons.brain}</span> Daily Quiz</h1>
          <p class="page-subtitle">Answer quizzes to earn points.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

export function bindQuizPage(root, { tenantId, userId, onRefresh }) {
  if (!root) return () => {};

  const onSubmit = async (event) => {
    const form = event.target.closest('[data-quiz-form]');
    if (!form) return;
    event.preventDefault();
    const quizId = form.getAttribute('data-quiz-form');
    const errorEl = root.querySelector(`[data-quiz-error="${quizId}"]`);
    const submitBtn = form.querySelector('button[type="submit"]');

    const responses = [];
    const seen = new Set();
    form.querySelectorAll('[data-qid]').forEach((el) => {
      const qid = el.getAttribute('data-qid');
      if (!qid || seen.has(qid)) return;
      if (el.type === 'radio') {
        const checked = form.querySelector(`input[name="${el.name}"]:checked`);
        if (checked) {
          seen.add(qid);
          responses.push({ questionId: qid, answer: checked.value });
        }
        return;
      }
      seen.add(qid);
      responses.push({ questionId: qid, answer: el.value });
    });

    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    if (submitBtn) submitBtn.disabled = true;
    try {
      const result = await submitQuizAttempt({
        tenantId,
        userId,
        quizId,
        responses,
      });
      window.alert(
        `Score ${result.score}/${result.totalQuestions}. You earned ${result.pointsEarned} points.`,
      );
      await onRefresh?.();
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err?.message || 'Failed to submit quiz.';
        errorEl.hidden = false;
      } else {
        window.alert(err?.message || 'Failed to submit quiz.');
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };

  root.addEventListener('submit', onSubmit);
  return () => root.removeEventListener('submit', onSubmit);
}

export function createQuizLoader({ getPageRoot, isActiveRoute, tenantId, userId }) {
  let requestId = 0;
  let unbind = null;
  let cache = null;

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderQuizPage(cache);
      unbind = bindQuizPage(pageRoot, { tenantId, userId, onRefresh: () => load(true) });
      return;
    }

    pageRoot.innerHTML = renderQuizPage({ isLoading: true });
    try {
      const data = await fetchQuizzesToday(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        quizzes: data.quizzes,
        canTake: Boolean(data.myEmployeeId),
        error: null,
      };
      pageRoot.innerHTML = renderQuizPage(cache);
      unbind = bindQuizPage(pageRoot, { tenantId, userId, onRefresh: () => load(true) });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load quizzes. Re-run supabase/desktop-auth-grants.sql (quizzes / quiz_questions).'
          : err?.message || 'Failed to load quizzes.';
      cache = { quizzes: [], canTake: false, error: message };
      pageRoot.innerHTML = renderQuizPage(cache);
      console.error('[quiz]', err);
    }
  }

  return {
    load,
    invalidate() { cache = null; },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
    },
  };
}
