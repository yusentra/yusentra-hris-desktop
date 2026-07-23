import { icons } from '../employee/icons.js';
import {
  canApproveAttendance,
  canManageShifts,
  canViewAttendanceAdmin,
  createShift,
  fetchCorrectionRequests,
  fetchOvertimeRequests,
  fetchShifts,
  fetchTimesheet,
  formatClock,
  formatMinutes,
  monthRange,
  reviewCorrectionRequest,
  reviewOvertimeRequest,
  setShiftActive,
} from '../lib/hr-attendance.js';
import {
  canApproveLeave,
  canEditLeavePolicy,
  canSyncLeaveBalances,
  canViewLeaveAdmin,
  fetchLeaveBalances,
  fetchLeavePolicies,
  fetchLeaveRequests,
  reviewLeaveRequest,
  syncLeaveBalancesFromPolicy,
  updateLeavePolicies,
} from '../lib/hr-leave.js';
import { createEmployeesLoader } from './employees-page.js';
import {
  createDepartmentsLoader,
  createOrgChartLoader,
  createPositionsLoader,
  createTeamsLoader,
} from './organization-pages.js';
import {
  createDocumentRequestsLoader,
  createProfileRequestsLoader,
} from './hr-requests-pages.js';
import {
  createContributionsLoader,
  createLoansLoader,
  createPayrollLoader,
} from './payroll-pages.js';
import {
  createOutsourcingLoader,
  createPayTemplatesLoader,
  createPayrollSettingsLoader,
  createReportsLoader,
} from './payroll-config-pages.js';
import {
  createCareersLoader,
  createCandidatesLoader,
  createPostingsLoader,
  createReferralsLoader,
  createRequisitionsLoader,
} from './recruitment-pages.js';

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
    status === 'APPROVED' || status === 'CLOCKED_OUT' || status === 'PRESENT'
      ? 'success'
      : status === 'REJECTED' || status === 'ABSENT'
        ? 'danger'
        : status === 'PENDING' || status === 'CLOCKED_IN' || status === 'ON_BREAK'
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

function reviewDialog(kind) {
  return `
    <div class="modal" id="${kind}-review-modal" hidden>
      <div class="modal__backdrop" data-${kind}-cancel></div>
      <div class="modal__panel modal__panel--sm" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2 id="${kind}-review-title">Review request</h2>
          <button type="button" class="icon-btn" data-${kind}-cancel aria-label="Close">${icons.x}</button>
        </div>
        <div class="modal__body">
          <p class="modal__copy" id="${kind}-review-copy"></p>
          <label class="field" id="${kind}-reason-field" hidden>
            <span class="field__label">Rejection reason</span>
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

function actionButtons(id, canApprove) {
  if (!canApprove) return '—';
  return `
    <div class="row-actions">
      <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-approve="${escapeHtml(id)}">Approve</button>
      <button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-reject="${escapeHtml(id)}">Reject</button>
    </div>
  `;
}

/* ─── Timesheet ─────────────────────────────────────────────────────────── */

export function renderTimesheetPage({
  isLoading = false,
  error = null,
  records = [],
  dateFrom = '',
  dateTo = '',
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="employees-toolbar">
      <label class="field">
        <span class="field__label">From</span>
        <input type="date" id="ts-date-from" value="${escapeHtml(dateFrom)}" />
      </label>
      <label class="field">
        <span class="field__label">To</span>
        <input type="date" id="ts-date-to" value="${escapeHtml(dateTo)}" />
      </label>
      <div class="field" style="align-self:end">
        <button type="button" class="ui-btn ui-btn--primary" id="ts-apply">Apply</button>
      </div>
    </div>
  `;

  if (isLoading) body += skeletonTable(8);
  else if (!records.length) {
    body += emptyCard(
      'No attendance records',
      `No punches found for ${dateFrom || '…'} – ${dateTo || '…'}.`,
    );
  } else {
    body += `
      <div class="toolbar-row">
        <p class="toolbar-meta">Showing ${records.length} record${records.length === 1 ? '' : 's'} · ${escapeHtml(dateFrom)} to ${escapeHtml(dateTo)}</p>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th><th>Employee</th><th>Status</th>
                <th>In</th><th>Out</th><th>Worked</th><th>Late / OT</th><th>Shift</th>
              </tr>
            </thead>
            <tbody>
              ${records
                .map(
                  (r) => `
                <tr>
                  <td>${escapeHtml(r.date)}</td>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                  </td>
                  <td>${statusBadge(r.status)}</td>
                  <td>${escapeHtml(formatClock(r.clockInAt))}</td>
                  <td>${escapeHtml(formatClock(r.clockOutAt))}</td>
                  <td>${escapeHtml(formatMinutes(r.totalWorkedMinutes))}</td>
                  <td>${escapeHtml(formatMinutes(r.lateMinutes))} / ${escapeHtml(formatMinutes(r.overtimeMinutes))}</td>
                  <td>${escapeHtml(r.shiftName || '—')}</td>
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

  return pageShell({
    title: 'Timesheet',
    subtitle: 'Org-wide attendance records for the selected period.',
    icon: icons.fileText,
    body,
  });
}

export function bindTimesheetPage(root, { onApply }) {
  if (!root) return () => {};
  const onClick = () => {
    const from = root.querySelector('#ts-date-from')?.value || '';
    const to = root.querySelector('#ts-date-to')?.value || '';
    if (from && to && from > to) {
      window.alert('From date must be on or before To date.');
      return;
    }
    onApply?.({ dateFrom: from, dateTo: to });
  };
  const applyBtn = root.querySelector('#ts-apply');
  applyBtn?.addEventListener('click', onClick);
  return () => applyBtn?.removeEventListener('click', onClick);
}

/* ─── Shifts ────────────────────────────────────────────────────────────── */

function shiftCreateModal() {
  return `
    <div class="modal" id="shift-create-modal" hidden>
      <div class="modal__backdrop" data-shift-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>Add shift</h2>
          <button type="button" class="icon-btn" data-shift-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="shift-create-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Name</span>
            <input name="name" required maxlength="120" placeholder="e.g. Day Shift" />
          </label>
          <label class="field">
            <span class="field__label">Type</span>
            <select name="type" id="shift-type">
              <option value="FIXED">Fixed</option>
              <option value="FLEXIBLE">Flexible</option>
            </select>
          </label>
          <div class="form-grid form-grid--2" id="shift-hours">
            <label class="field">
              <span class="field__label">Start time</span>
              <input name="startTime" type="time" value="09:00" />
            </label>
            <label class="field">
              <span class="field__label">End time</span>
              <input name="endTime" type="time" value="18:00" />
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Break (minutes)</span>
              <input name="breakDurationMinutes" type="number" min="0" value="60" />
            </label>
            <label class="field">
              <span class="field__label">Grace (minutes)</span>
              <input name="gracePeriodMinutes" type="number" min="0" value="0" />
            </label>
          </div>
          <label class="field field--check">
            <input type="checkbox" name="breakIsPaid" />
            <span>Break is paid</span>
          </label>
          <label class="field field--check">
            <input type="checkbox" name="hasNightDifferential" />
            <span>Has night differential</span>
          </label>
          <p class="form-error" id="shift-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-shift-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderShiftsPage({
  isLoading = false,
  error = null,
  shifts = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  if (isLoading) body += skeletonTable(7);
  else if (!shifts.length) {
    body += emptyCard(
      'No shifts yet',
      canManage
        ? 'Create your first shift to assign employee schedules.'
        : 'Ask an HR admin to create shifts for this workspace.',
    );
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Name</th><th>Type</th><th>Hours</th><th>Break</th>
                <th>Grace</th><th>Night diff</th><th>Status</th>
                ${canManage ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${shifts
                .map(
                  (s) => `
                <tr>
                  <td><strong>${escapeHtml(s.name)}</strong></td>
                  <td>${escapeHtml(humanize(s.type))}</td>
                  <td>${
                    s.type === 'FLEXIBLE'
                      ? 'Flexible'
                      : `${escapeHtml(s.startTime || '—')} – ${escapeHtml(s.endTime || '—')}`
                  }</td>
                  <td>${escapeHtml(formatMinutes(s.breakDurationMinutes))}${s.breakIsPaid ? ' · paid' : ''}</td>
                  <td>${escapeHtml(formatMinutes(s.gracePeriodMinutes))}</td>
                  <td>${s.hasNightDifferential ? badge('Yes', 'secondary') : '—'}</td>
                  <td>${s.isActive ? badge('Active', 'success') : badge('Inactive', 'secondary')}</td>
                  ${
                    canManage
                      ? `<td>
                          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-shift-toggle="${escapeHtml(s.id)}" data-active="${s.isActive ? '0' : '1'}">
                            ${s.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>`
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

  if (canManage) body += shiftCreateModal();

  return pageShell({
    title: 'Shifts',
    subtitle: `${shifts.length} shift${shifts.length === 1 ? '' : 's'} in the library`,
    icon: icons.calendarDays,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-shift-create-open>${icons.plus} Add shift</button>`
      : '',
    body,
  });
}

export function bindShiftsPage(root, { onCreate, onToggleActive }) {
  if (!root) return () => {};

  const modal = root.querySelector('#shift-create-modal');
  const form = root.querySelector('#shift-create-form');
  const errorEl = root.querySelector('#shift-create-error');
  const typeSelect = root.querySelector('#shift-type');
  const hoursRow = root.querySelector('#shift-hours');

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

  function syncHoursVisibility() {
    if (!hoursRow || !typeSelect) return;
    hoursRow.hidden = typeSelect.value === 'FLEXIBLE';
  }

  function openModal() {
    setError(null);
    form?.reset();
    if (typeSelect) typeSelect.value = 'FIXED';
    syncHoursVisibility();
    if (modal) modal.hidden = false;
  }

  function closeModal() {
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onTypeChange = () => syncHoursVisibility();
  typeSelect?.addEventListener('change', onTypeChange);

  const onClick = async (event) => {
    if (event.target.closest('[data-shift-create-open]')) {
      openModal();
      return;
    }
    if (event.target.closest('[data-shift-close]')) {
      closeModal();
      return;
    }
    const toggleBtn = event.target.closest('[data-shift-toggle]');
    if (toggleBtn) {
      toggleBtn.disabled = true;
      try {
        await onToggleActive?.(
          toggleBtn.getAttribute('data-shift-toggle'),
          toggleBtn.getAttribute('data-active') === '1',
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
      await onCreate?.(fd);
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
    typeSelect?.removeEventListener('change', onTypeChange);
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
    window.removeEventListener('keydown', onKeyDown);
  };
}

/* ─── Overtime ──────────────────────────────────────────────────────────── */

export function renderOvertimePage({
  isLoading = false,
  error = null,
  requests = [],
  status = 'PENDING',
  canApprove = false,
} = {}) {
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

  if (isLoading) body += skeletonTable(7);
  else if (!requests.length) {
    body += emptyCard('No overtime requests', 'Nothing matches this filter.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Employee</th><th>Date</th><th>Type</th><th>Requested</th><th>Reason</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${requests
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                  </td>
                  <td>${escapeHtml(r.date)}</td>
                  <td>${escapeHtml(humanize(r.overtimeType))}</td>
                  <td>${escapeHtml(formatMinutes(r.requestedMinutes))}</td>
                  <td>${escapeHtml(r.reason || '—')}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>${r.status === 'PENDING' ? actionButtons(r.id, canApprove) : '—'}</td>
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
  body += reviewDialog('ot');

  return pageShell({
    title: 'Overtime Approvals',
    subtitle: 'Review overtime pre-approval requests.',
    icon: icons.hourglass,
    body,
  });
}

/* ─── Corrections ───────────────────────────────────────────────────────── */

export function renderCorrectionsPage({
  isLoading = false,
  error = null,
  requests = [],
  status = 'PENDING',
  canApprove = false,
} = {}) {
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

  if (isLoading) body += skeletonTable(6);
  else if (!requests.length) {
    body += emptyCard('No correction requests', 'Nothing matches this filter.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Employee</th><th>Date</th><th>Corrected In/Out</th><th>Reason</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${requests
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                  </td>
                  <td>${escapeHtml(r.date)}</td>
                  <td>${escapeHtml(formatClock(r.correctedClockIn))} – ${escapeHtml(formatClock(r.correctedClockOut))}</td>
                  <td>${escapeHtml(r.reason || '—')}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>${r.status === 'PENDING' ? actionButtons(r.id, canApprove) : '—'}</td>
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
  body += reviewDialog('corr');

  return pageShell({
    title: 'Corrections',
    subtitle: 'Review attendance correction requests.',
    icon: icons.penLine,
    body,
  });
}

/* ─── Leave requests ────────────────────────────────────────────────────── */

export function renderLeaveRequestsPage({
  isLoading = false,
  error = null,
  requests = [],
  status = 'PENDING',
  year = new Date().getFullYear(),
  canApprove = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="employees-toolbar">
      <label class="field">
        <span class="field__label">Year</span>
        <input type="number" id="leave-req-year" min="2000" max="2100" value="${escapeHtml(String(year))}" />
      </label>
      <div class="field" style="align-self:end">
        <button type="button" class="ui-btn ui-btn--outline" id="leave-req-year-apply">Apply</button>
      </div>
      ${filterChips(
        [
          { value: 'PENDING', label: 'Pending' },
          { value: 'APPROVED', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
          { value: 'CANCELLED', label: 'Cancelled' },
          { value: '', label: 'All' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonTable(8);
  else if (!requests.length) {
    body += emptyCard('No leave requests', 'Nothing matches this filter.');
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th><th>Type</th><th>Dates</th><th>Day</th><th>Days</th>
                <th>Reason</th><th>Status</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${requests
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                  </td>
                  <td>${escapeHtml(humanize(r.leaveType))}${r.isLwop ? ' · LWOP' : ''}</td>
                  <td>${escapeHtml(r.startDate)} → ${escapeHtml(r.endDate)}</td>
                  <td>${escapeHtml(humanize(r.dayType || 'FULL_DAY'))}</td>
                  <td>${escapeHtml(String(r.totalDays))}</td>
                  <td>${escapeHtml(r.reason || '—')}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>${r.status === 'PENDING' ? actionButtons(r.id, canApprove) : '—'}</td>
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
  body += reviewDialog('leave');

  return pageShell({
    title: 'Leave Requests',
    subtitle: 'Approve or reject employee leave applications.',
    icon: icons.umbrella,
    body,
  });
}

export function bindLeaveRequestsExtras(root, { onYearChange }) {
  if (!root) return () => {};
  const applyBtn = root.querySelector('#leave-req-year-apply');
  const onClick = () => {
    const raw = root.querySelector('#leave-req-year')?.value;
    const year = Number(raw);
    if (!Number.isFinite(year) || year < 2000) {
      window.alert('Enter a valid year.');
      return;
    }
    onYearChange?.(year);
  };
  applyBtn?.addEventListener('click', onClick);
  return () => applyBtn?.removeEventListener('click', onClick);
}

/* ─── Leave balances / policy ───────────────────────────────────────────── */

export function renderLeaveBalancesPage({
  isLoading = false,
  error = null,
  balances = [],
  year = new Date().getFullYear(),
  canSync = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="employees-toolbar">
      <label class="field">
        <span class="field__label">Year</span>
        <input type="number" id="leave-bal-year" min="2000" max="2100" value="${escapeHtml(String(year))}" />
      </label>
      <div class="field" style="align-self:end">
        <button type="button" class="ui-btn ui-btn--outline" id="leave-bal-year-apply">Apply</button>
      </div>
    </div>
  `;

  if (isLoading) body += skeletonTable(7);
  else if (!balances.length) {
    body += emptyCard(
      'No leave balances',
      canSync
        ? `No balances for ${year}. Sync from leave policy to generate entitlements.`
        : `No balances found for ${year}.`,
    );
  } else {
    body += `
      <div class="toolbar-row"><p class="toolbar-meta">Year ${escapeHtml(String(year))} · ${balances.length} rows</p></div>
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th><th>Type</th><th>Allocated</th><th>Used</th>
                <th>Pending</th><th>Carry</th><th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              ${balances
                .map(
                  (b) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(b.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(b.employeeNo)}</div>
                  </td>
                  <td>${escapeHtml(humanize(b.leaveType))}</td>
                  <td>${escapeHtml(String(b.allocated))}</td>
                  <td>${escapeHtml(String(b.used))}</td>
                  <td>${escapeHtml(String(b.pending))}</td>
                  <td>${escapeHtml(String(b.carryOver))}</td>
                  <td><strong>${escapeHtml(String(b.remaining))}</strong></td>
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

  return pageShell({
    title: 'Leave Balances',
    subtitle: 'Allocated and remaining leave by employee.',
    icon: icons.calendarCheck,
    actions: canSync
      ? `<button type="button" class="ui-btn ui-btn--primary" id="leave-bal-sync">Sync from policy</button>`
      : '',
    body,
  });
}

export function bindLeaveBalancesPage(root, { onYearChange, onSync }) {
  if (!root) return () => {};

  const onApply = () => {
    const year = Number(root.querySelector('#leave-bal-year')?.value);
    if (!Number.isFinite(year) || year < 2000) {
      window.alert('Enter a valid year.');
      return;
    }
    onYearChange?.(year);
  };

  const applyBtn = root.querySelector('#leave-bal-year-apply');
  const syncBtn = root.querySelector('#leave-bal-sync');

  applyBtn?.addEventListener('click', onApply);

  const onSyncClick = async () => {
    if (!syncBtn) return;
    const year = Number(root.querySelector('#leave-bal-year')?.value) || new Date().getFullYear();
    if (!window.confirm(`Sync leave balances for ${year} from active leave policies? Used/pending days are preserved.`)) {
      return;
    }
    syncBtn.disabled = true;
    try {
      await onSync?.(year);
    } catch (err) {
      window.alert(err?.message || 'Sync failed.');
    } finally {
      syncBtn.disabled = false;
    }
  };
  syncBtn?.addEventListener('click', onSyncClick);

  return () => {
    applyBtn?.removeEventListener('click', onApply);
    syncBtn?.removeEventListener('click', onSyncClick);
  };
}

export function renderLeavePolicyPage({
  isLoading = false,
  error = null,
  policies = [],
  canEdit = false,
} = {}) {
  let body = errorBanner(error);

  if (isLoading) body += skeletonTable(7);
  else if (!policies.length) {
    body += emptyCard(
      'No leave policies',
      'Seed leave policy defaults in PersolHR (setup / seeder), then they appear here.',
    );
  } else if (canEdit) {
    body += `
      <form id="leave-policy-form">
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Employment</th><th>Leave type</th><th>Days / year</th>
                  <th>Paid</th><th>Carry</th><th>Max carry</th><th>Doc</th><th>Active</th>
                </tr>
              </thead>
              <tbody>
                ${policies
                  .map(
                    (p) => `
                  <tr data-policy-id="${escapeHtml(p.id)}">
                    <td>
                      ${escapeHtml(humanize(p.employmentType))}
                      ${p.isMandated ? `<div class="cell-sub">Mandated</div>` : ''}
                    </td>
                    <td>${escapeHtml(humanize(p.leaveType))}</td>
                    <td><input class="table-input" name="daysPerYear" type="number" min="0" step="0.5" value="${escapeHtml(String(p.daysPerYear))}" /></td>
                    <td><input type="checkbox" name="isPaid" ${p.isPaid ? 'checked' : ''} /></td>
                    <td><input type="checkbox" name="isCarryOver" ${p.isCarryOver ? 'checked' : ''} /></td>
                    <td><input class="table-input" name="maxCarryOverDays" type="number" min="0" step="1" value="${escapeHtml(p.maxCarryOverDays ?? '')}" placeholder="—" /></td>
                    <td><input type="checkbox" name="requiresDocument" ${p.requiresDocument ? 'checked' : ''} /></td>
                    <td><input type="checkbox" name="isActive" ${p.isActive ? 'checked' : ''} /></td>
                  </tr>
                `,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
        <p class="form-error" id="leave-policy-form-error" hidden></p>
      </form>
    `;
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employment</th><th>Leave type</th><th>Days / year</th>
                <th>Paid</th><th>Carry over</th><th>Doc</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${policies
                .map(
                  (p) => `
                <tr>
                  <td>
                    ${escapeHtml(humanize(p.employmentType))}
                    ${p.isMandated ? `<div class="cell-sub">Mandated</div>` : ''}
                  </td>
                  <td>${escapeHtml(humanize(p.leaveType))}</td>
                  <td>${escapeHtml(String(p.daysPerYear))}</td>
                  <td>${p.isPaid ? badge('Paid', 'success') : badge('Unpaid', 'secondary')}</td>
                  <td>${p.isCarryOver ? escapeHtml(String(p.maxCarryOverDays ?? 'Yes')) : 'No'}</td>
                  <td>${p.requiresDocument ? 'Required' : '—'}</td>
                  <td>${p.isActive ? badge('Active', 'success') : badge('Inactive', 'secondary')}</td>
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

  return pageShell({
    title: 'Leave Policy',
    subtitle: 'Default leave entitlements by employment type.',
    icon: icons.scrollText,
    actions: canEdit
      ? `<button type="submit" form="leave-policy-form" class="ui-btn ui-btn--primary" id="leave-policy-save">Save changes</button>`
      : '',
    body,
  });
}

export function bindLeavePolicyPage(root, { onSave }) {
  if (!root) return () => {};
  const form = root.querySelector('#leave-policy-form');
  const errorEl = root.querySelector('#leave-policy-form-error');

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    const saveBtn = root.querySelector('#leave-policy-save');
    if (saveBtn) saveBtn.disabled = true;
    try {
      const updates = [...form.querySelectorAll('tr[data-policy-id]')].map((tr) => ({
        id: tr.getAttribute('data-policy-id'),
        daysPerYear: tr.querySelector('[name="daysPerYear"]')?.value,
        isPaid: tr.querySelector('[name="isPaid"]')?.checked,
        isCarryOver: tr.querySelector('[name="isCarryOver"]')?.checked,
        maxCarryOverDays: tr.querySelector('[name="maxCarryOverDays"]')?.value,
        requiresDocument: tr.querySelector('[name="requiresDocument"]')?.checked,
        isActive: tr.querySelector('[name="isActive"]')?.checked,
      }));
      await onSave?.(updates);
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err?.message || 'Save failed.';
        errorEl.hidden = false;
      } else {
        window.alert(err?.message || 'Save failed.');
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };
  form?.addEventListener('submit', onSubmit);
  return () => form?.removeEventListener('submit', onSubmit);
}

/* ─── Shared review binding + loaders ───────────────────────────────────── */

function bindReviewQueue(root, {
  kind,
  onApprove,
  onReject,
  onFilter,
  onRefresh,
}) {
  if (!root) return () => {};

  const modal = root.querySelector(`#${kind}-review-modal`);
  const titleEl = root.querySelector(`#${kind}-review-title`);
  const copyEl = root.querySelector(`#${kind}-review-copy`);
  const reasonField = root.querySelector(`#${kind}-reason-field`);
  const reasonInput = root.querySelector(`#${kind}-reason-input`);
  const errorEl = root.querySelector(`#${kind}-review-error`);
  const confirmBtn = root.querySelector(`#${kind}-review-confirm`);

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
      titleEl.textContent = action === 'approve' ? 'Approve request?' : 'Reject request?';
    }
    if (copyEl) {
      copyEl.textContent =
        action === 'approve'
          ? 'This will mark the request as approved.'
          : 'This will mark the request as rejected.';
    }
    if (reasonField) reasonField.hidden = action !== 'reject';
    if (reasonInput) reasonInput.value = '';
    if (modal) modal.hidden = false;
  }

  function closeReview() {
    pending = null;
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onClick = async (event) => {
    const filterBtn = event.target.closest('[data-filter-status]');
    if (filterBtn) {
      onFilter?.(filterBtn.getAttribute('data-filter-status') ?? '');
      return;
    }
    if (event.target.closest(`[data-${kind}-cancel]`)) {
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
      if (pending.action === 'approve') await onApprove?.(pending.id);
      else await onReject?.(pending.id, reasonInput?.value ?? '');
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

function createSimpleLoader({
  getPageRoot,
  isActiveRoute,
  fetchData,
  render,
  bind,
  initialExtra = {},
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let extra = { ...initialExtra };

  async function load(force = false, nextExtra = null) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    if (nextExtra) extra = { ...extra, ...nextExtra };

    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = render({ ...cache, ...extra });
      unbind = bind?.(pageRoot, { ...extra, reload: load }) ?? null;
      return;
    }

    pageRoot.innerHTML = render({ isLoading: true, ...extra });
    try {
      const data = await fetchData(extra);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = render({ ...cache, ...extra });
      unbind = bind?.(pageRoot, { ...extra, reload: load }) ?? null;
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load data. Re-run supabase/desktop-auth-grants.sql for attendance/leave tables.'
          : err?.message || 'Failed to load.';
      cache = { error: message };
      pageRoot.innerHTML = render({ ...cache, ...extra, isLoading: false });
      console.error('[hr-people]', err);
    }
  }

  return {
    load: (opts) => load(Boolean(opts?.force), opts?.extra ?? null),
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

export function createHrPeopleLoaders({
  getPageRoot,
  parseRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  const canApproveAtt = canApproveAttendance(tenantRole);
  const canApproveLv = canApproveLeave(tenantRole);
  const canEditPolicy = canEditLeavePolicy(tenantRole);
  const canSyncBalances = canSyncLeaveBalances(tenantRole);
  const canManageShift = canManageShifts(tenantRole);
  const defaultMonth = monthRange();
  const currentYear = new Date().getFullYear();

  const timesheet = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'attendance/timesheet',
    initialExtra: {
      dateFrom: defaultMonth.from,
      dateTo: defaultMonth.to,
    },
    fetchData: async (extra) =>
      fetchTimesheet(tenantId, {
        dateFrom: extra.dateFrom,
        dateTo: extra.dateTo,
      }),
    render: renderTimesheetPage,
    bind: (root, ctx) =>
      bindTimesheetPage(root, {
        onApply: ({ dateFrom, dateTo }) =>
          ctx.reload({ force: true, extra: { dateFrom, dateTo } }),
      }),
  });

  const shifts = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'attendance/shifts',
    fetchData: async () => ({
      shifts: await fetchShifts(tenantId),
      canManage: canManageShift,
    }),
    render: (state) =>
      renderShiftsPage({
        ...state,
        canManage: canManageShift,
      }),
    bind: (root, ctx) =>
      bindShiftsPage(root, {
        onCreate: async (fd) => {
          await createShift({
            tenantId,
            name: String(fd.get('name') || ''),
            type: String(fd.get('type') || 'FIXED'),
            startTime: String(fd.get('startTime') || '') || null,
            endTime: String(fd.get('endTime') || '') || null,
            breakDurationMinutes: fd.get('breakDurationMinutes'),
            breakIsPaid: fd.get('breakIsPaid') === 'on',
            gracePeriodMinutes: fd.get('gracePeriodMinutes'),
            hasNightDifferential: fd.get('hasNightDifferential') === 'on',
          });
          await ctx.reload({ force: true });
        },
        onToggleActive: async (id, isActive) => {
          await setShiftActive(id, tenantId, isActive);
          await ctx.reload({ force: true });
        },
      }),
  });

  const overtime = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'attendance/overtime',
    initialExtra: { status: 'PENDING' },
    fetchData: async (extra) => ({
      requests: await fetchOvertimeRequests(tenantId, {
        status: extra.status || undefined,
      }),
      canApprove: canApproveAtt,
    }),
    render: (state) =>
      renderOvertimePage({
        ...state,
        status: state.status ?? 'PENDING',
        canApprove: canApproveAtt,
      }),
    bind: (root, ctx) =>
      bindReviewQueue(root, {
        kind: 'ot',
        onFilter: (status) =>
          ctx.reload({ force: true, extra: { status } }),
        onApprove: (id) =>
          reviewOvertimeRequest({ id, tenantId, userId, action: 'approve' }),
        onReject: (id, rejectionReason) =>
          reviewOvertimeRequest({
            id,
            tenantId,
            userId,
            action: 'reject',
            rejectionReason,
          }),
        onRefresh: () => ctx.reload({ force: true }),
      }),
  });

  const corrections = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'attendance/corrections',
    initialExtra: { status: 'PENDING' },
    fetchData: async (extra) => ({
      requests: await fetchCorrectionRequests(tenantId, {
        status: extra.status || undefined,
      }),
      canApprove: canApproveAtt,
    }),
    render: (state) =>
      renderCorrectionsPage({
        ...state,
        status: state.status ?? 'PENDING',
        canApprove: canApproveAtt,
      }),
    bind: (root, ctx) =>
      bindReviewQueue(root, {
        kind: 'corr',
        onFilter: (status) =>
          ctx.reload({ force: true, extra: { status } }),
        onApprove: (id) =>
          reviewCorrectionRequest({ id, tenantId, userId, action: 'approve' }),
        onReject: (id, reviewNotes) =>
          reviewCorrectionRequest({
            id,
            tenantId,
            userId,
            action: 'reject',
            reviewNotes,
          }),
        onRefresh: () => ctx.reload({ force: true }),
      }),
  });

  const leaveRequests = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'leave/requests',
    initialExtra: { status: 'PENDING', year: currentYear },
    fetchData: async (extra) => ({
      requests: await fetchLeaveRequests(tenantId, {
        status: extra.status || undefined,
        year: extra.year || currentYear,
      }),
      canApprove: canApproveLv,
    }),
    render: (state) =>
      renderLeaveRequestsPage({
        ...state,
        status: state.status ?? 'PENDING',
        year: state.year ?? currentYear,
        canApprove: canApproveLv,
      }),
    bind: (root, ctx) => {
      const unYear = bindLeaveRequestsExtras(root, {
        onYearChange: (year) =>
          ctx.reload({ force: true, extra: { year } }),
      });
      const unReview = bindReviewQueue(root, {
        kind: 'leave',
        onFilter: (status) =>
          ctx.reload({ force: true, extra: { status } }),
        onApprove: (id) =>
          reviewLeaveRequest({ id, tenantId, userId, action: 'approve' }),
        onReject: (id, rejectionReason) =>
          reviewLeaveRequest({
            id,
            tenantId,
            userId,
            action: 'reject',
            rejectionReason,
          }),
        onRefresh: () => ctx.reload({ force: true }),
      });
      return () => {
        unYear?.();
        unReview?.();
      };
    },
  });

  const leaveBalances = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'leave/balances',
    initialExtra: { year: currentYear },
    fetchData: async (extra) => ({
      balances: await fetchLeaveBalances(tenantId, {
        year: extra.year || currentYear,
      }),
      year: extra.year || currentYear,
      canSync: canSyncBalances,
    }),
    render: (state) =>
      renderLeaveBalancesPage({
        ...state,
        year: state.year ?? currentYear,
        canSync: canSyncBalances,
      }),
    bind: (root, ctx) =>
      bindLeaveBalancesPage(root, {
        onYearChange: (year) =>
          ctx.reload({ force: true, extra: { year } }),
        onSync: async (year) => {
          await syncLeaveBalancesFromPolicy(tenantId, year);
          await ctx.reload({ force: true, extra: { year } });
        },
      }),
  });

  const leavePolicy = createSimpleLoader({
    getPageRoot,
    isActiveRoute: () => parseRoute() === 'leave/policy',
    fetchData: async () => ({
      policies: await fetchLeavePolicies(tenantId),
      canEdit: canEditPolicy,
    }),
    render: (state) =>
      renderLeavePolicyPage({
        ...state,
        canEdit: canEditPolicy,
      }),
    bind: (root, ctx) =>
      bindLeavePolicyPage(root, {
        onSave: async (updates) => {
          await updateLeavePolicies(tenantId, updates);
          await ctx.reload({ force: true });
        },
      }),
  });

  const byRoute = {
    employees: createEmployeesLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'employees',
      tenantId,
      tenantRole,
    }),
    'organization/org-chart': createOrgChartLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'organization/org-chart',
      tenantId,
    }),
    'organization/departments': createDepartmentsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'organization/departments',
      tenantId,
      tenantRole,
    }),
    'organization/teams': createTeamsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'organization/teams',
      tenantId,
      tenantRole,
    }),
    'organization/positions': createPositionsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'organization/positions',
      tenantId,
      tenantRole,
    }),
    'attendance/timesheet': timesheet,
    'attendance/shifts': shifts,
    'attendance/overtime': overtime,
    'attendance/corrections': corrections,
    'leave/requests': leaveRequests,
    'leave/balances': leaveBalances,
    'leave/policy': leavePolicy,
    'hr-requests/profiles': createProfileRequestsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'hr-requests/profiles',
      tenantId,
      userId,
      tenantRole,
    }),
    'hr-requests/documents': createDocumentRequestsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'hr-requests/documents',
      tenantId,
      userId,
      tenantRole,
    }),
    payroll: createPayrollLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll',
      tenantId,
      userId,
      tenantRole,
    }),
    'payroll/contributions': createContributionsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/contributions',
      tenantId,
    }),
    'payroll/loans': createLoansLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/loans',
      tenantId,
      userId,
      tenantRole,
    }),
    'payroll/outsourcing': createOutsourcingLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/outsourcing',
      tenantId,
      userId,
      tenantRole,
    }),
    'payroll/reports': createReportsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/reports',
      tenantId,
    }),
    'payroll/settings': createPayrollSettingsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/settings',
      tenantId,
      tenantRole,
    }),
    'payroll/pay-templates': createPayTemplatesLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'payroll/pay-templates',
      tenantId,
      tenantRole,
    }),
    'recruitment/requisitions': createRequisitionsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'recruitment/requisitions',
      tenantId,
      userId,
      tenantRole,
    }),
    'recruitment/postings': createPostingsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'recruitment/postings',
      tenantId,
      userId,
      tenantRole,
    }),
    careers: createCareersLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'careers',
      tenantId,
    }),
    'recruitment/candidates': createCandidatesLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'recruitment/candidates',
      tenantId,
      tenantRole,
    }),
    'recruitment/referrals': createReferralsLoader({
      getPageRoot,
      isActiveRoute: () => parseRoute() === 'recruitment/referrals',
      tenantId,
      userId,
      tenantRole,
    }),
  };

  return {
    byRoute,
    canViewAttendanceAdmin: canViewAttendanceAdmin(tenantRole),
    canViewLeaveAdmin: canViewLeaveAdmin(tenantRole),
    invalidateAll() {
      Object.values(byRoute).forEach((l) => l.invalidate());
    },
    destroy() {
      Object.values(byRoute).forEach((l) => l.destroy());
    },
  };
}
