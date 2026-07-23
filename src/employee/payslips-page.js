import { icons } from './icons.js';
import {
  fetchMyPayslips,
  formatPHP,
  openPayslipPrint,
} from '../lib/payslips.js';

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

function moneyRow(label, amount, { negative = false, strong = false } = {}) {
  if (amount == null) return '';
  const value = negative ? `-${formatPHP(amount)}` : formatPHP(amount);
  const amountClass = negative ? 'payslip-row__amount is-neg' : 'payslip-row__amount';
  return `
    <div class="payslip-row${strong ? ' is-strong' : ''}">
      <span>${escapeHtml(label)}</span>
      <span class="${amountClass}">${escapeHtml(value)}</span>
    </div>
  `;
}

function renderPayslipCard(ps) {
  return `
    <article class="payslip-card" data-payslip-id="${escapeHtml(ps.id)}">
      <div class="payslip-card__top">
        <div class="payslip-card__title">
          ${icons.fileText}
          <span>Payslip</span>
          ${badge(ps.status, ps.status === 'RELEASED' ? 'success' : 'secondary')}
        </div>
        <div class="payslip-card__actions">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-payslip-print="${escapeHtml(ps.id)}">
            ${icons.printer}
            Print / PDF
          </button>
          <span class="payslip-card__net">${escapeHtml(formatPHP(ps.netPay))}</span>
        </div>
      </div>
      <p class="payslip-card__period">${escapeHtml(ps.periodLabel)}</p>
      <div class="payslip-sections">
        <div>
          ${moneyRow('Basic Salary', ps.basicSalary)}
          <div class="payslip-row"><span>Days Worked</span><span>${escapeHtml(String(ps.daysWorked))}</span></div>
          ${moneyRow('Regular Pay', ps.regularPay)}
          ${ps.overtimePay > 0 ? moneyRow('Overtime Pay', ps.overtimePay) : ''}
          ${ps.totalAllowances > 0 ? moneyRow('Total Allowances', ps.totalAllowances) : ''}
          ${moneyRow('Gross Pay', ps.grossPay, { strong: true })}
        </div>
        <div>
          ${moneyRow('SSS', ps.sssDeduction, { negative: true })}
          ${moneyRow('PhilHealth', ps.philhealthDeduction, { negative: true })}
          ${moneyRow('Pag-IBIG', ps.pagibigDeduction, { negative: true })}
          ${ps.withholdingTax > 0 ? moneyRow('Withholding Tax', ps.withholdingTax, { negative: true }) : ''}
          ${
            ps.lateDeduction + ps.undertimeDeduction > 0
              ? moneyRow(
                  'Late / Undertime',
                  ps.lateDeduction + ps.undertimeDeduction,
                  { negative: true },
                )
              : ''
          }
          ${moneyRow('Total Deductions', ps.totalDeductions, { negative: true, strong: true })}
        </div>
      </div>
    </article>
  `;
}

export function renderPayslipsPage({
  isLoading = false,
  error = null,
  payslips = [],
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `
      <div class="list-stack">
        ${Array.from({ length: 2 })
          .map(
            () => `
          <div class="payslip-card" aria-hidden="true">
            <div class="skeleton-line skeleton-line--title"></div>
            <div class="skeleton-line" style="margin-top:0.75rem"></div>
            <div class="skeleton-line skeleton-line--sm" style="margin-top:0.5rem"></div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (!payslips.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No payslips yet</p>
          <p class="empty-state__desc">Released payslips for your employee account will appear here.</p>
        </div>
      </div>
    `;
  } else {
    body += `<div class="list-stack">${payslips.map(renderPayslipCard).join('')}</div>`;
  }

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.fileText}</span>
            My Payslips
          </h1>
          <p class="page-subtitle">View released payslips and print PDF copies.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

export function bindPayslipsPage(root, { payslips, employee, tenantName }) {
  if (!root) return () => {};
  const byId = new Map((payslips ?? []).map((p) => [p.id, p]));

  const onClick = (event) => {
    const btn = event.target.closest('[data-payslip-print]');
    if (!btn) return;
    const ps = byId.get(btn.getAttribute('data-payslip-print'));
    if (!ps) return;
    try {
      openPayslipPrint(ps, {
        employeeName: employee?.name,
        employeeNo: employee?.employeeNo,
        tenantName,
      });
    } catch (err) {
      window.alert(err?.message || 'Unable to open print preview.');
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

export function createPayslipsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantName,
}) {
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
      pageRoot.innerHTML = renderPayslipsPage(cache);
      unbind = bindPayslipsPage(pageRoot, {
        payslips: cache.payslips,
        employee: cache.employee,
        tenantName,
      });
      return;
    }

    pageRoot.innerHTML = renderPayslipsPage({ isLoading: true });
    try {
      const data = await fetchMyPayslips(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = renderPayslipsPage(cache);
      unbind = bindPayslipsPage(pageRoot, {
        payslips: cache.payslips,
        employee: cache.employee,
        tenantName,
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load payslips. Re-run supabase/desktop-auth-grants.sql (payslips + payroll_periods).'
          : err?.message || 'Failed to load payslips.';
      cache = { payslips: [], employee: null, error: message };
      pageRoot.innerHTML = renderPayslipsPage(cache);
      console.error('[payslips]', err);
    }
  }

  return {
    load,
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
