import { icons } from '../employee/icons.js';
import {
  buildComplianceCalendar,
  canManagePayroll,
  createOutsourcingRequest,
  createPayTemplate,
  downloadCsv,
  fetchGovernmentContributions,
  fetchOutsourcingRequests,
  fetchPayrollPeriods,
  fetchPayrollSettings,
  fetchPayTemplates,
  fetchPeriodPayslips,
  formatMoney,
  nextOutsourcingStatuses,
  setPayTemplateActive,
  transitionOutsourcingRequest,
  updatePayrollSettings,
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
      <div class="skeleton-line" style="width:70%"></div>
    </div>
  `;
}

function urgencyBadge(urgency) {
  const variant =
    urgency === 'OVERDUE' || urgency === 'URGENT'
      ? 'danger'
      : urgency === 'WARNING'
        ? 'secondary'
        : 'success';
  return badge(humanize(urgency), variant);
}

function outsourcingStatusBadge(status) {
  const variant =
    status === 'CONFIRMED'
      ? 'success'
      : status === 'CANCELLED'
        ? 'danger'
        : 'secondary';
  return badge(humanize(status), variant);
}

/* ─── Outsourcing ───────────────────────────────────────────────────────── */

function outsourcingCreateModal(periods) {
  return `
    <div class="modal" id="outsource-create-modal" hidden>
      <div class="modal__backdrop" data-outsource-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>New outsourcing inquiry</h2>
          <button type="button" class="icon-btn" data-outsource-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="outsource-create-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Provider name</span>
            <input name="providerName" required maxlength="120" placeholder="e.g. Acme Payroll Services" />
          </label>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Contact email</span>
              <input name="contactEmail" type="email" placeholder="Optional" />
            </label>
            <label class="field">
              <span class="field__label">Contact phone</span>
              <input name="contactPhone" placeholder="Optional" />
            </label>
          </div>
          <label class="field">
            <span class="field__label">Payroll period (optional)</span>
            <select name="payrollPeriodId">
              <option value="">None</option>
              ${(periods || [])
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p.id)}">${escapeHtml(formatDate(p.periodStart))} – ${escapeHtml(formatDate(p.periodEnd))}</option>`,
                )
                .join('')}
            </select>
          </label>
          <label class="field">
            <span class="field__label">Notes</span>
            <input name="notes" maxlength="200" />
          </label>
          <p class="form-error" id="outsource-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-outsource-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderOutsourcingPage({
  isLoading = false,
  error = null,
  requests = [],
  periods = [],
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  if (isLoading) body += skeletonBlocks();
  else if (!requests.length) {
    body += emptyCard(
      'No outsourcing requests',
      canManage
        ? 'Create an inquiry to track an outsourced payroll provider.'
        : 'No outsourcing workflows yet.',
    );
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Provider</th><th>Period</th><th>Contact</th>
                <th>Status</th><th>Created</th>${canManage ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${requests
                .map((r) => {
                  const next = nextOutsourcingStatuses(r.status);
                  return `
                  <tr>
                    <td>
                      <strong>${escapeHtml(r.providerName)}</strong>
                      ${r.notes ? `<div class="cell-sub">${escapeHtml(r.notes)}</div>` : ''}
                    </td>
                    <td>${escapeHtml(r.periodLabel || '—')}</td>
                    <td>
                      ${escapeHtml(r.contactEmail || '—')}
                      ${r.contactPhone ? `<div class="cell-sub">${escapeHtml(r.contactPhone)}</div>` : ''}
                    </td>
                    <td>${outsourcingStatusBadge(r.status)}</td>
                    <td>${escapeHtml(formatDate(r.createdAt))}</td>
                    ${
                      canManage
                        ? `<td>
                            <div class="row-actions" style="flex-wrap:wrap">
                              ${next
                                .filter((s) => s !== 'CANCELLED')
                                .map(
                                  (s) => `
                                <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-outsource-advance="${escapeHtml(r.id)}" data-next="${escapeHtml(s)}">
                                  ${escapeHtml(humanize(s))}
                                </button>
                              `,
                                )
                                .join('')}
                              ${
                                next.includes('CANCELLED')
                                  ? `<button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-outsource-advance="${escapeHtml(r.id)}" data-next="CANCELLED">Cancel</button>`
                                  : ''
                              }
                            </div>
                          </td>`
                        : ''
                    }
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
  if (canManage) body += outsourcingCreateModal(periods);

  return pageShell({
    title: 'Payroll Outsourcing',
    subtitle: 'Track outsourced payroll provider workflows.',
    icon: icons.truck,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-outsource-create-open>${icons.plus} New inquiry</button>`
      : '',
    body,
  });
}

export function createOutsourcingLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  const canManage = canManagePayroll(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderOutsourcingPage({ ...cache, canManage });
    unbind?.();

    const modal = pageRoot.querySelector('#outsource-create-modal');
    const form = pageRoot.querySelector('#outsource-create-form');
    const errorEl = pageRoot.querySelector('#outsource-create-error');

    const setError = (message) => {
      if (!errorEl) return;
      if (message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      } else {
        errorEl.textContent = '';
        errorEl.hidden = true;
      }
    };

    const onClick = async (event) => {
      if (event.target.closest('[data-outsource-create-open]')) {
        form?.reset();
        setError(null);
        if (modal) modal.hidden = false;
        return;
      }
      if (event.target.closest('[data-outsource-close]')) {
        if (modal) modal.hidden = true;
        return;
      }
      const advance = event.target.closest('[data-outsource-advance]');
      if (advance) {
        const next = advance.getAttribute('data-next');
        if (!window.confirm(`Move this request to ${humanize(next)}?`)) return;
        advance.disabled = true;
        try {
          await transitionOutsourcingRequest({
            id: advance.getAttribute('data-outsource-advance'),
            tenantId,
            userId,
            status: next,
          });
          cache = null;
          await load(true);
        } catch (err) {
          window.alert(err?.message || 'Update failed.');
          advance.disabled = false;
        }
      }
    };
    pageRoot.addEventListener('click', onClick);

    const onSubmit = async (event) => {
      event.preventDefault();
      if (!form) return;
      setError(null);
      const btn = form.querySelector('[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const fd = new FormData(form);
        await createOutsourcingRequest({
          tenantId,
          userId,
          providerName: String(fd.get('providerName') || ''),
          contactEmail: String(fd.get('contactEmail') || '') || null,
          contactPhone: String(fd.get('contactPhone') || '') || null,
          payrollPeriodId: String(fd.get('payrollPeriodId') || '') || null,
          notes: String(fd.get('notes') || '') || null,
        });
        if (modal) modal.hidden = true;
        cache = null;
        await load(true);
      } catch (err) {
        setError(err?.message || 'Create failed.');
      } finally {
        if (btn) btn.disabled = false;
      }
    };
    form?.addEventListener('submit', onSubmit);

    unbind = () => {
      pageRoot.removeEventListener('click', onClick);
      form?.removeEventListener('submit', onSubmit);
    };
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
    pageRoot.innerHTML = renderOutsourcingPage({ isLoading: true, canManage });
    try {
      const [requests, periods] = await Promise.all([
        fetchOutsourcingRequests(tenantId),
        fetchPayrollPeriods(tenantId, { year: new Date().getFullYear() }),
      ]);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { requests, periods, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        requests: [],
        periods: [],
        error:
          err?.code === '42501' || err?.message?.includes('permission')
            ? 'Unable to load outsourcing. Re-run supabase/desktop-auth-grants.sql.'
            : err?.message || 'Failed to load.',
      };
      paint();
      console.error('[outsourcing]', err);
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

/* ─── Reports ───────────────────────────────────────────────────────────── */

export function renderReportsPage({
  isLoading = false,
  error = null,
  deadlines = [],
  summary = null,
  periods = [],
  periodId = '',
} = {}) {
  let body = errorBanner(error);

  if (summary) {
    body += `
      <div class="stat-grid">
        <article class="stat-card"><p class="stat-card__label">Deadlines</p><p class="stat-card__value">${summary.total}</p></article>
        <article class="stat-card"><p class="stat-card__label">Overdue</p><p class="stat-card__value">${summary.overdue}</p></article>
        <article class="stat-card"><p class="stat-card__label">Urgent</p><p class="stat-card__value">${summary.urgent}</p></article>
        <article class="stat-card"><p class="stat-card__label">Warning</p><p class="stat-card__value">${summary.warning}</p></article>
      </div>
    `;
  }

  if (isLoading) body += skeletonBlocks();
  else {
    body += `
      <div class="card">
        <h3 class="card-title">Compliance deadlines</h3>
        ${
          !deadlines.length
            ? '<p class="cell-sub">No deadlines in this window.</p>'
            : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Agency</th><th>Report</th><th>Due</th><th>Days</th><th>Urgency</th></tr>
              </thead>
              <tbody>
                ${deadlines
                  .map(
                    (d) => `
                  <tr>
                    <td>${escapeHtml(d.agency)}</td>
                    <td>
                      <strong>${escapeHtml(d.reportType.replaceAll('_', ' '))}</strong>
                      <div class="cell-sub">${escapeHtml(d.description)}</div>
                    </td>
                    <td>${escapeHtml(formatDate(d.dueDate))}</td>
                    <td>${escapeHtml(String(d.daysUntilDue))}</td>
                    <td>${urgencyBadge(d.urgency)}</td>
                  </tr>
                `,
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
        }
      </div>

      <div class="card" style="margin-top:1rem">
        <h3 class="card-title">Payroll summary export</h3>
        <p class="page-subtitle" style="margin-bottom:0.85rem">Download payslips or government contribution rows for a period as CSV. Detailed BIR filings remain in PersolHR web.</p>
        <div class="employees-toolbar">
          <label class="field" style="min-width:16rem">
            <span class="field__label">Period</span>
            <select id="report-period">
              <option value="">Select period…</option>
              ${(periods || [])
                .map(
                  (p) => `
                <option value="${escapeHtml(p.id)}" ${p.id === periodId ? 'selected' : ''}>
                  ${escapeHtml(formatDate(p.periodStart))} – ${escapeHtml(formatDate(p.periodEnd))}
                </option>
              `,
                )
                .join('')}
            </select>
          </label>
          <div class="field" style="align-self:end;display:flex;gap:0.5rem">
            <button type="button" class="ui-btn ui-btn--outline" id="report-export-payslips">Export payslips</button>
            <button type="button" class="ui-btn ui-btn--outline" id="report-export-contrib">Export contributions</button>
          </div>
        </div>
      </div>
    `;
  }

  return pageShell({
    title: 'Payroll Reports',
    subtitle: 'Compliance calendar and period CSV exports.',
    icon: icons.fileBarChart,
    body,
  });
}

export function createReportsLoader({ getPageRoot, isActiveRoute, tenantId }) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let periodId = '';

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderReportsPage({ ...cache, periodId });
    unbind?.();

    const select = pageRoot.querySelector('#report-period');
    const onChange = () => {
      periodId = select?.value || '';
    };
    select?.addEventListener('change', onChange);

    const exportPayslips = async () => {
      const id = select?.value || periodId;
      if (!id) {
        window.alert('Select a payroll period first.');
        return;
      }
      try {
        const slips = await fetchPeriodPayslips(tenantId, id);
        downloadCsv(`payslips-${id}.csv`, [
          ['Employee', 'Employee No', 'Days', 'Gross', 'Deductions', 'Net', 'Status'],
          ...slips.map((s) => [
            s.employeeName,
            s.employeeNo,
            s.daysWorked,
            s.grossPay,
            s.totalDeductions,
            s.netPay,
            s.status,
          ]),
        ]);
      } catch (err) {
        window.alert(err?.message || 'Export failed.');
      }
    };

    const exportContrib = async () => {
      const id = select?.value || periodId;
      if (!id) {
        window.alert('Select a payroll period first.');
        return;
      }
      try {
        const { rows } = await fetchGovernmentContributions(tenantId, id);
        downloadCsv(`contributions-${id}.csv`, [
          [
            'Employee',
            'Employee No',
            'SSS EE',
            'SSS ER',
            'PhilHealth EE',
            'PhilHealth ER',
            'Pag-IBIG EE',
            'Pag-IBIG ER',
            'Total EE',
            'Total ER',
          ],
          ...rows.map((r) => [
            r.employeeName,
            r.employeeNo,
            r.sssEe,
            r.sssEr,
            r.philhealthEe,
            r.philhealthEr,
            r.pagibigEe,
            r.pagibigEr,
            r.totalEe,
            r.totalEr,
          ]),
        ]);
      } catch (err) {
        window.alert(err?.message || 'Export failed.');
      }
    };

    pageRoot.querySelector('#report-export-payslips')?.addEventListener('click', exportPayslips);
    pageRoot.querySelector('#report-export-contrib')?.addEventListener('click', exportContrib);

    unbind = () => {
      select?.removeEventListener('change', onChange);
    };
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
    pageRoot.innerHTML = renderReportsPage({ isLoading: true });
    try {
      const calendar = buildComplianceCalendar();
      const year = new Date().getFullYear();
      const [curr, prev] = await Promise.all([
        fetchPayrollPeriods(tenantId, { year }),
        fetchPayrollPeriods(tenantId, { year: year - 1 }),
      ]);
      const map = new Map([...prev, ...curr].map((p) => [p.id, p]));
      const periods = [...map.values()].sort((a, b) =>
        String(b.periodStart).localeCompare(String(a.periodStart)),
      );
      if (!periodId && periods.length) periodId = periods[0].id;
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...calendar, periods, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        ...buildComplianceCalendar(),
        periods: [],
        error: err?.message || 'Failed to load reports.',
      };
      paint();
      console.error('[reports]', err);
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

/* ─── Settings ──────────────────────────────────────────────────────────── */

export function renderPayrollSettingsPage({
  isLoading = false,
  error = null,
  settings = null,
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  if (isLoading) body += skeletonBlocks();
  else if (!settings) {
    body += emptyCard('No payroll settings', 'Settings could not be loaded.');
  } else {
    body += `
      <form id="payroll-settings-form" class="card" style="padding:1.1rem 1.15rem">
        <h3 class="card-title">Pay schedule</h3>
        <div class="form-grid form-grid--2">
          <label class="field">
            <span class="field__label">Frequency</span>
            <select name="frequency" ${canManage ? '' : 'disabled'}>
              ${['WEEKLY', 'BI_WEEKLY', 'SEMI_MONTHLY', 'MONTHLY']
                .map(
                  (f) =>
                    `<option value="${f}" ${settings.frequency === f ? 'selected' : ''}>${escapeHtml(humanize(f))}</option>`,
                )
                .join('')}
            </select>
          </label>
        </div>
        <div class="form-grid form-grid--2">
          <label class="field">
            <span class="field__label">Cutoff day 1</span>
            <input name="cutoffDay1" type="number" min="1" max="31" value="${escapeHtml(String(settings.cutoffDay1 ?? ''))}" ${canManage ? '' : 'disabled'} />
          </label>
          <label class="field">
            <span class="field__label">Cutoff day 2</span>
            <input name="cutoffDay2" type="number" min="1" max="31" value="${escapeHtml(String(settings.cutoffDay2 ?? ''))}" ${canManage ? '' : 'disabled'} />
          </label>
          <label class="field">
            <span class="field__label">Pay day 1</span>
            <input name="payDay1" type="number" min="1" max="31" value="${escapeHtml(String(settings.payDay1 ?? ''))}" ${canManage ? '' : 'disabled'} />
          </label>
          <label class="field">
            <span class="field__label">Pay day 2</span>
            <input name="payDay2" type="number" min="1" max="31" value="${escapeHtml(String(settings.payDay2 ?? ''))}" ${canManage ? '' : 'disabled'} />
          </label>
        </div>

        <h3 class="card-title" style="margin-top:1.25rem">Contribution rates (%)</h3>
        <div class="form-grid form-grid--2">
          <label class="field"><span class="field__label">SSS ER %</span><input name="sssErRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.sssErRate))}" ${canManage ? '' : 'disabled'} /></label>
          <label class="field"><span class="field__label">SSS EE %</span><input name="sssEeRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.sssEeRate))}" ${canManage ? '' : 'disabled'} /></label>
          <label class="field"><span class="field__label">PhilHealth ER %</span><input name="philhealthErRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.philhealthErRate))}" ${canManage ? '' : 'disabled'} /></label>
          <label class="field"><span class="field__label">PhilHealth EE %</span><input name="philhealthEeRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.philhealthEeRate))}" ${canManage ? '' : 'disabled'} /></label>
          <label class="field"><span class="field__label">Pag-IBIG ER %</span><input name="pagibigErRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.pagibigErRate))}" ${canManage ? '' : 'disabled'} /></label>
          <label class="field"><span class="field__label">Pag-IBIG EE %</span><input name="pagibigEeRate" type="number" step="0.01" min="0" value="${escapeHtml(String(settings.pagibigEeRate))}" ${canManage ? '' : 'disabled'} /></label>
        </div>
        <p class="form-error" id="payroll-settings-error" hidden></p>
        ${
          canManage
            ? `<div class="modal__footer" style="padding:1rem 0 0;justify-content:flex-start">
                <button type="submit" class="ui-btn ui-btn--primary" id="payroll-settings-save">Save settings</button>
              </div>`
            : ''
        }
      </form>
    `;
  }

  return pageShell({
    title: 'Payroll Settings',
    subtitle: 'Pay schedule and contribution rate defaults.',
    icon: icons.settings,
    body,
  });
}

export function createPayrollSettingsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  const canManage = canManagePayroll(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderPayrollSettingsPage({ ...cache, canManage });
    unbind?.();
    const form = pageRoot.querySelector('#payroll-settings-form');
    const errorEl = pageRoot.querySelector('#payroll-settings-error');
    const onSubmit = async (event) => {
      event.preventDefault();
      if (!form || !canManage) return;
      if (errorEl) {
        errorEl.hidden = true;
        errorEl.textContent = '';
      }
      const btn = pageRoot.querySelector('#payroll-settings-save');
      if (btn) btn.disabled = true;
      try {
        const fd = new FormData(form);
        await updatePayrollSettings(tenantId, {
          frequency: String(fd.get('frequency') || 'SEMI_MONTHLY'),
          cutoffDay1: fd.get('cutoffDay1'),
          cutoffDay2: fd.get('cutoffDay2'),
          payDay1: fd.get('payDay1'),
          payDay2: fd.get('payDay2'),
          sssErRate: fd.get('sssErRate'),
          sssEeRate: fd.get('sssEeRate'),
          philhealthErRate: fd.get('philhealthErRate'),
          philhealthEeRate: fd.get('philhealthEeRate'),
          pagibigErRate: fd.get('pagibigErRate'),
          pagibigEeRate: fd.get('pagibigEeRate'),
        });
        cache = null;
        await load(true);
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err?.message || 'Save failed.';
          errorEl.hidden = false;
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    };
    form?.addEventListener('submit', onSubmit);
    unbind = () => form?.removeEventListener('submit', onSubmit);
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
    pageRoot.innerHTML = renderPayrollSettingsPage({ isLoading: true, canManage });
    try {
      const settings = await fetchPayrollSettings(tenantId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { settings, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        settings: null,
        error:
          err?.code === '42501' || err?.message?.includes('permission')
            ? 'Unable to load settings. Re-run supabase/desktop-auth-grants.sql.'
            : err?.message || 'Failed to load settings.',
      };
      paint();
      console.error('[payroll-settings]', err);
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

/* ─── Pay templates ─────────────────────────────────────────────────────── */

function templateCreateModal() {
  return `
    <div class="modal" id="template-create-modal" hidden>
      <div class="modal__backdrop" data-template-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>New pay template</h2>
          <button type="button" class="icon-btn" data-template-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="template-create-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Name</span>
            <input name="name" required maxlength="120" placeholder="e.g. Rank & File" />
          </label>
          <label class="field">
            <span class="field__label">Description</span>
            <input name="description" maxlength="200" />
          </label>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Basic salary</span>
              <input name="basicSalary" type="number" min="0" step="0.01" required />
            </label>
            <label class="field">
              <span class="field__label">Working days / month</span>
              <input name="workingDaysPerMonth" type="number" min="1" value="22" />
            </label>
          </div>
          <label class="field field--check">
            <input type="checkbox" name="isDefault" />
            <span>Set as default template</span>
          </label>
          <p class="form-error" id="template-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-template-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary">Create</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderPayTemplatesPage({
  isLoading = false,
  error = null,
  templates = [],
  includeInactive = false,
  canManage = false,
} = {}) {
  let body = errorBanner(error);
  body += `
    <div class="toolbar-row">
      <label class="field field--check" style="margin:0">
        <input type="checkbox" id="template-show-inactive" ${includeInactive ? 'checked' : ''} />
        <span>Show inactive</span>
      </label>
    </div>
  `;

  if (isLoading) body += skeletonBlocks();
  else if (!templates.length) {
    body += emptyCard(
      'No pay templates',
      canManage
        ? 'Create a template to define basic salary structures.'
        : 'No active pay templates.',
    );
  } else {
    body += `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Name</th><th>Basic</th><th>Allowances</th>
                <th>Gross</th><th>Daily / Hourly</th><th>Status</th>
                ${canManage ? '<th></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${templates
                .map(
                  (t) => `
                <tr>
                  <td>
                    <strong>${escapeHtml(t.name)}</strong>
                    ${t.isDefault ? badge('Default', 'secondary') : ''}
                    ${t.description ? `<div class="cell-sub">${escapeHtml(t.description)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(formatMoney(t.basicSalary))}</td>
                  <td>${escapeHtml(formatMoney(t.totalAllowances))}</td>
                  <td><strong>${escapeHtml(formatMoney(t.grossPay))}</strong></td>
                  <td>
                    ${escapeHtml(formatMoney(t.dailyRate))}
                    <div class="cell-sub">${escapeHtml(formatMoney(t.hourlyRate))} / hr</div>
                  </td>
                  <td>${t.isActive ? badge('Active', 'success') : badge('Inactive', 'secondary')}</td>
                  ${
                    canManage
                      ? `<td>
                          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-template-toggle="${escapeHtml(t.id)}" data-active="${t.isActive ? '0' : '1'}">
                            ${t.isActive ? 'Deactivate' : 'Activate'}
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
  if (canManage) body += templateCreateModal();

  return pageShell({
    title: 'Pay Templates',
    subtitle: 'Salary structures used when assigning pay to employees.',
    icon: icons.dollarSign,
    actions: canManage
      ? `<button type="button" class="ui-btn ui-btn--primary" data-template-create-open>${icons.plus} New template</button>`
      : '',
    body,
  });
}

export function createPayTemplatesLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let includeInactive = false;
  const canManage = canManagePayroll(tenantRole);

  function paint() {
    const pageRoot = getPageRoot();
    if (!pageRoot || !cache) return;
    pageRoot.innerHTML = renderPayTemplatesPage({
      ...cache,
      includeInactive,
      canManage,
    });
    unbind?.();

    const modal = pageRoot.querySelector('#template-create-modal');
    const form = pageRoot.querySelector('#template-create-form');
    const errorEl = pageRoot.querySelector('#template-create-error');
    const inactiveToggle = pageRoot.querySelector('#template-show-inactive');

    const setError = (message) => {
      if (!errorEl) return;
      if (message) {
        errorEl.textContent = message;
        errorEl.hidden = false;
      } else {
        errorEl.textContent = '';
        errorEl.hidden = true;
      }
    };

    const onInactive = () => {
      includeInactive = Boolean(inactiveToggle?.checked);
      cache = null;
      void load(true);
    };
    inactiveToggle?.addEventListener('change', onInactive);

    const onClick = async (event) => {
      if (event.target.closest('[data-template-create-open]')) {
        form?.reset();
        setError(null);
        if (modal) modal.hidden = false;
        return;
      }
      if (event.target.closest('[data-template-close]')) {
        if (modal) modal.hidden = true;
        return;
      }
      const toggle = event.target.closest('[data-template-toggle]');
      if (toggle) {
        toggle.disabled = true;
        try {
          await setPayTemplateActive(
            toggle.getAttribute('data-template-toggle'),
            tenantId,
            toggle.getAttribute('data-active') === '1',
          );
          cache = null;
          await load(true);
        } catch (err) {
          window.alert(err?.message || 'Update failed.');
          toggle.disabled = false;
        }
      }
    };
    pageRoot.addEventListener('click', onClick);

    const onSubmit = async (event) => {
      event.preventDefault();
      if (!form) return;
      setError(null);
      const btn = form.querySelector('[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const fd = new FormData(form);
        await createPayTemplate({
          tenantId,
          name: String(fd.get('name') || ''),
          description: String(fd.get('description') || '') || null,
          basicSalary: fd.get('basicSalary'),
          workingDaysPerMonth: fd.get('workingDaysPerMonth'),
          isDefault: fd.get('isDefault') === 'on',
        });
        if (modal) modal.hidden = true;
        cache = null;
        await load(true);
      } catch (err) {
        setError(err?.message || 'Create failed.');
      } finally {
        if (btn) btn.disabled = false;
      }
    };
    form?.addEventListener('submit', onSubmit);

    unbind = () => {
      inactiveToggle?.removeEventListener('change', onInactive);
      pageRoot.removeEventListener('click', onClick);
      form?.removeEventListener('submit', onSubmit);
    };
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
    pageRoot.innerHTML = renderPayTemplatesPage({
      isLoading: true,
      includeInactive,
      canManage,
    });
    try {
      const templates = await fetchPayTemplates(tenantId, { includeInactive });
      if (req !== requestId || !isActiveRoute()) return;
      cache = { templates, error: null };
      paint();
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        templates: [],
        error:
          err?.code === '42501' || err?.message?.includes('permission')
            ? 'Unable to load pay templates. Re-run supabase/desktop-auth-grants.sql.'
            : err?.message || 'Failed to load templates.',
      };
      paint();
      console.error('[pay-templates]', err);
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
