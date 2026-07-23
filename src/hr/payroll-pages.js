import { icons } from '../employee/icons.js';
import {
  canManagePayroll,
  createLoan,
  createPayrollPeriod,
  fetchActiveEmployeesForLoan,
  fetchGovernmentContributions,
  fetchLoans,
  fetchPayrollPeriods,
  fetchPeriodPayslips,
  formatMoney,
  transitionPayrollPeriod,
  updateLoanStatus,
} from '../lib/hr-payroll.js';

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

function periodStatusBadge(status) {
  const variant =
    status === 'RELEASED'
      ? 'success'
      : status === 'APPROVED' || status === 'PROCESSED'
        ? 'secondary'
        : status === 'PROCESSING'
          ? 'default'
          : 'secondary';
  return badge(humanize(status), variant);
}

function loanStatusBadge(status) {
  const variant =
    status === 'ACTIVE'
      ? 'success'
      : status === 'FULLY_PAID'
        ? 'secondary'
        : status === 'CANCELLED' || status === 'DEFAULTED'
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
  return `
    <div class="card">
      <div class="skeleton-line" style="width:40%;margin-bottom:1rem"></div>
      <div class="skeleton-line" style="margin-bottom:0.5rem"></div>
      <div class="skeleton-line" style="margin-bottom:0.5rem"></div>
      <div class="skeleton-line" style="width:70%"></div>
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

/* ─── Payroll periods ───────────────────────────────────────────────────── */

function periodCreateModal() {
  return `
    <div class="modal" id="payroll-create-modal" hidden>
      <div class="modal__backdrop" data-payroll-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>New payroll period</h2>
          <button type="button" class="icon-btn" data-payroll-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="payroll-create-form" class="modal__body" novalidate>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Period start</span>
              <input name="periodStart" type="date" required />
            </label>
            <label class="field">
              <span class="field__label">Period end</span>
              <input name="periodEnd" type="date" required />
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Pay date</span>
              <input name="payDate" type="date" />
            </label>
            <label class="field">
              <span class="field__label">Run type</span>
              <select name="runType">
                <option value="REGULAR">Regular</option>
                <option value="OFF_CYCLE">Off cycle</option>
                <option value="BONUS">Bonus</option>
                <option value="FINAL_PAY">Final pay</option>
                <option value="ADJUSTMENT">Adjustment</option>
              </select>
            </label>
          </div>
          <label class="field">
            <span class="field__label">Notes (optional)</span>
            <input name="notes" maxlength="200" placeholder="Optional note" />
          </label>
          <p class="field-hint">Includes all active employees. Run Compute in PersolHR web to generate payslips.</p>
          <p class="form-error" id="payroll-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-payroll-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderPayrollPage({
  isLoading = false,
  error = null,
  periods = [],
  year = new Date().getFullYear(),
  selectedId = null,
  payslips = [],
  payslipsLoading = false,
  canManage = false,
} = {}) {
  const selected = periods.find((p) => p.id === selectedId) || null;
  let body = errorBanner(error);
  body += `
    <div class="employees-toolbar">
      <label class="field">
        <span class="field__label">Year</span>
        <input type="number" id="payroll-year" min="2000" max="2100" value="${escapeHtml(String(year))}" />
      </label>
      <div class="field" style="align-self:end">
        <button type="button" class="ui-btn ui-btn--outline" id="payroll-year-apply">Apply</button>
      </div>
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!periods.length) {
    body += emptyCard(
      'No payroll periods',
      canManage
        ? `No periods for ${year}. Create a draft run to get started.`
        : `No periods found for ${year}.`,
    );
  } else {
    body += `
      <div class="employees-layout${selected ? ' has-detail' : ''}">
        <div class="list-stack">
          ${periods
            .map(
              (p) => `
            <article class="list-card list-card--row${selectedId === p.id ? ' is-selected' : ''}">
              <div>
                <h3>${escapeHtml(formatDate(p.periodStart))} – ${escapeHtml(formatDate(p.periodEnd))}</h3>
                <p class="list-card__meta">
                  ${escapeHtml(humanize(p.runType))}
                  ${p.selectionLabel ? ` · ${escapeHtml(p.selectionLabel)}` : ''}
                  · Pay ${escapeHtml(formatDate(p.payDate))}
                </p>
                <p class="list-card__meta">
                  ${escapeHtml(String(p.employeeCount))} employees
                  ${p.payslipCount ? ` · Gross ${escapeHtml(formatMoney(p.totalGross))} · Net ${escapeHtml(formatMoney(p.totalNet))}` : ''}
                </p>
              </div>
              <div class="row-actions">
                ${periodStatusBadge(p.status)}
                <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-payroll-open="${escapeHtml(p.id)}">
                  ${selectedId === p.id ? 'Hide' : 'View'}
                </button>
              </div>
            </article>
          `,
            )
            .join('')}
        </div>
        ${
          selected
            ? `
          <aside class="employee-detail payroll-detail">
            <div class="employee-detail__head">
              <div>
                <h2>${escapeHtml(formatDate(selected.periodStart))} – ${escapeHtml(formatDate(selected.periodEnd))}</h2>
                <p>${escapeHtml(humanize(selected.runType))} · ${periodStatusBadge(selected.status)}</p>
              </div>
              <button type="button" class="icon-btn" data-payroll-close-detail aria-label="Close">${icons.x}</button>
            </div>
            <dl class="employee-detail__grid">
              <div><dt>Pay date</dt><dd>${escapeHtml(formatDate(selected.payDate))}</dd></div>
              <div><dt>Employees</dt><dd>${escapeHtml(String(selected.employeeCount))}</dd></div>
              <div><dt>Gross</dt><dd>${escapeHtml(formatMoney(selected.totalGross))}</dd></div>
              <div><dt>Net</dt><dd>${escapeHtml(formatMoney(selected.totalNet))}</dd></div>
            </dl>
            ${
              canManage
                ? `
              <div class="row-actions" style="margin-top:0.85rem;flex-wrap:wrap">
                ${
                  selected.status === 'DRAFT' || selected.status === 'PROCESSING'
                    ? `<button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-payroll-compute-hint>Compute in web</button>`
                    : ''
                }
                ${
                  selected.status === 'PROCESSED'
                    ? `<button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-payroll-approve="${escapeHtml(selected.id)}">Approve</button>`
                    : ''
                }
                ${
                  selected.status === 'APPROVED'
                    ? `<button type="button" class="ui-btn ui-btn--primary ui-btn--sm" data-payroll-release="${escapeHtml(selected.id)}">Release</button>`
                    : ''
                }
              </div>
            `
                : ''
            }
            <h3 class="payroll-detail__title">Payslips</h3>
            ${
              payslipsLoading
                ? '<p class="cell-sub">Loading payslips…</p>'
                : !payslips.length
                  ? '<p class="cell-sub">No payslips yet. Compute this period in PersolHR web.</p>'
                  : `
                <div class="table-wrap table-wrap--nested">
                  <table class="data-table data-table--compact">
                    <thead>
                      <tr><th>Employee</th><th>Days</th><th>Gross</th><th>Deductions</th><th>Net</th></tr>
                    </thead>
                    <tbody>
                      ${payslips
                        .map(
                          (s) => `
                        <tr>
                          <td>
                            <strong>${escapeHtml(s.employeeName)}</strong>
                            <div class="cell-sub">${escapeHtml(s.employeeNo)}</div>
                          </td>
                          <td>${escapeHtml(String(s.daysWorked))}</td>
                          <td>${escapeHtml(formatMoney(s.grossPay))}</td>
                          <td>${escapeHtml(formatMoney(s.totalDeductions))}</td>
                          <td><strong>${escapeHtml(formatMoney(s.netPay))}</strong></td>
                        </tr>
                      `,
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              `
            }
          </aside>
        `
            : ''
        }
      </div>
    `;
  }

  if (canManage) body += periodCreateModal();

  return pageShell({
    title: 'Payroll',
    subtitle: 'Pay runs and payslips for this workspace.',
    icon: icons.dollarSign,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-payroll-create-open>${icons.plus} New period</button>`
      : '',
    body,
  });
}

export function bindPayrollPage(root, {
  onYearChange,
  onSelect,
  onCloseDetail,
  onCreate,
  onApprove,
  onRelease,
}) {
  if (!root) return () => {};

  const modal = root.querySelector('#payroll-create-modal');
  const form = root.querySelector('#payroll-create-form');
  const errorEl = root.querySelector('#payroll-create-error');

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

  const onClick = async (event) => {
    if (event.target.closest('#payroll-year-apply')) {
      const year = Number(root.querySelector('#payroll-year')?.value);
      if (!Number.isFinite(year) || year < 2000) {
        window.alert('Enter a valid year.');
        return;
      }
      onYearChange?.(year);
      return;
    }
    if (event.target.closest('[data-payroll-create-open]')) {
      openModal();
      return;
    }
    if (event.target.closest('[data-payroll-close]')) {
      closeModal();
      return;
    }
    if (event.target.closest('[data-payroll-close-detail]')) {
      onCloseDetail?.();
      return;
    }
    if (event.target.closest('[data-payroll-compute-hint]')) {
      window.alert(
        'Payroll compute (payslips + gov contributions + loan deductions) runs in PersolHR web. Create the period here, then compute there.',
      );
      return;
    }
    const openBtn = event.target.closest('[data-payroll-open]');
    if (openBtn) {
      onSelect?.(openBtn.getAttribute('data-payroll-open'));
      return;
    }
    const approveBtn = event.target.closest('[data-payroll-approve]');
    if (approveBtn) {
      if (!window.confirm('Approve this processed payroll period?')) return;
      approveBtn.disabled = true;
      try {
        await onApprove?.(approveBtn.getAttribute('data-payroll-approve'));
      } catch (err) {
        window.alert(err?.message || 'Approve failed.');
        approveBtn.disabled = false;
      }
      return;
    }
    const releaseBtn = event.target.closest('[data-payroll-release]');
    if (releaseBtn) {
      if (!window.confirm('Release this payroll? Employees will see their payslips.')) return;
      releaseBtn.disabled = true;
      try {
        await onRelease?.(releaseBtn.getAttribute('data-payroll-release'));
      } catch (err) {
        window.alert(err?.message || 'Release failed.');
        releaseBtn.disabled = false;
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
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
    window.removeEventListener('keydown', onKeyDown);
  };
}

export function createPayrollLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let year = new Date().getFullYear();
  let selectedId = null;
  let payslips = [];
  let payslipsLoading = false;
  const canManage = canManagePayroll(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderPayrollPage({
      ...cache,
      year,
      selectedId,
      payslips,
      payslipsLoading,
      canManage,
    });
    unbind?.();
    unbind = bindPayrollPage(pageRoot, {
      onYearChange: (y) => {
        year = y;
        selectedId = null;
        payslips = [];
        cache = null;
        void load(true);
      },
      onSelect: async (id) => {
        if (id === selectedId) {
          selectedId = null;
          payslips = [];
          paint();
          return;
        }
        selectedId = id;
        payslipsLoading = true;
        paint();
        try {
          payslips = await fetchPeriodPayslips(tenantId, id);
        } catch (err) {
          console.error('[payroll payslips]', err);
          payslips = [];
          window.alert(err?.message || 'Failed to load payslips.');
        } finally {
          payslipsLoading = false;
          if (isActiveRoute()) paint();
        }
      },
      onCloseDetail: () => {
        selectedId = null;
        payslips = [];
        paint();
      },
      onCreate: async (fd) => {
        await createPayrollPeriod({
          tenantId,
          periodStart: String(fd.get('periodStart') || ''),
          periodEnd: String(fd.get('periodEnd') || ''),
          payDate: String(fd.get('payDate') || '') || null,
          runType: String(fd.get('runType') || 'REGULAR'),
          notes: String(fd.get('notes') || '') || null,
        });
        cache = null;
        await load(true);
      },
      onApprove: async (id) => {
        await transitionPayrollPeriod({
          id,
          tenantId,
          userId,
          action: 'approve',
        });
        cache = null;
        await load(true);
      },
      onRelease: async (id) => {
        await transitionPayrollPeriod({
          id,
          tenantId,
          userId,
          action: 'release',
        });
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

    pageRoot.innerHTML = renderPayrollPage({
      isLoading: true,
      year,
      canManage,
    });

    try {
      const periods = await fetchPayrollPeriods(tenantId, { year });
      if (req !== requestId || !isActiveRoute()) return;
      cache = { periods, error: null };
      if (selectedId && !periods.some((p) => p.id === selectedId)) {
        selectedId = null;
        payslips = [];
      }
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load payroll. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load payroll.';
      cache = { periods: [], error: message };
      paint();
      console.error('[payroll]', err);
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

/* ─── Gov contributions ─────────────────────────────────────────────────── */

export function renderContributionsPage({
  isLoading = false,
  error = null,
  periods = [],
  periodId = '',
  rows = [],
  totals = null,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="employees-toolbar">
      <label class="field" style="min-width:16rem">
        <span class="field__label">Payroll period</span>
        <select id="contrib-period">
          <option value="">Select a period…</option>
          ${periods
            .map(
              (p) => `
            <option value="${escapeHtml(p.id)}" ${p.id === periodId ? 'selected' : ''}>
              ${escapeHtml(formatDate(p.periodStart))} – ${escapeHtml(formatDate(p.periodEnd))} (${escapeHtml(humanize(p.status))})
            </option>
          `,
            )
            .join('')}
        </select>
      </label>
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!periodId) {
    body += emptyCard(
      'Select a payroll period',
      'Contribution rows appear after a period is computed in PersolHR.',
    );
  } else if (!rows.length) {
    body += emptyCard(
      'No contributions for this period',
      'Compute the pay run in PersolHR web to generate SSS / PhilHealth / Pag-IBIG rows.',
    );
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table data-table--compact">
            <thead>
              <tr>
                <th>Employee</th>
                <th>SSS EE</th><th>SSS ER</th>
                <th>MPF EE</th><th>MPF ER</th>
                <th>PH EE</th><th>PH ER</th>
                <th>PI EE</th><th>PI ER</th>
                <th>Total EE</th><th>Total ER</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(r.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(r.employeeNo)}</div>
                  </td>
                  <td>${escapeHtml(formatMoney(r.sssEe))}</td>
                  <td>${escapeHtml(formatMoney(r.sssEr))}</td>
                  <td>${escapeHtml(formatMoney(r.sssMpfEe))}</td>
                  <td>${escapeHtml(formatMoney(r.sssMpfEr))}</td>
                  <td>${escapeHtml(formatMoney(r.philhealthEe))}</td>
                  <td>${escapeHtml(formatMoney(r.philhealthEr))}</td>
                  <td>${escapeHtml(formatMoney(r.pagibigEe))}</td>
                  <td>${escapeHtml(formatMoney(r.pagibigEr))}</td>
                  <td><strong>${escapeHtml(formatMoney(r.totalEe))}</strong></td>
                  <td><strong>${escapeHtml(formatMoney(r.totalEr))}</strong></td>
                </tr>
              `,
                )
                .join('')}
            </tbody>
            ${
              totals
                ? `
              <tfoot>
                <tr>
                  <th>Totals</th>
                  <th>${escapeHtml(formatMoney(totals.sssEe))}</th>
                  <th>${escapeHtml(formatMoney(totals.sssEr))}</th>
                  <th>${escapeHtml(formatMoney(totals.sssMpfEe))}</th>
                  <th>${escapeHtml(formatMoney(totals.sssMpfEr))}</th>
                  <th>${escapeHtml(formatMoney(totals.philhealthEe))}</th>
                  <th>${escapeHtml(formatMoney(totals.philhealthEr))}</th>
                  <th>${escapeHtml(formatMoney(totals.pagibigEe))}</th>
                  <th>${escapeHtml(formatMoney(totals.pagibigEr))}</th>
                  <th>${escapeHtml(formatMoney(totals.totalEe))}</th>
                  <th>${escapeHtml(formatMoney(totals.totalEr))}</th>
                </tr>
              </tfoot>
            `
                : ''
            }
          </table>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Gov Contributions',
    subtitle: 'SSS, PhilHealth, and Pag-IBIG per payroll period.',
    icon: icons.landmark,
    body,
  });
}

export function createContributionsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
}) {
  let requestId = 0;
  let unbind = null;
  let periods = [];
  let periodId = '';
  let cache = null;

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    pageRoot.innerHTML = renderContributionsPage({
      ...(cache || { rows: [], totals: null }),
      periods,
      periodId,
    });
    unbind?.();
    const select = pageRoot.querySelector('#contrib-period');
    const onChange = () => {
      periodId = select?.value || '';
      cache = null;
      void load(true);
    };
    select?.addEventListener('change', onChange);
    unbind = () => select?.removeEventListener('change', onChange);
  }

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    const req = ++requestId;

    pageRoot.innerHTML = renderContributionsPage({
      isLoading: true,
      periods,
      periodId,
    });

    try {
      if (!periods.length || force) {
        periods = await fetchPayrollPeriods(tenantId, {
          year: new Date().getFullYear(),
        });
        // Also include prior year for late periods
        const prev = await fetchPayrollPeriods(tenantId, {
          year: new Date().getFullYear() - 1,
        });
        const map = new Map([...prev, ...periods].map((p) => [p.id, p]));
        periods = [...map.values()].sort((a, b) =>
          String(b.periodStart).localeCompare(String(a.periodStart)),
        );
        if (!periodId && periods.length) {
          const computed = periods.find((p) =>
            ['PROCESSED', 'APPROVED', 'RELEASED'].includes(p.status),
          );
          periodId = computed?.id || periods[0].id;
        }
      }

      if (periodId) {
        cache = {
          ...(await fetchGovernmentContributions(tenantId, periodId)),
          error: null,
        };
      } else {
        cache = { rows: [], totals: null, error: null };
      }

      if (req !== requestId || !isActiveRoute()) return;
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load contributions. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load contributions.';
      cache = { rows: [], totals: null, error: message };
      paint();
      console.error('[contributions]', err);
    }
  }

  return {
    load: (opts) => load(Boolean(opts?.force)),
    invalidate() {
      cache = null;
      periods = [];
    },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
    },
  };
}

/* ─── Loans ─────────────────────────────────────────────────────────────── */

function loanCreateModal(employees) {
  return `
    <div class="modal" id="loan-create-modal" hidden>
      <div class="modal__backdrop" data-loan-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>New loan</h2>
          <button type="button" class="icon-btn" data-loan-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="loan-create-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Employee</span>
            <select name="employeeId" required>
              <option value="">Select employee</option>
              ${(employees || [])
                .map(
                  (e) =>
                    `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.employeeNo)})</option>`,
                )
                .join('')}
            </select>
          </label>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Type</span>
              <select name="loanType" required>
                <option value="SSS">SSS</option>
                <option value="PAGIBIG">Pag-IBIG</option>
                <option value="COMPANY">Company</option>
              </select>
            </label>
            <label class="field">
              <span class="field__label">Reference no.</span>
              <input name="referenceNo" maxlength="80" placeholder="Optional" />
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Principal</span>
              <input name="principalAmount" type="number" min="1" step="0.01" required />
            </label>
            <label class="field">
              <span class="field__label">Monthly amortization</span>
              <input name="monthlyAmortization" type="number" min="1" step="0.01" required />
            </label>
          </div>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Start date</span>
              <input name="startDate" type="date" required />
            </label>
            <label class="field">
              <span class="field__label">Installments</span>
              <input name="totalInstallments" type="number" min="1" step="1" value="12" required />
            </label>
          </div>
          <label class="field">
            <span class="field__label">Notes (optional)</span>
            <input name="notes" maxlength="200" />
          </label>
          <p class="form-error" id="loan-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-loan-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderLoansPage({
  isLoading = false,
  error = null,
  loans = [],
  status = 'ACTIVE',
  employees = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      ${filterChips(
        [
          { value: 'ACTIVE', label: 'Active' },
          { value: 'FULLY_PAID', label: 'Fully paid' },
          { value: 'CANCELLED', label: 'Cancelled' },
          { value: '', label: 'All' },
        ],
        status,
      )}
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!loans.length) {
    body += emptyCard(
      'No loans found',
      canManage
        ? 'Create a loan to deduct amortizations on the next payroll compute.'
        : 'No loans match this filter.',
    );
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th><th>Type</th><th>Principal</th>
                <th>Monthly</th><th>Paid</th><th>Balance</th>
                <th>Progress</th><th>Status</th>
                ${canManage ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${loans
                .map(
                  (l) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(l.employeeName)}</strong>
                    <div class="cell-sub">${escapeHtml(l.employeeNo)}${l.referenceNo ? ` · ${escapeHtml(l.referenceNo)}` : ''}</div>
                  </td>
                  <td>${escapeHtml(humanize(l.loanType))}</td>
                  <td>${escapeHtml(formatMoney(l.principalAmount))}</td>
                  <td>${escapeHtml(formatMoney(l.monthlyAmortization))}</td>
                  <td>${escapeHtml(formatMoney(l.totalPaid))}</td>
                  <td><strong>${escapeHtml(formatMoney(l.remainingBalance))}</strong></td>
                  <td>${escapeHtml(String(l.paidInstallments))}/${escapeHtml(String(l.totalInstallments))}</td>
                  <td>${loanStatusBadge(l.status)}</td>
                  ${
                    canManage && l.status === 'ACTIVE'
                      ? `<td>
                          <div class="row-actions">
                            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-loan-status="${escapeHtml(l.id)}" data-next="FULLY_PAID">Mark paid</button>
                            <button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-loan-status="${escapeHtml(l.id)}" data-next="CANCELLED">Cancel</button>
                          </div>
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

  if (canManage) body += loanCreateModal(employees);

  return pageShell({
    title: 'Loans',
    subtitle: 'SSS, Pag-IBIG, and company salary loans.',
    icon: icons.wallet,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-loan-create-open>${icons.plus} New loan</button>`
      : '',
    body,
  });
}

export function bindLoansPage(root, { onFilter, onCreate, onStatus }) {
  if (!root) return () => {};
  const modal = root.querySelector('#loan-create-modal');
  const form = root.querySelector('#loan-create-form');
  const errorEl = root.querySelector('#loan-create-error');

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

  const onClick = async (event) => {
    const filterBtn = event.target.closest('[data-filter-status]');
    if (filterBtn) {
      onFilter?.(filterBtn.getAttribute('data-filter-status') ?? '');
      return;
    }
    if (event.target.closest('[data-loan-create-open]')) {
      openModal();
      return;
    }
    if (event.target.closest('[data-loan-close]')) {
      closeModal();
      return;
    }
    const statusBtn = event.target.closest('[data-loan-status]');
    if (statusBtn) {
      const next = statusBtn.getAttribute('data-next');
      const label = next === 'FULLY_PAID' ? 'mark as fully paid' : 'cancel';
      if (!window.confirm(`Are you sure you want to ${label} this loan?`)) return;
      statusBtn.disabled = true;
      try {
        await onStatus?.(statusBtn.getAttribute('data-loan-status'), next);
      } catch (err) {
        window.alert(err?.message || 'Update failed.');
        statusBtn.disabled = false;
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
      await onCreate?.(new FormData(form));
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
    root.removeEventListener('click', onClick);
    form?.removeEventListener('submit', onSubmit);
    window.removeEventListener('keydown', onKeyDown);
  };
}

export function createLoansLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let status = 'ACTIVE';
  let employees = [];
  const canManage = canManagePayroll(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderLoansPage({
      ...cache,
      status,
      employees,
      canManage,
    });
    unbind?.();
    unbind = bindLoansPage(pageRoot, {
      onFilter: (s) => {
        status = s;
        cache = null;
        void load(true);
      },
      onCreate: async (fd) => {
        await createLoan({
          tenantId,
          userId,
          employeeId: String(fd.get('employeeId') || ''),
          loanType: String(fd.get('loanType') || 'SSS'),
          principalAmount: fd.get('principalAmount'),
          monthlyAmortization: fd.get('monthlyAmortization'),
          startDate: String(fd.get('startDate') || ''),
          totalInstallments: fd.get('totalInstallments'),
          referenceNo: String(fd.get('referenceNo') || '') || null,
          notes: String(fd.get('notes') || '') || null,
        });
        cache = null;
        await load(true);
      },
      onStatus: async (id, next) => {
        await updateLoanStatus(id, tenantId, next);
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

    pageRoot.innerHTML = renderLoansPage({
      isLoading: true,
      status,
      canManage,
    });

    try {
      const [loans, emps] = await Promise.all([
        fetchLoans(tenantId, { status: status || undefined }),
        canManage ? fetchActiveEmployeesForLoan(tenantId) : Promise.resolve([]),
      ]);
      if (req !== requestId || !isActiveRoute()) return;
      employees = emps;
      cache = { loans, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load loans. Re-run supabase/desktop-auth-grants.sql.'
          : err?.message || 'Failed to load loans.';
      cache = { loans: [], error: message };
      paint();
      console.error('[loans]', err);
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
