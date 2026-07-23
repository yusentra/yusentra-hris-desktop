import { icons } from './icons.js';
import { renderMyProfile } from './my-profile-page.js';
import { renderAnnouncementsPage } from './announcements-page.js';
import { renderPayslipsPage } from './payslips-page.js';
import { renderDocumentsPage } from './documents-page.js';
import { renderFeedPage } from './feed-page.js';
import { renderRecognitionPage } from './recognition-page.js';
import { renderPointsPage } from './points-page.js';
import { renderBadgesPage } from './badges-page.js';
import { renderRewardsPage } from './rewards-page.js';
import { renderEotmPage } from './eotm-page.js';
import { renderQuizPage } from './quiz-page.js';
import { renderSurveysPage } from './surveys-page.js';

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

function emptyState(title, description) {
  return `
    <div class="empty-state">
      <p class="empty-state__title">${title}</p>
      <p class="empty-state__desc">${description}</p>
    </div>
  `;
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${label}</span>`;
}

function btn(label, variant = 'primary', icon = '') {
  return `<button type="button" class="ui-btn ui-btn--${variant}" disabled>${icon}${label}</button>`;
}

export function renderDashboard() {
  const today = new Date().toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return `
    <div class="page-stack page-stack--wide">
      <section class="welcome-block">
        <div>
          <h1 class="welcome-block__title">
            Good afternoon, <span class="text-primary">Alex</span>
          </h1>
          <p class="welcome-block__date">${today}</p>
        </div>
        <div class="welcome-chip">
          ${icons.sparkles}
          <span>Employee workspace</span>
        </div>
      </section>

      <section class="stat-grid">
        <article class="stat-card">
          <p class="stat-card__label">Leave balance</p>
          <p class="stat-card__value">12.5</p>
          <p class="stat-card__hint">Days remaining</p>
        </article>
        <article class="stat-card">
          <p class="stat-card__label">Attendance</p>
          <p class="stat-card__value">98%</p>
          <p class="stat-card__hint">This month</p>
        </article>
        <article class="stat-card">
          <p class="stat-card__label">Points</p>
          <p class="stat-card__value">340</p>
          <p class="stat-card__hint">Silver tier</p>
        </article>
      </section>

      <section>
        <h2 class="section-title">Quick actions</h2>
        <div class="quick-grid">
          <a class="quick-card" href="#/attendance">
            <span class="quick-card__icon">${icons.clock}</span>
            <span class="quick-card__label">Attendance</span>
            <span class="quick-card__desc">Clock in &amp; out</span>
          </a>
          <a class="quick-card" href="#/leave">
            <span class="quick-card__icon">${icons.umbrella}</span>
            <span class="quick-card__label">Leave</span>
            <span class="quick-card__desc">Apply &amp; balances</span>
          </a>
          <a class="quick-card" href="#/payslips">
            <span class="quick-card__icon">${icons.fileText}</span>
            <span class="quick-card__label">Payslips</span>
            <span class="quick-card__desc">View &amp; download</span>
          </a>
          <a class="quick-card" href="#/documents">
            <span class="quick-card__icon">${icons.folderOpen}</span>
            <span class="quick-card__label">Documents</span>
            <span class="quick-card__desc">Company library</span>
          </a>
        </div>
      </section>
    </div>
  `;
}

export function renderProfile(context = {}) {
  return renderMyProfile(context);
}

export function renderAnnouncements(context = {}) {
  return renderAnnouncementsPage(context);
}

export function renderAttendance() {
  return `
    <div class="page-stack">
      <div class="hero-panel">
        <div>
          <h1 class="page-title">
            <span class="page-title__icon">${icons.clock}</span>
            Attendance
          </h1>
          <p class="page-subtitle">Wednesday, July 22, 2026 — Have a great day, Alex!</p>
        </div>
        <div class="status-pill">
          <span class="status-dot status-dot--out"></span>
          Clocked Out
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button type="button" class="tab tab--active" disabled>Clock</button>
        <button type="button" class="tab" disabled>My Corrections</button>
        <button type="button" class="tab" disabled>My Overtime</button>
      </div>

      <div class="card attendance-clock">
        <p class="attendance-clock__time">09:00 AM – 06:00 PM</p>
        <p class="attendance-clock__shift">Assigned shift · Grace 10 min</p>
        <div class="attendance-clock__actions">
          ${btn('Clock in', 'primary', icons.clock)}
          ${btn('Start break', 'outline', icons.timer)}
        </div>
        <div class="attendance-meta">
          <div><span>Clock in</span><strong>—</strong></div>
          <div><span>Clock out</span><strong>—</strong></div>
          <div><span>Break</span><strong>0m</strong></div>
        </div>
      </div>
    </div>
  `;
}

export function renderLeave() {
  return `
    <div class="page-stack">
      ${pageHeader({
        title: 'My Leave',
        subtitle: 'Check balances and file leave requests.',
        icon: icons.umbrella,
        actions: btn('Apply leave', 'primary', icons.plus),
      })}

      <div class="stat-grid stat-grid--4">
        <article class="stat-card stat-card--compact">
          <p class="stat-card__label">Vacation</p>
          <p class="stat-card__value">8.0</p>
        </article>
        <article class="stat-card stat-card--compact">
          <p class="stat-card__label">Sick</p>
          <p class="stat-card__value">10.0</p>
        </article>
        <article class="stat-card stat-card--compact">
          <p class="stat-card__label">SIL</p>
          <p class="stat-card__value">5.0</p>
        </article>
        <article class="stat-card stat-card--compact">
          <p class="stat-card__label">Pending</p>
          <p class="stat-card__value">1</p>
        </article>
      </div>

      <div class="card">
        <div class="card-toolbar">
          <h3 class="card-title">Requests</h3>
          <div class="filter-chips">
            <button type="button" class="chip chip--active" disabled>All</button>
            <button type="button" class="chip" disabled>Pending</button>
            <button type="button" class="chip" disabled>Approved</button>
            <button type="button" class="chip" disabled>Rejected</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Dates</th>
                <th>Days</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Vacation Leave</td>
                <td>Aug 4 – Aug 5, 2026</td>
                <td>2.0</td>
                <td>${badge('Pending', 'secondary')}</td>
              </tr>
              <tr>
                <td>Sick Leave</td>
                <td>Jun 12, 2026</td>
                <td>1.0</td>
                <td>${badge('Approved', 'success')}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function renderPayslips(context = {}) {
  return renderPayslipsPage(context);
}

export function renderDocuments(context = {}) {
  return renderDocumentsPage(context);
}

export function renderFeed(context = {}) {
  return renderFeedPage(context);
}

export function renderRecognition(context = {}) {
  return renderRecognitionPage(context);
}

export function renderPoints(context = {}) {
  return renderPointsPage(context);
}

export function renderBadges(context = {}) {
  return renderBadgesPage(context);
}

export function renderRewards(context = {}) {
  return renderRewardsPage(context);
}

export function renderEotm(context = {}) {
  return renderEotmPage(context);
}

export function renderQuiz(context = {}) {
  return renderQuizPage(context);
}

export function renderSurveys(context = {}) {
  return renderSurveysPage(context);
}

export function renderNotifications() {
  return `
    <div class="page-stack page-stack--narrow">
      ${pageHeader({
        title: 'Notifications',
        subtitle: 'Choose how you want to be notified.',
        icon: icons.bell,
      })}
      <div class="card">
        <div class="pref-row">
          <div><strong>Leave updates</strong><p>Approvals and balance changes</p></div>
          <div class="pref-toggles"><label><input type="checkbox" checked disabled> In-app</label><label><input type="checkbox" checked disabled> Email</label></div>
        </div>
        <div class="pref-row">
          <div><strong>Payslip released</strong><p>When a new payslip is available</p></div>
          <div class="pref-toggles"><label><input type="checkbox" checked disabled> In-app</label><label><input type="checkbox" disabled> Email</label></div>
        </div>
        <div class="pref-row">
          <div><strong>Recognition</strong><p>When someone recognizes you</p></div>
          <div class="pref-toggles"><label><input type="checkbox" checked disabled> In-app</label><label><input type="checkbox" checked disabled> Email</label></div>
        </div>
        <div class="pref-row">
          <div><strong>Quiet hours</strong><p>Pause email notifications overnight</p></div>
          <div class="pref-toggles"><label><input type="checkbox" disabled> Enabled</label></div>
        </div>
      </div>
    </div>
  `;
}

const PAGES = {
  dashboard: renderDashboard,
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

export function renderPage(routeKey, context = {}) {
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
  const render = PAGES[routeKey] ?? renderDashboard;
  return render();
}
