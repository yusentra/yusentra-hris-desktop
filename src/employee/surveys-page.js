import { icons } from './icons.js';
import {
  SURVEY_TYPE_LABELS,
  fetchSurveysPage,
  submitSurveyResponse,
} from '../lib/surveys.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function typeLabel(type) {
  return SURVEY_TYPE_LABELS[type] || type;
}

function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function renderQuestionField(q) {
  const name = `sq_${q.id}`;
  const req = q.isRequired ? ' required' : '';

  if (q.type === 'OPEN_TEXT') {
    return `
      <label class="field" data-sq="${escapeHtml(q.id)}">
        <span class="field__label">${escapeHtml(q.question)}${q.isRequired ? ' *' : ''}</span>
        <textarea name="${escapeHtml(name)}" data-qid="${escapeHtml(q.id)}" rows="3"${req}></textarea>
      </label>
    `;
  }

  if (q.type === 'LIKERT' || q.type === 'STAR_RATING') {
    const max = q.type === 'STAR_RATING' ? 5 : 5;
    return `
      <fieldset class="field" data-sq="${escapeHtml(q.id)}">
        <legend class="field__label">${escapeHtml(q.question)}${q.isRequired ? ' *' : ''}</legend>
        <div class="survey-scale">
          ${Array.from({ length: max }, (_, i) => i + 1)
            .map(
              (n) => `
            <label class="survey-scale__opt">
              <input type="radio" name="${escapeHtml(name)}" value="${n}" data-qid="${escapeHtml(q.id)}" data-numeric="1"${req} />
              <span>${n}</span>
            </label>
          `,
            )
            .join('')}
        </div>
      </fieldset>
    `;
  }

  if (q.type === 'YES_NO') {
    return `
      <fieldset class="field" data-sq="${escapeHtml(q.id)}">
        <legend class="field__label">${escapeHtml(q.question)}${q.isRequired ? ' *' : ''}</legend>
        <div class="quiz-options">
          <label class="quiz-option"><input type="radio" name="${escapeHtml(name)}" value="Yes" data-qid="${escapeHtml(q.id)}"${req} /><span>Yes</span></label>
          <label class="quiz-option"><input type="radio" name="${escapeHtml(name)}" value="No" data-qid="${escapeHtml(q.id)}"${req} /><span>No</span></label>
        </div>
      </fieldset>
    `;
  }

  // MULTIPLE_CHOICE / RANKING / default
  const options = q.options?.length
    ? q.options
    : [{ id: '1', text: 'Option A' }];
  return `
    <fieldset class="field" data-sq="${escapeHtml(q.id)}">
      <legend class="field__label">${escapeHtml(q.question)}${q.isRequired ? ' *' : ''}</legend>
      <div class="quiz-options">
        ${options
          .map(
            (o) => `
          <label class="quiz-option">
            <input type="radio" name="${escapeHtml(name)}" value="${escapeHtml(o.text)}" data-qid="${escapeHtml(q.id)}" data-numeric-val="${o.value ?? ''}"${req} />
            <span>${escapeHtml(o.text)}</span>
          </label>
        `,
          )
          .join('')}
      </div>
    </fieldset>
  `;
}

function renderSurveyModal(survey) {
  if (!survey) return '';
  return `
    <div class="modal" id="survey-modal" hidden>
      <div class="modal__backdrop" data-survey-close></div>
      <div class="modal__panel modal__panel--wide" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>${escapeHtml(survey.title)}</h2>
          <button type="button" class="icon-btn" data-survey-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="survey-form" class="modal__body" data-survey-id="${escapeHtml(survey.id)}" novalidate>
          ${survey.description ? `<p class="field-hint">${escapeHtml(survey.description)}</p>` : ''}
          ${survey.questions.map(renderQuestionField).join('') || '<p class="field-hint">No questions configured.</p>'}
          <p class="form-error" id="survey-form-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-survey-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="survey-submit">Submit</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderSurveysPage({
  isLoading = false,
  error = null,
  pending = [],
  completed = [],
  activeSurvey = null,
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `<div class="list-stack"><div class="list-card"><div class="skeleton-line"></div></div></div>`;
  } else {
    if (!pending.length && !completed.length) {
      body += `
        <div class="card">
          <div class="empty-state">
            <p class="empty-state__title">No surveys right now</p>
            <p class="empty-state__desc">Active surveys assigned to you will show up here.</p>
          </div>
        </div>
      `;
    } else {
      if (pending.length) {
        body += `
          <div class="list-stack">
            ${pending
              .map((s) => {
                const ends = formatDate(s.endsAt);
                return `
                  <article class="list-card list-card--row" data-survey-card="${escapeHtml(s.id)}">
                    <div>
                      <h3>${escapeHtml(s.title)}</h3>
                      <p class="list-card__meta">
                        ${escapeHtml(typeLabel(s.type))}
                        · ${escapeHtml(String(s.questions.length))} question${s.questions.length === 1 ? '' : 's'}
                        ${ends ? ` · Closes ${escapeHtml(ends)}` : ''}
                      </p>
                    </div>
                    <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-survey-take="${escapeHtml(s.id)}">
                      Take survey
                    </button>
                  </article>
                `;
              })
              .join('')}
          </div>
        `;
      }

      if (completed.length) {
        body += `
          <div class="card" style="margin-top:1rem">
            <h3 class="card-title">Completed</h3>
            <div class="list-stack">
              ${completed
                .map(
                  (s) => `
                <article class="list-card list-card--row">
                  <div>
                    <h3>${escapeHtml(s.title)}</h3>
                    <p class="list-card__meta">Completed · ${escapeHtml(formatDate(s.submittedAt) || 'Thank you')}</p>
                  </div>
                  <span class="badge badge--success">Done</span>
                </article>
              `,
                )
                .join('')}
            </div>
          </div>
        `;
      }
    }
  }

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title"><span class="page-title__icon">${icons.clipboardCheck}</span> Surveys</h1>
          <p class="page-subtitle">Share feedback on culture and experience.</p>
        </div>
      </div>
      ${body}
      ${renderSurveyModal(activeSurvey)}
    </div>
  `;
}

export function bindSurveysPage(
  root,
  { tenantId, userId, pending, onRefresh, onOpenSurvey },
) {
  if (!root) return () => {};
  const byId = new Map((pending ?? []).map((s) => [s.id, s]));
  const modal = root.querySelector('#survey-modal');
  const form = root.querySelector('#survey-form');
  const errorEl = root.querySelector('#survey-form-error');
  const submitBtn = root.querySelector('#survey-submit');

  function setError(message) {
    if (!errorEl) return;
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }

  const onClick = (event) => {
    const takeBtn = event.target.closest('[data-survey-take]');
    if (takeBtn) {
      const id = takeBtn.getAttribute('data-survey-take');
      const survey = byId.get(id);
      if (survey) onOpenSurvey?.(survey);
      return;
    }
    if (event.target.closest('[data-survey-close]')) {
      if (modal) modal.hidden = true;
      setError(null);
    }
  };
  root.addEventListener('click', onClick);

  if (modal && !modal.hidden === false && form?.getAttribute('data-survey-id')) {
    // keep modal open when re-rendered with activeSurvey
  }
  if (modal && form?.getAttribute('data-survey-id')) {
    modal.hidden = false;
  }

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    setError(null);
    const surveyId = form.getAttribute('data-survey-id');
    const answers = [];
    const seen = new Set();

    form.querySelectorAll('[data-qid]').forEach((el) => {
      const qid = el.getAttribute('data-qid');
      if (!qid || seen.has(qid)) return;

      if (el.type === 'radio') {
        const checked = form.querySelector(`input[name="${el.name}"]:checked`);
        if (!checked) return;
        seen.add(qid);
        const numeric = checked.getAttribute('data-numeric') === '1';
        const numericValAttr = checked.getAttribute('data-numeric-val');
        answers.push({
          questionId: qid,
          value: numeric ? null : checked.value,
          numericVal: numeric
            ? Number(checked.value)
            : numericValAttr
              ? Number(numericValAttr)
              : null,
        });
        return;
      }

      seen.add(qid);
      answers.push({
        questionId: qid,
        value: el.value || null,
        numericVal: null,
      });
    });

    if (submitBtn) submitBtn.disabled = true;
    try {
      await submitSurveyResponse({
        tenantId,
        userId,
        surveyId,
        answers,
      });
      if (modal) modal.hidden = true;
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Failed to submit survey.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };
  form?.addEventListener('submit', onSubmit);

  return () => {
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
  };
}

export function createSurveysLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let activeSurvey = null;

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderSurveysPage({ ...cache, activeSurvey });
      unbind = bindSurveysPage(pageRoot, {
        tenantId,
        userId,
        pending: cache.pending,
        onRefresh: () => {
          activeSurvey = null;
          return load(true);
        },
        onOpenSurvey: (survey) => {
          activeSurvey = survey;
          load(false);
        },
      });
      return;
    }

    pageRoot.innerHTML = renderSurveysPage({ isLoading: true });
    try {
      const data = await fetchSurveysPage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      if (activeSurvey) {
        activeSurvey =
          cache.pending.find((s) => s.id === activeSurvey.id) || null;
      }
      pageRoot.innerHTML = renderSurveysPage({ ...cache, activeSurvey });
      unbind = bindSurveysPage(pageRoot, {
        tenantId,
        userId,
        pending: cache.pending,
        onRefresh: () => {
          activeSurvey = null;
          return load(true);
        },
        onOpenSurvey: (survey) => {
          activeSurvey = survey;
          load(false);
        },
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load surveys. Re-run supabase/desktop-auth-grants.sql (surveys / survey_questions).'
          : err?.message || 'Failed to load surveys.';
      cache = { pending: [], completed: [], error: message };
      pageRoot.innerHTML = renderSurveysPage(cache);
      console.error('[surveys]', err);
    }
  }

  return {
    load: () => load(false),
    invalidate() {
      cache = null;
      activeSurvey = null;
    },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
      activeSurvey = null;
    },
  };
}
