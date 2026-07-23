import { icons } from './icons.js';
import {
  RECOGNITION_CATEGORIES,
  categoryLabel,
  createRecognition,
  fetchRecognitionPeers,
  fetchRecognitions,
} from '../lib/recognition.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${escapeHtml(label)}</span>`;
}

function humanizeFilter(filter) {
  if (filter === 'received') return 'Received';
  if (filter === 'given') return 'Given';
  return 'All';
}

function filterChips(active) {
  return `
    <div class="filter-chips" role="tablist">
      ${['all', 'received', 'given']
        .map(
          (f) => `
        <button type="button" class="chip${f === active ? ' chip--active' : ''}" data-recog-filter="${f}">
          ${humanizeFilter(f)}
        </button>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderRecognitionCard(r) {
  return `
    <article class="recog-card">
      <div class="recog-card__head">
        <div class="avatar">${escapeHtml(initials(r.giverName))}</div>
        <div class="recog-card__meta">
          <p class="recog-card__line">
            <strong>${escapeHtml(r.giverName)}</strong>
            recognized
            <strong>${escapeHtml(r.receiverName)}</strong>
          </p>
          <p class="recog-card__sub">
            ${escapeHtml(formatDate(r.createdAt))}
            · +${escapeHtml(String(r.pointsReceiver))} pts to receiver
          </p>
        </div>
        <div class="recog-card__badges">
          ${badge(categoryLabel(r.category), 'secondary')}
          ${r.isManagerSpotlight ? badge('Manager spotlight', 'primary') : ''}
        </div>
      </div>
      <p class="recog-card__message">${escapeHtml(r.message)}</p>
    </article>
  `;
}

function renderGiveDialog(peers) {
  return `
    <div class="modal" id="recog-modal" hidden>
      <div class="modal__backdrop" data-recog-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>Give recognition</h2>
          <button type="button" class="icon-btn" data-recog-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="recog-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Teammate</span>
            <select name="receiverId" required>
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
            <span class="field__label">Category</span>
            <select name="category" required>
              ${RECOGNITION_CATEGORIES.map(
                (c) =>
                  `<option value="${escapeHtml(c.value)}">${escapeHtml(c.label)}</option>`,
              ).join('')}
            </select>
          </label>
          <label class="field">
            <span class="field__label">Message</span>
            <textarea name="message" rows="4" maxlength="1000" required placeholder="Share what they did and why it mattered…"></textarea>
          </label>
          <p class="field-hint">Up to 3 recognitions per day. You can’t recognize the same person twice in one day.</p>
          <p class="form-error" id="recog-form-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-recog-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="recog-submit">Send</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderRecognitionPage({
  isLoading = false,
  error = null,
  recognitions = [],
  filter = 'all',
  canGive = false,
  peers = [],
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  body += `<div class="toolbar-row">${filterChips(filter)}</div>`;

  if (isLoading) {
    body += `
      <div class="list-stack">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <div class="recog-card" aria-hidden="true">
            <div class="skeleton-line skeleton-line--title"></div>
            <div class="skeleton-line" style="margin-top:0.75rem"></div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (!recognitions.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No recognitions yet</p>
          <p class="empty-state__desc">
            ${
              filter === 'given'
                ? 'Celebrate a teammate to get started.'
                : filter === 'received'
                  ? 'When teammates recognize you, they will show up here.'
                  : 'Be the first to celebrate a teammate.'
            }
          </p>
          ${
            canGive
              ? `<button type="button" class="ui-btn ui-btn--primary" id="recog-give-empty">${icons.plus} Give recognition</button>`
              : ''
          }
        </div>
      </div>
    `;
  } else {
    body += `<div class="list-stack">${recognitions.map(renderRecognitionCard).join('')}</div>`;
  }

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.star}</span>
            Recognition
          </h1>
          <p class="page-subtitle">Give and receive peer recognition.</p>
        </div>
        ${
          canGive
            ? `<div class="page-header__actions">
                <button type="button" class="ui-btn ui-btn--primary" id="recog-give">
                  ${icons.plus}
                  Give recognition
                </button>
              </div>`
            : ''
        }
      </div>
      ${body}
      ${canGive ? renderGiveDialog(peers) : ''}
    </div>
  `;
}

export function bindRecognitionPage(
  root,
  { tenantId, userId, tenantRole, onRefresh, onFilter },
) {
  if (!root) return () => {};
  const modal = root.querySelector('#recog-modal');
  const form = root.querySelector('#recog-form');
  const errorEl = root.querySelector('#recog-form-error');
  const submitBtn = root.querySelector('#recog-submit');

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

  function openModal() {
    if (!modal || !form) return;
    setError(null);
    form.reset();
    modal.hidden = false;
  }

  function closeModal() {
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onClick = (event) => {
    const filterBtn = event.target.closest('[data-recog-filter]');
    if (filterBtn) {
      onFilter?.(filterBtn.getAttribute('data-recog-filter') || 'all');
      return;
    }
    if (event.target.closest('#recog-give, #recog-give-empty')) {
      openModal();
      return;
    }
    if (event.target.closest('[data-recog-close]')) {
      closeModal();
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
      await createRecognition({
        tenantId,
        userId,
        tenantRole,
        receiverId: String(fd.get('receiverId') || ''),
        category: String(fd.get('category') || ''),
        message: String(fd.get('message') || ''),
      });
      closeModal();
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Failed to send recognition.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };
  form?.addEventListener('submit', onSubmit);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeModal();
  };
  window.addEventListener('keydown', onKeyDown);

  return () => {
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
    window.removeEventListener('keydown', onKeyDown);
  };
}

export function createRecognitionLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let filter = 'all';
  let myEmployeeId = null;
  let peers = [];

  async function load(force = false, nextFilter = null) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    if (nextFilter != null) filter = nextFilter;

    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache && nextFilter == null) {
      pageRoot.innerHTML = renderRecognitionPage({
        ...cache,
        filter,
        canGive: Boolean(myEmployeeId),
        peers,
      });
      unbind = bindRecognitionPage(pageRoot, {
        tenantId,
        userId,
        tenantRole,
        onRefresh: () => load(true),
        onFilter: (f) => load(true, f),
      });
      return;
    }

    pageRoot.innerHTML = renderRecognitionPage({
      isLoading: true,
      filter,
      canGive: Boolean(myEmployeeId),
      peers,
    });

    try {
      if (!myEmployeeId || force) {
        const peerData = await fetchRecognitionPeers(tenantId, userId);
        myEmployeeId = peerData.myEmployeeId;
        peers = peerData.peers;
      }

      const opts = {};
      if (filter === 'received' && myEmployeeId) opts.receiverId = myEmployeeId;
      if (filter === 'given' && myEmployeeId) opts.giverId = myEmployeeId;

      const recognitions = await fetchRecognitions(tenantId, opts);
      if (req !== requestId || !isActiveRoute()) return;

      cache = { recognitions, error: null };
      pageRoot.innerHTML = renderRecognitionPage({
        ...cache,
        filter,
        canGive: Boolean(myEmployeeId),
        peers,
      });
      unbind = bindRecognitionPage(pageRoot, {
        tenantId,
        userId,
        tenantRole,
        onRefresh: () => load(true),
        onFilter: (f) => load(true, f),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load recognitions. Re-run supabase/desktop-auth-grants.sql (recognitions).'
          : err?.message || 'Failed to load recognitions.';
      cache = { recognitions: [], error: message };
      pageRoot.innerHTML = renderRecognitionPage({
        ...cache,
        filter,
        canGive: Boolean(myEmployeeId),
        peers,
      });
      console.error('[recognition]', err);
    }
  }

  return {
    load: () => load(false),
    invalidate() {
      cache = null;
    },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
    },
  };
}
