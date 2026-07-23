import { icons } from './icons.js';
import {
  REWARD_CATEGORY_LABELS,
  fetchRewardsPage,
  redeemReward,
} from '../lib/rewards.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function categoryLabel(cat) {
  return REWARD_CATEGORY_LABELS[cat] || cat;
}

function renderRewardCard(reward, canRedeem) {
  const disabled =
    !canRedeem || reward.outOfStock
      ? ' disabled'
      : '';
  return `
    <article class="reward-card" data-reward-id="${escapeHtml(reward.id)}">
      <p class="reward-card__cat">${escapeHtml(categoryLabel(reward.category))}</p>
      <h3>${escapeHtml(reward.name)}</h3>
      <p>${escapeHtml(reward.description)}</p>
      <div class="reward-card__footer">
        <strong>${escapeHtml(String(reward.pointsCost))} pts</strong>
        <button type="button" class="ui-btn ui-btn--outline ui-btn--sm" data-reward-redeem="${escapeHtml(reward.id)}"${disabled}>
          ${reward.outOfStock ? 'Out of stock' : 'Redeem'}
        </button>
      </div>
      ${
        reward.remaining != null
          ? `<p class="reward-card__stock">${escapeHtml(String(reward.remaining))} left</p>`
          : ''
      }
    </article>
  `;
}

export function renderRewardsPage({
  isLoading = false,
  error = null,
  balance = 0,
  rewards = [],
  redemptions = [],
  canRedeem = false,
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }

  if (isLoading) {
    body += `
      <div class="stat-grid"><article class="stat-card" aria-hidden="true"><div class="skeleton-line"></div></article></div>
      <div class="card-grid-3">${Array.from({ length: 3 }).map(() => '<div class="reward-card"><div class="skeleton-line"></div></div>').join('')}</div>
    `;
  } else {
    body += `
      <div class="stat-grid">
        <article class="stat-card">
          <p class="stat-card__label">Available points</p>
          <p class="stat-card__value">${escapeHtml(String(balance))}</p>
        </article>
      </div>
    `;

    if (!rewards.length) {
      body += `
        <div class="card">
          <div class="empty-state">
            <p class="empty-state__title">No rewards yet</p>
            <p class="empty-state__desc">When HR publishes rewards, you can redeem them here.</p>
          </div>
        </div>
      `;
    } else {
      body += `<div class="card-grid-3">${rewards.map((r) => renderRewardCard(r, canRedeem)).join('')}</div>`;
    }

    body += `
      <div class="card">
        <h3 class="card-title">My redemptions</h3>
        ${
          redemptions.length
            ? `<div class="points-ledger">
                ${redemptions
                  .map(
                    (r) => `
                  <div class="points-ledger__row">
                    <div>
                      <p class="points-ledger__source">${escapeHtml(r.rewardName)}</p>
                      <p class="points-ledger__date">${escapeHtml(formatDate(r.createdAt))} · ${escapeHtml(r.status)}</p>
                    </div>
                    <span class="points-ledger__pts is-neg">-${escapeHtml(String(r.pointsSpent))}</span>
                  </div>
                `,
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state"><p class="empty-state__desc">No redemptions yet.</p></div>`
        }
      </div>
    `;
  }

  return `
    <div class="page-stack">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title"><span class="page-title__icon">${icons.gift}</span> Rewards</h1>
          <p class="page-subtitle">Redeem points from the company catalog.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

export function bindRewardsPage(root, { tenantId, userId, onRefresh }) {
  if (!root) return () => {};
  const onClick = async (event) => {
    const btn = event.target.closest('[data-reward-redeem]');
    if (!btn || btn.disabled) return;
    const id = btn.getAttribute('data-reward-redeem');
    if (!window.confirm('Redeem this reward using your points?')) return;
    btn.disabled = true;
    try {
      await redeemReward(id, tenantId, userId);
      await onRefresh?.();
    } catch (err) {
      window.alert(err?.message || 'Failed to redeem reward.');
      btn.disabled = false;
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

export function createRewardsLoader({ getPageRoot, isActiveRoute, tenantId, userId }) {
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
      pageRoot.innerHTML = renderRewardsPage(cache);
      unbind = bindRewardsPage(pageRoot, {
        tenantId,
        userId,
        onRefresh: () => load(true),
      });
      return;
    }

    pageRoot.innerHTML = renderRewardsPage({ isLoading: true });
    try {
      const data = await fetchRewardsPage(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, canRedeem: Boolean(data.myEmployeeId), error: null };
      pageRoot.innerHTML = renderRewardsPage(cache);
      unbind = bindRewardsPage(pageRoot, {
        tenantId,
        userId,
        onRefresh: () => load(true),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load rewards. Re-run supabase/desktop-auth-grants.sql (rewards / reward_redemptions).'
          : err?.message || 'Failed to load rewards.';
      cache = { balance: 0, rewards: [], redemptions: [], canRedeem: false, error: message };
      pageRoot.innerHTML = renderRewardsPage(cache);
      console.error('[rewards]', err);
    }
  }

  return {
    load,
    invalidate() { cache = null; },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
    },
  };
}
