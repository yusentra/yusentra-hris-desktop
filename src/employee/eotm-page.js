import { icons } from './icons.js';
import {
  createEotmNomination,
  fetchEotmPage,
  monthLabel,
} from '../lib/eotm.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderNominateDialog(peers) {
  return `
    <div class="modal" id="eotm-modal" hidden>
      <div class="modal__backdrop" data-eotm-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>Nominate a teammate</h2>
          <button type="button" class="icon-btn" data-eotm-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="eotm-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Nominee</span>
            <select name="nomineeId" required>
              <option value="">Select a teammate…</option>
              ${peers
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}${p.employeeNo ? ` (${escapeHtml(p.employeeNo)})` : ''}</option>`,
                )
                .join('')}
            </select>
          </label>
          <label class="field">
            <span class="field__label">Reason</span>
            <textarea name="reason" rows="4" maxlength="1000" required placeholder="Why do they deserve Employee of the Month?"></textarea>
          </label>
          <p class="field-hint">Nominations open from the 26th of each month. One nomination per person per month.</p>
          <p class="form-error" id="eotm-form-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-eotm-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="eotm-submit">Submit</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderEotmPage({
  isLoading = false,
  error = null,
  monthLabel: label = '',
  winner = null,
  hallOfFame = [],
  nominationOpen = false,
  myNomination = null,
  canNominate = false,
  peers = [],
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `<div class="card eotm-hero"><div class="skeleton-line skeleton-line--title"></div></div>`;
  } else {
    if (winner) {
      body += `
        <div class="card eotm-hero">
          <p class="eotm-hero__label">Current winner · ${escapeHtml(monthLabel(winner.month, winner.year))}</p>
          <h2>${escapeHtml(winner.employeeName)}</h2>
          <p>${escapeHtml(winner.announcement || 'Celebrating outstanding contribution this month.')}</p>
        </div>
      `;
    } else {
      body += `
        <div class="card eotm-hero">
          <p class="eotm-hero__label">${escapeHtml(label)}</p>
          <h2>Winner not announced yet</h2>
          <p>${
            nominationOpen
              ? 'Nominations are open — submit your pick before month end.'
              : 'Nominations open from the 26th. Check back for the announced winner.'
          }</p>
        </div>
      `;
    }

    if (myNomination) {
      body += `<div class="page-alert" role="status"><p>You already nominated someone this month. Thank you!</p></div>`;
    }

    body += `
      <div class="card">
        <h3 class="card-title">Hall of Fame</h3>
        ${
          hallOfFame.length
            ? `<ol class="leaderboard">
                ${hallOfFame
                  .map(
                    (w) => `
                  <li>
                    <span class="leaderboard__who">
                      <span>${escapeHtml(w.employeeName)}
                        <small>${escapeHtml(monthLabel(w.month, w.year))}</small>
                      </span>
                    </span>
                  </li>
                `,
                  )
                  .join('')}
              </ol>`
            : `<div class="empty-state"><p class="empty-state__desc">Past monthly winners will be listed here.</p></div>`
        }
      </div>
    `;
  }

  const showNominate =
    canNominate && nominationOpen && !myNomination && !isLoading;

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title"><span class="page-title__icon">${icons.crown}</span> Employee of the Month</h1>
          <p class="page-subtitle">Nominate teammates and view Hall of Fame.</p>
        </div>
        ${
          showNominate
            ? `<div class="page-header__actions">
                <button type="button" class="ui-btn ui-btn--primary" id="eotm-nominate">${icons.plus} Nominate</button>
              </div>`
            : ''
        }
      </div>
      ${body}
      ${canNominate ? renderNominateDialog(peers) : ''}
    </div>
  `;
}

export function bindEotmPage(root, { tenantId, userId, onRefresh }) {
  if (!root) return () => {};
  const modal = root.querySelector('#eotm-modal');
  const form = root.querySelector('#eotm-form');
  const errorEl = root.querySelector('#eotm-form-error');
  const submitBtn = root.querySelector('#eotm-submit');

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
    if (event.target.closest('#eotm-nominate')) {
      if (modal && form) {
        setError(null);
        form.reset();
        modal.hidden = false;
      }
      return;
    }
    if (event.target.closest('[data-eotm-close]')) {
      if (modal) modal.hidden = true;
      setError(null);
    }
  };
  root.addEventListener('click', onClick);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    setError(null);
    const fd = new FormData(form);
    if (submitBtn) submitBtn.disabled = true;
    try {
      await createEotmNomination({
        tenantId,
        userId,
        nomineeId: String(fd.get('nomineeId') || ''),
        reason: String(fd.get('reason') || ''),
      });
      if (modal) modal.hidden = true;
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Failed to submit nomination.');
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

export function createEotmLoader({ getPageRoot, isActiveRoute, tenantId, userId }) {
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
      pageRoot.innerHTML = renderEotmPage(cache);
      unbind = bindEotmPage(pageRoot, { tenantId, userId, onRefresh: () => load(true) });
      return;
    }

    pageRoot.innerHTML = renderEotmPage({ isLoading: true });
    try {
      const data = await fetchEotmPage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        ...data,
        canNominate: Boolean(data.myEmployeeId),
        error: null,
      };
      pageRoot.innerHTML = renderEotmPage(cache);
      unbind = bindEotmPage(pageRoot, { tenantId, userId, onRefresh: () => load(true) });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load EOTM. Re-run supabase/desktop-auth-grants.sql (eotm_winners / eotm_nominations).'
          : err?.message || 'Failed to load Employee of the Month.';
      cache = { winner: null, hallOfFame: [], peers: [], canNominate: false, error: message };
      pageRoot.innerHTML = renderEotmPage(cache);
      console.error('[eotm]', err);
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
