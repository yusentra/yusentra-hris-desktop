import { icons } from '../employee/icons.js';
import { HR_PAGE_TITLES } from './nav.js';
import { getGreeting, getFormattedDate } from '../lib/hr-dashboard.js';
import { renderEmployeesPage } from './employees-page.js';
import {
  renderDepartmentsPage,
  renderOrgChartPage,
  renderPositionsPage,
  renderTeamsPage,
} from './organization-pages.js';
import {
  renderDocumentRequestsPage,
  renderProfileRequestsPage,
} from './hr-requests-pages.js';
import {
  renderContributionsPage,
  renderLoansPage,
  renderPayrollPage,
} from './payroll-pages.js';
import {
  renderOutsourcingPage,
  renderPayTemplatesPage,
  renderPayrollSettingsPage,
  renderReportsPage,
} from './payroll-config-pages.js';
import {
  renderCareersPage,
  renderCandidatesPage,
  renderPostingsPage,
  renderReferralsPage,
  renderRequisitionsPage,
} from './recruitment-pages.js';
import {
  renderProfile,
  renderAnnouncements,
  renderAttendance,
  renderLeave,
  renderPayslips,
  renderDocuments,
  renderFeed,
  renderRecognition,
  renderPoints,
  renderBadges,
  renderRewards,
  renderEotm,
  renderQuiz,
  renderSurveys,
  renderNotifications,
} from '../employee/pages.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pageHeader({ title, subtitle, icon, actions = '' }) {
  return `
    <div class="page-header">
      <div class="page-header__text">
        <h1 class="page-title">
          ${icon ? `<span class="page-title__icon">${icon}</span>` : ''}
          ${title}
        </h1>
        ${subtitle ? `<p class="page-subtitle">${subtitle}</p>` : ''}
      </div>
      ${actions ? `<div class="page-header__actions">${actions}</div>` : ''}
    </div>
  `;
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${label}</span>`;
}

function btn(label, variant = 'primary', icon = '') {
  return `<button type="button" class="ui-btn ui-btn--${variant}" disabled>${icon}${label}</button>`;
}

function adminListPage({
  title,
  subtitle,
  icon,
  actionLabel = 'Add',
  columns,
  rows,
  filters = '',
}) {
  return `
    <div class="page-stack page-stack--wide">
      ${pageHeader({
        title,
        subtitle,
        icon,
        actions: btn(actionLabel, 'primary', icons.plus),
      })}
      ${filters}
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>${columns.map((c) => `<th>${c}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (row) =>
                    `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function filterBar(placeholder = 'Search...') {
  return `
    <div class="toolbar-row">
      <div class="search-field">
        ${icons.search}
        <input type="search" placeholder="${placeholder}" disabled />
      </div>
      <div class="filter-chips">
        <button type="button" class="chip chip--active" disabled>All</button>
        <button type="button" class="chip" disabled>Active</button>
        <button type="button" class="chip" disabled>Inactive</button>
      </div>
    </div>
  `;
}

const STAT_ICONS = {
  totalEmployees: icons.users,
  activeEmployees: icons.userCheck,
  regularEmployees: icons.briefcase,
};

const QUICK_ACTIONS = [
  {
    label: 'Employees',
    description: 'Manage workforce',
    icon: icons.users,
    href: '#/employees',
  },
  {
    label: 'Attendance',
    description: 'Time tracking',
    icon: icons.clock,
    href: '#/attendance/timesheet',
  },
  {
    label: 'Payroll',
    description: 'Run & manage',
    icon: icons.dollarSign,
    href: '#/payroll',
  },
  {
    label: 'Leave',
    description: 'Requests & balance',
    icon: icons.calendarDays,
    href: '#/leave/requests',
  },
  {
    label: 'Reports',
    description: 'View analytics',
    icon: icons.fileText,
    href: '#/payroll/reports',
  },
  {
    label: 'Recruitment',
    description: 'Hire talent',
    icon: icons.userPlus,
    href: '#/recruitment/candidates',
  },
];

function renderStatSkeleton() {
  return `
    <article class="stat-card stat-card--with-icon" aria-hidden="true">
      <div class="stat-card__icon skeleton-block"></div>
      <div class="stat-card__body">
        <div class="skeleton-line skeleton-line--sm"></div>
        <div class="skeleton-line skeleton-line--lg"></div>
      </div>
    </article>
  `;
}

function renderStatCard(stat) {
  const icon = STAT_ICONS[stat.key] ?? icons.users;
  const value = Number(stat.value ?? 0).toLocaleString('en-PH');
  return `
    <article class="stat-card stat-card--with-icon">
      <div class="stat-card__icon">${icon}</div>
      <div class="stat-card__body">
        <p class="stat-card__label">${escapeHtml(stat.label)}</p>
        <p class="stat-card__value">${value}</p>
      </div>
    </article>
  `;
}

/**
 * HR Dashboard — mirrors PersolHR tenant dashboard:
 * Welcome + 3 employee stats + Quick Actions.
 *
 * @param {{
 *   fullName?: string | null,
 *   tenantName?: string | null,
 *   isLoading?: boolean,
 *   error?: string | null,
 *   stats?: Array<{ key: string, label: string, value: number }>,
 * }} [options]
 */
export function renderHrDashboard({
  fullName = null,
  tenantName = null,
  isLoading = false,
  error = null,
  stats = [],
} = {}) {
  const firstName =
    fullName?.trim()?.split(/\s+/)[0] ||
    'there';
  const chipLabel = tenantName?.trim() || 'HR Admin workspace';

  const welcome = isLoading
    ? `
      <section class="welcome-block" aria-busy="true">
        <div>
          <div class="skeleton-line skeleton-line--title"></div>
          <div class="skeleton-line skeleton-line--sm" style="margin-top:0.5rem"></div>
        </div>
      </section>
    `
    : `
      <section class="welcome-block">
        <div>
          <h1 class="welcome-block__title">
            ${getGreeting()}, <span class="text-primary">${escapeHtml(firstName)}</span>
          </h1>
          <p class="welcome-block__date">${getFormattedDate()}</p>
        </div>
        <div class="welcome-chip">
          ${icons.sparkles}
          <span>${escapeHtml(chipLabel)}</span>
        </div>
      </section>
    `;

  const statsSection = isLoading
    ? `<section class="stat-grid">${renderStatSkeleton()}${renderStatSkeleton()}${renderStatSkeleton()}</section>`
    : stats.length
      ? `<section class="stat-grid">${stats.map(renderStatCard).join('')}</section>`
      : '';

  const errorBanner = error
    ? `
      <div class="page-alert page-alert--error" role="alert">
        <p>${escapeHtml(error)}</p>
      </div>
    `
    : '';

  const quickActions =
    isLoading
      ? ''
      : `
      <section>
        <div class="section-heading">
          <h2 class="section-title">Quick Actions</h2>
          <span class="section-heading__meta">Navigate to key modules</span>
        </div>
        <div class="quick-grid quick-grid--6">
          ${QUICK_ACTIONS.map(
            (action) => `
            <a class="quick-card quick-card--centered" href="${action.href}">
              <span class="quick-card__icon-wrap">${action.icon}</span>
              <span class="quick-card__label">${action.label}</span>
              <span class="quick-card__desc">${action.description}</span>
            </a>
          `,
          ).join('')}
        </div>
      </section>
    `;

  return `
    <div class="page-stack page-stack--wide">
      ${welcome}
      ${errorBanner}
      ${statsSection}
      ${quickActions}
    </div>
  `;
}

function renderEmployees(context = {}) {
  return renderEmployeesPage(context);
}

function renderAnalyticsOverview() {
  return `
    <div class="page-stack page-stack--wide">
      ${pageHeader({
        title: 'Analytics Overview',
        subtitle: 'Workforce health at a glance.',
        icon: icons.pieChart,
      })}
      <div class="stat-grid">
        <article class="stat-card"><p class="stat-card__label">Headcount</p><p class="stat-card__value">128</p></article>
        <article class="stat-card"><p class="stat-card__label">Turnover (YTD)</p><p class="stat-card__value">6.2%</p></article>
        <article class="stat-card"><p class="stat-card__label">Attendance rate</p><p class="stat-card__value">96%</p></article>
      </div>
      <div class="card-grid-2">
        <div class="card chart-placeholder"><h3 class="card-title">Hires vs separations</h3><div class="chart-bars">${[40, 65, 50, 80, 55, 70].map((h) => `<span style="height:${h}%"></span>`).join('')}</div></div>
        <div class="card chart-placeholder"><h3 class="card-title">Headcount by department</h3><div class="chart-bars chart-bars--alt">${[70, 45, 55, 35, 60].map((h) => `<span style="height:${h}%"></span>`).join('')}</div></div>
      </div>
    </div>
  `;
}

function renderBranding() {
  return `
    <div class="page-stack">
      ${pageHeader({
        title: 'Branding',
        subtitle: 'Workspace logo and brand colors.',
        icon: icons.palette,
        actions: btn('Save changes', 'primary'),
      })}
      <div class="card-grid-2">
        <div class="card">
          <h3 class="card-title">Logo</h3>
          <div class="brand-upload">Upload light / dark logo</div>
        </div>
        <div class="card">
          <h3 class="card-title">Primary color</h3>
          <div class="color-swatches">
            <button type="button" class="swatch swatch--active" style="background:hsl(18 70% 48%)" disabled></button>
            <button type="button" class="swatch" style="background:hsl(221 83% 53%)" disabled></button>
            <button type="button" class="swatch" style="background:hsl(152 76% 36%)" disabled></button>
            <button type="button" class="swatch" style="background:hsl(263 70% 50%)" disabled></button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function genericAdminPage(routeKey) {
  const title = HR_PAGE_TITLES[routeKey] || 'Page';
  return adminListPage({
    title,
    subtitle: `${title} management — layout preview only.`,
    icon: icons.clipboardList,
    actionLabel: 'Create',
    columns: ['Name', 'Owner', 'Updated', 'Status'],
    rows: [
      [`Sample ${title} A`, 'Jordan Cruz', 'Jul 20, 2026', badge('Active', 'success')],
      [`Sample ${title} B`, 'Sam Ortiz', 'Jul 12, 2026', badge('Draft', 'secondary')],
      [`Sample ${title} C`, 'Alex Rivera', 'Jun 30, 2026', badge('Active', 'success')],
    ],
    filters: filterBar(`Search ${title.toLowerCase()}...`),
  });
}

const SHARED = {
  profile: renderProfile,
  announcements: renderAnnouncements,
  attendance: renderAttendance,
  leave: renderLeave,
  payslips: renderPayslips,
  documents: renderDocuments,
  feed: renderFeed,
  recognition: renderRecognition,
  points: renderPoints,
  badges: renderBadges,
  rewards: renderRewards,
  eotm: renderEotm,
  quiz: renderQuiz,
  surveys: renderSurveys,
  notifications: renderNotifications,
};

const CUSTOM = {
  employees: renderEmployees,
  'organization/org-chart': (ctx) => renderOrgChartPage(ctx),
  'organization/departments': (ctx) => renderDepartmentsPage(ctx),
  'organization/teams': (ctx) => renderTeamsPage(ctx),
  'organization/positions': (ctx) => renderPositionsPage(ctx),
  payroll: (ctx) => renderPayrollPage(ctx),
  'payroll/contributions': (ctx) => renderContributionsPage(ctx),
  'payroll/loans': (ctx) => renderLoansPage(ctx),
  'payroll/outsourcing': (ctx) => renderOutsourcingPage(ctx),
  'payroll/reports': (ctx) => renderReportsPage(ctx),
  'payroll/settings': (ctx) => renderPayrollSettingsPage(ctx),
  'payroll/pay-templates': (ctx) => renderPayTemplatesPage(ctx),
  'recruitment/requisitions': (ctx) => renderRequisitionsPage(ctx),
  'recruitment/postings': (ctx) => renderPostingsPage(ctx),
  careers: (ctx) => renderCareersPage(ctx),
  'recruitment/candidates': (ctx) => renderCandidatesPage(ctx),
  'recruitment/referrals': (ctx) => renderReferralsPage(ctx),
  analytics: renderAnalyticsOverview,
  'settings/branding': renderBranding,
  'hr-requests/profiles': (ctx) => renderProfileRequestsPage(ctx),
  'hr-requests/documents': (ctx) => renderDocumentRequestsPage(ctx),
  'settings/roles': () =>
    adminListPage({
      title: 'Roles',
      subtitle: 'Org roles and module permissions.',
      icon: icons.shieldCheck,
      actionLabel: 'Create role',
      columns: ['Role', 'Type', 'Members', 'Status'],
      rows: [
        ['HR Admin', 'System', '2', badge('Active', 'success')],
        ['Manager', 'System', '8', badge('Active', 'success')],
        ['Employee', 'System', '110', badge('Active', 'success')],
      ],
    }),
};

export function renderHrPage(routeKey, context = {}) {
  if (routeKey === 'dashboard') {
    return renderHrDashboard(context);
  }
  if (routeKey === 'employees') return renderEmployees(context);
  if (
    routeKey === 'organization/org-chart' ||
    routeKey === 'organization/departments' ||
    routeKey === 'organization/teams' ||
    routeKey === 'organization/positions' ||
    routeKey === 'hr-requests/profiles' ||
    routeKey === 'hr-requests/documents' ||
    routeKey === 'payroll' ||
    routeKey === 'payroll/contributions' ||
    routeKey === 'payroll/loans' ||
    routeKey === 'payroll/outsourcing' ||
    routeKey === 'payroll/reports' ||
    routeKey === 'payroll/settings' ||
    routeKey === 'payroll/pay-templates' ||
    routeKey === 'recruitment/requisitions' ||
    routeKey === 'recruitment/postings' ||
    routeKey === 'careers' ||
    routeKey === 'recruitment/candidates' ||
    routeKey === 'recruitment/referrals'
  ) {
    return CUSTOM[routeKey](context);
  }
  if (CUSTOM[routeKey]) return CUSTOM[routeKey]();
  if (routeKey === 'profile') return renderProfile(context);
  if (routeKey === 'announcements') return renderAnnouncements(context);
  if (routeKey === 'payslips') return renderPayslips(context);
  if (routeKey === 'documents') return renderDocuments(context);
  if (routeKey === 'feed') return renderFeed(context);
  if (routeKey === 'recognition') return renderRecognition(context);
  if (routeKey === 'points') return renderPoints(context);
  if (routeKey === 'badges') return renderBadges(context);
  if (routeKey === 'rewards') return renderRewards(context);
  if (routeKey === 'eotm') return renderEotm(context);
  if (routeKey === 'quiz') return renderQuiz(context);
  if (routeKey === 'surveys') return renderSurveys(context);
  if (SHARED[routeKey]) return SHARED[routeKey]();
  if (HR_PAGE_TITLES[routeKey]) return genericAdminPage(routeKey);
  return renderHrDashboard(context);
}
