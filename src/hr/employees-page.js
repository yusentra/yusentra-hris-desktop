import { icons } from '../employee/icons.js';
import {
  EMPLOYMENT_STATUSES,
  canViewEmployeesAdmin,
  fetchEmployeesDirectory,
  filterEmployees,
} from '../lib/hr-employees.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function humanize(value) {
  return String(value ?? '—')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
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

function statusBadge(status) {
  const variant =
    status === 'REGULAR'
      ? 'success'
      : status === 'PROBATIONARY' || status === 'CONTRACTUAL'
        ? 'secondary'
        : status === 'RESIGNED' || status === 'TERMINATED'
          ? 'danger'
          : 'default';
  return badge(humanize(status), variant);
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function statusChips(active) {
  return `
    <div class="filter-chips" role="tablist">
      ${EMPLOYMENT_STATUSES.map((s) => {
        const label = s === 'ALL' ? 'All' : humanize(s);
        return `
          <button type="button" class="chip${s === active ? ' chip--active' : ''}" data-emp-status="${escapeHtml(s)}">
            ${escapeHtml(label)}
          </button>
        `;
      }).join('')}
    </div>
  `;
}

function renderDetail(emp) {
  if (!emp) return '';
  return `
    <aside class="employee-detail" data-employee-detail>
      <div class="employee-detail__head">
        <div class="avatar avatar--lg">${escapeHtml(initials(emp.fullName))}</div>
        <div>
          <h2>${escapeHtml(emp.fullName)}</h2>
          <p>${escapeHtml(emp.employeeNo)}${emp.positionTitle ? ` · ${escapeHtml(emp.positionTitle)}` : ''}</p>
          ${statusBadge(emp.employmentStatus)}
        </div>
        <button type="button" class="icon-btn" data-emp-close aria-label="Close">${icons.x}</button>
      </div>
      <dl class="employee-detail__grid">
        <div><dt>Email</dt><dd>${escapeHtml(emp.personalEmail || '—')}</dd></div>
        <div><dt>Mobile</dt><dd>${escapeHtml(emp.mobileNumber || '—')}</dd></div>
        <div><dt>Department</dt><dd>${escapeHtml(emp.departmentName || '—')}</dd></div>
        <div><dt>Team</dt><dd>${escapeHtml(emp.teamName || '—')}</dd></div>
        <div><dt>Position</dt><dd>${escapeHtml(emp.positionTitle || '—')}</dd></div>
        <div><dt>Work arrangement</dt><dd>${escapeHtml(humanize(emp.workArrangement))}</dd></div>
        <div><dt>Hired</dt><dd>${escapeHtml(formatDate(emp.hiredAt))}</dd></div>
        <div><dt>Regularized</dt><dd>${escapeHtml(formatDate(emp.regularizedAt))}</dd></div>
        <div><dt>Account</dt><dd>${emp.userId ? badge('Linked', 'success') : badge('No login', 'secondary')}</dd></div>
      </dl>
    </aside>
  `;
}

function renderRow(emp, selectedId) {
  const meta = [
    emp.employeeNo,
    emp.departmentName || 'No department',
    emp.positionTitle,
  ]
    .filter(Boolean)
    .join(' · ');
  return `
    <button type="button" class="employee-row${selectedId === emp.id ? ' is-selected' : ''}" data-emp-open="${escapeHtml(emp.id)}">
      <div class="avatar">${escapeHtml(initials(emp.fullName))}</div>
      <div class="employee-row__main">
        <strong>${escapeHtml(emp.fullName)}</strong>
        <span>${escapeHtml(meta)}</span>
      </div>
      ${statusBadge(emp.employmentStatus)}
    </button>
  `;
}

export function renderEmployeesPage({
  isLoading = false,
  error = null,
  employees = [],
  filtered = [],
  departments = [],
  total = 0,
  search = '',
  status = 'ALL',
  departmentId = '',
  selectedId = null,
  canManage = false,
} = {}) {
  const selected = filtered.find((e) => e.id === selectedId) || null;
  let body = '';

  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  body += `
    <div class="employees-toolbar">
      <label class="search-field">
        ${icons.search}
        <input type="search" id="emp-search" placeholder="Search name, ID, email…" value="${escapeHtml(search)}" />
      </label>
      <label class="field field--inline">
        <span class="field__label">Department</span>
        <select id="emp-department">
          <option value="">All departments</option>
          ${departments
            .map(
              (d) =>
                `<option value="${escapeHtml(d.id)}"${d.id === departmentId ? ' selected' : ''}>${escapeHtml(d.name)}</option>`,
            )
            .join('')}
        </select>
      </label>
    </div>
    <div class="toolbar-row">${statusChips(status)}
      <p class="toolbar-meta">${escapeHtml(String(filtered.length))} of ${escapeHtml(String(total))}</p>
    </div>
  `;

  if (isLoading) {
    body += `
      <div class="list-stack">
        ${Array.from({ length: 5 })
          .map(
            () => `
          <div class="employee-row" aria-hidden="true">
            <div class="skeleton-block" style="width:2.25rem;height:2.25rem;border-radius:999px"></div>
            <div class="employee-row__main">
              <div class="skeleton-line skeleton-line--title"></div>
              <div class="skeleton-line skeleton-line--sm"></div>
            </div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (!filtered.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No employees found</p>
          <p class="empty-state__desc">${
            employees.length
              ? 'Try adjusting search or filters.'
              : 'Employees in this workspace will appear here.'
          }</p>
        </div>
      </div>
    `;
  } else {
    body += `
      <div class="employees-layout${selected ? ' has-detail' : ''}">
        <div class="list-stack employees-list">
          ${filtered.map((e) => renderRow(e, selectedId)).join('')}
        </div>
        ${selected ? renderDetail(selected) : ''}
      </div>
    `;
  }

  return `
    <div class="page-stack page-stack--wide">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.users}</span>
            Employees
          </h1>
          <p class="page-subtitle">${escapeHtml(String(total))} employee${total === 1 ? '' : 's'} in this workspace</p>
        </div>
        ${
          canManage
            ? `<div class="page-header__actions">
                <button type="button" class="ui-btn ui-btn--outline" id="emp-add-hint" title="Create employees in PersolHR web">
                  ${icons.userPlus}
                  Add employee
                </button>
              </div>`
            : ''
        }
      </div>
      ${body}
    </div>
  `;
}

export function bindEmployeesPage(
  root,
  { onSearch, onStatus, onDepartment, onSelect, onCloseDetail },
) {
  if (!root) return () => {};

  const searchInput = root.querySelector('#emp-search');
  const deptSelect = root.querySelector('#emp-department');
  let debounce = null;

  const onInput = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      onSearch?.(searchInput?.value ?? '');
    }, 180);
  };
  searchInput?.addEventListener('input', onInput);

  const onDeptChange = () => onDepartment?.(deptSelect?.value ?? '');
  deptSelect?.addEventListener('change', onDeptChange);

  const onClick = (event) => {
    if (event.target.closest('#emp-add-hint')) {
      window.alert(
        'Adding employees is done in PersolHR web (invite / import). Desktop shows the live directory.',
      );
      return;
    }
    const statusBtn = event.target.closest('[data-emp-status]');
    if (statusBtn) {
      onStatus?.(statusBtn.getAttribute('data-emp-status') || 'ALL');
      return;
    }
    if (event.target.closest('[data-emp-close]')) {
      onCloseDetail?.();
      return;
    }
    const openBtn = event.target.closest('[data-emp-open]');
    if (openBtn) {
      onSelect?.(openBtn.getAttribute('data-emp-open'));
    }
  };
  root.addEventListener('click', onClick);

  return () => {
    clearTimeout(debounce);
    searchInput?.removeEventListener('input', onInput);
    deptSelect?.removeEventListener('change', onDeptChange);
    root.removeEventListener('click', onClick);
  };
}

export function createEmployeesLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let search = '';
  let status = 'ALL';
  let departmentId = '';
  let selectedId = null;
  const canManage = canViewEmployeesAdmin(tenantRole);

  function paintFromCache() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    const filtered = filterEmployees(cache.employees, {
      search,
      status,
      departmentId,
    });
    pageRoot.innerHTML = renderEmployeesPage({
      ...cache,
      filtered,
      search,
      status,
      departmentId,
      selectedId,
      canManage,
    });
    unbind?.();
    unbind = bindEmployeesPage(pageRoot, {
      onSearch: (q) => {
        search = q;
        paintFromCache();
      },
      onStatus: (s) => {
        status = s;
        selectedId = null;
        paintFromCache();
      },
      onDepartment: (id) => {
        departmentId = id;
        selectedId = null;
        paintFromCache();
      },
      onSelect: (id) => {
        selectedId = id === selectedId ? null : id;
        paintFromCache();
      },
      onCloseDetail: () => {
        selectedId = null;
        paintFromCache();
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
      paintFromCache();
      return;
    }

    pageRoot.innerHTML = renderEmployeesPage({
      isLoading: true,
      canManage,
      search,
      status,
      departmentId,
    });

    try {
      const data = await fetchEmployeesDirectory(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      paintFromCache();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load employees. Re-run supabase/desktop-auth-grants.sql (employees / departments / teams / positions).'
          : err?.message || 'Failed to load employees.';
      cache = { employees: [], departments: [], total: 0, error: message };
      paintFromCache();
      console.error('[employees]', err);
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
