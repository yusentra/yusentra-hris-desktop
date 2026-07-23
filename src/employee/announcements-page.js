import { icons } from './icons.js';
import {
  canManageAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  fetchAnnouncements,
  fetchDepartments,
} from '../lib/announcements.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - then) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatExpiry(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Lightweight markdown-ish body: escape + newlines + basic **bold**. */
function formatBody(body) {
  let html = escapeHtml(body);
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\n/g, '<br />');
  return html;
}

function initials(name) {
  return String(name || 'HR')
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

function renderCard(ann, isHR) {
  const author = ann.author || 'Unknown';
  const expiry = formatExpiry(ann.expiresAt);
  return `
    <article class="announcement-card${ann.isPinned ? ' announcement-card--pinned' : ''}" data-announcement-id="${escapeHtml(ann.id)}">
      <div class="announcement-card__avatar${ann.isPinned ? ' is-pinned' : ''}">
        ${escapeHtml(initials(author))}
      </div>
      <div class="announcement-card__main">
        <div class="announcement-card__top">
          <div class="announcement-card__heading">
            <h3 class="announcement-card__title">
              ${ann.isPinned ? `<span class="announcement-card__pin">${icons.pin}</span>` : ''}
              ${escapeHtml(ann.title)}
            </h3>
            <p class="announcement-card__meta">
              <span>${escapeHtml(author)}</span>
              <span>${escapeHtml(formatRelativeTime(ann.createdAt))}</span>
            </p>
          </div>
          ${
            isHR
              ? `<button type="button" class="icon-btn announcement-card__delete" data-announcement-delete="${escapeHtml(ann.id)}" aria-label="Delete announcement">${icons.trash2}</button>`
              : ''
          }
        </div>
        <div class="announcement-card__body">${formatBody(ann.body)}</div>
        <div class="announcement-card__badges">
          ${ann.isPinned ? badge('Pinned', 'primary') : ''}
          ${expiry ? badge(`Expires ${expiry}`, 'secondary') : ''}
          ${ann.targetDepartment ? badge(ann.targetDepartment, 'secondary') : ''}
        </div>
      </div>
    </article>
  `;
}

function renderCreateDialog(departments) {
  return `
    <div class="modal" id="announcement-create-modal" hidden>
      <div class="modal__backdrop" data-announcement-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true" aria-labelledby="announcement-create-title">
        <div class="modal__header">
          <h2 id="announcement-create-title">New Announcement</h2>
          <button type="button" class="icon-btn" data-announcement-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="announcement-create-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Title</span>
            <input name="title" required maxlength="200" placeholder="Announcement title" />
          </label>
          <label class="field">
            <span class="field__label">Body</span>
            <textarea name="body" rows="6" required placeholder="Write your announcement..."></textarea>
          </label>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Expires (optional)</span>
              <input name="expiresAt" type="date" />
            </label>
            <label class="field">
              <span class="field__label">Target department</span>
              <select name="targetDepartmentId">
                <option value="">Company-wide</option>
                ${(departments ?? [])
                  .map(
                    (d) =>
                      `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`,
                  )
                  .join('')}
              </select>
            </label>
          </div>
          <label class="field field--check">
            <input type="checkbox" name="isPinned" />
            <span>Pin to top</span>
          </label>
          <p class="form-error" id="announcement-create-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-announcement-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="announcement-create-submit">
              ${icons.megaphone}
              <span>Publish</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function renderDeleteDialog() {
  return `
    <div class="modal" id="announcement-delete-modal" hidden>
      <div class="modal__backdrop" data-announcement-delete-cancel></div>
      <div class="modal__panel modal__panel--sm" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>Delete announcement?</h2>
          <button type="button" class="icon-btn" data-announcement-delete-cancel aria-label="Close">${icons.x}</button>
        </div>
        <div class="modal__body">
          <p class="modal__copy">This cannot be undone. The announcement will be removed for everyone in the workspace.</p>
          <p class="form-error" id="announcement-delete-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-announcement-delete-cancel>Cancel</button>
            <button type="button" class="ui-btn ui-btn--danger" id="announcement-delete-confirm">Delete</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Announcements page — mirrors PersolHR /announcements.
 */
export function renderAnnouncementsPage({
  isLoading = false,
  error = null,
  announcements = [],
  pinnedCount = 0,
  targetedCount = 0,
  isHR = false,
  departments = [],
} = {}) {
  const pinned = announcements.filter((a) => a.isPinned);
  const recent = announcements.filter((a) => !a.isPinned);
  const total = announcements.length;

  const stats =
    !isLoading && total > 0
      ? `
      <div class="announcement-stats">
        <span><strong>${total}</strong> total</span>
        <span><strong>${pinnedCount}</strong> pinned</span>
        <span><strong>${targetedCount}</strong> targeted</span>
      </div>
    `
      : '';

  let content = '';
  if (isLoading) {
    content = `
      <div class="list-stack">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <div class="announcement-card announcement-card--skeleton" aria-hidden="true">
            <div class="skeleton-block announcement-card__avatar"></div>
            <div class="announcement-card__main">
              <div class="skeleton-line skeleton-line--title"></div>
              <div class="skeleton-line skeleton-line--sm"></div>
              <div class="skeleton-line"></div>
            </div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (total === 0) {
    content = `
      <div class="card empty-announcements">
        <div class="empty-announcements__icon">${icons.megaphone}</div>
        <p class="empty-state__title">No announcements yet</p>
        <p class="empty-state__desc">
          ${
            isHR
              ? 'Create your first announcement to keep your team informed and aligned.'
              : 'No announcements have been posted yet. Check back later for company updates.'
          }
        </p>
        ${
          isHR
            ? `<button type="button" class="ui-btn ui-btn--primary" id="announcement-create-empty">${icons.plus} New Announcement</button>`
            : ''
        }
      </div>
    `;
  } else {
    content = `
      ${
        pinned.length
          ? `
        <section class="announcement-section">
          <h2 class="section-title">Pinned</h2>
          <div class="list-stack">
            ${pinned.map((a) => renderCard(a, isHR)).join('')}
          </div>
        </section>
      `
          : ''
      }
      ${
        recent.length
          ? `
        <section class="announcement-section">
          <h2 class="section-title">Recent</h2>
          <div class="list-stack">
            ${recent.map((a) => renderCard(a, isHR)).join('')}
          </div>
        </section>
      `
          : ''
      }
    `;
  }

  return `
    <div class="page-stack page-stack--wide">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.megaphone}</span>
            Announcements
          </h1>
          <p class="page-subtitle">Company notices and updates from HR.</p>
          ${stats}
        </div>
        ${
          isHR
            ? `<div class="page-header__actions">
                <button type="button" class="ui-btn ui-btn--primary" id="announcement-create">
                  ${icons.plus}
                  New Announcement
                </button>
              </div>`
            : ''
        }
      </div>

      ${
        error
          ? `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`
          : ''
      }

      ${content}
      ${isHR ? renderCreateDialog(departments) : ''}
      ${isHR ? renderDeleteDialog() : ''}
    </div>
  `;
}

export function bindAnnouncementsPage(
  root,
  { tenantId, userId, isHR, onRefresh },
) {
  if (!root || !isHR) return () => {};

  const createModal = root.querySelector('#announcement-create-modal');
  const createForm = root.querySelector('#announcement-create-form');
  const createError = root.querySelector('#announcement-create-error');
  const createSubmit = root.querySelector('#announcement-create-submit');
  const deleteModal = root.querySelector('#announcement-delete-modal');
  const deleteError = root.querySelector('#announcement-delete-error');
  const deleteConfirm = root.querySelector('#announcement-delete-confirm');

  let pendingDeleteId = null;

  function setElError(el, message) {
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function openCreate() {
    if (!createModal || !createForm) return;
    setElError(createError, null);
    createForm.reset();
    createModal.hidden = false;
    createForm.querySelector('input[name="title"]')?.focus();
  }

  function closeCreate() {
    if (createModal) createModal.hidden = true;
    setElError(createError, null);
  }

  function openDelete(id) {
    pendingDeleteId = id;
    setElError(deleteError, null);
    if (deleteModal) deleteModal.hidden = false;
  }

  function closeDelete() {
    pendingDeleteId = null;
    if (deleteModal) deleteModal.hidden = true;
    setElError(deleteError, null);
  }

  const onClick = async (event) => {
    if (event.target.closest('#announcement-create, #announcement-create-empty')) {
      openCreate();
      return;
    }
    if (event.target.closest('[data-announcement-close]')) {
      closeCreate();
      return;
    }
    if (event.target.closest('[data-announcement-delete-cancel]')) {
      closeDelete();
      return;
    }
    const delBtn = event.target.closest('[data-announcement-delete]');
    if (delBtn) {
      openDelete(delBtn.getAttribute('data-announcement-delete'));
    }
  };
  root.addEventListener('click', onClick);

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    if (createModal && !createModal.hidden) closeCreate();
    if (deleteModal && !deleteModal.hidden) closeDelete();
  };
  window.addEventListener('keydown', onKeyDown);

  const onCreateSubmit = async (event) => {
    event.preventDefault();
    if (!createForm) return;
    setElError(createError, null);

    const fd = new FormData(createForm);
    const expiresRaw = String(fd.get('expiresAt') || '').trim();
    const expiresAt = expiresRaw
      ? new Date(`${expiresRaw}T23:59:59`).toISOString()
      : null;

    if (createSubmit) createSubmit.disabled = true;
    try {
      await createAnnouncement({
        tenantId,
        userId,
        title: String(fd.get('title') || ''),
        body: String(fd.get('body') || ''),
        isPinned: Boolean(fd.get('isPinned')),
        expiresAt,
        targetDepartmentId: String(fd.get('targetDepartmentId') || '') || null,
      });
      closeCreate();
      await onRefresh?.();
    } catch (err) {
      setElError(createError, err?.message || 'Failed to publish announcement.');
    } finally {
      if (createSubmit) createSubmit.disabled = false;
    }
  };
  createForm?.addEventListener('submit', onCreateSubmit);

  const onDeleteConfirm = async () => {
    if (!pendingDeleteId) return;
    setElError(deleteError, null);
    if (deleteConfirm) deleteConfirm.disabled = true;
    try {
      await deleteAnnouncement(pendingDeleteId, tenantId);
      closeDelete();
      await onRefresh?.();
    } catch (err) {
      setElError(deleteError, err?.message || 'Failed to delete announcement.');
    } finally {
      if (deleteConfirm) deleteConfirm.disabled = false;
    }
  };
  deleteConfirm?.addEventListener('click', onDeleteConfirm);

  return () => {
    root.removeEventListener('click', onClick);
    window.removeEventListener('keydown', onKeyDown);
    createForm?.removeEventListener('submit', onCreateSubmit);
    deleteConfirm?.removeEventListener('click', onDeleteConfirm);
  };
}

export function createAnnouncementsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  const isHR = canManageAnnouncements(tenantRole);

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;

    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderAnnouncementsPage({ ...cache, isHR });
      unbind = bindAnnouncementsPage(pageRoot, {
        tenantId,
        userId,
        isHR,
        onRefresh: () => load(true),
      });
      return;
    }

    pageRoot.innerHTML = renderAnnouncementsPage({ isLoading: true, isHR });

    try {
      const [list, departments] = await Promise.all([
        fetchAnnouncements({ tenantId, userId }),
        isHR ? fetchDepartments(tenantId).catch(() => []) : Promise.resolve([]),
      ]);
      if (req !== requestId || !isActiveRoute()) return;

      cache = {
        announcements: list.announcements,
        pinnedCount: list.pinnedCount,
        targetedCount: list.targetedCount,
        departments,
        error: null,
      };
      pageRoot.innerHTML = renderAnnouncementsPage({ ...cache, isHR });
      unbind = bindAnnouncementsPage(pageRoot, {
        tenantId,
        userId,
        isHR,
        onRefresh: () => load(true),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load announcements. Run supabase/desktop-auth-grants.sql (announcements + departments).'
          : err?.message || 'Failed to load announcements.';
      cache = {
        announcements: [],
        pinnedCount: 0,
        targetedCount: 0,
        departments: [],
        error: message,
      };
      pageRoot.innerHTML = renderAnnouncementsPage({ ...cache, isHR });
      console.error('[announcements]', err);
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
