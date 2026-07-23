import { icons } from '../employee/icons.js';
import {
  canReviewHrRequests,
  fetchDocumentRequests,
  fetchProfileUpdateRequests,
  humanizeProfileField,
  processDocumentRequest,
  reviewProfileUpdateRequest,
} from '../lib/hr-requests.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${escapeHtml(label)}</span>`;
}

function statusBadge(status) {
  const variant =
    status === 'APPROVED' || status === 'READY'
      ? 'success'
      : status === 'REJECTED'
        ? 'danger'
        : status === 'PENDING' || status === 'PROCESSING'
          ? 'secondary'
          : 'default';
  return badge(String(status || '—').replaceAll('_', ' '), variant);
}

function humanize(value) {
  return String(value ?? '—')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function pageShell({ title, subtitle, icon, actions = '', body }) {
  return `
    <div class="page-stack page-stack--wide">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icon}</span>
            ${escapeHtml(title)}
          </h1>
          ${subtitle ? `<p class="page-subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${actions ? `<div class="page-header__actions">${actions}</div>` : ''}
      </div>
      ${body}
    </div>
  `;
}

function errorBanner(error) {
  if (!error) return '';
  return `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
}

function emptyCard(title, desc) {
  return `
    <div class="card">
      <div class="empty-state">
        <p class="empty-state__title">${escapeHtml(title)}</p>
        <p class="empty-state__desc">${escapeHtml(desc)}</p>
      </div>
    </div>
  `;
}

function skeletonTable(cols = 5) {
  return `
    <div class="card">
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>${Array.from({ length: cols }).map(() => '<th><div class="skeleton-line skeleton-line--sm"></div></th>').join('')}</tr></thead>
          <tbody>
            ${Array.from({ length: 4 })
              .map(
                () =>
                  `<tr>${Array.from({ length: cols })
                    .map(() => '<td><div class="skeleton-line"></div></td>')
                    .join('')}</tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function filterChips(options, active) {
  return `
    <div class="filter-chips" role="tablist">
      ${options
        .map(
          (opt) => `
        <button type="button" class="chip${opt.value === active ? ' chip--active' : ''}" data-filter-status="${escapeHtml(opt.value)}">
          ${escapeHtml(opt.label)}
        </button>
      `,
        )
        .join('')}
    </div>
  `;
}

function reviewDialog(kind, { title = 'Review request', reasonLabel = 'Note (optional)' } = {}) {
  return `
    <div class="modal" id="${kind}-review-modal" hidden>
      <div class="modal__backdrop" data-${kind}-cancel></div>
      <div class="modal__panel modal__panel--sm" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2 id="${kind}-review-title">${escapeHtml(title)}</h2>
          <button type="button" class="icon-btn" data-${kind}-cancel aria-label="Close">${icons.x}</button>
        </div>
        <div class="modal__body">
          <p class="modal__copy" id="${kind}-review-copy"></p>
          <label class="field" id="${kind}-reason-field">
            <span class="field__label">${escapeHtml(reasonLabel)}</span>
            <input name="reason" id="${kind}-reason-input" placeholder="Optional note" />
          </label>
          <p class="form-error" id="${kind}-review-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-${kind}-cancel>Cancel</button>
            <button type="button" class="ui-btn ui-btn--primary" id="${kind}-review-confirm">Confirm</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function formatChangeValue(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function changesTable(changes) {
  const entries = Object.entries(changes || {});
  if (!entries.length) return '<p class="cell-sub">No field changes</p>';
  return `
    <div class="table-wrap table-wrap--nested">
      <table class="data-table data-table--compact">
        <thead><tr><th>Field</th><th>Current</th><th>Requested</th></tr></thead>
        <tbody>
          ${entries
            .map(([field, change]) => {
              const from =
                change && typeof change === 'object' && 'from' in change
                  ? change.from
                  : null;
              const to =
                change && typeof change === 'object' && 'to' in change
                  ? change.to
                  : change;
              return `
                <tr>
                  <td>${escapeHtml(humanizeProfileField(field))}</td>
                  <td>${escapeHtml(formatChangeValue(from))}</td>
                  <td><strong>${escapeHtml(formatChangeValue(to))}</strong></td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

/* ─── Profile Requests ──────────────────────────────────────────────────── */

export function renderProfileRequestsPage({
  isLoading = false,
  error = null,
  requests = [],
  status = 'PENDING',
  selectedId = null,
  canReview = false,
} = {}) {
  const selected = requests.find((r) => r.id === selectedId) || null;
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: 'PENDING', label: 'Pending' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: '', label: 'All' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonTable(5);
  else if (!requests.length) {
    body += emptyCard('No profile requests', 'Nothing matches this filter.');
  } else {
    body += `
      <div class="employees-layout${selected ? ' has-detail' : ''}">
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Employee</th><th>Fields</th><th>Submitted</th><th>Status</th><th></th>
                </tr>
              </thead>
              <tbody>
                ${requests
                  .map(
                    (r) => `
                  <tr class="${selectedId === r.id ? 'is-selected' : ''}">
                    <td>
                      <strong>${escapeHtml(r.employeeName)}</strong>
                      <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                    </td>
                    <td>${escapeHtml(String(r.fieldCount))} field${r.fieldCount === 1 ? '' : 's'}</td>
                    <td>${escapeHtml(formatDate(r.createdAt))}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td>
                      <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-profile-open="${escapeHtml(r.id)}">
                        ${selectedId === r.id ? 'Hide' : 'Review'}
                      </button>
                    </td>
                  </tr>
                `,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
        ${
          selected
            ? `
          <aside class="employee-detail" data-profile-detail>
            <div class="employee-detail__head">
              <div>
                <h2>${escapeHtml(selected.employeeName)}</h2>
                <p>${escapeHtml(selected.employeeNo)} · ${escapeHtml(formatDate(selected.createdAt))}</p>
                ${statusBadge(selected.status)}
              </div>
              <button type="button" class="icon-btn" data-profile-close aria-label="Close">${icons.x}</button>
            </div>
            ${
              selected.reason
                ? `<p class="detail-note"><strong>Reason:</strong> ${escapeHtml(selected.reason)}</p>`
                : ''
            }
            ${changesTable(selected.changes)}
            ${
              selected.reviewNote
                ? `<p class="detail-note"><strong>Review note:</strong> ${escapeHtml(selected.reviewNote)}</p>`
                : ''
            }
            ${
              selected.status === 'PENDING' && canReview
                ? `
              <div class="row-actions" style="margin-top:1rem">
                <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-approve="${escapeHtml(selected.id)}">Approve</button>
                <button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-reject="${escapeHtml(selected.id)}">Reject</button>
              </div>
            `
                : ''
            }
          </aside>
        `
            : ''
        }
      </div>
    `;
  }
  body += reviewDialog('profile', {
    title: 'Review profile request',
    reasonLabel: 'Review note (optional)',
  });

  return pageShell({
    title: 'Profile Requests',
    subtitle: 'Approve or reject employee profile update requests.',
    icon: icons.users,
    body,
  });
}

export function bindProfileRequestsPage(root, {
  onFilter,
  onSelect,
  onClose,
  onApprove,
  onReject,
  onRefresh,
}) {
  if (!root) return () => {};

  const modal = root.querySelector('#profile-review-modal');
  const titleEl = root.querySelector('#profile-review-title');
  const copyEl = root.querySelector('#profile-review-copy');
  const reasonInput = root.querySelector('#profile-reason-input');
  const errorEl = root.querySelector('#profile-review-error');
  const confirmBtn = root.querySelector('#profile-review-confirm');
  let pending = null;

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

  function openReview({ id, action }) {
    pending = { id, action };
    setError(null);
    if (titleEl) {
      titleEl.textContent =
        action === 'approve' ? 'Approve profile changes?' : 'Reject profile changes?';
    }
    if (copyEl) {
      copyEl.textContent =
        action === 'approve'
          ? 'Approved fields will be written to the employee record.'
          : 'The employee will keep their current profile values.';
    }
    if (reasonInput) reasonInput.value = '';
    if (modal) modal.hidden = false;
  }

  function closeReview() {
    pending = null;
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onClick = (event) => {
    const filterBtn = event.target.closest('[data-filter-status]');
    if (filterBtn) {
      onFilter?.(filterBtn.getAttribute('data-filter-status') ?? '');
      return;
    }
    if (event.target.closest('[data-profile-close]')) {
      onClose?.();
      return;
    }
    const openBtn = event.target.closest('[data-profile-open]');
    if (openBtn) {
      onSelect?.(openBtn.getAttribute('data-profile-open'));
      return;
    }
    if (event.target.closest('[data-profile-cancel]')) {
      closeReview();
      return;
    }
    const approveBtn = event.target.closest('[data-approve]');
    if (approveBtn) {
      openReview({ id: approveBtn.getAttribute('data-approve'), action: 'approve' });
      return;
    }
    const rejectBtn = event.target.closest('[data-reject]');
    if (rejectBtn) {
      openReview({ id: rejectBtn.getAttribute('data-reject'), action: 'reject' });
    }
  };
  root.addEventListener('click', onClick);

  const onConfirm = async () => {
    if (!pending) return;
    setError(null);
    if (confirmBtn) confirmBtn.disabled = true;
    try {
      if (pending.action === 'approve') {
        await onApprove?.(pending.id, reasonInput?.value ?? '');
      } else {
        await onReject?.(pending.id, reasonInput?.value ?? '');
      }
      closeReview();
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Review failed.');
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
    }
  };
  confirmBtn?.addEventListener('click', onConfirm);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeReview();
  };
  window.addEventListener('keydown', onKeyDown);

  return () => {
    root.removeEventListener('click', onClick);
    confirmBtn?.removeEventListener('click', onConfirm);
    window.removeEventListener('keydown', onKeyDown);
  };
}

export function createProfileRequestsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let status = 'PENDING';
  let selectedId = null;
  const canReview = canReviewHrRequests(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderProfileRequestsPage({
      ...cache,
      status,
      selectedId,
      canReview,
    });
    unbind?.();
    unbind = bindProfileRequestsPage(pageRoot, {
      onFilter: (s) => {
        status = s;
        selectedId = null;
        cache = null;
        void load(true);
      },
      onSelect: (id) => {
        selectedId = id === selectedId ? null : id;
        paint();
      },
      onClose: () => {
        selectedId = null;
        paint();
      },
      onApprove: (id, reviewNote) =>
        reviewProfileUpdateRequest({
          id,
          tenantId,
          userId,
          action: 'approve',
          reviewNote,
        }),
      onReject: (id, reviewNote) =>
        reviewProfileUpdateRequest({
          id,
          tenantId,
          userId,
          action: 'reject',
          reviewNote,
        }),
      onRefresh: async () => {
        selectedId = null;
        cache = null;
        await load(true);
      },
    });
  }

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      paint();
      return;
    }

    pageRoot.innerHTML = renderProfileRequestsPage({
      isLoading: true,
      status,
      canReview,
    });

    try {
      const requests = await fetchProfileUpdateRequests(tenantId, {
        status: status || undefined,
      });
      if (req !== requestId || !isActiveRoute()) return;
      cache = { requests, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load profile requests. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load profile requests.';
      cache = { requests: [], error: message };
      paint();
      console.error('[profile-requests]', err);
    }
  }

  return {
    load: (opts) => load(Boolean(opts?.force)),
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

/* ─── Document Requests ─────────────────────────────────────────────────── */

export function renderDocumentRequestsPage({
  isLoading = false,
  error = null,
  requests = [],
  status = 'PENDING',
  canReview = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: 'PENDING', label: 'Pending' },
          { value: 'PROCESSING', label: 'Processing' },
          { value: 'READY', label: 'Ready' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: '', label: 'All' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonTable(6);
  else if (!requests.length) {
    body += emptyCard('No document requests', 'Nothing matches this filter.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th><th>Type</th><th>Purpose</th>
                <th>Requested</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${requests
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}${r.departmentName ? ` · ${escapeHtml(r.departmentName)}` : ''}</div>
                  </td>
                  <td>
                    ${escapeHtml(humanize(r.type))}
                    ${r.requestedYear != null ? `<div class="cell-sub">Year ${escapeHtml(String(r.requestedYear))}</div>` : ''}
                  </td>
                  <td>${escapeHtml(r.purpose || '—')}</td>
                  <td>${escapeHtml(formatDate(r.createdAt))}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>
                    ${
                      canReview && (r.status === 'PENDING' || r.status === 'PROCESSING')
                        ? `
                      <div class="row-actions">
                        ${
                          r.status === 'PENDING'
                            ? `<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-doc-process="${escapeHtml(r.id)}" data-next="PROCESSING">Process</button>`
                            : ''
                        }
                        <button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-doc-process="${escapeHtml(r.id)}" data-next="READY">Mark ready</button>
                        <button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-doc-process="${escapeHtml(r.id)}" data-next="REJECTED">Reject</button>
                      </div>
                    `
                        : r.notes
                          ? `<span class="cell-sub">${escapeHtml(r.notes)}</span>`
                          : '—'
                    }
                  </td>
                </tr>
              `,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }
  body += reviewDialog('doc', {
    title: 'Update document request',
    reasonLabel: 'HR notes (optional)',
  });

  return pageShell({
    title: 'Document Requests',
    subtitle: 'Process employee certificate requests (COE, payroll cert, BIR 2316).',
    icon: icons.fileCheck,
    body,
  });
}

export function bindDocumentRequestsPage(root, { onFilter, onProcess, onRefresh }) {
  if (!root) return () => {};

  const modal = root.querySelector('#doc-review-modal');
  const titleEl = root.querySelector('#doc-review-title');
  const copyEl = root.querySelector('#doc-review-copy');
  const reasonInput = root.querySelector('#doc-reason-input');
  const errorEl = root.querySelector('#doc-review-error');
  const confirmBtn = root.querySelector('#doc-review-confirm');
  let pending = null;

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

  function openProcess({ id, next }) {
    pending = { id, next };
    setError(null);
    const labels = {
      PROCESSING: 'Mark as processing?',
      READY: 'Mark document as ready?',
      REJECTED: 'Reject this request?',
    };
    if (titleEl) titleEl.textContent = labels[next] || 'Update request?';
    if (copyEl) {
      copyEl.textContent =
        next === 'READY'
          ? 'The employee will see this request as fulfilled.'
          : next === 'REJECTED'
            ? 'The employee will be notified that the request was rejected.'
            : 'Status will move to Processing while you prepare the document.';
    }
    if (reasonInput) reasonInput.value = '';
    if (modal) modal.hidden = false;
  }

  function closeProcess() {
    pending = null;
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onClick = (event) => {
    const filterBtn = event.target.closest('[data-filter-status]');
    if (filterBtn) {
      onFilter?.(filterBtn.getAttribute('data-filter-status') ?? '');
      return;
    }
    if (event.target.closest('[data-doc-cancel]')) {
      closeProcess();
      return;
    }
    const processBtn = event.target.closest('[data-doc-process]');
    if (processBtn) {
      openProcess({
        id: processBtn.getAttribute('data-doc-process'),
        next: processBtn.getAttribute('data-next'),
      });
    }
  };
  root.addEventListener('click', onClick);

  const onConfirm = async () => {
    if (!pending) return;
    setError(null);
    if (confirmBtn) confirmBtn.disabled = true;
    try {
      await onProcess?.(pending.id, pending.next, reasonInput?.value ?? '');
      closeProcess();
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Update failed.');
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
    }
  };
  confirmBtn?.addEventListener('click', onConfirm);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) closeProcess();
  };
  window.addEventListener('keydown', onKeyDown);

  return () => {
    root.removeEventListener('click', onClick);
    confirmBtn?.removeEventListener('click', onConfirm);
    window.removeEventListener('keydown', onKeyDown);
  };
}

export function createDocumentRequestsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let status = 'PENDING';
  const canReview = canReviewHrRequests(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderDocumentRequestsPage({
      ...cache,
      status,
      canReview,
    });
    unbind?.();
    unbind = bindDocumentRequestsPage(pageRoot, {
      onFilter: (s) => {
        status = s;
        cache = null;
        void load(true);
      },
      onProcess: (id, next, notes) =>
        processDocumentRequest({
          id,
          tenantId,
          userId,
          status: next,
          notes,
        }),
      onRefresh: async () => {
        cache = null;
        await load(true);
      },
    });
  }

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      paint();
      return;
    }

    pageRoot.innerHTML = renderDocumentRequestsPage({
      isLoading: true,
      status,
      canReview,
    });

    try {
      const requests = await fetchDocumentRequests(tenantId, {
        status: status || undefined,
      });
      if (req !== requestId || !isActiveRoute()) return;
      cache = { requests, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load document requests. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load document requests.';
      cache = { requests: [], error: message };
      paint();
      console.error('[document-requests]', err);
    }
  }

  return {
    load: (opts) => load(Boolean(opts?.force)),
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
