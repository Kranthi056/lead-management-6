import * as React from 'react';
import { Toaster, toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { LEADDESK_CONFIG, NAV_TABS, REPORT_PERIODS, type PageId } from '@/src/lib/config';
import type {
  AppSettings,
  DateFilters,
  Lead,
  LeadFilters,
  Product,
  ReportDoc,
  TeamMember,
  UploadedSheetOption,
} from '@/src/lib/types';
import { canAccessPage, ROLES, type UserRole } from '@/src/lib/roles';
import { classifyFollowUp, setBusinessTimezone } from '@/src/lib/businessRules';
import { addDays, isOpen, storageGet, storageSet, today } from '@/src/lib/utils';
import { api, setUnauthorizedHandler } from '@/src/services/api';
import { authApi, type AuthUser } from '@/src/services/authApi';
import { importsApi } from '@/src/services/importsApi';
import { columnsApi, type LeadColumnConfig } from '@/src/services/columnsApi';
import { buildAnalyticsDoc, buildLeadReportDoc } from '@/src/lib/reports';
import { AppLayout } from '@/src/components/layout/AppLayout';
import { LeadDrawer } from '@/src/components/modals/LeadDrawer';
import { TeamMemberDrawer } from '@/src/components/modals/TeamMemberDrawer';
import { ReportModal } from '@/src/components/modals/ReportModal';
import { SuperAdminDashboard } from '@/src/components/dashboards/SuperAdminDashboard';
import { DirectorDashboard } from '@/src/components/dashboards/DirectorDashboard';
import { MarketingManagerDashboard } from '@/src/components/dashboards/MarketingManagerDashboard';
import { SEOManagerDashboard } from '@/src/components/dashboards/SEOManagerDashboard';
import { ExecutiveDashboard } from '@/src/components/dashboards/ExecutiveDashboard';
import { LeadsPage } from '@/src/pages/LeadsPage';
import { FollowupsPage, type FollowUpTab } from '@/src/pages/FollowupsPage';
import { FunnelPage } from '@/src/pages/FunnelPage';
import { TeamPage } from '@/src/pages/TeamPage';
import { SheetsPage, type SheetTab } from '@/src/pages/SheetsPage';
import { ManualSheetsPage } from '@/src/pages/ManualSheetsPage';
import { SchedulePage } from '@/src/pages/SchedulePage';
import { ActivitiesPage } from '@/src/pages/ActivitiesPage';
import { TemplatesPage } from '@/src/pages/TemplatesPage';
import { UserManagementPage } from '@/src/pages/UserManagementPage';
import { PerformancePage } from '@/src/pages/PerformancePage';
import { ReportsPage } from '@/src/pages/ReportsPage';
import { ImportExportPage } from '@/src/pages/ImportExportPage';
import { SettingsPage } from '@/src/pages/SettingsPage';
import { HelpPage } from '@/src/pages/HelpPage';
import { SetupPage } from '@/src/pages/auth/SetupPage';
import { LoginPage } from '@/src/pages/auth/LoginPage';
import { ActivateAccountPage } from '@/src/pages/auth/ActivateAccountPage';
import { ForgotPasswordPage } from '@/src/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/src/pages/auth/ResetPasswordPage';

const DEFAULT_SETTINGS: AppSettings = {
  followUpGapDays: LEADDESK_CONFIG.followUpGapDays,
  owners: LEADDESK_CONFIG.lists.owners,
  sources: LEADDESK_CONFIG.lists.sources,
  products: LEADDESK_CONFIG.lists.products,
  campaigns: LEADDESK_CONFIG.lists.campaigns,
};

const EMPTY_DATE_FILTERS: DateFilters = {
  range: 'all',
  from: '',
  to: '',
  source: '',
  product: '',
  campaign: '',
  owner: '',
};

const EMPTY_LEAD_FILTERS: LeadFilters = {
  ...EMPTY_DATE_FILTERS,
  q: '',
  status: '',
  special: '',
  sheetId: '',
  enquiry: '',
};

type AuthRoute = 'login' | 'setup' | 'activate' | 'forgot' | 'reset';

function parseLocation() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  if (path === '/setup') return { authRoute: 'setup' as AuthRoute, token: '' };
  if (path === '/activate') return { authRoute: 'activate' as AuthRoute, token };
  if (path === '/forgot-password') return { authRoute: 'forgot' as AuthRoute, token: '' };
  if (path === '/reset-password') return { authRoute: 'reset' as AuthRoute, token };
  if (path === '/login') return { authRoute: 'login' as AuthRoute, token: '' };
  return { authRoute: null, token: '' };
}

function readPageFromHash(): PageId {
  const hash = (window.location.hash || '#dashboard').replace(/^#/, '');
  return NAV_TABS.some((t) => t.id === hash) ? (hash as PageId) : 'dashboard';
}

export default function App() {
  // Authentication boot state (strictly verified on server)
  const [authReady, setAuthReady] = React.useState(false);
  const [needsSetup, setNeedsSetup] = React.useState(false);
  const [authUser, setAuthUser] = React.useState<AuthUser | null>(null);
  const [authRoute, setAuthRoute] = React.useState<AuthRoute>(() => parseLocation().authRoute || 'login');
  const [authToken, setAuthToken] = React.useState<string>(() => parseLocation().token);
  const [authNotice, setAuthNotice] = React.useState('');

  // CRM Workspace state
  const [activePage, setActivePage] = React.useState<PageId>('dashboard');
  const [sheetTab, setSheetTab] = React.useState<SheetTab>('overview');
  const [scheduleTab, setScheduleTab] = React.useState<'meetings' | 'visits' | 'calendar'>('meetings');
  const [followUpTab, setFollowUpTab] = React.useState<FollowUpTab>('overdue');
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');

  const [leads, setLeads] = React.useState<Lead[]>([]);
  const [team, setTeam] = React.useState<TeamMember[]>([]);
  const [settings, setSettings] = React.useState<AppSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [uploadSheets, setUploadSheets] = React.useState<UploadedSheetOption[]>([]);
  const [latestSheet, setLatestSheet] = React.useState<UploadedSheetOption | null>(null);
  const [columnConfigs, setColumnConfigs] = React.useState<LeadColumnConfig[]>([]);
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const defaultSheetAppliedForUserRef = React.useRef<string | null>(null);
  const hasLeadFilterOverrideRef = React.useRef(false);

  const [currentUser, setCurrentUser] = React.useState<string>(() => {
    const saved = storageGet('leaddesk.me') || '';
    return ['Asha', 'Ravi', 'Meena', 'Mounika', 'Devender'].includes(saved) ? '' : saved;
  });

  const [dashFilters, setDashFilters] = React.useState<DateFilters>(EMPTY_DATE_FILTERS);
  const [funnelFilters, setFunnelFilters] = React.useState<DateFilters>(EMPTY_DATE_FILTERS);
  const [leadFilters, setLeadFilters] = React.useState<LeadFilters>(EMPTY_LEAD_FILTERS);

  const [leadDrawerOpen, setLeadDrawerOpen] = React.useState(false);
  const [activeLeadId, setActiveLeadId] = React.useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = React.useState<string | null>(null);

  const [teamDrawerOpen, setTeamDrawerOpen] = React.useState(false);
  const [editingMember, setEditingMember] = React.useState<TeamMember | null>(null);
  const [ghostMemberName, setGhostMemberName] = React.useState<string | undefined>(undefined);

  const [reportDoc, setReportDoc] = React.useState<ReportDoc | null>(null);
  const [seenTick, setSeenTick] = React.useState(0);

  const uploadTriggerRef = React.useRef<(() => void) | null>(null);

  const notify = React.useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    if (type === 'error') toast.error(msg);
    else toast.success(msg);
  }, []);

  const pushAuthRoute = React.useCallback((route: AuthRoute, notice = '') => {
    setAuthNotice(notice);
    setAuthRoute(route);
    const map: Record<AuthRoute, string> = {
      login: '/login',
      setup: '/setup',
      activate: '/activate',
      forgot: '/forgot-password',
      reset: '/reset-password',
    };
    if (window.location.pathname !== map[route]) {
      window.history.pushState({}, '', map[route]);
    }
  }, []);

  // Boot check: setup status + active session
  React.useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        const loc = parseLocation();
        const setupStatus = await authApi.getSetupStatus();
        if (!active) return;
        setNeedsSetup(setupStatus.needsSetup);

        if (loc.authRoute === 'activate' || loc.authRoute === 'reset') {
          setAuthRoute(loc.authRoute);
          setAuthToken(loc.token);
          setAuthReady(true);
          return;
        }

        if (loc.authRoute === 'forgot') {
          setAuthRoute('forgot');
          setAuthReady(true);
          return;
        }

        try {
          const meRes = await authApi.me();
          if (!active) return;
          setAuthUser(meRes.user);
          setCurrentUser((prev) => {
            if (meRes.user.role === 'executive') return meRes.user.name;
            return prev || meRes.user.name;
          });
          const requested = readPageFromHash();
          setActivePage(canAccessPage(meRes.user.role, requested) ? requested : 'dashboard');
          if (window.location.pathname !== '/' && window.location.pathname !== '/dashboard') {
            window.history.replaceState({}, '', `/#${canAccessPage(meRes.user.role, requested) ? requested : 'dashboard'}`);
          }
        } catch {
          if (!active) return;
          setAuthUser(null);
          if (setupStatus.needsSetup) {
            setAuthRoute('setup');
          } else {
            setAuthRoute('login');
          }
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };
    boot();
    return () => {
      active = false;
    };
  }, []);

  // Handle browser back/forward
  React.useEffect(() => {
    const onPop = () => {
      const loc = parseLocation();
      if (loc.authRoute) {
        setAuthRoute(loc.authRoute);
        setAuthToken(loc.token);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Register automatic 401 session expiry / deactivation kick-out
  React.useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      setLeads([]);
      setTeam([]);
      setProducts([]);
      setUploadSheets([]);
      setLatestSheet(null);
      defaultSheetAppliedForUserRef.current = null;
      hasLeadFilterOverrideRef.current = false;
      setAuthNotice('Your session has expired or your account was deactivated. Please sign in again.');
      setAuthRoute('login');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const fetchAll = React.useCallback(async () => {
    setLoading(true);
    try {
      setLoadError('');
      const canSeeUploadSheets =
        authUser?.role === 'super_admin' ||
        authUser?.role === 'marketing_manager' ||
        authUser?.role === 'director';
      const isExecutive = authUser?.role === 'executive';
      const [
        fetchedLeads,
        fetchedTeam,
        fetchedSettings,
        fetchedProducts,
        fetchedSheetsRes,
        fetchedColumns,
        fetchedColOrder,
      ] = await Promise.all([
        api.getLeads(),
        api.getTeam(),
        api.getSettings(),
        importsApi.getProducts().catch(() => [] as Product[]),
        canSeeUploadSheets
          ? importsApi.getUploadSheets().catch(() => ({ sheets: [] as UploadedSheetOption[], latestSheet: null }))
          : isExecutive
            ? fetch('/api/leads/sheet-options', { credentials: 'include' })
                .then((r) => (r.ok ? r.json() : { sheets: [] }))
                .then((d) => ({ sheets: (d?.sheets || []) as UploadedSheetOption[], latestSheet: null }))
                .catch(() => ({ sheets: [] as UploadedSheetOption[], latestSheet: null }))
            : Promise.resolve({ sheets: [] as UploadedSheetOption[], latestSheet: null }),
        columnsApi.list({ includeArchived: false, includePendingDetected: false }).catch(() => [] as LeadColumnConfig[]),
        columnsApi.getPreferences().catch(() => [] as string[]),
      ]);
      setLeads(fetchedLeads);
      setTeam(fetchedTeam);
      setBusinessTimezone(fetchedSettings.timezone);
      setSettings(fetchedSettings);
      setProducts(fetchedProducts);
      setUploadSheets(fetchedSheetsRes.sheets);
      setLatestSheet(fetchedSheetsRes.latestSheet);
      setColumnConfigs(fetchedColumns);
      setColumnOrder(fetchedColOrder);

      // Phase 2B.5: Default All Leads to the server-determined latest uploaded sheet
      // once per authenticated session for Super Admin & Marketing Manager only.
      if (
        authUser &&
        (authUser.role === 'super_admin' || authUser.role === 'marketing_manager') &&
        fetchedSheetsRes.latestSheet &&
        defaultSheetAppliedForUserRef.current !== authUser.id &&
        !hasLeadFilterOverrideRef.current
      ) {
        defaultSheetAppliedForUserRef.current = authUser.id;
        setLeadFilters({
          ...EMPTY_LEAD_FILTERS,
          sheetId: fetchedSheetsRes.latestSheet.id,
          product: fetchedSheetsRes.latestSheet.productName || '',
        });
      }
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load data from server.');
    } finally {
      setLoading(false);
    }
  }, [authUser]);

  React.useEffect(() => {
    if (authUser) {
      fetchAll();
    }
  }, [authUser, fetchAll]);

  const role: UserRole = authUser?.role || 'executive';

  React.useEffect(() => {
    if (!authUser) return;
    const onHash = () => {
      const target = readPageFromHash();
      setActivePage(canAccessPage(authUser.role, target) ? target : 'dashboard');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [authUser]);

  const refreshLeadsAndSheets = React.useCallback(async () => {
    if (!authUser) return;
    try {
      const canSeeUploadSheets =
        authUser.role === 'super_admin' ||
        authUser.role === 'marketing_manager' ||
        authUser.role === 'director';
      const isExecutive = authUser.role === 'executive';
      const [fetchedLeads, fetchedSheetsRes] = await Promise.all([
        api.getLeads(),
        canSeeUploadSheets
          ? importsApi.getUploadSheets().catch(() => null)
          : isExecutive
            ? fetch('/api/leads/sheet-options', { credentials: 'include' })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => (d ? { sheets: (d?.sheets || []) as UploadedSheetOption[], latestSheet: null } : null))
                .catch(() => null)
            : Promise.resolve(null),
      ]);
      setLeads(fetchedLeads);
      if (fetchedSheetsRes) {
        setUploadSheets(fetchedSheetsRes.sheets);
        setLatestSheet(fetchedSheetsRes.latestSheet);
      }
    } catch {
      // Keep existing state on background refresh failure
    }
  }, [authUser]);

  const navigate = React.useCallback(
    (page: PageId) => {
      const safePage = canAccessPage(role, page) ? page : 'dashboard';
      setActivePage(safePage);
      if (window.location.hash !== `#${safePage}`) {
        window.location.hash = safePage;
      }
      if (safePage === 'leads' || safePage === 'dashboard') {
        void refreshLeadsAndSheets();
      }
      if (safePage !== page) {
        notify(`${ROLES[role].label} account does not have access to that section.`, 'error');
      }
    },
    [role, notify, refreshLeadsAndSheets],
  );

  const owners = React.useMemo(() => {
    const activeNames = team
      .filter((m) => m.active !== false)
      .map((m) => m.name)
      .filter(Boolean)
      .sort();
    return activeNames.length ? activeNames : settings.owners;
  }, [team, settings.owners]);

  const handleLoginSuccess = (user: AuthUser) => {
    setAuthUser(user);
    setAuthNotice('');
    setActivePage('dashboard');
    window.history.replaceState({}, '', '/#dashboard');
    if (user.role === 'executive' || !currentUser) {
      setCurrentUser(user.name);
      storageSet('leaddesk.me', user.name);
    }
    notify(`Signed in as ${user.name} (${ROLES[user.role].label}).`);
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    setAuthUser(null);
    setLeads([]);
    setTeam([]);
    setProducts([]);
    setUploadSheets([]);
    setLatestSheet(null);
    defaultSheetAppliedForUserRef.current = null;
    hasLeadFilterOverrideRef.current = false;
    setLeadFilters(EMPTY_LEAD_FILTERS);
    setSelectedLeadId(null);
    setActiveLeadId(null);
    setLeadDrawerOpen(false);
    setTeamDrawerOpen(false);
    pushAuthRoute('login', 'You have been signed out safely.');
  };

  const handleUserChange = (name: string) => {
    setCurrentUser(name);
    storageSet('leaddesk.me', name);
  };

  const handleGoLeads = React.useCallback(
    (patch: Partial<LeadFilters>) => {
      hasLeadFilterOverrideRef.current = true;
      setLeadFilters({
        ...EMPTY_LEAD_FILTERS,
        range: dashFilters.range,
        from: dashFilters.from,
        to: dashFilters.to,
        source: dashFilters.source,
        product: dashFilters.product,
        campaign: dashFilters.campaign,
        // Executives are strictly scoped by authenticated User ID on the server;
        // never force a brittle Lead.owner string filter that hides allocated leads.
        owner: ROLES[role].permissions.scopeToOwnLeads ? '' : dashFilters.owner,
        ...patch,
      });
      navigate('leads');
    },
    [dashFilters, navigate, role],
  );

  const dueFollowUpCount = React.useMemo(() => {
    const t = today();
    const isExecScoped = ROLES[role].permissions.scopeToOwnLeads;
    const normUser = (currentUser || '').trim().toLowerCase();
    return leads.filter((l) => {
      if (isExecScoped) {
        if (Array.isArray(l.assignedToIds) && l.assignedToIds.length > 0) {
          if (!authUser?.id || !l.assignedToIds.includes(authUser.id)) return false;
        } else {
          const normOwner = (l.owner || '').trim().toLowerCase();
          if (!normOwner || !normUser || normOwner !== normUser) return false;
        }
      }
      const cls = classifyFollowUp(l.nextFollowUp, isOpen(l), t);
      return cls === 'overdue' || cls === 'due_today';
    }).length;
  }, [leads, role, currentUser, authUser?.id]);

  const unreadReportsCount = React.useMemo(() => {
    void seenTick;
    if (leads.length === 0) return 0;
    const t = today();
    return REPORT_PERIODS.filter((p) => {
      const seen = storageGet(`leaddesk.repseen.${p.days}`);
      return !seen || seen < addDays(t, -(p.days - 1));
    }).length;
  }, [seenTick, leads.length]);

  const activeLead = React.useMemo(
    () => (activeLeadId ? leads.find((l) => l.id === activeLeadId) || null : null),
    [activeLeadId, leads],
  );

  const selectedLead = React.useMemo(
    () => (selectedLeadId ? leads.find((l) => l.id === selectedLeadId) || null : null),
    [selectedLeadId, leads],
  );

  const openNewLead = () => {
    if (!ROLES[role].permissions.canAddEnquiry) {
      notify(`${ROLES[role].label} is in view-only mode for creating enquiries.`, 'error');
      return;
    }
    setActiveLeadId(null);
    setLeadDrawerOpen(true);
  };

  const openLead = (id: string) => {
    setSelectedLeadId(id);
    setActiveLeadId(id);
    setLeadDrawerOpen(true);
  };

  const openAddMember = () => {
    setEditingMember(null);
    setGhostMemberName(undefined);
    setTeamDrawerOpen(true);
  };

  // Lead mutations
  const upsertLeadInState = (updated: Lead) => {
    setLeads((prev) => {
      const idx = prev.findIndex((l) => l.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  const handleCreateLead = async (payload: Partial<Lead> & { note?: string; actor?: string }) => {
    const created = await api.createLead(payload);
    upsertLeadInState(created);
    return created;
  };

  const handleUpdateLead = async (
    id: string,
    payload: Partial<Lead> & { actor?: string; expectedVersion?: number },
  ) => {
    const updated = await api.updateLead(id, payload);
    upsertLeadInState(updated);
    return updated;
  };

  const handleRefreshColumns = React.useCallback(async () => {
    const [cols, order] = await Promise.all([
      columnsApi.list({ includeArchived: false, includePendingDetected: false }).catch(() => [] as LeadColumnConfig[]),
      columnsApi.getPreferences().catch(() => [] as string[]),
    ]);
    setColumnConfigs(cols);
    setColumnOrder(order);
  }, []);

  const handleColumnOrderChange = React.useCallback(async (order: string[]) => {
    const saved = await columnsApi.savePreferences(order);
    setColumnOrder(saved);
  }, []);

  const handleViewLeadsForSheet = React.useCallback(
    (sheetId: string, productName?: string) => {
      hasLeadFilterOverrideRef.current = true;
      setLeadFilters({
        ...EMPTY_LEAD_FILTERS,
        product: productName || '',
        sheetId,
      });
      navigate('leads');
    },
    [navigate],
  );

  const handleDeleteLead = async (id: string) => {
    await api.deleteLead(id);
    setLeads((prev) => prev.filter((l) => l.id !== id));
    if (selectedLeadId === id) setSelectedLeadId(null);
  };

  const handleLogActivity = async (
    id: string,
    payload: { channel: string; status: string; nextFollowUp: string; text: string; by: string },
  ) => {
    const updated = await api.logActivity(id, payload);
    upsertLeadInState(updated);
    return updated;
  };

  const handleMergeRepeat = async (
    id: string,
    payload: Partial<Lead> & { note?: string; by?: string },
  ) => {
    const updated = await api.mergeRepeat(id, payload);
    upsertLeadInState(updated);
    return updated;
  };

  const handleBulkUpdate = async (ids: string[], field: 'owner' | 'status', value: string) => {
    const res = await api.bulkUpdate(ids, field, value, currentUser);
    const refreshed = await api.getLeads();
    setLeads(refreshed);
    notify(`${res.updated} leads updated.`);
  };

  const handleMoveLeadStatus = async (id: string, targetStatus: string) => {
    const lead = leads.find((l) => l.id === id);
    if (!lead) return;
    try {
      const updated = await api.updateLead(id, {
        status: targetStatus,
        actor: currentUser,
        noteText: `Moved on pipeline board → ${targetStatus}`,
      });
      upsertLeadInState(updated);
      notify(`${lead.name} → ${targetStatus}`);
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };

  const handleImport = async (
    records: Parameters<typeof api.importLeads>[0],
    mode: 'merge' | 'skip',
  ) => {
    const res = await api.importLeads(records, mode);
    const refreshed = await api.getLeads();
    setLeads(refreshed);
    return res;
  };

  const handleSaveMember = async (payload: Partial<TeamMember> & { id?: string }) => {
    const res = await api.saveMember(payload);
    const [nextTeam, nextLeads] = await Promise.all([api.getTeam(), api.getLeads()]);
    setTeam(nextTeam);
    setLeads(nextLeads);
    notify(
      res.renamedLeads > 0
        ? `Saved. ${res.renamedLeads} leads now show the new name.`
        : 'Team member saved.',
    );
  };

  const handleHandover = async (memberId: string, toName: string) => {
    const res = await api.handoverLeads(memberId, toName, currentUser);
    const nextLeads = await api.getLeads();
    setLeads(nextLeads);
    notify(`${res.moved} leads moved to ${toName}.`);
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await api.updateSettings(next);
    setBusinessTimezone(saved.timezone);
    setSettings(saved);
    const refreshedProducts = await importsApi.getProducts().catch(() => null);
    if (refreshedProducts) setProducts(refreshedProducts);
  };

  const handleAssignTokens = async () => {
    const res = await api.assignTokens();
    const nextLeads = await api.getLeads();
    setLeads(nextLeads);
    return res.numbered;
  };

  const handleOpenPeriodicReport = (days: number) => {
    setSeenTick((t) => t + 1);
    const scope = ROLES[role].permissions.scopeToOwnLeads && currentUser ? currentUser : '__all';
    const doc = buildAnalyticsDoc(
      leads,
      scope,
      String(days),
      currentUser,
      settings.followUpGapDays,
      owners,
    );
    setReportDoc(doc);
  };

  const handleUploadClick = () => {
    navigate('import');
    setTimeout(() => uploadTriggerRef.current?.(), 80);
  };

  const scopedLeadsForPage = React.useMemo(() => {
    if (!ROLES[role].permissions.scopeToOwnLeads) return leads;
    const normUser = (currentUser || '').trim().toLowerCase();
    return leads.filter((l) => {
      if (Array.isArray(l.assignedToIds) && l.assignedToIds.length > 0) {
        return Boolean(authUser?.id) && l.assignedToIds.includes(authUser!.id);
      }
      const normOwner = (l.owner || '').trim().toLowerCase();
      return Boolean(normOwner && normUser && normOwner === normUser);
    });
  }, [leads, role, currentUser, authUser?.id]);

  // Loading gate while verifying session cookie on boot
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--color-canvas)] flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--color-brand)]" />
        <span>Loading IAE Lead Desk…</span>
      </div>
    );
  }

  // Dedicated standalone token links always render cleanly (activate / reset)
  if (authRoute === 'activate') {
    return (
      <>
        <Toaster position="bottom-center" richColors closeButton />
        <ActivateAccountPage
          token={authToken}
          onActivated={(msg) => pushAuthRoute('login', msg)}
          onGoLogin={() => pushAuthRoute('login')}
        />
      </>
    );
  }

  if (authRoute === 'reset') {
    return (
      <>
        <Toaster position="bottom-center" richColors closeButton />
        <ResetPasswordPage
          token={authToken}
          onResetDone={(msg) => pushAuthRoute('login', msg)}
          onGoLogin={() => pushAuthRoute('login')}
        />
      </>
    );
  }

  // Unauthenticated gate (blocks all CRM access until signed in)
  if (!authUser) {
    if (authRoute === 'forgot') {
      return (
        <>
          <Toaster position="bottom-center" richColors closeButton />
          <ForgotPasswordPage onGoLogin={() => pushAuthRoute('login')} />
        </>
      );
    }

    if (authRoute === 'setup' && needsSetup) {
      return (
        <>
          <Toaster position="bottom-center" richColors closeButton />
          <SetupPage
            onComplete={(msg) => {
              setNeedsSetup(false);
              pushAuthRoute('login', msg);
            }}
            onGoLogin={() => pushAuthRoute('login')}
          />
        </>
      );
    }

    return (
      <>
        <Toaster position="bottom-center" richColors closeButton />
        <LoginPage
          notice={authNotice}
          needsSetup={needsSetup}
          onSuccess={handleLoginSuccess}
          onForgotPassword={() => pushAuthRoute('forgot')}
          onGoSetup={() => pushAuthRoute('setup')}
        />
      </>
    );
  }

  const renderDashboard = () => {
    const commonProps = {
      leads,
      settings,
      owners,
      filters: dashFilters,
      onFiltersChange: (patch: Partial<DateFilters>) => setDashFilters((p) => ({ ...p, ...patch })),
      onGoLeads: handleGoLeads,
      onOpenPeriodicReport: handleOpenPeriodicReport,
      seenTick,
    };

    switch (authUser.role) {
      case 'super_admin':
        return (
          <SuperAdminDashboard
            {...commonProps}
            team={team}
            onNavigate={navigate}
            onAddMember={openAddMember}
            onOpenNewLead={openNewLead}
            onNotify={notify}
          />
        );
      case 'director':
        return <DirectorDashboard {...commonProps} team={team} onNavigate={navigate} />;
      case 'marketing_manager':
        return (
          <MarketingManagerDashboard
            {...commonProps}
            team={team}
            onNavigate={navigate}
            onOpenNewLead={openNewLead}
          />
        );
      case 'seo_manager':
        return <SEOManagerDashboard {...commonProps} onNavigate={navigate} />;
      case 'executive':
        return (
          <ExecutiveDashboard
            {...commonProps}
            currentUser={currentUser}
            onOpenLead={openLead}
            onOpenNewLead={openNewLead}
            onNavigate={navigate}
            onNavigateSchedule={(tab) => {
              setScheduleTab(tab);
              navigate('schedule');
            }}
            onNavigateFollowUps={(tab) => {
              setFollowUpTab(tab);
              navigate('followups');
            }}
          />
        );
    }
  };

  return (
    <>
      <AppLayout
        role={authUser.role}
        authName={authUser.name}
        authEmail={authUser.email}
        onLogout={handleLogout}
        activePage={activePage}
        activeSheetTab={sheetTab}
        activeScheduleTab={scheduleTab}
        onNavigate={navigate}
        onNavigateSheets={(tab) => {
          setSheetTab(tab);
          navigate('sheets');
        }}
        onNavigateSchedule={(tab) => {
          setScheduleTab(tab);
          navigate('schedule');
        }}
        leads={leads}
        team={team}
        settings={settings}
        owners={owners}
        currentUser={currentUser}
        onUserChange={handleUserChange}
        dueFollowUpCount={dueFollowUpCount}
        unreadReportsCount={unreadReportsCount}
        selectedLead={selectedLead}
        onOpenNewLead={openNewLead}
        onOpenLead={openLead}
        onUploadClick={handleUploadClick}
        onGoLeads={handleGoLeads}
      >
        {loadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 mb-5 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={fetchAll}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading &&
        activePage !== 'users' &&
        activePage !== 'sheets' &&
        activePage !== 'manual_sheets' &&
        activePage !== 'schedule' &&
        activePage !== 'activity' &&
        activePage !== 'templates' ? (
          <div className="space-y-4">
            <div className="h-28 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
              <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
            </div>
          </div>
        ) : (
          <>
            {activePage === 'dashboard' && renderDashboard()}

            {activePage === 'leads' && (
              <LeadsPage
                leads={leads}
                settings={settings}
                owners={owners}
                filters={leadFilters}
                sheetOptions={uploadSheets}
                latestSheet={latestSheet}
                columnConfigs={columnConfigs}
                columnOrder={columnOrder}
                onColumnOrderChange={handleColumnOrderChange}
                onFiltersChange={(patch) => {
                  hasLeadFilterOverrideRef.current = true;
                  setLeadFilters((p) => ({ ...p, ...patch }));
                }}
                onResetFilters={() => {
                  hasLeadFilterOverrideRef.current = true;
                  setLeadFilters(EMPTY_LEAD_FILTERS);
                }}
                role={authUser.role}
                currentUser={currentUser}
                currentUserId={authUser.id}
                selectedLeadId={selectedLeadId}
                onSelectLead={setSelectedLeadId}
                onOpenLead={openLead}
                onUpdateLead={handleUpdateLead}
                onBulkUpdate={handleBulkUpdate}
                onNotify={notify}
              />
            )}

            {activePage === 'followups' && (
              <FollowupsPage
                leads={scopedLeadsForPage}
                role={authUser.role}
                owners={owners}
                products={settings.products}
                initialTab={followUpTab}
                currentUser={currentUser}
                onOpenLead={openLead}
                onDataChanged={fetchAll}
                onNotify={notify}
              />
            )}

            {activePage === 'funnel' && (
              <FunnelPage
                leads={scopedLeadsForPage}
                settings={settings}
                owners={owners}
                filters={funnelFilters}
                onFiltersChange={(patch) => setFunnelFilters((p) => ({ ...p, ...patch }))}
                onOpenLead={openLead}
                onMoveLeadToStatus={handleMoveLeadStatus}
              />
            )}

            {activePage === 'sheets' &&
              (authUser.role === 'super_admin' || authUser.role === 'marketing_manager') && (
                <SheetsPage
                  activeTab={sheetTab}
                  onTabChange={setSheetTab}
                  role={authUser.role}
                  onOpenLead={openLead}
                  onViewLeadsForSheet={handleViewLeadsForSheet}
                  onNotify={notify}
                />
              )}

            {activePage === 'manual_sheets' &&
              (authUser.role === 'executive' ||
                authUser.role === 'super_admin' ||
                authUser.role === 'marketing_manager' ||
                authUser.role === 'director') && (
                <ManualSheetsPage
                  role={authUser.role}
                  userId={authUser.id}
                  products={products}
                  onOpenLead={openLead}
                  onLeadsChanged={fetchAll}
                  onNotify={notify}
                />
              )}

            {activePage === 'schedule' && (
              <SchedulePage
                role={authUser.role}
                activeTab={scheduleTab}
                onTabChange={setScheduleTab}
                onOpenLead={openLead}
                onNotify={notify}
              />
            )}

            {activePage === 'activity' && (
              <ActivitiesPage
                leads={scopedLeadsForPage}
                role={authUser.role}
                owners={owners}
                onOpenLead={openLead}
                onDataChanged={fetchAll}
                onNotify={notify}
              />
            )}

            {activePage === 'templates' && authUser.role === 'super_admin' && (
              <TemplatesPage products={products} onNotify={notify} />
            )}

            {activePage === 'import' && (
              <ImportExportPage
                leads={leads}
                settings={settings}
                owners={owners}
                currentUser={currentUser}
                role={authUser.role}
                products={products}
                fileInputTriggerRef={uploadTriggerRef}
                onImport={handleImport}
                onDataChanged={fetchAll}
                onNotify={notify}
              />
            )}

            {activePage === 'team' && (
              <TeamPage
                team={team}
                leads={leads}
                role={authUser.role}
                onAddMember={openAddMember}
                onEditMember={(member, ghostName) => {
                  setEditingMember(member);
                  setGhostMemberName(ghostName);
                  setTeamDrawerOpen(true);
                }}
                onGoLeads={handleGoLeads}
                onNotify={notify}
              />
            )}

            {activePage === 'users' && authUser.role === 'super_admin' && (
              <UserManagementPage onNotify={notify} />
            )}

            {activePage === 'perf' && (
              <PerformancePage
                leads={scopedLeadsForPage}
                team={team}
                settings={settings}
                role={authUser.role}
                sheetOptions={uploadSheets}
                currentUser={currentUser}
                onGoLeads={handleGoLeads}
                onNavigate={navigate}
                onNavigateSchedule={(tab) => {
                  setScheduleTab(tab);
                  navigate('schedule');
                }}
                onNavigateFollowUps={(tab) => {
                  setFollowUpTab(tab);
                  navigate('followups');
                }}
              />
            )}

            {activePage === 'reports' && (
              <ReportsPage
                leads={scopedLeadsForPage}
                team={team}
                currentUser={currentUser}
                followUpGapDays={settings.followUpGapDays}
                onOpenModalDoc={setReportDoc}
                onNotify={notify}
              />
            )}

            {activePage === 'setup' && (
              <SettingsPage
                settings={settings}
                role={authUser.role}
                onSaveSettings={handleSaveSettings}
                onAssignTokens={handleAssignTokens}
                onColumnsChanged={handleRefreshColumns}
                onNavigate={navigate}
                onNotify={notify}
              />
            )}

            {activePage === 'help' && <HelpPage />}
          </>
        )}
      </AppLayout>

      {/* Modals & Drawers */}
      <LeadDrawer
        open={leadDrawerOpen}
        lead={activeLead}
        allLeads={leads}
        settings={settings}
        owners={owners}
        currentUser={currentUser}
        role={authUser.role}
        columnConfigs={columnConfigs}
        onClose={() => setLeadDrawerOpen(false)}
        onCreate={handleCreateLead}
        onUpdate={handleUpdateLead}
        onDelete={handleDeleteLead}
        onLogActivity={handleLogActivity}
        onMergeRepeat={handleMergeRepeat}
        onOpenLead={openLead}
        onOpenReport={(l) => setReportDoc(buildLeadReportDoc(l))}
        onDataChanged={fetchAll}
        onNavigateSchedule={(tab) => {
          setScheduleTab(tab);
          navigate('schedule');
        }}
        onNotify={notify}
      />

      <TeamMemberDrawer
        open={teamDrawerOpen}
        member={editingMember}
        initialName={ghostMemberName}
        openLeadCount={
          editingMember
            ? leads.filter((l) => l.owner === editingMember.name && isOpen(l)).length
            : 0
        }
        otherOwners={editingMember ? owners.filter((o) => o !== editingMember.name) : owners}
        role={authUser.role}
        onClose={() => setTeamDrawerOpen(false)}
        onSave={handleSaveMember}
        onHandover={handleHandover}
        onNotify={notify}
      />

      <ReportModal doc={reportDoc} onClose={() => setReportDoc(null)} onNotify={notify} />
    </>
  );
}
