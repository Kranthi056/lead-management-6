import * as React from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  History,
  LayoutGrid,
  ListFilter,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';
import {
  getLifecycleStatusMeta,
  LIFECYCLE_STATUS_KEYS,
  LIFECYCLE_STATUS_META,
  resolveEffectiveSheetStatus,
  SHEET_STATUS_META,
  SHEET_STATUSES,
} from '@/src/lib/sheetRules';
import { cn, fmtD } from '@/src/lib/utils';
import {
  allocationsApi,
  formatRoleBadge,
  type EligibleEmployee,
} from '@/src/services/allocationsApi';
import { manualSheetsApi } from '@/src/services/manualSheetsApi';
import {
  sheetsApi,
  type SheetDetail,
  type SheetListQuery,
  type SheetOverview,
  type SheetOverviewFilters,
  type SheetSummary,
} from '@/src/services/sheetsApi';
import { templatesApi, type SheetTemplate } from '@/src/services/templatesApi';
import { SheetDetailDrawer } from '@/src/components/sheets/SheetDetailDrawer';
import { SheetAllocationPanel } from '@/src/components/sheets/SheetAllocationPanel';
import { AllocationOverviewTab } from '@/src/components/sheets/AllocationOverviewTab';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';

export type SheetTab = 'overview' | 'all' | 'allocations';

interface SheetsPageProps {
  activeTab: SheetTab;
  onTabChange: (tab: SheetTab) => void;
  role?: UserRole;
  onOpenLead: (leadId: string) => void;
  onViewLeadsForSheet?: (sheetId: string, productName?: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface FilterState {
  q: string;
  createdBy: string;
  role: string;
  template: string;
  productId: string;
  status: string;
  lifecycleStatus: string;
  createdFrom: string;
  createdTo: string;
  updatedFrom: string;
  updatedTo: string;
}

const EMPTY_FILTERS: FilterState = {
  q: '',
  createdBy: '',
  role: '',
  template: '',
  productId: '',
  status: '',
  lifecycleStatus: '',
  createdFrom: '',
  createdTo: '',
  updatedFrom: '',
  updatedTo: '',
};

const EMPTY_OVERVIEW_FILTERS: SheetOverviewFilters = {
  productId: '',
  sheetId: '',
  campaign: '',
  source: '',
  status: '',
  enquiry: '',
};

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'director', label: 'Director' },
  { value: 'marketing_manager', label: 'Marketing Manager' },
  { value: 'seo_manager', label: 'SEO Manager' },
  { value: 'executive', label: 'Executive' },
];

function roleLabel(role: string) {
  return ROLES[role as UserRole]?.label || role || '—';
}

function fmtDate(iso: string | null) {
  return iso ? fmtD(iso) : '—';
}

export function SheetsPage({
  activeTab,
  onTabChange,
  role = 'super_admin',
  onOpenLead,
  onViewLeadsForSheet,
  onNotify,
}: SheetsPageProps) {
  const isSuperAdmin = role === 'super_admin';
  const [overview, setOverview] = React.useState<SheetOverview | null>(null);
  const [overviewFilters, setOverviewFilters] = React.useState<SheetOverviewFilters>(
    EMPTY_OVERVIEW_FILTERS,
  );
  const [overviewLoading, setOverviewLoading] = React.useState(true);
  const [overviewError, setOverviewError] = React.useState('');

  const [sheets, setSheets] = React.useState<SheetSummary[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [totalPages, setTotalPages] = React.useState(1);
  const [listLoading, setListLoading] = React.useState(false);
  const [listError, setListError] = React.useState('');

  const [draftFilters, setDraftFilters] = React.useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = React.useState<FilterState>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = React.useState(true);

  const [openMenuId, setOpenMenuId] = React.useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [drawerSection, setDrawerSection] = React.useState<'details' | 'history'>('details');
  const [activeSheet, setActiveSheet] = React.useState<SheetDetail | null>(null);
  const [drawerLoading, setDrawerLoading] = React.useState(false);
  const [drawerError, setDrawerError] = React.useState('');

  const [archiveTarget, setArchiveTarget] = React.useState<SheetSummary | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [archiveBusy, setArchiveBusy] = React.useState(false);

  const [allocatingSheetId, setAllocatingSheetId] = React.useState<string | null>(null);
  const [allocRefreshSignal, setAllocRefreshSignal] = React.useState(0);
  const canAllocate = isSuperAdmin || role === 'marketing_manager';

  // Super Admin Create Manual Sheet & Assignment Modal state
  const [manualCreateOpen, setManualCreateOpen] = React.useState(false);
  const [manualCreating, setManualCreating] = React.useState(false);
  const [msName, setMsName] = React.useState('');
  const [msProductId, setMsProductId] = React.useState('');
  const [msTemplateId, setMsTemplateId] = React.useState('');
  const [msDescription, setMsDescription] = React.useState('');
  const [msRole, setMsRole] = React.useState<'' | 'executive' | 'marketing_manager' | 'seo_manager'>('executive');
  const [msEmployeeId, setMsEmployeeId] = React.useState('');
  const [msAssignDate, setMsAssignDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [msStatus, setMsStatus] = React.useState<'draft' | 'submitted' | 'awaiting_review' | 'approved'>('draft');
  const [msNote, setMsNote] = React.useState('');
  const [msTemplates, setMsTemplates] = React.useState<SheetTemplate[]>([]);
  const [msTemplatesLoading, setMsTemplatesLoading] = React.useState(false);
  const [msEmployees, setMsEmployees] = React.useState<EligibleEmployee[]>([]);
  const [msEmployeesLoading, setMsEmployeesLoading] = React.useState(false);
  const [productChoices, setProductChoices] = React.useState<Array<{ id: string; name: string }>>([]);

  React.useEffect(() => {
    if (!manualCreateOpen || !isSuperAdmin) return;
    let cancelled = false;
    fetch('/api/products', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { products: [] }))
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data.products) ? data.products : Array.isArray(data) ? data : [];
        setProductChoices(
          list
            .filter((p: any) => p.active !== false)
            .map((p: any) => ({ id: String(p.id), name: String(p.name) })),
        );
      })
      .catch(() => {
        if (!cancelled) setProductChoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [manualCreateOpen, isSuperAdmin]);

  React.useEffect(() => {
    if (!manualCreateOpen || !isSuperAdmin) return;
    let cancelled = false;
    setMsTemplatesLoading(true);
    templatesApi
      .listApproved(msProductId || undefined)
      .then((list) => {
        if (cancelled) return;
        setMsTemplates(list);
        if (msTemplateId && !list.some((t) => t.id === msTemplateId)) {
          setMsTemplateId('');
        }
      })
      .catch(() => {
        if (!cancelled) setMsTemplates([]);
      })
      .finally(() => {
        if (!cancelled) setMsTemplatesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manualCreateOpen, isSuperAdmin, msProductId, msTemplateId]);

  React.useEffect(() => {
    if (!manualCreateOpen || !isSuperAdmin || !msRole) {
      setMsEmployees([]);
      return;
    }
    let cancelled = false;
    setMsEmployeesLoading(true);
    allocationsApi
      .getEmployees(msRole)
      .then((list) => {
        if (!cancelled) setMsEmployees(list);
      })
      .catch(() => {
        if (!cancelled) setMsEmployees([]);
      })
      .finally(() => {
        if (!cancelled) setMsEmployeesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manualCreateOpen, isSuperAdmin, msRole]);

  const handleCreateAdminManualSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msName.trim() || !msProductId) {
      onNotify('Enter a sheet name and select a product.', 'error');
      return;
    }
    if (msRole && !msEmployeeId) {
      onNotify('Select an active employee or choose Unassigned.', 'error');
      return;
    }
    setManualCreating(true);
    try {
      const created = await manualSheetsApi.adminCreate({
        name: msName.trim(),
        productId: msProductId,
        templateId: msTemplateId || null,
        description: msDescription.trim(),
        assignmentRole: msRole || '',
        assignedToId: msRole ? msEmployeeId : null,
        assignmentDate: msAssignDate || undefined,
        status: msStatus,
        note: msNote.trim(),
      });
      onNotify(
        created.assignedToName
          ? `Manual sheet ${created.sheetCode} created and assigned to ${created.assignedToName}.`
          : `Manual sheet ${created.sheetCode} created.`,
      );
      setManualCreateOpen(false);
      setMsName('');
      setMsProductId('');
      setMsTemplateId('');
      setMsDescription('');
      setMsEmployeeId('');
      setMsNote('');
      setMsStatus('draft');
      await loadOverview();
      onTabChange('all');
      await loadList(appliedFilters, 1, pageSize);
    } catch (err) {
      onNotify((err as Error).message || 'Could not create manual sheet.', 'error');
    } finally {
      setManualCreating(false);
    }
  };

  const loadOverview = React.useCallback(async (filtersArg?: SheetOverviewFilters) => {
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const data = await sheetsApi.getOverview(filtersArg ?? overviewFilters);
      setOverview(data);
    } catch (err) {
      setOverviewError((err as Error).message || 'Could not load sheet overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [overviewFilters]);

  const loadList = React.useCallback(
    async (filters: FilterState, nextPage: number, nextPageSize: number) => {
      setListLoading(true);
      setListError('');
      try {
        const query: SheetListQuery = {
          ...filters,
          page: nextPage,
          pageSize: nextPageSize,
          sortBy: 'updatedAt',
          sortDir: 'desc',
        };
        const res = await sheetsApi.list(query);
        setSheets(res.sheets);
        setTotal(res.total);
        setPage(res.page);
        setTotalPages(res.totalPages);
      } catch (err) {
        setListError((err as Error).message || 'Could not load sheets.');
      } finally {
        setListLoading(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  React.useEffect(() => {
    if (activeTab === 'all') {
      loadList(appliedFilters, page, pageSize);
    }
  }, [activeTab, appliedFilters, page, pageSize, loadList]);

  React.useEffect(() => {
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const hasActiveFilters = Object.values(appliedFilters).some((v) => v.trim() !== '');

  const handleApplyFilters = (e?: React.FormEvent) => {
    e?.preventDefault();
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const handleClearFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleResetView = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
    setPageSize(20);
    loadOverview();
    if (activeTab === 'all') {
      loadList(EMPTY_FILTERS, 1, 20);
    }
  };

  const handleCardClick = (lifecycleKey: string) => {
    const next: FilterState = {
      ...EMPTY_FILTERS,
      productId: overviewFilters.productId || '',
      lifecycleStatus: lifecycleKey,
    };
    setDraftFilters(next);
    setAppliedFilters(next);
    setPage(1);
    onTabChange('all');
  };

  const updateOverviewCascade = (patch: Partial<SheetOverviewFilters>) => {
    setOverviewFilters((prev) => {
      const next = { ...prev, ...patch };
      if ('productId' in patch) {
        next.sheetId = '';
        next.campaign = '';
        next.source = '';
        next.status = '';
        next.enquiry = '';
      } else if ('sheetId' in patch) {
        next.campaign = '';
        next.source = '';
        next.status = '';
        next.enquiry = '';
      } else if ('campaign' in patch) {
        next.source = '';
        next.status = '';
        next.enquiry = '';
      } else if ('source' in patch) {
        next.status = '';
        next.enquiry = '';
      } else if ('status' in patch) {
        next.enquiry = '';
      }
      return next;
    });
  };

  const openSheetDetail = async (sheetId: string, section: 'details' | 'history' = 'details') => {
    setOpenMenuId(null);
    setDrawerSection(section);
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerError('');
    setActiveSheet(null);
    try {
      const detail = await sheetsApi.getDetail(sheetId);
      setActiveSheet(detail);
    } catch (err) {
      setDrawerError((err as Error).message || 'Could not load sheet details.');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleDownload = async (sheet: SheetSummary | SheetDetail) => {
    setOpenMenuId(null);
    try {
      await sheetsApi.downloadCsv(sheet.id, `${sheet.sheetCode}_export.csv`);
      onNotify(`Downloaded ${sheet.sheetCode}.`);
    } catch (err) {
      onNotify((err as Error).message || 'Download failed.', 'error');
    }
  };

  const handleArchiveFromDrawer = async (sheet: SheetDetail, reason: string) => {
    try {
      const updated = await sheetsApi.archive(sheet.id, reason);
      setActiveSheet(updated);
      onNotify(`${sheet.sheetCode} archived. Linked central leads remain intact.`);
      loadOverview();
      if (activeTab === 'all') {
        loadList(appliedFilters, page, pageSize);
      }
    } catch (err) {
      onNotify((err as Error).message || 'Could not archive sheet.', 'error');
      throw err;
    }
  };

  const handleConfirmQuickArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTarget) return;
    setArchiveBusy(true);
    try {
      await sheetsApi.archive(archiveTarget.id, archiveReason.trim());
      onNotify(`${archiveTarget.sheetCode} archived. Linked central leads remain intact.`);
      setArchiveTarget(null);
      setArchiveReason('');
      loadOverview();
      loadList(appliedFilters, page, pageSize);
    } catch (err) {
      onNotify((err as Error).message || 'Could not archive sheet.', 'error');
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Sheet Control Center
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Centrally monitor, search, inspect, download, and archive sheets linked to permanent central Lead IDs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => onTabChange('overview')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                activeTab === 'overview'
                  ? 'bg-[var(--color-brand)] text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Sheet Overview
            </button>
            <button
              type="button"
              onClick={() => onTabChange('all')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                activeTab === 'all'
                  ? 'bg-[var(--color-brand)] text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              All Sheets
            </button>
            {canAllocate && (
              <button
                type="button"
                onClick={() => onTabChange('allocations')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                  activeTab === 'allocations'
                    ? 'bg-[var(--color-brand)] text-white'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <Users className="w-3.5 h-3.5" />
                Allocations
              </button>
            )}
          </div>

          {isSuperAdmin && (
            <Button
              size="sm"
              onClick={() => {
                setMsRole('executive');
                setMsEmployeeId('');
                setMsAssignDate(new Date().toISOString().slice(0, 10));
                setManualCreateOpen(true);
              }}
              className="h-8"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Manual Sheet
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              loadOverview();
              if (activeTab === 'all') loadList(appliedFilters, page, pageSize);
            }}
            className="h-8"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* SHEET OVERVIEW VIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {overviewError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {overviewError}
              </span>
              <button type="button" onClick={() => void loadOverview()} className="font-semibold underline cursor-pointer">
                Retry
              </button>
            </div>
          )}

          {/* Cascading Overview Filters: Product -> Uploaded Sheet -> Campaign -> Source -> Status -> Enquiry */}
          <Card>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
                <FieldLabel>
                  <span>Product</span>
                  <SelectNative
                    value={overviewFilters.productId || ''}
                    onChange={(e) => updateOverviewCascade({ productId: e.target.value })}
                  >
                    <option value="">All products</option>
                    {(overview?.filterOptions.products || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>

                <FieldLabel>
                  <span>Uploaded Sheet</span>
                  <SelectNative
                    value={overviewFilters.sheetId || ''}
                    onChange={(e) => updateOverviewCascade({ sheetId: e.target.value })}
                  >
                    <option value="">All sheets</option>
                    {(overview?.filterOptions.sheets || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.sheetCode})
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>

                <FieldLabel>
                  <span>Campaign</span>
                  <SelectNative
                    value={overviewFilters.campaign || ''}
                    onChange={(e) => updateOverviewCascade({ campaign: e.target.value })}
                  >
                    <option value="">All campaigns</option>
                    {(overview?.filterOptions.campaigns || []).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>

                <FieldLabel>
                  <span>Source</span>
                  <SelectNative
                    value={overviewFilters.source || ''}
                    onChange={(e) => updateOverviewCascade({ source: e.target.value })}
                  >
                    <option value="">All sources</option>
                    {(overview?.filterOptions.sources || []).map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>

                <FieldLabel>
                  <span>Status</span>
                  <SelectNative
                    value={overviewFilters.status || ''}
                    onChange={(e) => updateOverviewCascade({ status: e.target.value })}
                  >
                    <option value="">All statuses</option>
                    {(overview?.filterOptions.statuses || []).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>

                <FieldLabel>
                  <span>Enquiry</span>
                  <SelectNative
                    value={overviewFilters.enquiry || ''}
                    onChange={(e) => updateOverviewCascade({ enquiry: e.target.value })}
                  >
                    <option value="">All enquiries</option>
                    {(overview?.filterOptions.enquiries || []).map((enq) => (
                      <option key={enq} value={enq}>
                        {enq.length > 40 ? `${enq.slice(0, 40)}…` : enq}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
              </div>
              {Object.values(overviewFilters).some(Boolean) && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOverviewFilters(EMPTY_OVERVIEW_FILTERS)}
                    className="text-[11px] font-semibold text-[var(--color-brand)] hover:underline cursor-pointer"
                  >
                    Clear overview filters
                  </button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Row Counts vs Unique Central-Lead Metrics (no double counting) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
            {[
              { label: 'Total Sheet Rows', value: overview?.totalRowCount ?? 0, hint: 'Raw uploaded rows' },
              { label: 'Unique Central Leads', value: overview?.uniqueLeadCount ?? 0, hint: 'Deduplicated IDs' },
              { label: 'New Leads Created', value: overview?.newLeadCount ?? 0, hint: 'Fresh inserts' },
              { label: 'Existing Matched', value: overview?.existingMatchedCount ?? 0, hint: 'Re-linked records' },
              { label: 'Duplicate Rows', value: overview?.duplicateRowCount ?? 0, hint: 'Flagged duplicates' },
              { label: 'Assigned Leads', value: overview?.assignedLeadCount ?? 0, hint: 'With owner' },
              { label: 'Unassigned Leads', value: overview?.unassignedLeadCount ?? 0, hint: 'Pending allocation' },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-card"
              >
                <div className="text-[11px] font-medium text-slate-500">{m.label}</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                  {overviewLoading ? (
                    <span className="inline-block w-8 h-5 rounded bg-slate-100 animate-pulse" />
                  ) : (
                    m.value.toLocaleString()
                  )}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{m.hint}</div>
              </div>
            ))}
          </div>

          {/* 11 Unified Lifecycle Status Cards */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Lifecycle Status Overview ({overview?.total ?? 0} total sheets)
              </span>
              {!isSuperAdmin && (
                <span className="text-[11px] text-slate-500">
                  Scoped read access ({roleLabel(role)})
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
              {LIFECYCLE_STATUS_KEYS.map((key) => {
                const meta = LIFECYCLE_STATUS_META[key];
                const count = overview?.byLifecycleStatus?.[key] ?? 0;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleCardClick(key)}
                    className="text-left rounded-xl border border-slate-200 bg-white p-3.5 shadow-card hover:border-[var(--color-brand)]/40 hover:shadow-md transition-all cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn('w-2.5 h-2.5 rounded-full shrink-0', meta.dotClass)} />
                      <span className="text-lg font-bold text-slate-900 tabular-nums">
                        {overviewLoading ? '—' : count.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 mt-2 leading-snug group-hover:text-[var(--color-brand)] transition-colors">
                      {meta.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Breakdowns by Source, Campaign, Status */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Leads by Source', rows: overview?.leadsBySource || [] },
              { title: 'Leads by Campaign', rows: overview?.leadsByCampaign || [] },
              { title: 'Leads by Status', rows: overview?.leadsByStatus || [] },
            ].map((block) => {
              const max = Math.max(1, ...block.rows.map((r) => r.count));
              return (
                <Card key={block.title}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">{block.title}</CardTitle>
                    <CardDescription className="text-[11px]">
                      Unique central leads matching current filters.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {overviewLoading ? (
                      <div className="space-y-2 py-2">
                        {Array.from({ length: 3 }).map((_, i) => (
                          <div key={i} className="h-4 rounded bg-slate-100 animate-pulse" />
                        ))}
                      </div>
                    ) : block.rows.length === 0 ? (
                      <div className="py-5 text-center text-xs text-slate-400">No matching leads.</div>
                    ) : (
                      <div className="space-y-2.5">
                        {block.rows.slice(0, 8).map((r) => (
                          <div key={r.label}>
                            <div className="flex items-center justify-between text-xs mb-0.5 gap-2">
                              <span className="truncate text-slate-700 font-medium">{r.label}</span>
                              <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                                {r.count}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[var(--color-brand)]"
                                style={{ width: `${Math.round((r.count / max) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Legacy Registry Status Distribution */}
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>Registry Status</CardTitle>
                <CardDescription>
                  Governance state distribution across matching sheets.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <div className="space-y-3 py-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="h-5 rounded bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : !overview || overview.total === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No sheets have been created or submitted yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {SHEET_STATUSES.map((st) => {
                      const meta = SHEET_STATUS_META[st];
                      const count = overview.byStatus[st] ?? 0;
                      const pct = overview.total > 0 ? Math.round((count / overview.total) * 100) : 0;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            const next: FilterState = { ...EMPTY_FILTERS, status: st };
                            setDraftFilters(next);
                            setAppliedFilters(next);
                            setPage(1);
                            onTabChange('all');
                          }}
                          className="w-full text-left group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-slate-700 group-hover:text-[var(--color-brand)] inline-flex items-center gap-1.5">
                              <span className={cn('w-2 h-2 rounded-full', meta.dotClass)} />
                              {meta.label}
                            </span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {count} <span className="text-slate-400 font-normal">({pct}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={cn('h-full rounded-full transition-all', meta.dotClass)}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent Sheets */}
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle>Recent Sheets</CardTitle>
                  <CardDescription>
                    Most recently updated sheets recorded in the central registry.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => onTabChange('all')}>
                  View All Sheets
                </Button>
              </CardHeader>
              <CardContent>
                {overviewLoading ? (
                  <div className="space-y-2.5 py-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : !overview || overview.recentSheets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 px-4 text-center">
                    <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <div className="text-sm font-semibold text-slate-700">No sheets yet</div>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      The Sheet Control Center displays real records only. Once templates and Executive sheet submission workflows are enabled in Phase 2B/2C, submitted sheets will appear here automatically.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                    {overview.recentSheets.map((s) => {
                      const sm = getLifecycleStatusMeta(
                        s.effectiveStatus || resolveEffectiveSheetStatus(s.status, s.importStatus),
                      );
                      return (
                        <div
                          key={s.id}
                          className="w-full px-4 py-3 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => openSheetDetail(s.id, 'details')}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] font-semibold text-[var(--color-brand)]">
                                {s.sheetCode}
                              </span>
                              <span className="text-xs font-semibold text-slate-900 truncate">{s.name}</span>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                                  sm.badgeClass,
                                )}
                              >
                                <span className={cn('w-1.5 h-1.5 rounded-full', sm.dotClass)} />
                                {sm.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {s.productName ? `${s.productName} · ` : ''}
                              {s.createdByName || '—'} · {roleLabel(s.creatorRole)}
                              {s.templateName ? ` · ${s.templateName} ${s.templateVersion}` : ''}
                              {` · ${s.totalRows} row${s.totalRows === 1 ? '' : 's'}`}
                            </div>
                          </button>
                          <div className="flex items-center gap-2 shrink-0">
                            {canAllocate && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setAllocatingSheetId(s.id)}
                                className="h-7 text-[11px]"
                              >
                                <Users className="w-3 h-3" />
                                Allocate
                              </Button>
                            )}
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {fmtDate(s.updatedAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ALL SHEETS VIEW */}
      {activeTab === 'all' && (
        <div className="space-y-4">
          {/* Search & Filters Card */}
          <Card>
            <CardContent className="p-4">
              <form onSubmit={handleApplyFilters} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      value={draftFilters.q}
                      onChange={(e) => setDraftFilters((f) => ({ ...f, q: e.target.value }))}
                      placeholder="Search by Sheet ID, Sheet Name, or Employee Name…"
                      aria-label="Search sheets"
                      className="pl-8.5"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFiltersOpen((o) => !o)}
                      className="h-9"
                    >
                      <ListFilter className="w-3.5 h-3.5" />
                      Filters
                    </Button>
                    <Button type="submit" size="sm" className="h-9">
                      Apply Filters
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleClearFilters} className="h-9">
                      Clear Filters
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={handleResetView} className="h-9">
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset View
                    </Button>
                  </div>
                </div>

                {filtersOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <FieldLabel htmlFor="sheet-filter-product">Product</FieldLabel>
                      <SelectNative
                        id="sheet-filter-product"
                        value={draftFilters.productId}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, productId: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">All products</option>
                        {(overview?.filterOptions.products || []).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-creator">Created By</FieldLabel>
                      <SelectNative
                        id="sheet-filter-creator"
                        value={draftFilters.createdBy}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, createdBy: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">All employees</option>
                        {(overview?.filterOptions.creators || []).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-role">Role</FieldLabel>
                      <SelectNative
                        id="sheet-filter-role"
                        value={draftFilters.role}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, role: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">All roles</option>
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-template">Template</FieldLabel>
                      <SelectNative
                        id="sheet-filter-template"
                        value={draftFilters.template}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, template: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">All templates</option>
                        <option value="__none">No template assigned</option>
                        {(overview?.filterOptions.templates || []).map((tpl) => (
                          <option key={tpl} value={tpl}>
                            {tpl}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-lifecycle">Lifecycle Status</FieldLabel>
                      <SelectNative
                        id="sheet-filter-lifecycle"
                        value={draftFilters.lifecycleStatus}
                        onChange={(e) =>
                          setDraftFilters((f) => ({ ...f, lifecycleStatus: e.target.value }))
                        }
                        className="mt-1"
                      >
                        <option value="">All lifecycle states</option>
                        {LIFECYCLE_STATUS_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {LIFECYCLE_STATUS_META[key].label}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-status">Registry Status</FieldLabel>
                      <SelectNative
                        id="sheet-filter-status"
                        value={draftFilters.status}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, status: e.target.value }))}
                        className="mt-1"
                      >
                        <option value="">All statuses</option>
                        <option value="submitted_group">Submitted & Awaiting Review</option>
                        {SHEET_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {SHEET_STATUS_META[st].label}
                          </option>
                        ))}
                      </SelectNative>
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-cfrom">Created From</FieldLabel>
                      <Input
                        id="sheet-filter-cfrom"
                        type="date"
                        value={draftFilters.createdFrom}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, createdFrom: e.target.value }))}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-cto">Created To</FieldLabel>
                      <Input
                        id="sheet-filter-cto"
                        type="date"
                        value={draftFilters.createdTo}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, createdTo: e.target.value }))}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-ufrom">Last Updated From</FieldLabel>
                      <Input
                        id="sheet-filter-ufrom"
                        type="date"
                        value={draftFilters.updatedFrom}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, updatedFrom: e.target.value }))}
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <FieldLabel htmlFor="sheet-filter-uto">Last Updated To</FieldLabel>
                      <Input
                        id="sheet-filter-uto"
                        type="date"
                        value={draftFilters.updatedTo}
                        onChange={(e) => setDraftFilters((f) => ({ ...f, updatedTo: e.target.value }))}
                        className="mt-1"
                      />
                    </div>
                  </div>
                )}

                {hasActiveFilters && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                    <span className="font-semibold text-slate-700">Active filter applied</span>
                    <span className="tabular-nums">({total} matching sheet{total === 1 ? '' : 's'})</span>
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="inline-flex items-center gap-1 text-[var(--color-brand)] hover:underline cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Clear
                    </button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

          {listError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {listError}
              </span>
              <button
                type="button"
                onClick={() => loadList(appliedFilters, page, pageSize)}
                className="font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Central Sheets Table */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3 whitespace-nowrap">Sheet ID</th>
                    <th className="px-4 py-3 whitespace-nowrap">Sheet Name</th>
                    <th className="px-4 py-3 whitespace-nowrap">Type</th>
                    <th className="px-4 py-3 whitespace-nowrap">Created By</th>
                    <th className="px-4 py-3 whitespace-nowrap">Assigned To</th>
                    <th className="px-4 py-3 whitespace-nowrap">Role</th>
                    <th className="px-4 py-3 whitespace-nowrap">Template</th>
                    <th className="px-4 py-3 whitespace-nowrap">Template Version</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">Total Rows</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">Valid Rows</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">Invalid Rows</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 whitespace-nowrap">Created Date</th>
                    <th className="px-4 py-3 whitespace-nowrap">Last Updated</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {listLoading && (
                    <tr>
                      <td colSpan={15} className="px-4 py-12 text-center text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--color-brand)]" />
                        Loading sheets…
                      </td>
                    </tr>
                  )}

                  {!listLoading && sheets.length === 0 && (
                    <tr>
                      <td colSpan={15} className="px-4 py-14 text-center">
                        <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <div className="text-sm font-semibold text-slate-700">
                          {hasActiveFilters ? 'No sheets match your filters' : 'No sheets available'}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          {hasActiveFilters
                            ? 'Try adjusting or clearing your search and filter criteria.'
                            : 'Sheets created or submitted within IAE Lead Desk will appear here automatically.'}
                        </p>
                        {hasActiveFilters && (
                          <Button variant="outline" size="sm" onClick={handleClearFilters} className="mt-3">
                            Clear Filters
                          </Button>
                        )}
                      </td>
                    </tr>
                  )}

                  {!listLoading &&
                    sheets.map((s) => {
                      const sm = getLifecycleStatusMeta(
                        s.effectiveStatus || resolveEffectiveSheetStatus(s.status, s.importStatus),
                      );
                      const isArchived = s.status === 'archived';
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openSheetDetail(s.id, 'details')}
                              className="font-mono font-semibold text-[var(--color-brand)] hover:underline cursor-pointer"
                            >
                              {s.sheetCode}
                            </button>
                          </td>
                          <td className="px-4 py-3 max-w-[220px]">
                            <button
                              type="button"
                              onClick={() => openSheetDetail(s.id, 'details')}
                              className="font-semibold text-slate-900 hover:text-[var(--color-brand)] text-left truncate block max-w-full cursor-pointer"
                            >
                              {s.name}
                            </button>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                              {s.productName && (
                                <span className="font-semibold text-slate-700">{s.productName}</span>
                              )}
                              {s.originalFilename && (
                                <span className="truncate max-w-[160px] text-slate-400" title={s.originalFilename}>
                                  {s.originalFilename}
                                </span>
                              )}
                              {s.linkedLeadsCount > 0 && (
                                <span className="text-slate-400">
                                  · {s.linkedLeadsCount} lead{s.linkedLeadsCount === 1 ? '' : 's'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                                s.sheetType === 'manual'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200',
                              )}
                            >
                              {s.sheetType === 'manual' ? 'Manual' : 'Uploaded'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {s.createdByName || '—'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {s.assignedToName ? (
                              <div>
                                <div className="font-medium text-slate-800">{s.assignedToName}</div>
                                {s.assignedToRole && (
                                  <div className="text-[10px] text-slate-400">
                                    {formatRoleBadge(s.assignedToRole)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                            {roleLabel(s.creatorRole)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                            {s.templateName || <span className="text-slate-400">—</span>}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600">
                            {s.templateVersion || <span className="text-slate-400 font-sans">—</span>}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right font-semibold text-slate-900 tabular-nums">
                            {s.totalRows.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right font-medium text-emerald-700 tabular-nums">
                            {s.validRows.toLocaleString()}
                          </td>
                          <td
                            className={cn(
                              'px-4 py-3 whitespace-nowrap text-right font-medium tabular-nums',
                              s.invalidRows > 0 ? 'text-red-600' : 'text-slate-500',
                            )}
                          >
                            {s.invalidRows.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                sm.badgeClass,
                              )}
                            >
                              <span className={cn('w-1.5 h-1.5 rounded-full', sm.dotClass)} />
                              {sm.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                            {fmtDate(s.createdAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                            {fmtDate(s.updatedAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right relative">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                title="View Details"
                                aria-label={`View details for ${s.sheetCode}`}
                                onClick={() => openSheetDetail(s.id, 'details')}
                                className="w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="More actions"
                                aria-label={`Actions for ${s.sheetCode}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId((cur) => (cur === s.id ? null : s.id));
                                }}
                                className="w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </div>

                            {openMenuId === s.id && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-4 top-10 z-30 w-44 rounded-xl border border-slate-200 bg-white shadow-popover py-1 text-left"
                              >
                                <button
                                  type="button"
                                  onClick={() => openSheetDetail(s.id, 'details')}
                                  className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                                  View Details
                                </button>
                                {canAllocate && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setAllocatingSheetId(s.id);
                                    }}
                                    className="w-full px-3 py-2 text-xs font-semibold text-[var(--color-brand)] hover:bg-indigo-50/70 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Users className="w-3.5 h-3.5" />
                                    Allocate Leads
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openSheetDetail(s.id, 'details')}
                                  className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
                                  Open Sheet
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownload(s)}
                                  className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5 text-slate-400" />
                                  Download Sheet
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openSheetDetail(s.id, 'history')}
                                  className="w-full px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                                >
                                  <History className="w-3.5 h-3.5 text-slate-400" />
                                  View History
                                </button>
                                {isSuperAdmin && !isArchived && (
                                  <>
                                    <div className="my-1 h-px bg-slate-100" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setArchiveTarget(s);
                                        setArchiveReason('');
                                      }}
                                      className="w-full px-3 py-2 text-xs text-amber-800 hover:bg-amber-50 flex items-center gap-2 cursor-pointer"
                                    >
                                      <Archive className="w-3.5 h-3.5 text-amber-600" />
                                      Archive Sheet
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  {total === 0
                    ? 'Showing 0 sheets'
                    : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} sheet${total === 1 ? '' : 's'}`}
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                  Rows:
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-700"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || listLoading}
                  className="h-7 px-2.5"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Previous
                </Button>
                <span className="tabular-nums font-medium text-slate-700 px-1">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || listLoading}
                  className="h-7 px-2.5"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Quick Archive Modal (never window.confirm) */}
      {archiveTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !archiveBusy) setArchiveTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmQuickArchive}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Archive {archiveTarget.sheetCode}?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {archiveTarget.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                disabled={archiveBusy}
                className="w-7 h-7 rounded-md text-slate-400 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
              Archiving sets this sheet to read-only Archived status. All{' '}
              <span className="font-semibold text-slate-900">{archiveTarget.linkedLeadsCount}</span> linked central lead record(s) and their activity history remain preserved.
            </div>

            <div>
              <FieldLabel htmlFor="quick-archive-reason">Reason (optional)</FieldLabel>
              <Input
                id="quick-archive-reason"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g. Cycle complete"
                className="mt-1"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setArchiveTarget(null)}
                disabled={archiveBusy}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={archiveBusy}>
                {archiveBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                Archive Sheet
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Allocations Overview Tab */}
      {activeTab === 'allocations' && canAllocate && (
        <AllocationOverviewTab
          onAllocateSheet={(id) => setAllocatingSheetId(id)}
          onOpenLead={onOpenLead}
          onNotify={onNotify}
          refreshSignal={allocRefreshSignal}
        />
      )}

      {/* Detail & History Drawer */}
      <SheetDetailDrawer
        open={drawerOpen}
        sheet={activeSheet}
        loading={drawerLoading}
        error={drawerError}
        initialSection={drawerSection}
        role={role}
        onClose={() => setDrawerOpen(false)}
        onDownload={handleDownload}
        onArchive={handleArchiveFromDrawer}
        onOpenLead={onOpenLead}
        onViewLeadsForSheet={onViewLeadsForSheet}
        onAllocateSheet={canAllocate ? (id) => setAllocatingSheetId(id) : undefined}
        onAssigned={async (sheetId) => {
          await openSheetDetail(sheetId, 'details');
          await loadOverview();
          if (activeTab === 'all') await loadList(appliedFilters, page, pageSize);
        }}
        onNotify={onNotify}
      />

      {/* Super Admin Create Manual Sheet Modal */}
      {manualCreateOpen && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !manualCreating) setManualCreateOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateAdminManualSheet}
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Create &amp; Assign Manual Sheet
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create a central manual sheet and assign it to an active, verified employee.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualCreateOpen(false)}
                disabled={manualCreating}
                className="w-8 h-8 rounded-md text-slate-400 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="ms-name">Sheet Name *</FieldLabel>
                  <Input
                    id="ms-name"
                    value={msName}
                    onChange={(e) => setMsName(e.target.value)}
                    placeholder="e.g., Q1 Campus Outreach Manual Sheet"
                    required
                    minLength={2}
                    className="mt-1"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ms-product">Product *</FieldLabel>
                  <SelectNative
                    id="ms-product"
                    value={msProductId}
                    onChange={(e) => {
                      setMsProductId(e.target.value);
                      setMsTemplateId('');
                    }}
                    required
                    className="mt-1"
                  >
                    <option value="">Select product…</option>
                    {(productChoices.length > 0 ? productChoices : overview?.filterOptions.products || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </SelectNative>
                </div>
                <div>
                  <FieldLabel htmlFor="ms-status">Sheet Status</FieldLabel>
                  <SelectNative
                    id="ms-status"
                    value={msStatus}
                    onChange={(e) =>
                      setMsStatus(e.target.value as 'draft' | 'submitted' | 'awaiting_review' | 'approved')
                    }
                    className="mt-1"
                  >
                    <option value="draft">Draft (Active for Entry)</option>
                    <option value="submitted">Submitted</option>
                    <option value="awaiting_review">Awaiting Review</option>
                    <option value="approved">Approved</option>
                  </SelectNative>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="ms-template">Approved Template</FieldLabel>
                  <SelectNative
                    id="ms-template"
                    value={msTemplateId}
                    onChange={(e) => setMsTemplateId(e.target.value)}
                    disabled={msTemplatesLoading}
                    className="mt-1"
                  >
                    <option value="">Standard Lead Entry (default columns)</option>
                    {msTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.activeVersion?.versionLabel || 'Approved'})
                        {t.productName ? ` — ${t.productName}` : ''}
                      </option>
                    ))}
                  </SelectNative>
                  {msTemplateId && (() => {
                    const sel = msTemplates.find((t) => t.id === msTemplateId);
                    return sel ? (
                      <p className="text-[11px] text-indigo-700 mt-1">
                        Template Version locked to{' '}
                        <span className="font-mono font-semibold">
                          {sel.activeVersion?.versionLabel || 'v1.0'}
                        </span>
                        {sel.description ? ` · ${sel.description}` : ''}
                      </p>
                    ) : null;
                  })()}
                </div>
                <div>
                  <FieldLabel htmlFor="ms-role">Assignment Role</FieldLabel>
                  <SelectNative
                    id="ms-role"
                    value={msRole}
                    onChange={(e) => {
                      setMsRole(e.target.value as '' | 'executive' | 'marketing_manager' | 'seo_manager');
                      setMsEmployeeId('');
                    }}
                    className="mt-1"
                  >
                    <option value="">Unassigned (save in registry)</option>
                    <option value="executive">Executive</option>
                    <option value="marketing_manager">Marketing Manager</option>
                    <option value="seo_manager">SEO Manager</option>
                  </SelectNative>
                </div>
                <div>
                  <FieldLabel htmlFor="ms-emp">Assigned Employee</FieldLabel>
                  <SelectNative
                    id="ms-emp"
                    value={msEmployeeId}
                    onChange={(e) => setMsEmployeeId(e.target.value)}
                    disabled={!msRole || msEmployeesLoading}
                    required={Boolean(msRole)}
                    className="mt-1"
                  >
                    <option value="">
                      {!msRole
                        ? 'Select role first…'
                        : msEmployeesLoading
                          ? 'Loading active users…'
                          : msEmployees.length === 0
                            ? 'No active verified users in this role'
                            : 'Select active employee…'}
                    </option>
                    {msEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.email})
                      </option>
                    ))}
                  </SelectNative>
                </div>
                <div>
                  <FieldLabel htmlFor="ms-date">Assignment Date</FieldLabel>
                  <Input
                    id="ms-date"
                    type="date"
                    value={msAssignDate}
                    onChange={(e) => setMsAssignDate(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ms-note">Assignment Note (optional)</FieldLabel>
                  <Input
                    id="ms-note"
                    value={msNote}
                    onChange={(e) => setMsNote(e.target.value)}
                    placeholder="Instructions for employee…"
                    className="mt-1"
                  />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="ms-desc">Description (optional)</FieldLabel>
                  <Input
                    id="ms-desc"
                    value={msDescription}
                    onChange={(e) => setMsDescription(e.target.value)}
                    placeholder="Campaign purpose or context for this sheet"
                    className="mt-1"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setManualCreateOpen(false)}
                  disabled={manualCreating}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={manualCreating}>
                  {manualCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create Manual Sheet
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Sheet Allocation Modal / Slide-over */}
      {allocatingSheetId && canAllocate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAllocatingSheetId(null);
          }}
        >
          <div className="w-full max-w-[920px] bg-white h-full shadow-2xl overflow-y-auto p-6">
            <SheetAllocationPanel
              sheetId={allocatingSheetId}
              onClose={() => setAllocatingSheetId(null)}
              onOpenLead={(lid) => {
                setAllocatingSheetId(null);
                onOpenLead(lid);
              }}
              onAllocated={async () => {
                setAllocRefreshSignal((n) => n + 1);
                await loadOverview();
                if (activeTab === 'all') {
                  await loadList(appliedFilters, page, pageSize);
                }
              }}
              onNotify={onNotify}
            />
          </div>
        </div>
      )}
    </div>
  );
}
