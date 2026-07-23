import { icons } from './icons.js';
import {
  DOCUMENT_CATEGORIES,
  canManageDocuments,
  createCompanyDocument,
  deleteCompanyDocument,
  fetchCompanyDocuments,
  formatBytes,
  setDocumentPublished,
} from '../lib/documents.js';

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
  return String(value ?? '')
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

function categoryChips(active) {
  return `
    <div class="filter-chips" role="tablist">
      ${DOCUMENT_CATEGORIES.map(
        (cat) => `
        <button type="button" class="chip${cat === active ? ' chip--active' : ''}" data-doc-category="${escapeHtml(cat)}">
          ${escapeHtml(cat === 'ALL' ? 'All' : humanize(cat))}
        </button>
      `,
      ).join('')}
    </div>
  `;
}

function renderDocCard(doc, isHR) {
  const size = formatBytes(doc.fileSize);
  return `
    <article class="doc-card" data-doc-id="${escapeHtml(doc.id)}">
      <div class="doc-card__icon">${icons.folderOpen}</div>
      <div class="doc-card__main">
        <div class="doc-card__top">
          <div>
            <h3 class="doc-card__title">${escapeHtml(doc.title)}</h3>
            ${
              doc.description
                ? `<p class="doc-card__desc">${escapeHtml(doc.description)}</p>`
                : ''
            }
          </div>
          <div class="doc-card__badges">
            ${badge(humanize(doc.category), 'secondary')}
            ${
              doc.isPublished
                ? badge('Published', 'success')
                : badge('Draft', 'secondary')
            }
          </div>
        </div>
        <p class="doc-card__meta">
          ${escapeHtml(formatDate(doc.createdAt))}
          ${doc.uploaderName ? ` · ${escapeHtml(doc.uploaderName)}` : ''}
          ${size ? ` · ${escapeHtml(size)}` : ''}
        </p>
        <div class="doc-card__actions">
          <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-doc-copy="${escapeHtml(doc.id)}" title="Copy file key">
            Copy file key
          </button>
          ${
            isHR
              ? `
            <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-doc-toggle="${escapeHtml(doc.id)}">
              ${doc.isPublished ? 'Unpublish' : 'Publish'}
            </button>
            <button type="button" class="ui-btn ui-btn--danger ui-btn--sm" data-doc-delete="${escapeHtml(doc.id)}">
              Delete
            </button>
          `
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

function renderUploadDialog() {
  return `
    <div class="modal" id="doc-upload-modal" hidden>
      <div class="modal__backdrop" data-doc-close></div>
      <div class="modal__panel" role="dialog" aria-modal="true">
        <div class="modal__header">
          <h2>Add document</h2>
          <button type="button" class="icon-btn" data-doc-close aria-label="Close">${icons.x}</button>
        </div>
        <form id="doc-upload-form" class="modal__body" novalidate>
          <label class="field">
            <span class="field__label">Title</span>
            <input name="title" required maxlength="200" />
          </label>
          <label class="field">
            <span class="field__label">Description</span>
            <textarea name="description" rows="3"></textarea>
          </label>
          <div class="form-grid form-grid--2">
            <label class="field">
              <span class="field__label">Category</span>
              <select name="category">
                ${DOCUMENT_CATEGORIES.filter((c) => c !== 'ALL')
                  .map(
                    (c) =>
                      `<option value="${escapeHtml(c)}">${escapeHtml(humanize(c))}</option>`,
                  )
                  .join('')}
              </select>
            </label>
            <label class="field field--check" style="align-self:end">
              <input type="checkbox" name="isPublished" checked />
              <span>Publish immediately</span>
            </label>
          </div>
          <label class="field">
            <span class="field__label">File key / path</span>
            <input name="fileKey" required placeholder="e.g. tenants/.../handbook.pdf" />
          </label>
          <p class="field-hint">Desktop stores document metadata. Upload the binary in PersolHR / S3, then paste the file key here.</p>
          <p class="form-error" id="doc-upload-error" hidden></p>
          <div class="modal__footer">
            <button type="button" class="ui-btn ui-btn--outline" data-doc-close>Cancel</button>
            <button type="submit" class="ui-btn ui-btn--primary" id="doc-upload-submit">Save</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function renderDocumentsPage({
  isLoading = false,
  error = null,
  documents = [],
  category = 'ALL',
  isHR = false,
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  body += `<div class="toolbar-row">${categoryChips(category)}</div>`;

  if (isLoading) {
    body += `
      <div class="list-stack">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <div class="doc-card" aria-hidden="true">
            <div class="skeleton-block"></div>
            <div class="doc-card__main">
              <div class="skeleton-line skeleton-line--title"></div>
              <div class="skeleton-line skeleton-line--sm"></div>
            </div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (!documents.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No documents</p>
          <p class="empty-state__desc">
            ${
              isHR
                ? 'Add a company document to share policies and handbooks with your team.'
                : 'Published company documents will appear here.'
            }
          </p>
          ${
            isHR
              ? `<button type="button" class="ui-btn ui-btn--primary" id="doc-upload-empty">${icons.plus} Add document</button>`
              : ''
          }
        </div>
      </div>
    `;
  } else {
    body += `<div class="list-stack">${documents.map((d) => renderDocCard(d, isHR)).join('')}</div>`;
  }

  return `
    <div class="page-stack page-stack--wide">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.folderOpen}</span>
            Document Library
          </h1>
          <p class="page-subtitle">Company policies and shared documents.</p>
        </div>
        ${
          isHR
            ? `<div class="page-header__actions">
                <button type="button" class="ui-btn ui-btn--primary" id="doc-upload">
                  ${icons.plus}
                  Add document
                </button>
              </div>`
            : ''
        }
      </div>
      ${body}
      ${isHR ? renderUploadDialog() : ''}
    </div>
  `;
}

export function bindDocumentsPage(
  root,
  { tenantId, userId, isHR, documents, onRefresh, onFilter },
) {
  if (!root) return () => {};
  const byId = new Map((documents ?? []).map((d) => [d.id, d]));
  const modal = root.querySelector('#doc-upload-modal');
  const form = root.querySelector('#doc-upload-form');
  const errorEl = root.querySelector('#doc-upload-error');
  const submitBtn = root.querySelector('#doc-upload-submit');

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
    form.reset();
    const published = form.elements.namedItem('isPublished');
    if (published && 'checked' in published) published.checked = true;
    modal.hidden = false;
  }

  function closeModal() {
    if (modal) modal.hidden = true;
    setError(null);
  }

  const onClick = async (event) => {
    const catBtn = event.target.closest('[data-doc-category]');
    if (catBtn) {
      onFilter?.(catBtn.getAttribute('data-doc-category') || 'ALL');
      return;
    }
    if (event.target.closest('#doc-upload, #doc-upload-empty')) {
      openModal();
      return;
    }
    if (event.target.closest('[data-doc-close]')) {
      closeModal();
      return;
    }

    const copyBtn = event.target.closest('[data-doc-copy]');
    if (copyBtn) {
      const doc = byId.get(copyBtn.getAttribute('data-doc-copy'));
      if (doc?.fileKey) {
        try {
          await navigator.clipboard.writeText(doc.fileKey);
          copyBtn.textContent = 'Copied';
          setTimeout(() => {
            copyBtn.textContent = 'Copy file key';
          }, 1200);
        } catch {
          window.prompt('File key', doc.fileKey);
        }
      }
      return;
    }

    if (!isHR) return;

    const toggleBtn = event.target.closest('[data-doc-toggle]');
    if (toggleBtn) {
      const doc = byId.get(toggleBtn.getAttribute('data-doc-toggle'));
      if (!doc) return;
      toggleBtn.disabled = true;
      try {
        await setDocumentPublished(doc.id, tenantId, !doc.isPublished);
        await onRefresh?.();
      } catch (err) {
        window.alert(err?.message || 'Failed to update document.');
      } finally {
        toggleBtn.disabled = false;
      }
      return;
    }

    const deleteBtn = event.target.closest('[data-doc-delete]');
    if (deleteBtn) {
      const id = deleteBtn.getAttribute('data-doc-delete');
      if (!window.confirm('Delete this document?')) return;
      deleteBtn.disabled = true;
      try {
        await deleteCompanyDocument(id, tenantId);
        await onRefresh?.();
      } catch (err) {
        window.alert(err?.message || 'Failed to delete document.');
      } finally {
        deleteBtn.disabled = false;
      }
    }
  };
  root.addEventListener('click', onClick);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!form) return;
    setError(null);
    const fd = new FormData(form);
    if (submitBtn) submitBtn.disabled = true;
    try {
      await createCompanyDocument({
        tenantId,
        userId,
        title: String(fd.get('title') || ''),
        description: String(fd.get('description') || ''),
        category: String(fd.get('category') || 'GENERAL'),
        fileKey: String(fd.get('fileKey') || ''),
        isPublished: Boolean(fd.get('isPublished')),
      });
      closeModal();
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || 'Failed to save document.');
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

export function createDocumentsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let category = 'ALL';
  const isHR = canManageDocuments(tenantRole);

  async function load(force = false, nextCategory = null) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    if (nextCategory != null) category = nextCategory;

    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache && nextCategory == null) {
      pageRoot.innerHTML = renderDocumentsPage({ ...cache, category, isHR });
      unbind = bindDocumentsPage(pageRoot, {
        tenantId,
        userId,
        isHR,
        documents: cache.documents,
        onRefresh: () => load(true),
        onFilter: (cat) => load(true, cat),
      });
      return;
    }

    pageRoot.innerHTML = renderDocumentsPage({
      isLoading: true,
      category,
      isHR,
    });

    try {
      const documents = await fetchCompanyDocuments(tenantId, {
        includeDrafts: isHR,
        category,
      });
      if (req !== requestId || !isActiveRoute()) return;
      cache = { documents, error: null };
      pageRoot.innerHTML = renderDocumentsPage({ ...cache, category, isHR });
      unbind = bindDocumentsPage(pageRoot, {
        tenantId,
        userId,
        isHR,
        documents,
        onRefresh: () => load(true),
        onFilter: (cat) => load(true, cat),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load documents. Re-run supabase/desktop-auth-grants.sql (company_documents).'
          : err?.message || 'Failed to load documents.';
      cache = { documents: [], error: message };
      pageRoot.innerHTML = renderDocumentsPage({ ...cache, category, isHR });
      console.error('[documents]', err);
    }
  }

  return {
    load: () => load(false),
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
