import { icons } from '../employee/icons.js';
import {
  canManageOrgStructure,
  createDepartment,
  createPosition,
  createTeam,
  fetchDepartments,
  fetchOrgChart,
  fetchPositions,
  fetchTeams,
  setDepartmentStatus,
  setPositionStatus,
  setTeamStatus,
} from '../lib/hr-organization.js';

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
  return badge(
    status === 'ACTIVE' ? 'Active' : status === 'ARCHIVED' ? 'Archived' : String(status || '—'),
    status === 'ACTIVE' ? 'success' : 'secondary',
  );
}

function formatMoney(value) {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 0,
  }).format(value);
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

function statusChips(active) {
  const options = [
    { value: 'ALL', label: 'All' },
    { value: 'ACTIVE', label: 'Active' },
    { value: 'ARCHIVED', label: 'Archived' },
  ];
  return `
    <div class="filter-chips" role="tablist">
      ${options
        .map(
          (opt) => `
        <button type="button" class="chip${opt.value === active ? ' chip--active' : ''}" data-org-status="${escapeHtml(opt.value)}">
          ${escapeHtml(opt.label)}
        </button>
      `,
        )
        .join('')}
    </div>
  `;
}

function searchToolbar({ search, placeholder, status }) {
  return `
    <div class="employees-toolbar">
      <label class="field" style="flex:1;min-width:12rem">
        <span class="field__label">Search</span>
        <input type="search" id="org-search" value="${escapeHtml(search)}" placeholder="${escapeHtml(placeholder)}" />
      </label>
      ${statusChips(status)}
    </div>
  `;
}

function archiveAction(id, status) {
  const next = status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
  const label = status === 'ACTIVE' ? 'Archive' : 'Restore';
  return `
    <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-org-status-toggle="${escapeHtml(id)}" data-next-status="${next}">
      ${escapeHtml(label)}
    </button>
  `;
}

function createModal({ id, title, fieldsHtml }) {
  return `
    <div class="modal" id="${id}" data-org-create-modal hidden>
      <div class="modal__backdrop" data-org-modal-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>${escapeHtml(title)}</h2>
          <button type="button" class="icon-btn" data-org-modal-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="${id}-form" class="modal__body" data-org-create-form novalidate>
          ${fieldsHtml}
          <p class="form-error" id="${id}-error" data-org-create-error hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-org-modal-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function filterBySearchAndStatus(items, { search, status, getText }) {
  const q = search.trim().toLowerCase();
  return items.filter((item) => {
    if (status !== 'ALL' && item.status !== status) return false;
    if (!q) return true;
    return getText(item).toLowerCase().includes(q);
  });
}

/* ─── Org Chart ─────────────────────────────────────────────────────────── */

function renderOrgDept(dept, depth = 0) {
  const hasKids = (dept.children?.length || 0) > 0 || (dept.teams?.length || 0) > 0;
  return `
    <li class="org-tree__dept" style="--org-depth:${depth}">
      <details class="org-tree__details" ${depth < 2 ? 'open' : ''}>
        <summary class="org-tree__summary">
          <div class="org-tree__summary-main">
            <strong>${escapeHtml(dept.name)}</strong>
            <span class="org-tree__meta">
              ${escapeHtml(dept.costCenterCode || '')}
              ${dept.departmentHeadName ? ` · Head: ${escapeHtml(dept.departmentHeadName)}` : ''}
            </span>
          </div>
          <div class="org-tree__counts">
            ${badge(`${dept.teamCount} teams`, 'secondary')}
            ${badge(`${dept.employeeCount} people`, 'default')}
          </div>
        </summary>
        ${
          hasKids
            ? `
          <div class="org-tree__body">
            ${(dept.teams || [])
              .map(
                (team) => `
              <div class="org-tree__team">
                <div class="org-tree__team-head">
                  <strong>${escapeHtml(team.name)}</strong>
                  <span>${team.teamLeaderName ? `Lead: ${escapeHtml(team.teamLeaderName)}` : 'No lead'}</span>
                  ${badge(`${team.memberCount}`, 'secondary')}
                </div>
                ${
                  team.members?.length
                    ? `<ul class="org-tree__members">
                        ${team.members
                          .map(
                            (m) => `
                          <li>
                            <span>${escapeHtml(m.fullName)}</span>
                            <span class="cell-sub">${escapeHtml(m.positionTitle || m.employeeNo || '')}</span>
                          </li>
                        `,
                          )
                          .join('')}
                      </ul>`
                    : `<p class="org-tree__empty">No active members</p>`
                }
              </div>
            `,
              )
              .join('')}
            ${
              dept.children?.length
                ? `<ul class="org-tree">${dept.children.map((c) => renderOrgDept(c, depth + 1)).join('')}</ul>`
                : ''
            }
          </div>
        `
            : `<p class="org-tree__empty">No teams or sub-departments</p>`
        }
      </details>
    </li>
  `;
}

export function renderOrgChartPage({
  isLoading = false,
  error = null,
  departments = [],
} = {}) {
  let body = errorBanner(error);
  if (isLoading) {
    body += `
      <div class="card">
        <div class="skeleton-line" style="width:40%;margin-bottom:1rem"></div>
        <div class="skeleton-line" style="margin-bottom:0.5rem"></div>
        <div class="skeleton-line" style="margin-bottom:0.5rem"></div>
        <div class="skeleton-line" style="width:70%"></div>
      </div>
    `;
  } else if (!departments.length) {
    body += emptyCard(
      'No departments yet',
      'Create departments and teams to build your org chart.',
    );
  } else {
    body += `
      <div class="card org-chart-card">
        <ul class="org-tree">
          ${departments.map((d) => renderOrgDept(d)).join('')}
        </ul>
      </div>
    `;
  }

  return pageShell({
    title: 'Org Chart',
    subtitle: 'Departments, teams, and people across the workspace.',
    icon: icons.gitBranch,
    body,
  });
}

export function createOrgChartLoader({ getPageRoot, isActiveRoute, tenantId }) {
  let requestId = 0;
  let cache = null;

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderOrgChartPage(cache);
      return;
    }

    pageRoot.innerHTML = renderOrgChartPage({ isLoading: true });
    try {
      const data = await fetchOrgChart(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = renderOrgChartPage(cache);
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load org chart. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load org chart.';
      cache = { departments: [], error: message };
      pageRoot.innerHTML = renderOrgChartPage(cache);
      console.error('[org-chart]', err);
    }
  }

  return {
    load: (opts) => load(Boolean(opts?.force)),
    invalidate() {
      cache = null;
    },
    destroy() {
      requestId += 1;
      cache = null;
    },
  };
}

/* ─── Shared list binder ────────────────────────────────────────────────── */

function bindOrgListPage(root, { onSearch, onStatus, onCreateOpen, onCreateSubmit, onToggleStatus }) {
  if (!root) return () => {};

  const searchInput = root.querySelector('#org-search');
  const modal = root.querySelector('[data-org-create-modal]');
  const form = root.querySelector('[data-org-create-form]');
  const errorEl = root.querySelector('[data-org-create-error]');
  let debounce = null;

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
    setError(null);
    form?.reset();
    if (modal) modal.hidden = false;
  }

  function closeModal() {
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onInput = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => onSearch?.(searchInput?.value ?? ''), 180);
  };
  searchInput?.addEventListener('input', onInput);

  const onClick = async (event) => {
    if (event.target.closest('[data-org-create-open]')) {
      onCreateOpen?.();
      openModal();
      return;
    }
    if (event.target.closest('[data-org-modal-close]')) {
      closeModal();
      return;
    }
    const statusBtn = event.target.closest('[data-org-status]');
    if (statusBtn) {
      onStatus?.(statusBtn.getAttribute('data-org-status') || 'ALL');
      return;
    }
    const toggleBtn = event.target.closest('[data-org-status-toggle]');
    if (toggleBtn) {
      toggleBtn.disabled = true;
      try {
        await onToggleStatus?.(
          toggleBtn.getAttribute('data-org-status-toggle'),
          toggleBtn.getAttribute('data-next-status'),
        );
      } catch (err) {
        window.alert(err?.message || 'Update failed.');
        toggleBtn.disabled = false;
      }
    }
  };
  root.addEventListener('click', onClick);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    setError(null);
    const submitBtn = form.querySelector('[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const fd = new FormData(form);
      await onCreateSubmit?.(fd);
      closeModal();
    } catch (err) {
      setError(err?.message || 'Create failed.');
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
    clearTimeout(debounce);
    searchInput?.removeEventListener('input', onInput);
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
    window.removeEventListener('keydown', onKeyDown);
  };
}

/* ─── Departments ───────────────────────────────────────────────────────── */

export function renderDepartmentsPage({
  isLoading = false,
  error = null,
  departments = [],
  filtered = [],
  search = '',
  status = 'ALL',
  canManage = false,
} = {}) {
  const parentOptions = (departments || [])
    .filter((d) => d.status === 'ACTIVE')
    .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`)
    .join('');

  let body = errorBanner(error);
  if (isLoading) body += skeletonTable(6);
  else {
    body += searchToolbar({
      search,
      status,
      placeholder: 'Search departments...',
    });
    if (!filtered.length) {
      body += emptyCard(
        'No departments found',
        departments.length ? 'Try a different search or status filter.' : 'Add your first department to get started.',
      );
    } else {
      body += `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Cost center</th>
                  <th>Head</th>
                  <th>Teams</th>
                  <th>Headcount</th>
                  <th>Status</th>
                  ${canManage ? '<th></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (d) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(d.name)}</strong>
                      ${d.parentName ? `<div class="cell-sub">Under ${escapeHtml(d.parentName)}</div>` : ''}
                    </td>
                    <td>
                      <code>${escapeHtml(d.costCenterCode)}</code>
                      <div class="cell-sub">${escapeHtml(d.costCenterLabel || '')}</div>
                    </td>
                    <td>${escapeHtml(d.departmentHeadName || '—')}</td>
                    <td>${escapeHtml(String(d.teamCount))}</td>
                    <td>${escapeHtml(String(d.employeeCount))}</td>
                    <td>${statusBadge(d.status)}</td>
                    ${canManage ? `<td>${archiveAction(d.id, d.status)}</td>` : ''}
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
  }

  if (canManage) {
    body += createModal({
      id: 'dept-create-modal',
      title: 'Add department',
      fieldsHtml: `
        <label class="field">
          <span class="field__label">Name</span>
          <input name="name" required maxlength="120" placeholder="e.g. Engineering" />
        </label>
        <div class="form-grid form-grid--2">
          <label class="field">
            <span class="field__label">Cost center code</span>
            <input name="costCenterCode" required maxlength="40" placeholder="e.g. ENG" />
          </label>
          <label class="field">
            <span class="field__label">Cost center label</span>
            <input name="costCenterLabel" required maxlength="120" placeholder="e.g. Engineering CC" />
          </label>
        </div>
        <label class="field">
          <span class="field__label">Parent department (optional)</span>
          <select name="parentId">
            <option value="">None (top-level)</option>
            ${parentOptions}
          </select>
        </label>
      `,
    });
  }

  return pageShell({
    title: 'Departments',
    subtitle: `${departments.length} department${departments.length === 1 ? '' : 's'} in this workspace`,
    icon: icons.building2,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-org-create-open>${icons.plus} Add department</button>`
      : '',
    body,
  });
}

export function createDepartmentsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let search = '';
  let status = 'ACTIVE';
  const canManage = canManageOrgStructure(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    const filtered = filterBySearchAndStatus(cache.departments, {
      search,
      status,
      getText: (d) =>
        [d.name, d.costCenterCode, d.costCenterLabel, d.departmentHeadName, d.parentName]
          .filter(Boolean)
          .join(' '),
    });
    pageRoot.innerHTML = renderDepartmentsPage({
      ...cache,
      filtered,
      search,
      status,
      canManage,
    });
    unbind?.();
    unbind = bindOrgListPage(pageRoot, {
      onSearch: (q) => {
        search = q;
        paint();
      },
      onStatus: (s) => {
        status = s;
        paint();
      },
      onCreateSubmit: async (fd) => {
        await createDepartment({
          tenantId,
          name: String(fd.get('name') || ''),
          costCenterCode: String(fd.get('costCenterCode') || ''),
          costCenterLabel: String(fd.get('costCenterLabel') || ''),
          parentId: String(fd.get('parentId') || '') || null,
        });
        cache = null;
        await load(true);
      },
      onToggleStatus: async (id, next) => {
        await setDepartmentStatus(id, tenantId, next);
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

    pageRoot.innerHTML = renderDepartmentsPage({
      isLoading: true,
      canManage,
      search,
      status,
    });

    try {
      const data = await fetchDepartments(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load departments. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load departments.';
      cache = { departments: [], error: message };
      paint();
      console.error('[departments]', err);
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

/* ─── Teams ─────────────────────────────────────────────────────────────── */

export function renderTeamsPage({
  isLoading = false,
  error = null,
  teams = [],
  departments = [],
  filtered = [],
  search = '',
  status = 'ALL',
  canManage = false,
} = {}) {
  const deptOptions = (departments || [])
    .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`)
    .join('');

  let body = errorBanner(error);
  if (isLoading) body += skeletonTable(5);
  else {
    body += searchToolbar({ search, status, placeholder: 'Search teams...' });
    if (!filtered.length) {
      body += emptyCard(
        'No teams found',
        teams.length ? 'Try a different search or status filter.' : 'Add a team under a department.',
      );
    } else {
      body += `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Team</th>
                  <th>Department</th>
                  <th>Lead</th>
                  <th>Members</th>
                  <th>Status</th>
                  ${canManage ? '<th></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (t) => `
                  <tr>
                    <td><strong>${escapeHtml(t.name)}</strong></td>
                    <td>${escapeHtml(t.departmentName)}</td>
                    <td>${escapeHtml(t.teamLeaderName || '—')}</td>
                    <td>${escapeHtml(String(t.memberCount))}</td>
                    <td>${statusBadge(t.status)}</td>
                    ${canManage ? `<td>${archiveAction(t.id, t.status)}</td>` : ''}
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
  }

  if (canManage) {
    body += createModal({
      id: 'team-create-modal',
      title: 'Add team',
      fieldsHtml: `
        <label class="field">
          <span class="field__label">Name</span>
          <input name="name" required maxlength="120" placeholder="e.g. Platform" />
        </label>
        <label class="field">
          <span class="field__label">Department</span>
          <select name="departmentId" required>
            <option value="">Select department</option>
            ${deptOptions}
          </select>
        </label>
      `,
    });
  }

  return pageShell({
    title: 'Teams',
    subtitle: `${teams.length} team${teams.length === 1 ? '' : 's'} in this workspace`,
    icon: icons.users,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-org-create-open>${icons.plus} Add team</button>`
      : '',
    body,
  });
}

export function createTeamsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let search = '';
  let status = 'ACTIVE';
  const canManage = canManageOrgStructure(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    const filtered = filterBySearchAndStatus(cache.teams, {
      search,
      status,
      getText: (t) =>
        [t.name, t.departmentName, t.teamLeaderName].filter(Boolean).join(' '),
    });
    pageRoot.innerHTML = renderTeamsPage({
      ...cache,
      filtered,
      search,
      status,
      canManage,
    });
    unbind?.();
    unbind = bindOrgListPage(pageRoot, {
      onSearch: (q) => {
        search = q;
        paint();
      },
      onStatus: (s) => {
        status = s;
        paint();
      },
      onCreateSubmit: async (fd) => {
        await createTeam({
          tenantId,
          name: String(fd.get('name') || ''),
          departmentId: String(fd.get('departmentId') || ''),
        });
        cache = null;
        await load(true);
      },
      onToggleStatus: async (id, next) => {
        await setTeamStatus(id, tenantId, next);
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

    pageRoot.innerHTML = renderTeamsPage({
      isLoading: true,
      canManage,
      search,
      status,
    });

    try {
      const data = await fetchTeams(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load teams. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load teams.';
      cache = { teams: [], departments: [], error: message };
      paint();
      console.error('[teams]', err);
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

/* ─── Positions ─────────────────────────────────────────────────────────── */

export function renderPositionsPage({
  isLoading = false,
  error = null,
  positions = [],
  filtered = [],
  search = '',
  status = 'ALL',
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  if (isLoading) body += skeletonTable(6);
  else {
    body += searchToolbar({ search, status, placeholder: 'Search positions...' });
    if (!filtered.length) {
      body += emptyCard(
        'No positions found',
        positions.length ? 'Try a different search or status filter.' : 'Add job titles used across the company.',
      );
    } else {
      body += `
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Job grade</th>
                  <th>Pay grade</th>
                  <th>Salary band</th>
                  <th>Headcount</th>
                  <th>Status</th>
                  ${canManage ? '<th></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (p) => `
                  <tr>
                    <td><strong>${escapeHtml(p.title)}</strong></td>
                    <td>${escapeHtml(p.jobGrade || '—')}</td>
                    <td>${escapeHtml(p.payGrade || '—')}</td>
                    <td>${
                      p.salaryBandMin != null || p.salaryBandMax != null
                        ? `${escapeHtml(formatMoney(p.salaryBandMin))} – ${escapeHtml(formatMoney(p.salaryBandMax))}`
                        : '—'
                    }</td>
                    <td>${escapeHtml(String(p.headcount))}</td>
                    <td>${statusBadge(p.status)}</td>
                    ${canManage ? `<td>${archiveAction(p.id, p.status)}</td>` : ''}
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
  }

  if (canManage) {
    body += createModal({
      id: 'pos-create-modal',
      title: 'Add position',
      fieldsHtml: `
        <label class="field">
          <span class="field__label">Title</span>
          <input name="title" required maxlength="120" placeholder="e.g. Software Engineer" />
        </label>
        <div class="form-grid form-grid--2">
          <label class="field">
            <span class="field__label">Job grade</span>
            <input name="jobGrade" maxlength="40" placeholder="e.g. JG-5" />
          </label>
          <label class="field">
            <span class="field__label">Pay grade</span>
            <input name="payGrade" maxlength="40" placeholder="e.g. PG-3" />
          </label>
        </div>
        <div class="form-grid form-grid--2">
          <label class="field">
            <span class="field__label">Salary band min</span>
            <input name="salaryBandMin" type="number" min="0" step="1000" placeholder="Optional" />
          </label>
          <label class="field">
            <span class="field__label">Salary band max</span>
            <input name="salaryBandMax" type="number" min="0" step="1000" placeholder="Optional" />
          </label>
        </div>
      `,
    });
  }

  return pageShell({
    title: 'Positions',
    subtitle: `${positions.length} position${positions.length === 1 ? '' : 's'} in this workspace`,
    icon: icons.clipboardList,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-org-create-open>${icons.plus} Add position</button>`
      : '',
    body,
  });
}

export function createPositionsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let search = '';
  let status = 'ACTIVE';
  const canManage = canManageOrgStructure(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    const filtered = filterBySearchAndStatus(cache.positions, {
      search,
      status,
      getText: (p) =>
        [p.title, p.jobGrade, p.payGrade].filter(Boolean).join(' '),
    });
    pageRoot.innerHTML = renderPositionsPage({
      ...cache,
      filtered,
      search,
      status,
      canManage,
    });
    unbind?.();
    unbind = bindOrgListPage(pageRoot, {
      onSearch: (q) => {
        search = q;
        paint();
      },
      onStatus: (s) => {
        status = s;
        paint();
      },
      onCreateSubmit: async (fd) => {
        await createPosition({
          tenantId,
          title: String(fd.get('title') || ''),
          jobGrade: String(fd.get('jobGrade') || '') || null,
          payGrade: String(fd.get('payGrade') || '') || null,
          salaryBandMin: fd.get('salaryBandMin'),
          salaryBandMax: fd.get('salaryBandMax'),
        });
        cache = null;
        await load(true);
      },
      onToggleStatus: async (id, next) => {
        await setPositionStatus(id, tenantId, next);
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

    pageRoot.innerHTML = renderPositionsPage({
      isLoading: true,
      canManage,
      search,
      status,
    });

    try {
      const data = await fetchPositions(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load positions. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load positions.';
      cache = { positions: [], error: message };
      paint();
      console.error('[positions]', err);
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
