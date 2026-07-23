import { icons } from './icons.js';
import { fetchPointsPage, sourceLabel } from '../lib/points.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function humanizeTier(tier) {
  return String(tier || 'BRONZE')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatPoints(n) {
  return new Intl.NumberFormat('en-PH').format(Number(n) || 0);
}

function renderLeaderboard(rows) {
  if (!rows.length) {
    return `
      <div class="empty-state">
        <p class="empty-state__title">No rankings yet</p>
        <p class="empty-state__desc">Earn points from recognition and engagement to appear here.</p>
      </div>
    `;
  }

  return `
    <ol class="leaderboard">
      ${rows
        .map(
          (row) => `
        <li class="${row.isMe ? 'is-me' : ''}">
          <span class="leaderboard__who">
            <span class="leaderboard__rank">#${row.rank}</span>
            <span>
              ${escapeHtml(row.name)}${row.isMe ? ' <em>(you)</em>' : ''}
              <small>${escapeHtml(humanizeTier(row.tier))}</small>
            </span>
          </span>
          <strong>${escapeHtml(formatPoints(row.totalPoints))}</strong>
        </li>
      `,
        )
        .join('')}
    </ol>
  `;
}

function renderLedger(entries) {
  if (!entries.length) {
    return `
      <div class="empty-state">
        <p class="empty-state__title">No points history yet</p>
        <p class="empty-state__desc">Give recognitions, complete quizzes, and more to start earning.</p>
      </div>
    `;
  }

  return `
    <div class="points-ledger">
      ${entries
        .map((entry) => {
          const positive = entry.points >= 0;
          return `
            <div class="points-ledger__row">
              <div>
                <p class="points-ledger__source">${escapeHtml(sourceLabel(entry.source))}</p>
                ${
                  entry.note
                    ? `<p class="points-ledger__note">${escapeHtml(entry.note)}</p>`
                    : ''
                }
                <p class="points-ledger__date">${escapeHtml(formatDateTime(entry.createdAt))}</p>
              </div>
              <span class="points-ledger__pts ${positive ? 'is-pos' : 'is-neg'}">
                ${positive ? '+' : ''}${escapeHtml(formatPoints(entry.points))}
              </span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderPointsPage({
  isLoading = false,
  error = null,
  totalPoints = 0,
  tier = 'BRONZE',
  rank = null,
  leaderboard = [],
  ledger = [],
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `
      <div class="stat-grid">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <article class="stat-card" aria-hidden="true">
            <div class="skeleton-line skeleton-line--sm"></div>
            <div class="skeleton-line skeleton-line--title" style="margin-top:0.5rem"></div>
          </article>
        `,
          )
          .join('')}
      </div>
      <div class="card"><div class="skeleton-line"></div><div class="skeleton-line" style="margin-top:0.75rem"></div></div>
    `;
  } else {
    body += `
      <div class="stat-grid">
        <article class="stat-card">
          <p class="stat-card__label">My points</p>
          <p class="stat-card__value">${escapeHtml(formatPoints(totalPoints))}</p>
        </article>
        <article class="stat-card">
          <p class="stat-card__label">Tier</p>
          <p class="stat-card__value stat-card__value--tier">${escapeHtml(humanizeTier(tier))}</p>
        </article>
        <article class="stat-card">
          <p class="stat-card__label">Rank</p>
          <p class="stat-card__value">${rank != null ? `#${escapeHtml(String(rank))}` : '—'}</p>
        </article>
      </div>
      <div class="card">
        <h3 class="card-title">Leaderboard</h3>
        ${renderLeaderboard(leaderboard)}
      </div>
      <div class="card">
        <h3 class="card-title">Points history</h3>
        ${renderLedger(ledger)}
      </div>
    `;
  }

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.trophy}</span>
            Points &amp; Leaderboard
          </h1>
          <p class="page-subtitle">Track your points and see top contributors.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

export function createPointsLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
}) {
  let requestId = 0;
  let cache = null;

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderPointsPage(cache);
      return;
    }

    pageRoot.innerHTML = renderPointsPage({ isLoading: true });
    try {
      const data = await fetchPointsPage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = renderPointsPage(cache);
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load points. Re-run supabase/desktop-auth-grants.sql (employee_tiers / points_ledger).'
          : err?.message || 'Failed to load points.';
      cache = {
        totalPoints: 0,
        tier: 'BRONZE',
        rank: null,
        leaderboard: [],
        ledger: [],
        error: message,
      };
      pageRoot.innerHTML = renderPointsPage(cache);
      console.error('[points]', err);
    }
  }

  return {
    load,
    invalidate() {
      cache = null;
    },
    destroy() {
      requestId += 1;
      cache = null;
    },
  };
}
