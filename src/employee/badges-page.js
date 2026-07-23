import { icons } from './icons.js';
import { fetchBadgesPage, rarityLabel } from '../lib/badges.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function filterChips(active) {
  return `
    <div class="filter-chips" role="tablist">
      ${['all', 'earned', 'locked']
        .map((f) => {
          const label =
            f === 'earned' ? 'Earned' : f === 'locked' ? 'Locked' : 'All';
          return `
            <button type="button" class="chip${f === active ? ' chip--active' : ''}" data-badge-filter="${f}">
              ${label}
            </button>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderBadgeTile(badge) {
  const earned = Boolean(badge.earned);
  const iconContent = badge.icon
    ? `<span class="badge-tile__emoji">${escapeHtml(badge.icon)}</span>`
    : icons.award;
  const awarded = formatDate(badge.awardedAt);

  return `
    <article class="badge-tile${!earned ? ' badge-tile--locked' : ''} badge-tile--${escapeHtml(String(badge.rarity || 'COMMON').toLowerCase())}">
      <div class="badge-tile__icon">${iconContent}</div>
      <h3>${escapeHtml(badge.name)}</h3>
      <p class="badge-tile__rarity">${escapeHtml(rarityLabel(badge.rarity))}</p>
      <p class="badge-tile__desc">${escapeHtml(badge.description)}</p>
      <p class="badge-tile__status">
        ${
          earned
            ? `Earned${awarded ? ` · ${escapeHtml(awarded)}` : ''}`
            : 'Locked'
        }
      </p>
    </article>
  `;
}

export function renderBadgesPage({
  isLoading = false,
  error = null,
  badges = [],
  filter = 'all',
  earnedCount = 0,
  total = 0,
} = {}) {
  const filtered = badges.filter((b) => {
    if (filter === 'earned') return b.earned;
    if (filter === 'locked') return !b.earned;
    return true;
  });

  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  body += `
    <div class="toolbar-row">
      ${filterChips(filter)}
      <p class="toolbar-meta">${escapeHtml(String(earnedCount))} / ${escapeHtml(String(total))} earned</p>
    </div>
  `;

  if (isLoading) {
    body += `
      <div class="badge-grid">
        ${Array.from({ length: 8 })
          .map(
            () => `
          <div class="badge-tile" aria-hidden="true">
            <div class="skeleton-block" style="width:2.5rem;height:2.5rem;margin:0 auto;border-radius:999px"></div>
            <div class="skeleton-line skeleton-line--sm" style="margin-top:0.75rem"></div>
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
          <p class="empty-state__title">
            ${
              filter === 'earned'
                ? 'No badges earned yet'
                : filter === 'locked'
                  ? 'Nothing locked'
                  : 'No badges yet'
            }
          </p>
          <p class="empty-state__desc">
            ${
              filter === 'earned'
                ? 'Keep engaging — recognitions and achievements unlock badges.'
                : 'Badges will appear here once configured by your HR team.'
            }
          </p>
        </div>
      </div>
    `;
  } else {
    body += `<div class="badge-grid">${filtered.map(renderBadgeTile).join('')}</div>`;
  }

  return `
    <div class="page-stack page-stack--wide">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.award}</span>
            Badges
          </h1>
          <p class="page-subtitle">Achievements unlocked across the platform.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

export function bindBadgesPage(root, { onFilter }) {
  if (!root) return () => {};
  const onClick = (event) => {
    const btn = event.target.closest('[data-badge-filter]');
    if (!btn) return;
    onFilter?.(btn.getAttribute('data-badge-filter') || 'all');
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

export function createBadgesLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  let filter = 'all';

  async function load(force = false, nextFilter = null) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    if (nextFilter != null) filter = nextFilter;

    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache && nextFilter == null) {
      pageRoot.innerHTML = renderBadgesPage({ ...cache, filter });
      unbind = bindBadgesPage(pageRoot, {
        onFilter: (f) => load(false, f),
      });
      return;
    }

    // Filter-only switch uses cached catalog.
    if (!force && cache && nextFilter != null) {
      pageRoot.innerHTML = renderBadgesPage({ ...cache, filter });
      unbind = bindBadgesPage(pageRoot, {
        onFilter: (f) => load(false, f),
      });
      return;
    }

    pageRoot.innerHTML = renderBadgesPage({ isLoading: true, filter });
    try {
      const data = await fetchBadgesPage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = renderBadgesPage({ ...cache, filter });
      unbind = bindBadgesPage(pageRoot, {
        onFilter: (f) => load(false, f),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load badges. Re-run supabase/desktop-auth-grants.sql (badges / employee_badges).'
          : err?.message || 'Failed to load badges.';
      cache = { badges: [], earnedCount: 0, total: 0, error: message };
      pageRoot.innerHTML = renderBadgesPage({ ...cache, filter });
      console.error('[badges]', err);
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
