import { icons } from '../employee/icons.js';
import { getSavedTenantSlug } from '../lib/tenant.js';
import {
  canApproveRequisitions,
  canManageRecruitment,
  createCandidate,
  createJobPosting,
  createReferral,
  createRequisition,
  fetchCandidates,
  fetchDepartmentsLookup,
  fetchJobPostings,
  fetchPositionsLookup,
  fetchReferrals,
  fetchRequisitions,
  transitionJobPosting,
  transitionRequisition,
  updateCandidateStage,
} from '../lib/hr-recruitment.js';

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

function formatMoney(value) {
  if (value == null) return null;
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 0,
  }).format(Number(value));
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

function skeletonBlocks() {
  return `<div class="card"><div class="skeleton-line" style="width:40%;margin-bottom:1rem"></div><div class="skeleton-line" style="margin-bottom:0.5rem"></div><div class="skeleton-line" style="width:70%"></div></div>`;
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

function statusBadge(status) {
  const ok = ['APPROVED', 'ACTIVE', 'HIRED', 'PAID', 'ELIGIBLE'];
  const bad = ['REJECTED', 'CANCELLED', 'CLOSED', 'WITHDRAWN', 'CANCELLED_REFERRAL'];
  const variant = ok.includes(status)
    ? 'success'
    : bad.includes(status)
      ? 'danger'
      : 'secondary';
  return badge(humanize(status), variant);
}

function makeLoader({ getPageRoot, isActiveRoute, fetchAll, paint }) {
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
      unbind = paint(pageRoot, cache) || null;
      return;
    }
    pageRoot.innerHTML = paint(pageRoot, { isLoading: true }) || pageRoot.innerHTML;
    try {
      cache = { ...(await fetchAll()), error: null };
      if (req !== requestId || !isActiveRoute()) return;
      unbind = paint(pageRoot, cache) || null;
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        error:
          err?.code === '42501' || err?.message?.includes('permission')
            ? 'Unable to load recruitment data. Re-run supabase/desktop-auth-grants.sql.'
            : err?.message || 'Failed to load.',
      };
      unbind = paint(pageRoot, cache) || null;
      console.error('[recruitment]', err);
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
    _setCache(next) {
      cache = next;
    },
    _getCache() {
      return cache;
    },
    _reload: () => load(true),
  };
}

/* ─── Requisitions ──────────────────────────────────────────────────────── */

export function renderRequisitionsPage({
  isLoading = false,
  error = null,
  requisitions = [],
  status = '',
  departments = [],
  positions = [],
  canManage = false,
  canApprove = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: '', label: 'All' },
          { value: 'DRAFT', label: 'Draft' },
          { value: 'PENDING_APPROVAL', label: 'Pending' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!requisitions.length) {
    body += emptyCard('No requisitions', 'Create a draft requisition to start hiring.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Title</th><th>Dept / Position</th><th>Headcount</th>
                <th>Requester</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${requisitions
                .map((r) => {
                  const actions = [];
                  if (canManage && r.status === 'DRAFT') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-req-action="submit" data-id="${escapeHtml(r.id)}">Submit</button>`);
                    actions.push(`<button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-req-action="cancel" data-id="${escapeHtml(r.id)}">Cancel</button>`);
                  }
                  if (canApprove && r.status === 'PENDING_APPROVAL') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-req-action="approve" data-id="${escapeHtml(r.id)}">Approve</button>`);
                    actions.push(`<button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-req-action="reject" data-id="${escapeHtml(r.id)}">Reject</button>`);
                  }
                  if (canManage && r.status === 'REJECTED') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-req-action="revert" data-id="${escapeHtml(r.id)}">Revert</button>`);
                  }
                  return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(r.title)}</strong>
                      <div class="cell-sub">${escapeHtml(humanize(r.employmentCategory))} · ${escapeHtml(String(r.postingCount))} posting(s)</div>
                    </td>
                    <td>
                      ${escapeHtml(r.departmentName || '—')}
                      <div class="cell-sub">${escapeHtml(r.positionTitle || '—')}</div>
                    </td>
                    <td>${escapeHtml(String(r.headcount))}</td>
                    <td>${escapeHtml(r.requesterName)}</td>
                    <td>${statusBadge(r.status)}</td>
                    <td>${actions.length ? `<div class="row-actions">${actions.join('')}</div>` : '—'}</td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (canManage) {
    body += `
      <div class="modal" id="req-create-modal" hidden>
        <div class="modal__backdrop" data-req-close></div>
        <div class="modal__panel" role="dialog" aria-modal="true">
          <div class="modal__header">
            <h2>New requisition</h2>
            <button type="button" class="icon-btn" data-req-close aria-label="Close">${icons.x}</button>
          </div>
          <form id="req-create-form" class="modal__body" novalidate>
            <label class="field"><span class="field__label">Title</span><input name="title" required maxlength="160" /></label>
            <div class="form-grid form-grid--2">
              <label class="field">
                <span class="field__label">Department</span>
                <select name="departmentId">
                  <option value="">None</option>
                  ${departments.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('')}
                </select>
              </label>
              <label class="field">
                <span class="field__label">Position</span>
                <select name="positionId">
                  <option value="">None</option>
                  ${positions.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)}</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">Headcount</span><input name="headcount" type="number" min="1" value="1" required /></label>
              <label class="field">
                <span class="field__label">Category</span>
                <select name="employmentCategory">
                  ${['FULL_TIME', 'PART_TIME', 'CONTRACTUAL', 'INTERNSHIP']
                    .map((c) => `<option value="${c}">${escapeHtml(humanize(c))}</option>`)
                    .join('')}
                </select>
              </label>
            </div>
            <label class="field"><span class="field__label">Justification</span><textarea name="justification" rows="3"></textarea></label>
            <p class="form-error" id="req-create-error" hidden></p>
            <div class="modal__footer">
              <button type="button" class="ui-btn ui-btn--outline" data-req-close>Cancel</button>
              <button type="submit" class="ui-btn ui-btn--primary">Create draft</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Requisitions',
    subtitle: 'Headcount requests awaiting approval before posting.',
    icon: icons.clipboardList,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-req-create-open>${icons.plus} New requisition</button>`
      : '',
    body,
  });
}

export function createRequisitionsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let status = '';
  const canManage = canManageRecruitment(tenantRole);
  const canApprove = canApproveRequisitions(tenantRole);
  const api = {};

  const loader = makeLoader({
    getPageRoot,
    isActiveRoute,
    fetchAll: async () => {
      const [requisitions, departments, positions] = await Promise.all([
        fetchRequisitions(tenantId, { status: status || undefined }),
        fetchDepartmentsLookup(tenantId),
        fetchPositionsLookup(tenantId),
      ]);
      return { requisitions, departments, positions, status, canManage, canApprove };
    },
    paint(pageRoot, state) {
      pageRoot.innerHTML = renderRequisitionsPage({
        ...state,
        status,
        canManage,
        canApprove,
      });
      if (state?.isLoading) return () => {};

      const modal = pageRoot.querySelector('#req-create-modal');
      const form = pageRoot.querySelector('#req-create-form');
      const errorEl = pageRoot.querySelector('#req-create-error');

      const onClick = async (event) => {
        const filter = event.target.closest('[data-filter-status]');
        if (filter) {
          status = filter.getAttribute('data-filter-status') || '';
          await loader._reload();
          return;
        }
        if (event.target.closest('[data-req-create-open]')) {
          form?.reset();
          if (errorEl) errorEl.hidden = true;
          if (modal) modal.hidden = false;
          return;
        }
        if (event.target.closest('[data-req-close]')) {
          if (modal) modal.hidden = true;
          return;
        }
        const actionBtn = event.target.closest('[data-req-action]');
        if (actionBtn) {
          const action = actionBtn.getAttribute('data-req-action');
          const id = actionBtn.getAttribute('data-id');
          let rejectionReason;
          if (action === 'reject') {
            rejectionReason = window.prompt('Rejection reason (optional):') ?? '';
          } else if (!window.confirm(`${humanize(action)} this requisition?`)) {
            return;
          }
          actionBtn.disabled = true;
          try {
            await transitionRequisition({ id, tenantId, userId, action, rejectionReason });
            await loader._reload();
          } catch (err) {
            window.alert(err?.message || 'Action failed.');
            actionBtn.disabled = false;
          }
        }
      };
      pageRoot.addEventListener('click', onClick);

      const onSubmit = async (event) => {
        event.preventDefault();
        if (!form) return;
        const btn = form.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        if (errorEl) errorEl.hidden = true;
        try {
          const fd = new FormData(form);
          await createRequisition({
            tenantId,
            userId,
            title: String(fd.get('title') || ''),
            departmentId: String(fd.get('departmentId') || '') || null,
            positionId: String(fd.get('positionId') || '') || null,
            headcount: fd.get('headcount'),
            employmentCategory: String(fd.get('employmentCategory') || 'FULL_TIME'),
            justification: String(fd.get('justification') || '') || null,
          });
          if (modal) modal.hidden = true;
          await loader._reload();
        } catch (err) {
          if (errorEl) {
            errorEl.textContent = err?.message || 'Create failed.';
            errorEl.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      form?.addEventListener('submit', onSubmit);
      return () => {
        pageRoot.removeEventListener('click', onClick);
        form?.removeEventListener('submit', onSubmit);
      };
    },
  });
  Object.assign(api, loader);
  return loader;
}

/* ─── Job postings ──────────────────────────────────────────────────────── */

export function renderPostingsPage({
  isLoading = false,
  error = null,
  postings = [],
  status = '',
  approvedRequisitions = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: '', label: 'All' },
          { value: 'DRAFT', label: 'Draft' },
          { value: 'ACTIVE', label: 'Active' },
          { value: 'PAUSED', label: 'Paused' },
          { value: 'CLOSED', label: 'Closed' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!postings.length) {
    body += emptyCard('No job postings', 'Create a posting from an approved requisition.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Title</th><th>Location</th><th>Candidates</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${postings
                .map((p) => {
                  const actions = [];
                  if (canManage && p.status === 'DRAFT') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-post-status="ACTIVE" data-id="${escapeHtml(p.id)}">Publish</button>`);
                  }
                  if (canManage && p.status === 'ACTIVE') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-post-status="PAUSED" data-id="${escapeHtml(p.id)}">Pause</button>`);
                    actions.push(`<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-post-status="CLOSED" data-id="${escapeHtml(p.id)}">Close</button>`);
                  }
                  if (canManage && p.status === 'PAUSED') {
                    actions.push(`<button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-post-status="ACTIVE" data-id="${escapeHtml(p.id)}">Resume</button>`);
                  }
                  return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(p.title)}</strong>
                      <div class="cell-sub">${escapeHtml(p.departmentName || '—')} · ${escapeHtml(humanize(p.employmentCategory))}${p.isInternal ? ' · Internal' : ''}</div>
                    </td>
                    <td>${escapeHtml(p.isRemote ? 'Remote' : p.location || '—')}</td>
                    <td>${escapeHtml(String(p.candidateCount))}</td>
                    <td>${statusBadge(p.status)}</td>
                    <td>${actions.length ? `<div class="row-actions">${actions.join('')}</div>` : '—'}</td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (canManage) {
    body += `
      <div class="modal" id="post-create-modal" hidden>
        <div class="modal__backdrop" data-post-close></div>
        <div class="modal__panel" role="dialog" aria-modal="true">
          <div class="modal__header"><h2>New job posting</h2><button type="button" class="icon-btn" data-post-close aria-label="Close">${icons.x}</button></div>
          <form id="post-create-form" class="modal__body" novalidate>
            <label class="field">
              <span class="field__label">Approved requisition</span>
              <select name="requisitionId" required>
                <option value="">Select…</option>
                ${approvedRequisitions
                  .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.title)}</option>`)
                  .join('')}
              </select>
            </label>
            <label class="field"><span class="field__label">Description</span><textarea name="description" rows="5" required></textarea></label>
            <label class="field"><span class="field__label">Requirements</span><textarea name="requirements" rows="3"></textarea></label>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">Location</span><input name="location" /></label>
              <label class="field"><span class="field__label">Closing date</span><input name="closingDate" type="date" /></label>
            </div>
            <label class="field field--check"><input type="checkbox" name="isRemote" /><span>Remote</span></label>
            <label class="field field--check"><input type="checkbox" name="isInternal" /><span>Internal only (hidden from career page)</span></label>
            <p class="form-error" id="post-create-error" hidden></p>
            <div class="modal__footer">
              <button type="button" class="ui-btn ui-btn--outline" data-post-close>Cancel</button>
              <button type="submit" class="ui-btn ui-btn--primary">Create draft</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Job Postings',
    subtitle: 'Published roles sourced from approved requisitions.',
    icon: icons.newspaper,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-post-create-open>${icons.plus} New posting</button>`
      : '',
    body,
  });
}

export function createPostingsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let status = '';
  const canManage = canManageRecruitment(tenantRole);
  const loader = makeLoader({
    getPageRoot,
    isActiveRoute,
    fetchAll: async () => {
      const [postings, approvedRequisitions] = await Promise.all([
        fetchJobPostings(tenantId, { status: status || undefined }),
        fetchRequisitions(tenantId, { status: 'APPROVED' }),
      ]);
      return { postings, approvedRequisitions, status, canManage };
    },
    paint(pageRoot, state) {
      pageRoot.innerHTML = renderPostingsPage({ ...state, status, canManage });
      if (state?.isLoading) return () => {};
      const modal = pageRoot.querySelector('#post-create-modal');
      const form = pageRoot.querySelector('#post-create-form');
      const errorEl = pageRoot.querySelector('#post-create-error');

      const onClick = async (event) => {
        const filter = event.target.closest('[data-filter-status]');
        if (filter) {
          status = filter.getAttribute('data-filter-status') || '';
          await loader._reload();
          return;
        }
        if (event.target.closest('[data-post-create-open]')) {
          form?.reset();
          if (errorEl) errorEl.hidden = true;
          if (modal) modal.hidden = false;
          return;
        }
        if (event.target.closest('[data-post-close]')) {
          if (modal) modal.hidden = true;
          return;
        }
        const statusBtn = event.target.closest('[data-post-status]');
        if (statusBtn) {
          const next = statusBtn.getAttribute('data-post-status');
          if (!window.confirm(`Set posting to ${humanize(next)}?`)) return;
          statusBtn.disabled = true;
          try {
            await transitionJobPosting({
              id: statusBtn.getAttribute('data-id'),
              tenantId,
              status: next,
            });
            await loader._reload();
          } catch (err) {
            window.alert(err?.message || 'Update failed.');
            statusBtn.disabled = false;
          }
        }
      };
      pageRoot.addEventListener('click', onClick);

      const onSubmit = async (event) => {
        event.preventDefault();
        if (!form) return;
        const btn = form.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const fd = new FormData(form);
          await createJobPosting({
            tenantId,
            userId,
            requisitionId: String(fd.get('requisitionId') || ''),
            description: String(fd.get('description') || ''),
            requirements: String(fd.get('requirements') || '') || null,
            location: String(fd.get('location') || '') || null,
            closingDate: String(fd.get('closingDate') || '') || null,
            isRemote: fd.get('isRemote') === 'on',
            isInternal: fd.get('isInternal') === 'on',
          });
          if (modal) modal.hidden = true;
          await loader._reload();
        } catch (err) {
          if (errorEl) {
            errorEl.textContent = err?.message || 'Create failed.';
            errorEl.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      form?.addEventListener('submit', onSubmit);
      return () => {
        pageRoot.removeEventListener('click', onClick);
        form?.removeEventListener('submit', onSubmit);
      };
    },
  });
  return loader;
}

/* ─── Career page preview ───────────────────────────────────────────────── */

export function renderCareersPage({
  isLoading = false,
  error = null,
  postings = [],
  tenantSlug = '',
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="page-alert" style="margin-bottom:1rem">
      <p>Public career site preview (active, non-internal postings). Candidates apply on the web career page${tenantSlug ? ` (<code>/careers</code> for <strong>${escapeHtml(tenantSlug)}</strong>)` : ''}.</p>
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!postings.length) {
    body += emptyCard(
      'No public openings',
      'Publish a non-internal job posting to show it on the career page.',
    );
  } else {
    body += `
      <div class="list-stack">
        ${postings
          .map(
            (p) => `
          <article class="list-card">
            <div class="list-card--row" style="display:flex;justify-content:space-between;gap:1rem;align-items:flex-start">
              <div>
                <h3 style="margin:0 0 0.35rem">${escapeHtml(p.title)}</h3>
                <p class="list-card__meta">
                  ${escapeHtml(p.departmentName || 'Company')} · ${escapeHtml(humanize(p.employmentCategory))}
                  · ${escapeHtml(p.isRemote ? 'Remote' : p.location || 'Location TBD')}
                </p>
                <p class="list-card__meta">${escapeHtml((p.description || '').slice(0, 180))}${(p.description || '').length > 180 ? '…' : ''}</p>
                ${
                  p.showSalary && (p.salaryRangeMin != null || p.salaryRangeMax != null)
                    ? `<p class="list-card__meta">${escapeHtml(formatMoney(p.salaryRangeMin) || '')} – ${escapeHtml(formatMoney(p.salaryRangeMax) || '')}</p>`
                    : ''
                }
              </div>
              ${statusBadge('ACTIVE')}
            </div>
          </article>
        `,
          )
          .join('')}
      </div>
    `;
  }

  return pageShell({
    title: 'Career Page',
    subtitle: 'What external candidates see on your public careers site.',
    icon: icons.globe,
    body,
  });
}

export function createCareersLoader({ getPageRoot, isActiveRoute, tenantId }) {
  return makeLoader({
    getPageRoot,
    isActiveRoute,
    fetchAll: async () => ({
      postings: await fetchJobPostings(tenantId, { publicOnly: true }),
      tenantSlug: getSavedTenantSlug() || '',
    }),
    paint(pageRoot, state) {
      pageRoot.innerHTML = renderCareersPage(state);
      return () => {};
    },
  });
}

/* ─── Candidates ────────────────────────────────────────────────────────── */

const CANDIDATE_STAGES = [
  'APPLIED',
  'SCREENING',
  'PHONE',
  'TECHNICAL',
  'FINAL',
  'OFFER',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
];

export function renderCandidatesPage({
  isLoading = false,
  error = null,
  candidates = [],
  stage = '',
  postings = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: '', label: 'All' },
          ...['APPLIED', 'SCREENING', 'PHONE', 'TECHNICAL', 'FINAL', 'OFFER', 'HIRED', 'REJECTED'].map(
            (s) => ({ value: s, label: humanize(s) }),
          ),
        ],
        stage,
      )}
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!candidates.length) {
    body += emptyCard('No candidates', 'Add candidates to an active or draft posting.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Candidate</th><th>Job</th><th>Source</th><th>Stage</th><th>Applied</th>${canManage ? '<th>Move</th>' : ''}</tr>
            </thead>
            <tbody>
              ${candidates
                .map(
                  (c) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(c.fullName)}</strong>
                    <div class="cell-sub">${escapeHtml(c.email)}${c.phone ? ` · ${escapeHtml(c.phone)}` : ''}</div>
                  </td>
                  <td>${escapeHtml(c.jobTitle)}</td>
                  <td>${escapeHtml(humanize(c.source))}</td>
                  <td>${statusBadge(c.stage)}</td>
                  <td>${escapeHtml(formatDate(c.createdAt))}</td>
                  ${
                    canManage && !['HIRED', 'REJECTED', 'WITHDRAWN'].includes(c.stage)
                      ? `<td>
                          <select class="table-input" style="width:8rem" data-cand-stage="${escapeHtml(c.id)}">
                            ${CANDIDATE_STAGES.map(
                              (s) =>
                                `<option value="${s}" ${c.stage === s ? 'selected' : ''}>${escapeHtml(humanize(s))}</option>`,
                            ).join('')}
                          </select>
                        </td>`
                      : canManage
                        ? '<td>—</td>'
                        : ''
                  }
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

  if (canManage) {
    body += `
      <div class="modal" id="cand-create-modal" hidden>
        <div class="modal__backdrop" data-cand-close></div>
        <div class="modal__panel" role="dialog" aria-modal="true">
          <div class="modal__header"><h2>Add candidate</h2><button type="button" class="icon-btn" data-cand-close aria-label="Close">${icons.x}</button></div>
          <form id="cand-create-form" class="modal__body" novalidate>
            <label class="field">
              <span class="field__label">Job posting</span>
              <select name="jobPostingId" required>
                <option value="">Select…</option>
                ${postings.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)} (${escapeHtml(humanize(p.status))})</option>`).join('')}
              </select>
            </label>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">First name</span><input name="firstName" required /></label>
              <label class="field"><span class="field__label">Last name</span><input name="lastName" required /></label>
            </div>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">Email</span><input name="email" type="email" required /></label>
              <label class="field"><span class="field__label">Phone</span><input name="phone" /></label>
            </div>
            <label class="field">
              <span class="field__label">Source</span>
              <select name="source">
                ${['DIRECT', 'LINKEDIN', 'JOBSTREET', 'CAREER_PAGE', 'OTHER']
                  .map((s) => `<option value="${s}">${escapeHtml(humanize(s))}</option>`)
                  .join('')}
              </select>
            </label>
            <p class="form-error" id="cand-create-error" hidden></p>
            <div class="modal__footer">
              <button type="button" class="ui-btn ui-btn--outline" data-cand-close>Cancel</button>
              <button type="submit" class="ui-btn ui-btn--primary">Add</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Candidates',
    subtitle: 'Pipeline across all job postings.',
    icon: icons.users,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-cand-create-open>${icons.plus} Add candidate</button>`
      : '',
    body,
  });
}

export function createCandidatesLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let stage = '';
  const canManage = canManageRecruitment(tenantRole);
  const loader = makeLoader({
    getPageRoot,
    isActiveRoute,
    fetchAll: async () => {
      const [candidates, postings] = await Promise.all([
        fetchCandidates(tenantId, { stage: stage || undefined }),
        fetchJobPostings(tenantId),
      ]);
      return { candidates, postings, stage, canManage };
    },
    paint(pageRoot, state) {
      pageRoot.innerHTML = renderCandidatesPage({ ...state, stage, canManage });
      if (state?.isLoading) return () => {};
      const modal = pageRoot.querySelector('#cand-create-modal');
      const form = pageRoot.querySelector('#cand-create-form');
      const errorEl = pageRoot.querySelector('#cand-create-error');

      const onClick = async (event) => {
        const filter = event.target.closest('[data-filter-status]');
        if (filter) {
          stage = filter.getAttribute('data-filter-status') || '';
          await loader._reload();
          return;
        }
        if (event.target.closest('[data-cand-create-open]')) {
          form?.reset();
          if (errorEl) errorEl.hidden = true;
          if (modal) modal.hidden = false;
          return;
        }
        if (event.target.closest('[data-cand-close]')) {
          if (modal) modal.hidden = true;
        }
      };
      pageRoot.addEventListener('click', onClick);

      const onChange = async (event) => {
        const select = event.target.closest('[data-cand-stage]');
        if (!select) return;
        const id = select.getAttribute('data-cand-stage');
        const next = select.value;
        let rejectionReason;
        if (next === 'REJECTED') {
          rejectionReason = window.prompt('Rejection reason (optional):') ?? '';
        }
        select.disabled = true;
        try {
          await updateCandidateStage(id, tenantId, next, rejectionReason);
          await loader._reload();
        } catch (err) {
          window.alert(err?.message || 'Update failed.');
          select.disabled = false;
        }
      };
      pageRoot.addEventListener('change', onChange);

      const onSubmit = async (event) => {
        event.preventDefault();
        if (!form) return;
        const btn = form.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const fd = new FormData(form);
          await createCandidate({
            tenantId,
            jobPostingId: String(fd.get('jobPostingId') || ''),
            firstName: String(fd.get('firstName') || ''),
            lastName: String(fd.get('lastName') || ''),
            email: String(fd.get('email') || ''),
            phone: String(fd.get('phone') || '') || null,
            source: String(fd.get('source') || 'DIRECT'),
          });
          if (modal) modal.hidden = true;
          await loader._reload();
        } catch (err) {
          if (errorEl) {
            errorEl.textContent = err?.message || 'Create failed.';
            errorEl.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      form?.addEventListener('submit', onSubmit);
      return () => {
        pageRoot.removeEventListener('click', onClick);
        pageRoot.removeEventListener('change', onChange);
        form?.removeEventListener('submit', onSubmit);
      };
    },
  });
  return loader;
}

/* ─── Referrals ─────────────────────────────────────────────────────────── */

export function renderReferralsPage({
  isLoading = false,
  error = null,
  referrals = [],
  bonusStatus = '',
  activePostings = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: '', label: 'All' },
          { value: 'PENDING_REFERRAL', label: 'Pending' },
          { value: 'ELIGIBLE', label: 'Eligible' },
          { value: 'PAID', label: 'Paid' },
          { value: 'CANCELLED_REFERRAL', label: 'Cancelled' },
        ],
        bonusStatus,
      )}
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!referrals.length) {
    body += emptyCard('No referrals', 'Employees can refer candidates to active postings.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Candidate</th><th>Job</th><th>Referrer</th><th>Bonus</th><th>Status</th><th>Date</th></tr>
            </thead>
            <tbody>
              ${referrals
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.candidateName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.candidateEmail || '')}</div>
                  </td>
                  <td>${escapeHtml(r.jobTitle)}</td>
                  <td>
                    ${escapeHtml(r.referrerName)}
                    ${r.referrerNo ? `<div class="cell-sub">${escapeHtml(r.referrerNo)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(String(r.bonusPoints))} pts</td>
                  <td>${statusBadge(r.bonusStatus)}</td>
                  <td>${escapeHtml(formatDate(r.createdAt))}</td>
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

  if (canManage) {
    body += `
      <div class="modal" id="ref-create-modal" hidden>
        <div class="modal__backdrop" data-ref-close></div>
        <div class="modal__panel" role="dialog" aria-modal="true">
          <div class="modal__header"><h2>New referral</h2><button type="button" class="icon-btn" data-ref-close aria-label="Close">${icons.x}</button></div>
          <form id="ref-create-form" class="modal__body" novalidate>
            <label class="field">
              <span class="field__label">Active job posting</span>
              <select name="jobPostingId" required>
                <option value="">Select…</option>
                ${activePostings.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)}</option>`).join('')}
              </select>
            </label>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">First name</span><input name="firstName" required /></label>
              <label class="field"><span class="field__label">Last name</span><input name="lastName" required /></label>
            </div>
            <div class="form-grid form-grid--2">
              <label class="field"><span class="field__label">Email</span><input name="email" type="email" required /></label>
              <label class="field"><span class="field__label">Phone</span><input name="phone" /></label>
            </div>
            <label class="field"><span class="field__label">Note</span><input name="note" /></label>
            <p class="form-error" id="ref-create-error" hidden></p>
            <div class="modal__footer">
              <button type="button" class="ui-btn ui-btn--outline" data-ref-close>Cancel</button>
              <button type="submit" class="ui-btn ui-btn--primary">Submit referral</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Referrals',
    subtitle: 'Employee referrals and bonus tracking.',
    icon: icons.star,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-ref-create-open>${icons.plus} New referral</button>`
      : '',
    body,
  });
}

export function createReferralsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let bonusStatus = '';
  const canManage = canManageRecruitment(tenantRole);
  const loader = makeLoader({
    getPageRoot,
    isActiveRoute,
    fetchAll: async () => {
      const [referrals, activePostings] = await Promise.all([
        fetchReferrals(tenantId, { bonusStatus: bonusStatus || undefined }),
        fetchJobPostings(tenantId, { status: 'ACTIVE' }),
      ]);
      return { referrals, activePostings, bonusStatus, canManage };
    },
    paint(pageRoot, state) {
      pageRoot.innerHTML = renderReferralsPage({
        ...state,
        bonusStatus,
        canManage,
      });
      if (state?.isLoading) return () => {};
      const modal = pageRoot.querySelector('#ref-create-modal');
      const form = pageRoot.querySelector('#ref-create-form');
      const errorEl = pageRoot.querySelector('#ref-create-error');

      const onClick = async (event) => {
        const filter = event.target.closest('[data-filter-status]');
        if (filter) {
          bonusStatus = filter.getAttribute('data-filter-status') || '';
          await loader._reload();
          return;
        }
        if (event.target.closest('[data-ref-create-open]')) {
          form?.reset();
          if (errorEl) errorEl.hidden = true;
          if (modal) modal.hidden = false;
          return;
        }
        if (event.target.closest('[data-ref-close]')) {
          if (modal) modal.hidden = true;
        }
      };
      pageRoot.addEventListener('click', onClick);

      const onSubmit = async (event) => {
        event.preventDefault();
        if (!form) return;
        const btn = form.querySelector('[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const fd = new FormData(form);
          await createReferral({
            tenantId,
            userId,
            jobPostingId: String(fd.get('jobPostingId') || ''),
            firstName: String(fd.get('firstName') || ''),
            lastName: String(fd.get('lastName') || ''),
            email: String(fd.get('email') || ''),
            phone: String(fd.get('phone') || '') || null,
            note: String(fd.get('note') || '') || null,
          });
          if (modal) modal.hidden = true;
          await loader._reload();
        } catch (err) {
          if (errorEl) {
            errorEl.textContent = err?.message || 'Create failed.';
            errorEl.hidden = false;
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      form?.addEventListener('submit', onSubmit);
      return () => {
        pageRoot.removeEventListener('click', onClick);
        form?.removeEventListener('submit', onSubmit);
      };
    },
  });
  return loader;
}
