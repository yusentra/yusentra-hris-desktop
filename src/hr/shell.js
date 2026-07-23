import { HR_NAV, HR_PAGE_TITLES } from './nav.js';
import { icons } from '../employee/icons.js';
import { renderHrPage } from './pages.js';
import { fetchTenantDashboard } from '../lib/hr-dashboard.js';
import { createMyProfileLoader } from '../employee/my-profile-page.js';
import { createAnnouncementsLoader } from '../employee/announcements-page.js';
import { createPayslipsLoader } from '../employee/payslips-page.js';
import { createDocumentsLoader } from '../employee/documents-page.js';
import { createFeedLoader } from '../employee/feed-page.js';
import { createRecognitionLoader } from '../employee/recognition-page.js';
import { createPointsLoader } from '../employee/points-page.js';
import { createBadgesLoader } from '../employee/badges-page.js';
import { createRewardsLoader } from '../employee/rewards-page.js';
import { createEotmLoader } from '../employee/eotm-page.js';
import { createQuizLoader } from '../employee/quiz-page.js';
import { createSurveysLoader } from '../employee/surveys-page.js';
import { createHrPeopleLoaders } from './people-pages.js';

function parseRoute() {
  const hash = window.location.hash || '#/dashboard';
  const key = hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard';
  return HR_PAGE_TITLES[key] ? key : 'dashboard';
}

function isChildActive(item, activeKey) {
  if (!item.children) return false;
  return item.children.some((child) => child.key === activeKey);
}

function renderNavItem(item, activeKey) {
  if (item.children?.length) {
    const open = isChildActive(item, activeKey);
    return `
      <li class="nav-collapsible${open ? ' is-open' : ''}">
        <button type="button" class="nav-link nav-link--parent${open ? ' is-active' : ''}" data-collapse="${item.key}">
          <span class="nav-link__icon">${item.icon}</span>
          <span class="nav-link__label">${item.label}</span>
          <span class="nav-link__chevron">${icons.chevronDown}</span>
        </button>
        <ul class="nav-children">
          ${item.children
            .map((child) => {
              const active = child.key === activeKey ? ' is-active' : '';
              return `
                <li>
                  <a class="nav-link nav-link--child${active}" href="${child.href}" data-route="${child.key}">
                    <span class="nav-link__icon">${child.icon}</span>
                    <span class="nav-link__label">${child.label}</span>
                  </a>
                </li>
              `;
            })
            .join('')}
        </ul>
      </li>
    `;
  }

  const active = item.key === activeKey ? ' is-active' : '';
  return `
    <li>
      <a class="nav-link${active}" href="${item.href}" data-route="${item.key}">
        <span class="nav-link__icon">${item.icon}</span>
        <span class="nav-link__label">${item.label}</span>
      </a>
    </li>
  `;
}

function renderNav(activeKey) {
  return HR_NAV.map(
    (group) => `
      <div class="nav-group">
        <p class="nav-group__label">${group.label}</p>
        <ul class="nav-group__list">
          ${group.items.map((item) => renderNavItem(item, activeKey)).join('')}
        </ul>
      </div>
    `,
  ).join('');
}

export function createHrApp({
  root,
  user,
  tenantName = 'Yusentro',
  tenantId = null,
  onSignOut,
}) {
  const displayName = user?.fullName || user?.email?.split('@')[0] || 'HR Admin';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  let dashboardRequestId = 0;
  let cachedDashboard = {
    stats: [],
    error: null,
    loaded: false,
  };

  root.innerHTML = `
    <div class="app-shell app-shell--hr">
      <aside class="sidebar" id="hr-sidebar">
        <div class="sidebar__brand">
          <div class="sidebar__logo">${icons.building}</div>
          <div class="sidebar__brand-text">
            <strong>${tenantName}</strong>
            <span>HR Workspace</span>
          </div>
        </div>
        <nav class="sidebar__nav" id="hr-sidebar-nav"></nav>
        <div class="sidebar__footer">
          <div class="user-chip">
            <div class="avatar">${initials}</div>
            <div class="user-chip__meta">
              <strong>${displayName}</strong>
              <span>${user?.email ?? ''}</span>
            </div>
          </div>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--block" id="hr-sign-out">
            ${icons.logOut}
            Sign out
          </button>
        </div>
      </aside>

      <div class="shell-main">
        <header class="topbar">
          <button type="button" class="icon-btn" id="hr-sidebar-toggle" aria-label="Toggle sidebar">
            ${icons.panelLeft}
          </button>
          <div class="topbar__divider"></div>
          <div class="topbar__tenant">
            <span class="font-heading">${tenantName}</span>
          </div>
          <div class="topbar__spacer"></div>
          <div class="topbar__search">
            ${icons.search}
            <span>Search...</span>
            <kbd>/</kbd>
          </div>
          <button type="button" class="icon-btn" aria-label="Notifications" disabled>
            ${icons.bell}
          </button>
        </header>
        <main class="shell-content" id="hr-page-root"></main>
      </div>
    </div>
  `;

  const navEl = root.querySelector('#hr-sidebar-nav');
  const pageRoot = root.querySelector('#hr-page-root');
  const sidebar = root.querySelector('#hr-sidebar');
  const shell = root.querySelector('.app-shell');

  const profileLoader = createMyProfileLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'profile',
    tenantId,
    userId: user?.id,
  });

  const announcementsLoader = createAnnouncementsLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'announcements',
    tenantId,
    userId: user?.id,
    tenantRole: user?.tenantRole,
  });

  const payslipsLoader = createPayslipsLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'payslips',
    tenantId,
    userId: user?.id,
    tenantName,
  });

  const documentsLoader = createDocumentsLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'documents',
    tenantId,
    userId: user?.id,
    tenantRole: user?.tenantRole,
  });

  const feedLoader = createFeedLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'feed',
    tenantId,
    userId: user?.id,
    tenantRole: user?.tenantRole,
  });

  const recognitionLoader = createRecognitionLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'recognition',
    tenantId,
    userId: user?.id,
    tenantRole: user?.tenantRole,
  });

  const pointsLoader = createPointsLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'points',
    tenantId,
    userId: user?.id,
  });

  const badgesLoader = createBadgesLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'badges',
    tenantId,
    userId: user?.id,
  });

  const rewardsLoader = createRewardsLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'rewards',
    tenantId,
    userId: user?.id,
  });

  const eotmLoader = createEotmLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'eotm',
    tenantId,
    userId: user?.id,
  });

  const quizLoader = createQuizLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'quiz',
    tenantId,
    userId: user?.id,
  });

  const surveysLoader = createSurveysLoader({
    getPageRoot: () => pageRoot,
    isActiveRoute: () => parseRoute() === 'surveys',
    tenantId,
    userId: user?.id,
  });

  const peopleLoaders = createHrPeopleLoaders({
    getPageRoot: () => pageRoot,
    parseRoute,
    tenantId,
    userId: user?.id,
    tenantRole: user?.tenantRole,
  });

  function bindCollapse() {
    navEl.querySelectorAll('[data-collapse]').forEach((button) => {
      button.addEventListener('click', () => {
        button.closest('.nav-collapsible')?.classList.toggle('is-open');
      });
    });
  }

  function dashboardContext({ isLoading = false, error = null, stats = [] } = {}) {
    return {
      fullName: user?.fullName ?? null,
      tenantName,
      isLoading,
      error,
      stats,
    };
  }

  async function loadDashboard(force = false) {
    const requestId = ++dashboardRequestId;

    if (!force && cachedDashboard.loaded) {
      pageRoot.innerHTML = renderHrPage(
        'dashboard',
        dashboardContext({
          stats: cachedDashboard.stats,
          error: cachedDashboard.error,
        }),
      );
      return;
    }

    pageRoot.innerHTML = renderHrPage(
      'dashboard',
      dashboardContext({ isLoading: true }),
    );

    try {
      const data = await fetchTenantDashboard(tenantId);
      if (requestId !== dashboardRequestId || parseRoute() !== 'dashboard') {
        return;
      }
      cachedDashboard = {
        stats: data.stats,
        error: null,
        loaded: true,
      };
      pageRoot.innerHTML = renderHrPage(
        'dashboard',
        dashboardContext({ stats: data.stats }),
      );
    } catch (err) {
      if (requestId !== dashboardRequestId || parseRoute() !== 'dashboard') {
        return;
      }
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load dashboard stats. Run supabase/desktop-auth-grants.sql (employees SELECT + RLS).'
          : err?.message || 'Failed to load dashboard.';
      cachedDashboard = {
        stats: [],
        error: message,
        loaded: true,
      };
      pageRoot.innerHTML = renderHrPage(
        'dashboard',
        dashboardContext({ error: message, stats: [] }),
      );
      console.error('[hr-dashboard]', err);
    }
  }

  function paint() {
    const route = parseRoute();
    navEl.innerHTML = renderNav(route);
    document.title = `${HR_PAGE_TITLES[route]} | ${tenantName}`;
    bindCollapse();

    if (route === 'dashboard') {
      void loadDashboard();
      return;
    }

    if (route === 'profile') {
      void profileLoader.load();
      return;
    }

    if (route === 'announcements') {
      void announcementsLoader.load();
      return;
    }

    if (route === 'payslips') {
      void payslipsLoader.load();
      return;
    }

    if (route === 'documents') {
      void documentsLoader.load();
      return;
    }

    if (route === 'feed') {
      void feedLoader.load();
      return;
    }

    if (route === 'recognition') {
      void recognitionLoader.load();
      return;
    }

    if (route === 'points') {
      void pointsLoader.load();
      return;
    }

    if (route === 'badges') {
      void badgesLoader.load();
      return;
    }

    if (route === 'rewards') {
      void rewardsLoader.load();
      return;
    }

    if (route === 'eotm') {
      void eotmLoader.load();
      return;
    }

    if (route === 'quiz') {
      void quizLoader.load();
      return;
    }

    if (route === 'surveys') {
      void surveysLoader.load();
      return;
    }

    const peopleLoader = peopleLoaders.byRoute[route];
    if (peopleLoader) {
      void peopleLoader.load({ force: false });
      return;
    }

    pageRoot.innerHTML = renderHrPage(route);
  }

  root.querySelector('#hr-sidebar-toggle')?.addEventListener('click', () => {
    sidebar.classList.toggle('is-collapsed');
    shell.classList.toggle('sidebar-collapsed');
  });

  root.querySelector('#hr-sign-out')?.addEventListener('click', () => {
    onSignOut?.();
  });

  const onHashChange = () => paint();
  window.addEventListener('hashchange', onHashChange);

  if (!window.location.hash || window.location.hash === '#') {
    window.location.hash = '#/dashboard';
  } else {
    paint();
  }

  return {
    destroy() {
      dashboardRequestId += 1;
      profileLoader.destroy();
      announcementsLoader.destroy();
      payslipsLoader.destroy();
      documentsLoader.destroy();
      feedLoader.destroy();
      recognitionLoader.destroy();
      pointsLoader.destroy();
      badgesLoader.destroy();
      rewardsLoader.destroy();
      eotmLoader.destroy();
      quizLoader.destroy();
      surveysLoader.destroy();
      peopleLoaders.destroy();
      window.removeEventListener('hashchange', onHashChange);
      root.innerHTML = '';
    },
    refresh: () => {
      cachedDashboard.loaded = false;
      profileLoader.invalidate();
      announcementsLoader.invalidate();
      payslipsLoader.invalidate();
      documentsLoader.invalidate();
      feedLoader.invalidate();
      recognitionLoader.invalidate();
      pointsLoader.invalidate();
      badgesLoader.invalidate();
      rewardsLoader.invalidate();
      eotmLoader.invalidate();
      quizLoader.invalidate();
      surveysLoader.invalidate();
      peopleLoaders.invalidateAll();
      paint();
    },
  };
}
