import { icons } from './icons.js';

/**
 * Employee-visible sidebar (persolhr TENANT_SIDEBAR_ROUTES filtered to ESS).
 * Omits People / Payroll / Talent / Analytics / HR Settings (module-gated).
 */
export const EMPLOYEE_NAV = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', href: '#/dashboard', icon: icons.layoutDashboard },
      { key: 'profile', label: 'My Profile', href: '#/profile', icon: icons.userCircle },
      { key: 'announcements', label: 'Announcements', href: '#/announcements', icon: icons.megaphone },
    ],
  },
  {
    key: 'employee-portal',
    label: 'Employee Portal',
    items: [
      { key: 'attendance', label: 'Attendance', href: '#/attendance', icon: icons.clock },
      { key: 'leave', label: 'Leave', href: '#/leave', icon: icons.umbrella },
      { key: 'payslips', label: 'Payslips', href: '#/payslips', icon: icons.fileText },
      { key: 'documents', label: 'Document Library', href: '#/documents', icon: icons.folderOpen },
    ],
  },
  {
    key: 'engagement',
    label: 'Engagement',
    items: [
      { key: 'feed', label: 'Social Feed', href: '#/feed', icon: icons.newspaper },
      { key: 'recognition', label: 'Recognition', href: '#/recognition', icon: icons.star },
      { key: 'points', label: 'Points & Leaderboard', href: '#/points', icon: icons.trophy },
      { key: 'badges', label: 'Badges', href: '#/badges', icon: icons.award },
      { key: 'rewards', label: 'Rewards', href: '#/rewards', icon: icons.gift },
      { key: 'eotm', label: 'Employee of the Month', href: '#/eotm', icon: icons.crown },
      { key: 'quiz', label: 'Daily Quiz', href: '#/quiz', icon: icons.brain },
      { key: 'surveys', label: 'Surveys', href: '#/surveys', icon: icons.clipboardCheck },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      {
        key: 'notifications',
        label: 'Notifications',
        href: '#/notifications',
        icon: icons.bell,
      },
    ],
  },
];

export const PAGE_TITLES = {
  dashboard: 'Dashboard',
  profile: 'My Profile',
  announcements: 'Announcements',
  attendance: 'Attendance',
  leave: 'Leave',
  payslips: 'Payslips',
  documents: 'Document Library',
  feed: 'Social Feed',
  recognition: 'Recognition',
  points: 'Points & Leaderboard',
  badges: 'Badges',
  rewards: 'Rewards',
  eotm: 'Employee of the Month',
  quiz: 'Daily Quiz',
  surveys: 'Surveys',
  notifications: 'Notifications',
};
