import type { PageId } from './config';

export type UserRole =
  | 'super_admin'
  | 'director'
  | 'marketing_manager'
  | 'seo_manager'
  | 'executive';

export interface RoleDefinition {
  id: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  dashboardTitle: string;
  dashboardSubtitle: string;
  allowedPages: PageId[];
  permissions: {
    canManageTeam: boolean;
    canManageSettings: boolean;
    canBulkEdit: boolean;
    canDeleteLeads: boolean;
    canImportExport: boolean;
    canExportReports: boolean;
    canAddEnquiry: boolean;
    canViewAllLeads: boolean;
    canViewSeoSection: boolean;
    canViewMarketingSection: boolean;
    canViewPipelineValue: boolean;
    scopeToOwnLeads: boolean;
  };
}

export const ROLE_LIST: UserRole[] = [
  'super_admin',
  'director',
  'marketing_manager',
  'seo_manager',
  'executive',
];

export const ROLES: Record<UserRole, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Complete CRM overview, team administration, settings, imports, and bulk controls.',
    badgeClass: 'bg-blue-50 text-[#1240e0] border-blue-200',
    dashboardTitle: 'Super Admin Overview',
    dashboardSubtitle: 'Organization-wide leads, team operations, data quality, and pipeline health.',
    allowedPages: [
      'dashboard',
      'leads',
      'followups',
      'schedule',
      'activity',
      'funnel',
      'sheets',
      'templates',
      'import',
      'team',
      'users',
      'perf',
      'reports',
      'setup',
      'help',
    ],
    permissions: {
      canManageTeam: true,
      canManageSettings: true,
      canBulkEdit: true,
      canDeleteLeads: true,
      canImportExport: true,
      canExportReports: true,
      canAddEnquiry: true,
      canViewAllLeads: true,
      canViewSeoSection: true,
      canViewMarketingSection: true,
      canViewPipelineValue: true,
      scopeToOwnLeads: false,
    },
  },
  director: {
    id: 'director',
    label: 'Director',
    shortLabel: 'Director',
    description: 'High-level business performance, pipeline value, marketing ROI, and team trends.',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    dashboardTitle: 'Executive Director Dashboard',
    dashboardSubtitle: 'Business performance, revenue pipeline, marketing attribution, and team trends.',
    allowedPages: [
      'dashboard',
      'leads',
      'followups',
      'schedule',
      'activity',
      'funnel',
      'sheets',
      'team',
      'perf',
      'reports',
      'help',
    ],
    permissions: {
      canManageTeam: false,
      canManageSettings: false,
      canBulkEdit: false,
      canDeleteLeads: false,
      canImportExport: false,
      canExportReports: true,
      canAddEnquiry: false,
      canViewAllLeads: true,
      canViewSeoSection: true,
      canViewMarketingSection: true,
      canViewPipelineValue: true,
      scopeToOwnLeads: false,
    },
  },
  marketing_manager: {
    id: 'marketing_manager',
    label: 'Marketing Manager',
    shortLabel: 'Marketing Mgr',
    description: 'Campaign performance, lead generation, source conversion, team coordination, and SEO overview.',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dashboardTitle: 'Marketing Manager Dashboard',
    dashboardSubtitle: 'Campaign attribution, lead generation trends, executive coordination, and SEO share.',
    allowedPages: [
      'dashboard',
      'leads',
      'manual_sheets',
      'followups',
      'schedule',
      'activity',
      'funnel',
      'sheets',
      'import',
      'team',
      'perf',
      'reports',
      'help',
    ],
    permissions: {
      canManageTeam: false,
      canManageSettings: false,
      canBulkEdit: true,
      canDeleteLeads: false,
      canImportExport: true,
      canExportReports: true,
      canAddEnquiry: true,
      canViewAllLeads: true,
      canViewSeoSection: true,
      canViewMarketingSection: true,
      canViewPipelineValue: true,
      scopeToOwnLeads: false,
    },
  },
  seo_manager: {
    id: 'seo_manager',
    label: 'SEO Manager',
    shortLabel: 'SEO Manager',
    description: 'Website enquiries, organic & SEO campaign attribution, lead quality, and marketing context.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dashboardTitle: 'SEO Manager Dashboard',
    dashboardSubtitle: 'Website enquiries, organic attribution, SEO campaign quality, and marketing context.',
    allowedPages: [
      'dashboard',
      'leads',
      'manual_sheets',
      'followups',
      'funnel',
      'import',
      'perf',
      'reports',
      'help',
    ],
    permissions: {
      canManageTeam: false,
      canManageSettings: false,
      canBulkEdit: false,
      canDeleteLeads: false,
      canImportExport: true,
      canExportReports: true,
      canAddEnquiry: true,
      canViewAllLeads: true,
      canViewSeoSection: true,
      canViewMarketingSection: true,
      canViewPipelineValue: false,
      scopeToOwnLeads: false,
    },
  },
  executive: {
    id: 'executive',
    label: 'Executive',
    shortLabel: 'Executive',
    description: 'Focused workspace for assigned leads, daily follow-ups, call logging, and personal metrics.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dashboardTitle: 'My Executive Desk',
    dashboardSubtitle: 'Your assigned enquiries, daily follow-up queue, activity log, and conversion pace.',
    allowedPages: [
      'dashboard',
      'leads',
      'manual_sheets',
      'followups',
      'schedule',
      'activity',
      'funnel',
      'perf',
      'reports',
      'help',
    ],
    permissions: {
      canManageTeam: false,
      canManageSettings: false,
      canBulkEdit: false,
      canDeleteLeads: false,
      canImportExport: false,
      canExportReports: true,
      canAddEnquiry: true,
      canViewAllLeads: false,
      canViewSeoSection: false,
      canViewMarketingSection: false,
      canViewPipelineValue: true,
      scopeToOwnLeads: true,
    },
  },
};

export function normalizeStoredRole(raw: string | null): UserRole {
  if (!raw) return 'super_admin';
  if (raw === 'Super admin' || raw === 'super_admin') return 'super_admin';
  if (raw === 'director') return 'director';
  if (raw === 'marketing_manager') return 'marketing_manager';
  if (raw === 'seo_manager') return 'seo_manager';
  if (raw === 'Executive' || raw === 'executive') return 'executive';
  return 'super_admin';
}

export function canAccessPage(role: UserRole, page: PageId): boolean {
  return ROLES[role].allowedPages.includes(page);
}

export interface SidebarGroupDef {
  id: string;
  heading: string;
  items: Array<{
    id: PageId;
    label: string;
    icon:
      | 'overview'
      | 'leads'
      | 'manual_sheets'
      | 'followups'
      | 'schedule'
      | 'activity'
      | 'new_enquiry'
      | 'pipeline'
      | 'sheets'
      | 'templates'
      | 'import'
      | 'team'
      | 'users'
      | 'performance'
      | 'reports'
      | 'settings'
      | 'help';
    isAction?: 'new_enquiry';
    children?: Array<{
      id: string;
      label: string;
      action:
        | 'all_leads'
        | 'new_enquiry'
        | 'sheet_overview'
        | 'sheet_all'
        | 'schedule_meetings'
        | 'schedule_visits'
        | 'schedule_calendar';
    }>;
  }>;
}

export const EXECUTIVE_SIDEBAR_GROUPS: SidebarGroupDef[] = [
  {
    id: 'exec_workspace',
    heading: 'My Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'overview' },
      { id: 'leads', label: 'My Assigned Leads', icon: 'leads' },
      { id: 'manual_sheets', label: 'My Manual Sheets', icon: 'manual_sheets' },
      { id: 'followups', label: 'Follow-ups', icon: 'followups' },
      {
        id: 'schedule',
        label: 'Meetings, Visits & Calendar',
        icon: 'schedule',
        children: [
          { id: 'exec-meetings', label: 'Meetings', action: 'schedule_meetings' },
          { id: 'exec-visits', label: 'Visits', action: 'schedule_visits' },
          { id: 'exec-calendar', label: 'Calendar', action: 'schedule_calendar' },
        ],
      },
      { id: 'activity', label: 'Lead Activity', icon: 'activity' },
      { id: 'leads', label: 'New Enquiry', icon: 'new_enquiry', isAction: 'new_enquiry' },
    ],
  },
  {
    id: 'exec_insights',
    heading: 'Insights & Help',
    items: [
      { id: 'perf', label: 'My Performance', icon: 'performance' },
      { id: 'reports', label: 'My Reports', icon: 'reports' },
      { id: 'help', label: 'How to Use', icon: 'help' },
    ],
  },
];

export const SIDEBAR_GROUPS: SidebarGroupDef[] = [
  {
    id: 'main',
    heading: 'Navigation',
    items: [
      { id: 'dashboard', label: 'Overview', icon: 'overview' },
      {
        id: 'leads',
        label: 'Leads',
        icon: 'leads',
        children: [
          { id: 'all-leads', label: 'All Leads', action: 'all_leads' },
          { id: 'new-enquiry', label: 'New Enquiry', action: 'new_enquiry' },
        ],
      },
      { id: 'followups', label: 'Follow-ups', icon: 'followups' },
      {
        id: 'schedule',
        label: 'Meetings, Visits & Calendar',
        icon: 'schedule',
        children: [
          { id: 'sa-meetings', label: 'Meetings', action: 'schedule_meetings' },
          { id: 'sa-visits', label: 'Visits', action: 'schedule_visits' },
          { id: 'sa-calendar', label: 'Calendar', action: 'schedule_calendar' },
        ],
      },
      { id: 'activity', label: 'Lead Activity', icon: 'activity' },
      { id: 'funnel', label: 'Sales Pipeline', icon: 'pipeline' },
    ],
  },
  {
    id: 'sheet_management',
    heading: 'Sheet Management',
    items: [
      {
        id: 'sheets',
        label: 'Sheet Control Center',
        icon: 'sheets',
        children: [
          { id: 'sheet-overview', label: 'Sheet Overview', action: 'sheet_overview' },
          { id: 'all-sheets', label: 'All Sheets', action: 'sheet_all' },
        ],
      },
      { id: 'manual_sheets', label: 'Manual Sheets', icon: 'manual_sheets' },
      { id: 'templates', label: 'Template Management', icon: 'templates' },
    ],
  },
  {
    id: 'operations',
    heading: 'Operations',
    items: [
      { id: 'import', label: 'Import / Export', icon: 'import' },
      { id: 'team', label: 'Team', icon: 'team' },
      { id: 'users', label: 'User Management', icon: 'users' },
    ],
  },
  {
    id: 'insights',
    heading: 'Insights',
    items: [
      { id: 'perf', label: 'Performance', icon: 'performance' },
      { id: 'reports', label: 'Reports', icon: 'reports' },
    ],
  },
  {
    id: 'system',
    heading: 'System',
    items: [
      { id: 'setup', label: 'Settings', icon: 'settings' },
      { id: 'help', label: 'How to Use', icon: 'help' },
    ],
  },
];

export const PAGE_META: Record<PageId, { title: string; breadcrumb: string }> = {
  dashboard: { title: 'Overview', breadcrumb: 'Overview' },
  leads: { title: 'All Leads', breadcrumb: 'Leads / All Leads' },
  manual_sheets: { title: 'My Manual Sheets', breadcrumb: 'My Workspace / Manual Sheets' },
  followups: { title: 'Follow-ups', breadcrumb: 'Follow-ups' },
  schedule: { title: 'Meetings, Visits & Calendar', breadcrumb: 'My Workspace / Schedule' },
  activity: { title: 'Lead Activity', breadcrumb: 'My Workspace / Lead Activity' },
  funnel: { title: 'Sales Pipeline', breadcrumb: 'Sales Pipeline' },
  sheets: { title: 'Sheet Control Center', breadcrumb: 'Sheet Management / Control Center' },
  templates: { title: 'Template Management', breadcrumb: 'Sheet Management / Templates' },
  import: { title: 'Import / Export', breadcrumb: 'Operations / Import & Export' },
  team: { title: 'Team', breadcrumb: 'Operations / Team' },
  users: { title: 'User Management', breadcrumb: 'Administration / User Management' },
  perf: { title: 'Performance', breadcrumb: 'Insights / Performance' },
  reports: { title: 'Reports', breadcrumb: 'Insights / Reports' },
  setup: { title: 'Settings', breadcrumb: 'System / Settings' },
  help: { title: 'How to Use', breadcrumb: 'System / How to Use' },
};
