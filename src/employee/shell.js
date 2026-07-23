import { EMPLOYEE_NAV, PAGE_TITLES } from './nav.js';
import { icons } from './icons.js';
import { renderPage } from './pages.js';
import { createMyProfileLoader } from './my-profile-page.js';
import { createAnnouncementsLoader } from './announcements-page.js';
import { createPayslipsLoader } from './payslips-page.js';
import { createDocumentsLoader } from './documents-page.js';
import { createFeedLoader } from './feed-page.js';
import { createRecognitionLoader } from './recognition-page.js';
import { createPointsLoader } from './points-page.js';
import { createBadgesLoader } from './badges-page.js';
import { createRewardsLoader } from './rewards-page.js';
import { createEotmLoader } from './eotm-page.js';
import { createQuizLoader } from './quiz-page.js';
import { createSurveysLoader } from './surveys-page.js';

function parseRoute() {
  const hash = window.location.hash || '#/dashboard';
  const key = hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard';
  return PAGE_TITLES[key] ? key : 'dashboard';
}

function renderNav(activeKey) {
  return EMPLOYEE_NAV.map(
    (group) => `
      <div class="nav-group">
        <p class="nav-group__label">${group.label}</p>
        <ul class="nav-group__list">
          ${group.items
            .map((item) => {
              const active = item.key === activeKey ? ' is-active' : '';
              return `
                <li>
                  <a class="nav-link${active}" href="${item.href}" data-route="${item.key}">
                    <span class="nav-link__icon">${item.icon}</span>
                    <span class="nav-link__label">${item.label}</span>
                  </a>
                </li>
              `;
            })
            .join('')}
        </ul>
      </div>
    `,
  ).join('');
}

export function createEmployeeApp({
  root,
  user,
  tenantName = 'Yusentro',
  tenantId = null,
  onSignOut,
}) {
  const displayName =
    user?.fullName || user?.email?.split('@')[0] || 'Employee';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar__brand">
          <div class="sidebar__logo">${icons.building}</div>
          <div class="sidebar__brand-text">
            <strong>${tenantName}</strong>
            <span>Workspace</span>
          </div>
        </div>
        <nav class="sidebar__nav" id="sidebar-nav"></nav>
        <div class="sidebar__footer">
          <div class="user-chip">
            <div class="avatar">${initials}</div>
            <div class="user-chip__meta">
              <strong>${displayName}</strong>
              <span>${user?.email ?? ''}</span>
            </div>
          </div>
          <button type="button" class="ui-btn ui-btn--ghost ui-btn--block" id="employee-sign-out">
            ${icons.logOut}
            Sign out
          </button>
        </div>
      </aside>

      <div class="shell-main">
        <header class="topbar">
          <button type="button" class="icon-btn" id="sidebar-toggle" aria-label="Toggle sidebar">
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
        <main class="shell-content" id="page-root"></main>
      </div>
    </div>
  `;

  const navEl = root.querySelector('#sidebar-nav');
  const pageRoot = root.querySelector('#page-root');
  const sidebar = root.querySelector('#sidebar');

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

  function paint() {
    const route = parseRoute();
    navEl.innerHTML = renderNav(route);
    document.title = `${PAGE_TITLES[route]} | ${tenantName}`;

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

    pageRoot.innerHTML = renderPage(route);
  }

  root.querySelector('#sidebar-toggle')?.addEventListener('click', () => {
    sidebar.classList.toggle('is-collapsed');
    root.querySelector('.app-shell')?.classList.toggle('sidebar-collapsed');
  });

  root.querySelector('#employee-sign-out')?.addEventListener('click', () => {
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
      window.removeEventListener('hashchange', onHashChange);
      root.innerHTML = '';
    },
    refresh: () => {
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
      paint();
    },
  };
}
