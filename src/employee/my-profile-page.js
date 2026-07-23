import { icons } from './icons.js';
import {
  formatEmployeeAddress,
  formatEmployeeFullName,
  fetchMyProfilePage,
  PROFILE_EDIT_FIELDS,
  submitProfileUpdateRequest,
} from '../lib/my-profile.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${label}</span>`;
}

const STATUS_LABELS = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

function statusBadge(status) {
  const variant =
    status === 'APPROVED'
      ? 'success'
      : status === 'REJECTED'
        ? 'danger'
        : 'secondary';
  return badge(STATUS_LABELS[status] ?? status, variant);
}

function displayValue(value) {
  const text = String(value ?? '').trim();
  return text ? escapeHtml(text) : '—';
}

function renderRequestItem(req) {
  const changeCount = Object.keys(req.changes ?? {}).length;
  const submitted = req.createdAt
    ? new Date(req.createdAt).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '—';

  return `
    <article class="request-row">
      <div class="request-row__top">
        <strong>
          ${changeCount} field${changeCount !== 1 ? 's' : ''} changed
        </strong>
        ${statusBadge(req.status)}
      </div>
      ${req.reason ? `<p class="request-row__reason">${escapeHtml(req.reason)}</p>` : ''}
      ${
        req.reviewNote
          ? `<p class="request-row__note">HR note: ${escapeHtml(req.reviewNote)}</p>`
          : ''
      }
      <p class="request-row__meta">
        Submitted ${escapeHtml(submitted)}
        ${req.reviewerName ? ` · Reviewed by ${escapeHtml(req.reviewerName)}` : ''}
      </p>
    </article>
  `;
}

function renderEditDialog(employee) {
  const v = (key) => escapeHtml(employee?.[key] ?? '');
  return `
    <div class="modal" id="profile-update-modal" hidden>
      <div class="modal__backdrop" data-profile-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true" aria-labelledby="profile-update-title">
        <div class="modal__header">
          <h2 id="profile-update-title">Request Profile Update</h2>
          <button type="button" class="icon-btn" data-profile-close aria-label="Close">
            ${icons.x ?? '×'}
          </button>
        </div>
        <form id="profile-update-form" class="modal__body" novalidate>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">First Name</span>
              <input name="firstName" value="${v('firstName')}" required />
            </label>
            <label class="field">
              <span class="field__label">Last Name</span>
              <input name="lastName" value="${v('lastName')}" required />
            </label>
            <label class="field field--full">
              <span class="field__label">Middle Name</span>
              <input name="middleName" value="${v('middleName')}" />
            </label>
            <label class="field">
              <span class="field__label">Mobile Number</span>
              <input name="mobileNumber" value="${v('mobileNumber')}" />
            </label>
            <label class="field">
              <span class="field__label">Personal Email</span>
              <input name="personalEmail" type="email" value="${v('personalEmail')}" />
            </label>
            <label class="field field--full">
              <span class="field__label">Address</span>
              <input name="addressLine1" value="${v('addressLine1')}" placeholder="Street address..." />
            </label>
            <label class="field">
              <span class="field__label">City</span>
              <input name="city" value="${v('city')}" />
            </label>
            <label class="field">
              <span class="field__label">Province</span>
              <input name="province" value="${v('province')}" />
            </label>
            <label class="field">
              <span class="field__label">Postal Code</span>
              <input name="postalCode" value="${v('postalCode')}" />
            </label>
            <label class="field field--full">
              <span class="field__label">Reason for Update</span>
              <input name="reason" placeholder="Why are you updating this information?" />
            </label>
          </div>
          <p class="form-error" id="profile-update-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-profile-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="profile-update-submit">
              ${icons.send ?? ''}
              <span class="btn-label">Submit Request</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * My Profile page — mirrors PersolHR /profile.
 */
export function renderMyProfile({
  isLoading = false,
  error = null,
  employee = null,
  requests = [],
} = {}) {
  const canRequest = Boolean(employee) && !isLoading;

  const personalCard = isLoading
    ? `
      <div class="card">
        <h3 class="card-title">Personal Information</h3>
        <div class="profile-skeleton">
          ${Array.from({ length: 5 })
            .map(() => '<div class="skeleton-line"></div>')
            .join('')}
        </div>
      </div>
    `
    : employee
      ? `
      <div class="card">
        <h3 class="card-title">Personal Information</h3>
        <dl class="detail-list detail-list--grid">
          <div>
            <dt>Employee No</dt>
            <dd>${displayValue(employee.employeeNo)}</dd>
          </div>
          <div>
            <dt>Full Name</dt>
            <dd>${displayValue(formatEmployeeFullName(employee))}</dd>
          </div>
          <div>
            <dt>Mobile Number</dt>
            <dd>${displayValue(employee.mobileNumber)}</dd>
          </div>
          <div>
            <dt>Personal Email</dt>
            <dd>${displayValue(employee.personalEmail)}</dd>
          </div>
          <div class="detail-list__full">
            <dt>Address</dt>
            <dd>${displayValue(formatEmployeeAddress(employee))}</dd>
          </div>
        </dl>
      </div>
    `
      : `
      <div class="card">
        <h3 class="card-title">Personal Information</h3>
        <div class="empty-state">
          <p class="empty-state__title">No employee profile found</p>
          <p class="empty-state__desc">Your account is not linked to an employee record in this workspace.</p>
        </div>
      </div>
    `;

  const historyCard =
    !isLoading && requests.length > 0
      ? `
      <div class="card card--flush">
        <div class="card__pad">
          <h3 class="card-title">Update Request History</h3>
        </div>
        <div class="request-list">
          ${requests.map(renderRequestItem).join('')}
        </div>
      </div>
    `
      : !isLoading && employee
        ? `
      <div class="card">
        <h3 class="card-title">Update Request History</h3>
        <div class="empty-state">
          <p class="empty-state__title">No update requests</p>
          <p class="empty-state__desc">Profile update requests you submit will appear here.</p>
        </div>
      </div>
    `
        : '';

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.userCircle}</span>
            My Profile
          </h1>
          <p class="page-subtitle">View your personal info and request updates.</p>
        </div>
        <div class="page-header__actions">
          <button
            type="button"
            class="ui-btn ui-btn--primary"
            id="profile-request-update"
            ${canRequest ? '' : 'disabled'}
          >
            ${icons.pencil}
            Request Update
          </button>
        </div>
      </div>

      ${
        error
          ? `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`
          : ''
      }

      ${personalCard}
      ${historyCard}
      ${employee ? renderEditDialog(employee) : ''}
    </div>
  `;
}

/**
 * Wire Request Update dialog + submit (call after rendering).
 */
export function bindMyProfilePage(root, { tenantId, employee, onSubmitted }) {
  if (!root || !employee) return () => {};

  const modal = root.querySelector('#profile-update-modal');
  const form = root.querySelector('#profile-update-form');
  const errorEl = root.querySelector('#profile-update-error');
  const submitBtn = root.querySelector('#profile-update-submit');
  const openBtn = root.querySelector('#profile-request-update');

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
    for (const field of PROFILE_EDIT_FIELDS) {
      const input = form.elements.namedItem(field);
      if (input && 'value' in input) {
        input.value = employee[field] ?? '';
      }
    }
    const reason = form.elements.namedItem('reason');
    if (reason && 'value' in reason) reason.value = '';
    modal.hidden = false;
    form.querySelector('input')?.focus();
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    setError(null);
  }

  const onOpen = () => openModal();
  openBtn?.addEventListener('click', onOpen);

  const onCloseClick = (event) => {
    if (event.target.closest('[data-profile-close]')) {
      closeModal();
    }
  };
  root.addEventListener('click', onCloseClick);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) {
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    setError(null);

    const values = {};
    for (const field of [...PROFILE_EDIT_FIELDS, 'reason']) {
      const input = form.elements.namedItem(field);
      values[field] = input && 'value' in input ? String(input.value ?? '') : '';
    }

    if (submitBtn) submitBtn.disabled = true;
    try {
      await submitProfileUpdateRequest({
        tenantId,
        employee,
        values,
      });
      closeModal();
      await onSubmitted?.();
    } catch (err) {
      setError(err?.message || 'Failed to submit update request.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };
  form?.addEventListener('submit', onSubmit);

  return () => {
    openBtn?.removeEventListener('click', onOpen);
    root.removeEventListener('click', onCloseClick);
    window.removeEventListener('keydown', onKeyDown);
    form?.removeEventListener('submit', onSubmit);
  };
}

/**
 * Async profile page loader shared by HR + employee shells.
 */
export function createMyProfileLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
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
      pageRoot.innerHTML = renderMyProfile(cache);
      unbind = bindMyProfilePage(pageRoot, {
        tenantId,
        employee: cache.employee,
        onSubmitted: () => load(true),
      });
      return;
    }

    pageRoot.innerHTML = renderMyProfile({ isLoading: true });

    try {
      const data = await fetchMyProfilePage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = {
        employee: data.employee,
        requests: data.requests,
        error: null,
      };
      pageRoot.innerHTML = renderMyProfile(cache);
      unbind = bindMyProfilePage(pageRoot, {
        tenantId,
        employee: cache.employee,
        onSubmitted: () => load(true),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load profile. Run supabase/desktop-auth-grants.sql (employees + profile_update_requests).'
          : err?.message || 'Failed to load profile.';
      cache = { employee: null, requests: [], error: message };
      pageRoot.innerHTML = renderMyProfile(cache);
      console.error('[my-profile]', err);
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
