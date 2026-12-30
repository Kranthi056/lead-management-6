export interface StatusDef {
  name: string;
  hint: string;
  qualified?: boolean;
  closed?: boolean;
  lost?: boolean;
  step?: string;
  column?: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'tel' | 'email' | 'number' | 'date' | 'textarea' | 'select' | 'combo';
  list?: 'sources' | 'products' | 'campaigns' | 'owners' | 'statuses';
  options?: string[];
  required?: boolean;
  wide?: boolean;
  import?: boolean;
  search?: boolean;
  hidden?: boolean;
  placeholder?: string;
  aliases?: string[];
  default?: string;
}

export const LEADDESK_CONFIG = {
  appName: 'IAE Lead Desk',
  tagline: 'All enquiries, one place',
  brandColor: '#1240e0',
  currencySymbol: '₹',
  locale: 'en-IN',
  tokenPrefix: 'IAE-',
  followUpGapDays: 3,
  lists: {
    owners: [] as string[],
    sources: [
      'Website contact form',
      'Facebook / Instagram ads',
      'LinkedIn',
      'Google ads',
      'Email',
      'Demo request',
      'Phone / WhatsApp',
      'Referral',
      'Event / webinar',
      'Other',
    ],
    products: ['NBA Navigator Tool', 'NBA Workshop', 'NAAC', 'IDP', 'Other'],
    campaigns: [] as string[],
  },
  statuses: [
    { name: 'New', hint: 'Not yet contacted' },
    { name: 'Contacted', hint: 'First contact made, no clear interest yet' },
    { name: 'Follow-up', hint: 'Asked to call back or share details' },
    { name: 'Interested', hint: 'Clear interest: qualified lead', qualified: true },
    { name: 'Demo scheduled', hint: 'Demo or meeting booked', qualified: true },
    { name: 'Proposal sent', hint: 'Quotation or proposal shared', qualified: true },
    { name: 'Won', hint: 'Registered, purchased or confirmed', qualified: true, closed: true },
    { name: 'Not interested', hint: 'Declined: closed', closed: true, lost: true, step: 'Contacted', column: 'Lost' },
    { name: 'No response', hint: 'Not answering: keep trying', step: 'Contacted' },
    { name: 'Invalid', hint: 'Wrong number, spam or test: closed', closed: true, lost: true, step: 'New', column: 'Lost' },
  ] as StatusDef[],
  funnel: ['New', 'Contacted', 'Follow-up', 'Interested', 'Demo scheduled', 'Proposal sent', 'Won'],
  fields: [
    { key: 'name', label: 'Name', type: 'text', required: true, search: true },
    { key: 'phone', label: 'Phone', type: 'tel' },
    { key: 'email', label: 'Email', type: 'email', search: true },
    { key: 'workEmail', label: 'Work email', type: 'email', search: true },
    { key: 'institute', label: 'Institute / organisation', type: 'text', search: true },
    { key: 'designation', label: 'Designation', type: 'text', search: true },
    { key: 'city', label: 'City', type: 'text', search: true },
    { key: 'state', label: 'State', type: 'text' },
    { key: 'source', label: 'Source', type: 'select', list: 'sources' },
    { key: 'campaign', label: 'Campaign', type: 'combo', list: 'campaigns', search: true },
    { key: 'product', label: 'Product / application', type: 'select', list: 'products' },
    { key: 'owner', label: 'Owner', type: 'select', list: 'owners' },
    { key: 'status', label: 'Status', type: 'select', list: 'statuses' },
    { key: 'enquiryDate', label: 'Enquiry date', type: 'date' },
    { key: 'nextFollowUp', label: 'Next follow-up', type: 'date', import: false },
    { key: 'value', label: 'Expected value (₹)', type: 'number', import: false, placeholder: 'e.g. 50000' },
  ] as FieldDef[],
};

export const STATUS_DEFS = LEADDESK_CONFIG.statuses;
export const STATUS_NAMES = STATUS_DEFS.map((s) => s.name);
export const QUALIFIED_STATUSES = STATUS_DEFS.filter((s) => s.qualified).map((s) => s.name);
export const CLOSED_STATUSES = STATUS_DEFS.filter((s) => s.closed).map((s) => s.name);
export const LOST_STATUSES = STATUS_DEFS.filter((s) => s.lost || (s.closed && s.name !== 'Won')).map((s) => s.name);
export const FUNNEL_STAGES = LEADDESK_CONFIG.funnel;
export const LAST_STAGE_INDEX = FUNNEL_STAGES.length - 1;
export const STAGE_INDEX: Record<string, number> = Object.fromEntries(
  STATUS_DEFS.map((x) => [x.name, Math.max(0, FUNNEL_STAGES.indexOf(x.step || x.name))]),
);

export const PIPELINE_COLUMNS: Array<[string, string[]]> = (() => {
  const map = new Map<string, string[]>();
  for (const s of STATUS_DEFS) {
    const col = s.column || s.step || s.name;
    if (!map.has(col)) map.set(col, []);
    map.get(col)!.push(s.name);
  }
  const order = [
    ...FUNNEL_STAGES.filter((c) => map.has(c)),
    ...[...map.keys()].filter((c) => !FUNNEL_STAGES.includes(c)),
  ];
  return order.map((c) => [c, map.get(c)!]);
})();

export const STATUS_COLOR_HEX: Record<string, string> = {
  New: '#2563eb',
  Contacted: '#475569',
  'Follow-up': '#d97706',
  Interested: '#0d9488',
  'Demo scheduled': '#0284c7',
  'Proposal sent': '#7c3aed',
  Won: '#0f7a3a',
  'Not interested': '#dc2626',
  'No response': '#64748b',
  Invalid: '#94a3b8',
};

export const ACTIVITY_CHANNELS = ['Call', 'WhatsApp', 'Email', 'Meeting', 'Demo', 'Visit', 'Other'] as const;

export const REPORT_PERIODS = [
  { days: 1, name: 'Daily', label: 'Today' },
  { days: 7, name: 'Weekly', label: 'Last 7 days' },
  { days: 15, name: 'Fortnightly', label: 'Last 15 days' },
  { days: 30, name: 'Monthly', label: 'Last 30 days' },
  { days: 365, name: 'Yearly', label: 'Last 12 months' },
] as const;

export const NAV_TABS = [
  { id: 'dashboard', label: 'Dashboard', desc: 'KPIs, charts, reports ready' },
  { id: 'leads', label: 'All leads', desc: 'List, filters, bulk assign, export' },
  { id: 'manual_sheets', label: 'My Manual Sheets', desc: 'Personal spreadsheet-style manual lead entry sheets' },
  { id: 'followups', label: 'Follow-ups', desc: 'Overdue, due today, next 7 days' },
  { id: 'schedule', label: 'Meetings, Visits & Calendar', desc: 'Manage meetings, site visits and unified calendar' },
  { id: 'activity', label: 'Lead Activity', desc: 'Chronological lead activity feed and logs' },
  { id: 'funnel', label: 'Sales funnel', desc: 'Funnel, pipeline board' },
  { id: 'import', label: 'Upload / export', desc: 'Upload Excel or CSV, download Excel' },
  { id: 'sheets', label: 'Sheet Control Center', desc: 'Sheet Overview, All Sheets, status, history and archive' },
  { id: 'templates', label: 'Template Management', desc: 'Create, approve, version and govern upload templates' },
  { id: 'team', label: 'Team', desc: 'Executives, roles, hand over leads' },
  { id: 'users', label: 'User Management', desc: 'Accounts, email invitations, roles, audit log' },
  { id: 'perf', label: 'Performance', desc: 'Employee performance charts' },
  { id: 'reports', label: 'Reports', desc: 'Daily, weekly, fortnightly, monthly, yearly reports' },
  { id: 'setup', label: 'Settings', desc: 'Sources, products, campaigns, auto follow-up gap, token numbers' },
  { id: 'help', label: 'How to use', desc: 'Help and status meanings' },
] as const;

export type PageId = (typeof NAV_TABS)[number]['id'];
