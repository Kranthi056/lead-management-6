import * as React from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Columns3,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  GripVertical,
  Info,
  Link2,
  Loader2,
  Lock,
  MessageSquarePlus,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Product } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import { cn } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { templatesApi, type SheetTemplate } from '@/src/services/templatesApi';
import {
  manualSheetsApi,
  type FieldChangeRequestItem,
  type ManualSheetColumnDef,
  type ManualSheetDetail,
  type ManualSheetRow,
  type ManualSheetSummary,
  type ManualSheetsApiError,
} from '@/src/services/manualSheetsApi';

interface ManualSheetsPageProps {
  role: UserRole;
  userId: string;
  products: Product[];
  onOpenLead: (leadId: string) => void;
  onLeadsChanged: () => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type SaveState =
  | { status: 'idle' }
  | { status: 'dirty' }
  | { status: 'saving' }
  | { status: 'saved'; at: string }
  | { status: 'error'; message: string }
  | { status: 'conflict'; message: string };

const ROW_STATUS_BADGE: Record<string, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  valid: { label: 'Valid', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  invalid: { label: 'Invalid', className: 'bg-red-50 text-red-700 border-red-200' },
  linked: { label: 'Linked', className: 'bg-blue-50 text-blue-700 border-blue-200' },
};

const SHEET_STATUS_BADGE: Record<string, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  submitted: { label: 'Submitted', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  awaiting_review: { label: 'Awaiting Review', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  under_review: { label: 'Under Review', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  correction_requested: { label: 'Needs Correction', className: 'bg-orange-50 text-orange-800 border-orange-200' },
  approved: { label: 'Approved', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  archived: { label: 'Archived', className: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const SHEET_ORIGIN_BADGE: Record<string, { label: string; className: string }> = {
  created_by_me: { label: 'Created by Me', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  assigned_by_admin: { label: 'Assigned by Super Admin', className: 'bg-purple-50 text-purple-700 border-purple-200' },
  team_sheet: { label: 'Team Sheet', className: 'bg-slate-100 text-slate-700 border-slate-200' },
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function orderColumns(
  columns: ManualSheetColumnDef[],
  columnOrder: string[],
): ManualSheetColumnDef[] {
  if (!columnOrder.length) return columns;
  const byKey = new Map(columns.map((c) => [c.fieldKey, c]));
  const result: ManualSheetColumnDef[] = [];
  for (const key of columnOrder) {
    const found = byKey.get(key);
    if (found) {
      result.push(found);
      byKey.delete(key);
    }
  }
  for (const col of byKey.values()) {
    result.push(col);
  }
  return result;
}

function makeTempRow(rowIndex: number): ManualSheetRow {
  return {
    id: `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    rowIndex,
    values: {},
    rowStatus: 'draft',
    validationError: '',
    leadId: null,
    leadToken: '',
    leadStatus: '',
    updatedAt: new Date().toISOString(),
  };
}

export function ManualSheetsPage({
  role,
  userId,
  products,
  onOpenLead,
  onLeadsChanged,
  onNotify,
}: ManualSheetsPageProps) {
  const isReadOnlyRole = role === 'director';
  const canCreateSheet = role === 'super_admin' || role === 'marketing_manager' || role === 'executive';

  // List & workspace state
  const [loadingList, setLoadingList] = React.useState(true);
  const [listError, setListError] = React.useState('');
  const [sheets, setSheets] = React.useState<ManualSheetSummary[]>([]);
  const [resumeSheetInfo, setResumeSheetInfo] = React.useState<{ id: string; name: string; rowIndex: number; filters: Record<string, string>; colOrder: string[] } | null>(null);
  const [listSearch, setListSearch] = React.useState('');
  const [listStatusFilter, setListStatusFilter] = React.useState<string>('active');
  const [listProductFilter, setListProductFilter] = React.useState<string>('all');
  const [listOriginFilter, setListOriginFilter] = React.useState<string>('all');
  const [listTemplateFilter, setListTemplateFilter] = React.useState<string>('all');
  const [listDateFrom, setListDateFrom] = React.useState<string>('');
  const [listDateTo, setListDateTo] = React.useState<string>('');

  // Active editor sheet state
  const [viewMode, setViewMode] = React.useState<'list' | 'editor'>('list');
  const [loadingSheet, setLoadingSheet] = React.useState(false);
  const [activeSheet, setActiveSheet] = React.useState<ManualSheetDetail | null>(null);
  const [rows, setRows] = React.useState<ManualSheetRow[]>([]);
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const [hiddenColumns, setHiddenColumns] = React.useState<string[]>([]);
  const [activeRowIndex, setActiveRowIndex] = React.useState<number>(0);
  const [rowSearch, setRowSearch] = React.useState('');
  const [rowStatusFilter, setRowStatusFilter] = React.useState<'all' | 'draft' | 'valid' | 'invalid' | 'linked'>('all');
  const [sheetVersion, setSheetVersion] = React.useState<number>(1);
  const [saveState, setSaveState] = React.useState<SaveState>({ status: 'idle' });
  const [syncingLeads, setSyncingLeads] = React.useState(false);
  const [exportingFormat, setExportingFormat] = React.useState<'csv' | 'xlsx' | null>(null);

  // Drag-and-drop column state
  const [draggingColKey, setDraggingColKey] = React.useState<string | null>(null);
  const [dragOverColKey, setDragOverColKey] = React.useState<string | null>(null);

  // Modals / panels
  const [createOpen, setCreateOpen] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [createName, setCreateName] = React.useState('');
  const [createProductId, setCreateProductId] = React.useState('');
  const [createTemplateId, setCreateTemplateId] = React.useState('');
  const [createDescription, setCreateDescription] = React.useState('');
  const [approvedTemplates, setApprovedTemplates] = React.useState<SheetTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = React.useState(false);

  const [renameTarget, setRenameTarget] = React.useState<ManualSheetSummary | null>(null);
  const [renameValue, setRenameValue] = React.useState('');
  const [renaming, setRenaming] = React.useState(false);

  const [detailsTarget, setDetailsTarget] = React.useState<ManualSheetSummary | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<ManualSheetSummary | null>(null);
  const [archiving, setArchiving] = React.useState(false);

  const [columnPanelOpen, setColumnPanelOpen] = React.useState(false);

  const [fieldReqOpen, setFieldReqOpen] = React.useState(false);
  const [fieldRequests, setFieldRequests] = React.useState<FieldChangeRequestItem[]>([]);
  const [reqLabel, setReqLabel] = React.useState('');
  const [reqType, setReqType] = React.useState<'text' | 'tel' | 'email' | 'number' | 'date' | 'select' | 'textarea'>('text');
  const [reqReason, setReqReason] = React.useState('');
  const [submittingReq, setSubmittingReq] = React.useState(false);

  // Refs for latest autosave state without stale closures
  const dirtyRef = React.useRef(false);
  const savingRef = React.useRef(false);
  const activeSheetRef = React.useRef<ManualSheetDetail | null>(null);
  const rowsRef = React.useRef<ManualSheetRow[]>([]);
  const colOrderRef = React.useRef<string[]>([]);
  const hiddenColsRef = React.useRef<string[]>([]);
  const activeRowRef = React.useRef<number>(0);
  const filtersRef = React.useRef<Record<string, string>>({});
  const versionRef = React.useRef<number>(1);
  const rowDomRefs = React.useRef<Record<number, HTMLTableRowElement | null>>({});
  const initialResumedRef = React.useRef(false);

  React.useEffect(() => {
    activeSheetRef.current = activeSheet;
  }, [activeSheet]);
  React.useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  React.useEffect(() => {
    colOrderRef.current = columnOrder;
  }, [columnOrder]);
  React.useEffect(() => {
    hiddenColsRef.current = hiddenColumns;
  }, [hiddenColumns]);
  React.useEffect(() => {
    activeRowRef.current = activeRowIndex;
  }, [activeRowIndex]);
  React.useEffect(() => {
    filtersRef.current = { q: rowSearch, rowStatus: rowStatusFilter };
  }, [rowSearch, rowStatusFilter]);
  React.useEffect(() => {
    versionRef.current = sheetVersion;
  }, [sheetVersion]);

  const canEditActiveSheet =
    Boolean(activeSheet) &&
    !isReadOnlyRole &&
    activeSheet?.status !== 'archived' &&
    (role === 'super_admin' || activeSheet?.createdById === userId || activeSheet?.assignedToId === userId);

  const loadSheetIntoEditor = React.useCallback(
    async (
      sheetId: string,
      opts?: { restoreWorkspaceRow?: number; restoreWorkspaceFilters?: Record<string, string>; restoreWorkspaceColOrder?: string[]; persistWorkspace?: boolean },
    ) => {
      setLoadingSheet(true);
      try {
        const detail = await manualSheetsApi.get(sheetId);
        const initialRows = detail.rows.length > 0 ? detail.rows : [makeTempRow(0)];
        const resolvedOrder =
          opts?.restoreWorkspaceColOrder?.length && !detail.columnOrder.length
            ? opts.restoreWorkspaceColOrder
            : detail.columnOrder.length
              ? detail.columnOrder
              : detail.columns.map((c) => c.fieldKey);
        const resolvedFilters =
          opts?.restoreWorkspaceFilters && Object.keys(detail.savedFilters).length === 0
            ? opts.restoreWorkspaceFilters
            : detail.savedFilters;
        const resolvedRow =
          opts?.restoreWorkspaceRow !== undefined && opts.restoreWorkspaceRow > 0
            ? Math.min(opts.restoreWorkspaceRow, Math.max(0, initialRows.length - 1))
            : Math.min(detail.lastActiveRow || 0, Math.max(0, initialRows.length - 1));

        setActiveSheet(detail);
        setRows(initialRows);
        setColumnOrder(resolvedOrder);
        setHiddenColumns(detail.hiddenColumns || []);
        setRowSearch(resolvedFilters.q || '');
        setRowStatusFilter(
          (resolvedFilters.rowStatus as 'all' | 'draft' | 'valid' | 'invalid' | 'linked') || 'all',
        );
        setActiveRowIndex(resolvedRow);
        setSheetVersion(detail.version);
        dirtyRef.current = false;
        setSaveState({ status: 'saved', at: detail.updatedAt });
        setViewMode('editor');

        if (opts?.persistWorkspace !== false && !isReadOnlyRole && (detail.createdById === userId || detail.assignedToId === userId)) {
          manualSheetsApi
            .updateWorkspaceState({ lastManualSheetId: detail.id, lastManualRowIndex: resolvedRow })
            .catch(() => undefined);
        }

        // Scroll restored row into view smoothly after mount
        if (resolvedRow > 0) {
          setTimeout(() => {
            rowDomRefs.current[resolvedRow]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          }, 180);
        }
      } catch (err) {
        onNotify((err as Error).message || 'Could not open manual sheet.', 'error');
        setViewMode('list');
      } finally {
        setLoadingSheet(false);
      }
    },
    [isReadOnlyRole, onNotify, userId],
  );

  const loadSheets = React.useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const data = await manualSheetsApi.list();
      setSheets(data.sheets);
      // Always default to list view; offer explicit Resume button for last active sheet
      const targetSheet =
        data.workspaceState.lastManualSheetId &&
        data.sheets.find(
          (s) => s.id === data.workspaceState.lastManualSheetId && s.status !== 'archived',
        );
      if (targetSheet) {
        setResumeSheetInfo({
          id: targetSheet.id,
          name: targetSheet.name,
          rowIndex: data.workspaceState.lastManualRowIndex || 0,
          filters: data.workspaceState.lastManualFilters || {},
          colOrder: data.workspaceState.lastManualColumnOrder || [],
        });
      } else {
        setResumeSheetInfo(null);
      }
      initialResumedRef.current = true;
    } catch (err) {
      setListError((err as Error).message || 'Failed to load manual sheets.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  React.useEffect(() => {
    loadSheets();
  }, [loadSheets]);

  const refreshSummaryListOnly = React.useCallback(async () => {
    try {
      const data = await manualSheetsApi.list();
      setSheets(data.sheets);
    } catch {
      // ignore silent background refresh failures
    }
  }, []);

  // Load approved templates whenever Create modal opens or selected product changes
  React.useEffect(() => {
    if (!createOpen) return;
    let cancelled = false;
    setLoadingTemplates(true);
    templatesApi
      .listApproved(createProductId || undefined)
      .then((list) => {
        if (cancelled) return;
        setApprovedTemplates(list);
        if (createTemplateId && !list.some((t) => t.id === createTemplateId)) {
          setCreateTemplateId('');
        }
      })
      .catch(() => {
        if (!cancelled) setApprovedTemplates([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTemplates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [createOpen, createProductId, createTemplateId]);

  const performAutosave = React.useCallback(
    async (opts?: { force?: boolean; silent?: boolean }): Promise<boolean> => {
      const sheet = activeSheetRef.current;
      if (!sheet || savingRef.current) return false;
      if (!opts?.force && !dirtyRef.current) return true;
      if (isReadOnlyRole || sheet.status === 'archived') return false;
      if (role !== 'super_admin' && sheet.createdById !== userId && sheet.assignedToId !== userId) return false;

      savingRef.current = true;
      setSaveState({ status: 'saving' });

      try {
        const payloadRows = rowsRef.current.map((r, idx) => ({
          ...(r.id && !r.id.startsWith('temp_') ? { id: r.id } : {}),
          rowIndex: idx,
          values: r.values,
        }));

        const res = await manualSheetsApi.autosave(sheet.id, {
          rows: payloadRows,
          lastActiveRow: activeRowRef.current,
          columnOrder: colOrderRef.current,
          hiddenColumns: hiddenColsRef.current,
          savedFilters: filtersRef.current,
          expectedVersion: versionRef.current,
        });

        // Merge authoritative server ids & validation statuses without dropping edits typed during flight
        if (!dirtyRef.current || opts?.force) {
          const nextRows = res.sheet.rows.length > 0 ? res.sheet.rows : [makeTempRow(0)];
          setRows(nextRows);
        }
        setActiveSheet(res.sheet);
        setSheetVersion(res.sheet.version);
        dirtyRef.current = false;
        setSaveState({ status: 'saved', at: res.savedAt });
        setSheets((prev) =>
          prev.map((s) => (s.id === res.sheet.id ? { ...s, ...res.sheet } : s)),
        );
        return true;
      } catch (err) {
        const e = err as ManualSheetsApiError;
        if (e.status === 409 && e.code === 'VERSION_CONFLICT') {
          setSaveState({
            status: 'conflict',
            message: 'Updated elsewhere — reload to sync latest version.',
          });
          if (!opts?.silent) {
            onNotify(e.message || 'Sheet conflict detected. Reload before saving.', 'error');
          }
        } else {
          setSaveState({ status: 'error', message: e.message || 'Autosave failed.' });
          if (!opts?.silent) {
            onNotify(e.message || 'Could not save sheet changes. Your edits are still safe here.', 'error');
          }
        }
        return false;
      } finally {
        savingRef.current = false;
      }
    },
    [isReadOnlyRole, onNotify, role, userId],
  );

  // Automatic 10-second autosave for dirty changes
  React.useEffect(() => {
    if (viewMode !== 'editor' || !canEditActiveSheet) return;
    const timer = window.setInterval(() => {
      if (dirtyRef.current && !savingRef.current) {
        void performAutosave({ silent: true });
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [viewMode, canEditActiveSheet, performAutosave]);

  // Flush unsaved edits on tab close / visibility hide / unmount
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current && canEditActiveSheet) {
        void performAutosave({ silent: true });
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && dirtyRef.current && canEditActiveSheet) {
        void performAutosave({ silent: true });
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [canEditActiveSheet, performAutosave]);

  const markDirty = React.useCallback(() => {
    dirtyRef.current = true;
    setSaveState((prev) => (prev.status === 'saving' || prev.status === 'conflict' ? prev : { status: 'dirty' }));
  }, []);

  const handleBackToList = async () => {
    if (dirtyRef.current && canEditActiveSheet) {
      await performAutosave({ force: true, silent: true });
    }
    setViewMode('list');
    setActiveSheet(null);
    await refreshSummaryListOnly();
  };

  const handleOpenSheet = async (sheetId: string) => {
    if (dirtyRef.current && activeSheet && canEditActiveSheet) {
      await performAutosave({ force: true, silent: true });
    }
    await loadSheetIntoEditor(sheetId);
  };

  const handleCreateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createProductId) {
      onNotify('Please enter a Sheet Name and select a Product.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await manualSheetsApi.create({
        name: createName.trim(),
        productId: createProductId,
        templateId: createTemplateId || null,
        description: createDescription.trim(),
      });
      setCreateOpen(false);
      setCreateName('');
      setCreateProductId('');
      setCreateTemplateId('');
      setCreateDescription('');
      await refreshSummaryListOnly();
      await loadSheetIntoEditor(created.id);
      onNotify(`Manual sheet "${created.name}" created.`);
    } catch (err) {
      onNotify((err as Error).message || 'Could not create manual sheet.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || renameValue.trim().length < 2) {
      onNotify('Sheet Name must be at least 2 characters.', 'error');
      return;
    }
    setRenaming(true);
    try {
      const updated = await manualSheetsApi.rename(renameTarget.id, renameValue.trim());
      setSheets((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
      if (activeSheet?.id === updated.id) {
        setActiveSheet(updated);
        setSheetVersion(updated.version);
      }
      setRenameTarget(null);
      onNotify('Sheet renamed.');
    } catch (err) {
      onNotify((err as Error).message || 'Could not rename sheet.', 'error');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await manualSheetsApi.archive(archiveTarget.id);
      onNotify(`"${archiveTarget.name}" archived.`);
      if (activeSheet?.id === archiveTarget.id) {
        setViewMode('list');
        setActiveSheet(null);
      }
      setArchiveTarget(null);
      await refreshSummaryListOnly();
    } catch (err) {
      onNotify((err as Error).message || 'Could not archive sheet.', 'error');
    } finally {
      setArchiving(false);
    }
  };

  const handleCellChange = (rowIdx: number, fieldKey: string, value: string) => {
    if (!canEditActiveSheet) return;
    setRows((prev) => {
      const next = [...prev];
      const target = next[rowIdx];
      if (!target) return prev;
      next[rowIdx] = {
        ...target,
        values: { ...target.values, [fieldKey]: value },
      };
      return next;
    });
    setActiveRowIndex(rowIdx);
    markDirty();
  };

  const handleAddRow = () => {
    if (!canEditActiveSheet) return;
    const newIndex = rows.length;
    setRows((prev) => [...prev, makeTempRow(prev.length)]);
    setActiveRowIndex(newIndex);
    markDirty();
    setTimeout(() => {
      rowDomRefs.current[newIndex]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 60);
  };

  const handleDeleteRow = (rowIdx: number) => {
    if (!canEditActiveSheet) return;
    const target = rows[rowIdx];
    if (!target) return;
    if (target.leadId) {
      onNotify('Linked rows are already connected to a central Lead record and cannot be deleted.', 'error');
      return;
    }
    setRows((prev) => {
      const filtered = prev.filter((_, i) => i !== rowIdx);
      const next = filtered.length > 0 ? filtered : [makeTempRow(0)];
      return next.map((r, i) => ({ ...r, rowIndex: i }));
    });
    setActiveRowIndex((prev) => Math.max(0, Math.min(prev, rows.length - 2)));
    markDirty();
  };

  const handleSyncToCentralLeads = async () => {
    if (!activeSheet || !canEditActiveSheet) return;
    setSyncingLeads(true);
    try {
      // Save pending changes first so server syncs the latest values
      if (dirtyRef.current) {
        const ok = await performAutosave({ force: true });
        if (!ok) {
          setSyncingLeads(false);
          return;
        }
      }
      const res = await manualSheetsApi.syncLeads(activeSheet.id);
      const nextRows = res.sheet.rows.length > 0 ? res.sheet.rows : [makeTempRow(0)];
      setActiveSheet(res.sheet);
      setRows(nextRows);
      setSheetVersion(res.sheet.version);
      dirtyRef.current = false;
      setSaveState({ status: 'saved', at: new Date().toISOString() });
      setSheets((prev) => prev.map((s) => (s.id === res.sheet.id ? { ...s, ...res.sheet } : s)));
      await onLeadsChanged();

      if (res.created === 0 && res.linkedExisting === 0 && res.skippedInvalid === 0) {
        onNotify('No unlinked rows ready to sync.');
      } else {
        const parts: string[] = [];
        if (res.created > 0) parts.push(`${res.created} created`);
        if (res.linkedExisting > 0) parts.push(`${res.linkedExisting} linked to existing`);
        if (res.skippedInvalid > 0) parts.push(`${res.skippedInvalid} invalid skipped`);
        onNotify(`Central Lead Register sync: ${parts.join(', ')}.`);
      }
    } catch (err) {
      onNotify((err as Error).message || 'Could not sync rows to central Lead Register.', 'error');
    } finally {
      setSyncingLeads(false);
    }
  };

  const handleExport = async (sheet: ManualSheetSummary, format: 'csv' | 'xlsx') => {
    setExportingFormat(format);
    try {
      if (activeSheet?.id === sheet.id && dirtyRef.current && canEditActiveSheet) {
        await performAutosave({ force: true, silent: true });
      }
      await manualSheetsApi.download(sheet.id, format, sheet.sheetCode);
      onNotify(`Exported ${sheet.sheetCode}.${format}`);
    } catch (err) {
      onNotify((err as Error).message || 'Export failed.', 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  // Drag-and-drop column rearrangement using canonical fieldKey
  const orderedColumns = React.useMemo(
    () => (activeSheet ? orderColumns(activeSheet.columns, columnOrder) : []),
    [activeSheet, columnOrder],
  );

  const visibleColumns = React.useMemo(() => {
    const hiddenSet = new Set(hiddenColumns);
    return orderedColumns.filter((c) => c.required || c.isFixedTemplateField || !hiddenSet.has(c.fieldKey));
  }, [orderedColumns, hiddenColumns]);

  const handleColumnDrop = (targetKey: string) => {
    if (!draggingColKey || draggingColKey === targetKey || !canEditActiveSheet) {
      setDraggingColKey(null);
      setDragOverColKey(null);
      return;
    }
    const keys = orderedColumns.map((c) => c.fieldKey);
    const fromIdx = keys.indexOf(draggingColKey);
    const toIdx = keys.indexOf(targetKey);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...keys];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setColumnOrder(next);
    setDraggingColKey(null);
    setDragOverColKey(null);
    markDirty();
  };

  const toggleOptionalColumn = (col: ManualSheetColumnDef) => {
    if (col.required || col.isFixedTemplateField) return;
    setHiddenColumns((prev) =>
      prev.includes(col.fieldKey)
        ? prev.filter((k) => k !== col.fieldKey)
        : [...prev, col.fieldKey],
    );
    markDirty();
  };

  const openFieldRequestModal = async () => {
    setFieldReqOpen(true);
    try {
      const list = await manualSheetsApi.listFieldRequests();
      setFieldRequests(list);
    } catch {
      setFieldRequests([]);
    }
  };

  const handleSubmitFieldRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reqLabel.trim().length < 2) {
      onNotify('Enter the requested field name.', 'error');
      return;
    }
    setSubmittingReq(true);
    try {
      const created = await manualSheetsApi.createFieldRequest({
        sheetId: activeSheet?.id || null,
        templateId: activeSheet?.templateId || null,
        fieldLabel: reqLabel.trim(),
        suggestedType: reqType,
        reason: reqReason.trim(),
      });
      setFieldRequests((prev) => [created, ...prev]);
      setReqLabel('');
      setReqReason('');
      onNotify('Field request submitted for Marketing Manager review.');
    } catch (err) {
      onNotify((err as Error).message || 'Could not submit field request.', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const availableTemplateOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of sheets) {
      if (s.templateName) set.add(s.templateName);
    }
    return Array.from(set).sort();
  }, [sheets]);

  const filteredListSheets = React.useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return sheets.filter((s) => {
      if (listStatusFilter === 'active' && s.status === 'archived') return false;
      if (listStatusFilter === 'archived' && s.status !== 'archived') return false;
      if (
        listStatusFilter !== 'all' &&
        listStatusFilter !== 'active' &&
        listStatusFilter !== 'archived' &&
        s.status !== listStatusFilter
      ) {
        return false;
      }
      if (listProductFilter !== 'all' && s.productId !== listProductFilter && s.productName !== listProductFilter) {
        return false;
      }
      if (listOriginFilter !== 'all' && s.sheetOrigin !== listOriginFilter) {
        return false;
      }
      if (listTemplateFilter !== 'all' && (s.templateName || '') !== listTemplateFilter) {
        return false;
      }
      if (listDateFrom) {
        const d = (s.updatedAt || s.createdAt || '').slice(0, 10);
        if (d < listDateFrom) return false;
      }
      if (listDateTo) {
        const d = (s.updatedAt || s.createdAt || '').slice(0, 10);
        if (d > listDateTo) return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.sheetCode.toLowerCase().includes(q) ||
        s.productName.toLowerCase().includes(q) ||
        s.templateName.toLowerCase().includes(q) ||
        (s.createdByName || '').toLowerCase().includes(q)
      );
    });
  }, [
    sheets,
    listSearch,
    listStatusFilter,
    listProductFilter,
    listOriginFilter,
    listTemplateFilter,
    listDateFrom,
    listDateTo,
  ]);

  const filteredRowsWithIndex = React.useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (rowStatusFilter !== 'all' && row.rowStatus !== rowStatusFilter) return false;
        if (!q) return true;
        if (row.leadToken && row.leadToken.toLowerCase().includes(q)) return true;
        return Object.values(row.values).some((v) => String(v || '').toLowerCase().includes(q));
      });
  }, [rows, rowSearch, rowStatusFilter]);

  const renderSaveIndicator = () => {
    if (!canEditActiveSheet) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600">
          <Lock className="w-3.5 h-3.5" /> Read-only
        </span>
      );
    }
    switch (saveState.status) {
      case 'saving':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…
          </span>
        );
      case 'dirty':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
            <AlertCircle className="w-3.5 h-3.5" /> Unsaved changes
          </span>
        );
      case 'saved':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Saved {formatTime(saveState.at)}
          </span>
        );
      case 'error':
        return (
          <button
            type="button"
            onClick={() => void performAutosave({ force: true })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <AlertCircle className="w-3.5 h-3.5" /> Save failed — Retry
          </button>
        );
      case 'conflict':
        return (
          <button
            type="button"
            onClick={() => activeSheet && void loadSheetIntoEditor(activeSheet.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Conflict — Reload
          </button>
        );
      default:
        return null;
    }
  };

  if (viewMode === 'editor' && (loadingSheet || activeSheet)) {
    return (
      <div className="space-y-4 animate-fade-in">
        {loadingSheet || !activeSheet ? (
          <Card>
            <CardContent className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--color-brand)]" />
              <span>Opening manual sheet…</span>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Top Sheet Header Bar */}
            <div className="flex flex-wrap items-start justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-start gap-3 min-w-0">
                <Button variant="outline" size="sm" onClick={handleBackToList}>
                  <ArrowLeft className="w-4 h-4 mr-1.5" /> All Sheets
                </Button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-lg font-bold text-slate-900 truncate">
                      {activeSheet.name}
                    </h1>
                    {activeSheet.isDefault && (
                      <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                        Default
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                      {activeSheet.sheetCode}
                    </span>
                    {canEditActiveSheet && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenameTarget(activeSheet);
                          setRenameValue(activeSheet.name);
                        }}
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
                        title="Rename sheet"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                    <span>
                      Product: <strong className="text-slate-700">{activeSheet.productName || 'Unassigned'}</strong>
                    </span>
                    <span>
                      Template: <strong className="text-slate-700">{activeSheet.templateName}</strong> ({activeSheet.templateVersion})
                    </span>
                    <span>
                      Rows: <strong className="text-slate-700">{activeSheet.totalRows}</strong> · Valid:{' '}
                      <strong className="text-emerald-700">{activeSheet.validRows}</strong> · Invalid:{' '}
                      <strong className="text-red-600">{activeSheet.invalidRows}</strong> · Linked:{' '}
                      <strong className="text-blue-700">{activeSheet.linkedLeadsCount}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {renderSaveIndicator()}
                {canEditActiveSheet && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void performAutosave({ force: true })}
                    disabled={saveState.status === 'saving' || !dirtyRef.current}
                  >
                    <Save className="w-3.5 h-3.5 mr-1.5" /> Save Now
                  </Button>
                )}
                {canEditActiveSheet && (
                  <Button
                    size="sm"
                    onClick={handleSyncToCentralLeads}
                    disabled={syncingLeads}
                    className="bg-[var(--color-brand)] hover:bg-blue-700 text-white"
                  >
                    {syncingLeads ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Sync Valid Rows to Leads
                  </Button>
                )}
              </div>
            </div>

            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={rowSearch}
                    onChange={(e) => {
                      setRowSearch(e.target.value);
                      markDirty();
                    }}
                    placeholder="Search within sheet…"
                    className="pl-8 h-8 text-xs bg-white"
                  />
                </div>
                <select
                  value={rowStatusFilter}
                  onChange={(e) => {
                    setRowStatusFilter(
                      e.target.value as 'all' | 'draft' | 'valid' | 'invalid' | 'linked',
                    );
                    markDirty();
                  }}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
                >
                  <option value="all">All Row Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="valid">Valid</option>
                  <option value="invalid">Invalid</option>
                  <option value="linked">Linked to Lead</option>
                </select>
                {canEditActiveSheet && (
                  <Button variant="outline" size="sm" onClick={handleAddRow} className="h-8 text-xs">
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setColumnPanelOpen((v) => !v)}
                  className="h-8 text-xs"
                >
                  <Columns3 className="w-3.5 h-3.5 mr-1" /> Columns ({visibleColumns.length}/{orderedColumns.length})
                </Button>
                {canEditActiveSheet && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={openFieldRequestModal}
                    className="h-8 text-xs"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5 mr-1" /> Request Field
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExport(activeSheet, 'csv')}
                  disabled={exportingFormat !== null}
                  className="h-8 text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1" /> CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExport(activeSheet, 'xlsx')}
                  disabled={exportingFormat !== null}
                  className="h-8 text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1" /> Excel
                </Button>
              </div>
            </div>

            {/* Optional Column Visibility Manager */}
            {columnPanelOpen && (
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Manage Columns</p>
                      <p className="text-xs text-slate-500">
                        Drag headers in the grid below to rearrange columns. Required template fields stay locked.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setColumnPanelOpen(false)}
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {orderedColumns.map((col) => {
                      const locked = col.required || col.isFixedTemplateField;
                      const visible = locked || !hiddenColumns.includes(col.fieldKey);
                      return (
                        <label
                          key={col.fieldKey}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                            locked
                              ? 'border-slate-200 bg-slate-50 text-slate-500'
                              : 'border-slate-200 bg-white text-slate-700 cursor-pointer hover:bg-slate-50',
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={visible}
                            disabled={locked || !canEditActiveSheet}
                            onChange={() => toggleOptionalColumn(col)}
                            className="rounded border-slate-300"
                          />
                          <span className="truncate flex-1">{col.displayName}</span>
                          {locked && <Lock className="w-3 h-3 shrink-0 text-slate-400" />}
                        </label>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Spreadsheet Grid */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto max-h-[62vh]">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      <th className="w-12 px-2 py-2.5 text-center font-semibold text-slate-500 border-r border-slate-200 sticky left-0 bg-slate-50 z-20">
                        #
                      </th>
                      <th className="w-28 px-2.5 py-2.5 text-left font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap">
                        Status
                      </th>
                      <th className="w-28 px-2.5 py-2.5 text-left font-semibold text-slate-600 border-r border-slate-200 whitespace-nowrap">
                        Lead ID
                      </th>
                      {visibleColumns.map((col) => (
                        <th
                          key={col.fieldKey}
                          draggable={canEditActiveSheet}
                          onDragStart={() => setDraggingColKey(col.fieldKey)}
                          onDragOver={(e) => {
                            if (!canEditActiveSheet) return;
                            e.preventDefault();
                            setDragOverColKey(col.fieldKey);
                          }}
                          onDragLeave={() => {
                            if (dragOverColKey === col.fieldKey) setDragOverColKey(null);
                          }}
                          onDrop={() => handleColumnDrop(col.fieldKey)}
                          onDragEnd={() => {
                            setDraggingColKey(null);
                            setDragOverColKey(null);
                          }}
                          className={cn(
                            'min-w-[160px] px-2.5 py-2.5 text-left font-semibold text-slate-700 border-r border-slate-200 whitespace-nowrap select-none transition-colors',
                            canEditActiveSheet && 'cursor-grab active:cursor-grabbing',
                            dragOverColKey === col.fieldKey && 'bg-blue-100 border-l-2 border-l-blue-500',
                            draggingColKey === col.fieldKey && 'opacity-50',
                          )}
                          title={canEditActiveSheet ? 'Drag to reorder column' : col.displayName}
                        >
                          <div className="flex items-center gap-1.5">
                            {canEditActiveSheet && (
                              <GripVertical className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <span className="truncate">{col.displayName}</span>
                            {col.required && <span className="text-red-500">*</span>}
                            {col.isFixedTemplateField && (
                              <span title="Template field">
                                <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                              </span>
                            )}
                          </div>
                        </th>
                      ))}
                      {canEditActiveSheet && (
                        <th className="w-12 px-2 py-2.5 text-center font-semibold text-slate-500">
                          Del
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRowsWithIndex.length === 0 ? (
                      <tr>
                        <td
                          colSpan={visibleColumns.length + (canEditActiveSheet ? 4 : 3)}
                          className="py-10 text-center text-slate-500"
                        >
                          No rows match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRowsWithIndex.map(({ row, idx }) => {
                        const badge = ROW_STATUS_BADGE[row.rowStatus] || ROW_STATUS_BADGE.draft;
                        const isActiveRow = idx === activeRowIndex;
                        return (
                          <tr
                            key={row.id}
                            ref={(el) => {
                              rowDomRefs.current[idx] = el;
                            }}
                            onClick={() => setActiveRowIndex(idx)}
                            className={cn(
                              'group transition-colors',
                              isActiveRow ? 'bg-blue-50/40' : 'hover:bg-slate-50/70',
                            )}
                          >
                            <td className="px-2 py-1.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-200 sticky left-0 bg-inherit">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-1.5 border-r border-slate-200 whitespace-nowrap">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                                  badge.className,
                                )}
                                title={row.validationError || undefined}
                              >
                                {badge.label}
                              </span>
                              {row.validationError && (
                                <p className="text-[10px] text-red-600 mt-0.5 max-w-[140px] truncate" title={row.validationError}>
                                  {row.validationError}
                                </p>
                              )}
                            </td>
                            <td className="px-2 py-1.5 border-r border-slate-200 whitespace-nowrap">
                              {row.leadId ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenLead(row.leadId!);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                                  title="Open central Lead record"
                                >
                                  <Link2 className="w-3 h-3" />
                                  {row.leadToken || 'View'}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                            {visibleColumns.map((col) => {
                              const value = row.values[col.fieldKey] ?? '';
                              const commonClass =
                                'w-full h-8 px-2 bg-transparent border border-transparent rounded focus:bg-white focus:border-blue-400 focus:outline-none text-xs text-slate-800 disabled:text-slate-500';
                              return (
                                <td
                                  key={col.fieldKey}
                                  className="p-0.5 border-r border-slate-200 align-middle"
                                >
                                  {col.dataType === 'select' && col.options?.length ? (
                                    <select
                                      value={value}
                                      disabled={!canEditActiveSheet}
                                      onFocus={() => setActiveRowIndex(idx)}
                                      onChange={(e) => handleCellChange(idx, col.fieldKey, e.target.value)}
                                      className={commonClass}
                                    >
                                      <option value="">Select…</option>
                                      {col.options.map((opt) => (
                                        <option key={opt} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  ) : col.dataType === 'date' ? (
                                    <input
                                      type="date"
                                      value={value}
                                      disabled={!canEditActiveSheet}
                                      onFocus={() => setActiveRowIndex(idx)}
                                      onChange={(e) => handleCellChange(idx, col.fieldKey, e.target.value)}
                                      className={commonClass}
                                    />
                                  ) : (
                                    <input
                                      type={
                                        col.dataType === 'number'
                                          ? 'number'
                                          : col.dataType === 'email'
                                            ? 'email'
                                            : col.dataType === 'tel'
                                              ? 'tel'
                                              : 'text'
                                      }
                                      value={value}
                                      disabled={!canEditActiveSheet}
                                      onFocus={() => setActiveRowIndex(idx)}
                                      onChange={(e) => handleCellChange(idx, col.fieldKey, e.target.value)}
                                      placeholder={col.required ? 'Required' : ''}
                                      className={commonClass}
                                    />
                                  )}
                                </td>
                              );
                            })}
                            {canEditActiveSheet && (
                              <td className="px-1.5 py-1 text-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteRow(idx);
                                  }}
                                  disabled={Boolean(row.leadId)}
                                  title={
                                    row.leadId
                                      ? 'Linked rows cannot be deleted'
                                      : 'Delete draft row'
                                  }
                                  className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  Autosave runs every 10 seconds when changes are pending. Active row:{' '}
                  <strong className="text-slate-700">#{activeRowIndex + 1}</strong> · Version{' '}
                  <strong className="text-slate-700">v{sheetVersion}</strong>
                </span>
                <span>
                  Synced rows link directly into the central Lead Register with automatic duplicate checks.
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // Sheet List View
  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {role === 'executive' ? 'My Manual Sheets' : 'Executive Manual Sheets'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {role === 'executive'
              ? 'Your private manual-entry sheets with automatic save, resume state, and central Lead Register sync.'
              : 'View manual-entry sheets created using approved templates.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {resumeSheetInfo && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void loadSheetIntoEditor(resumeSheetInfo.id, {
                  restoreWorkspaceRow: resumeSheetInfo.rowIndex,
                  restoreWorkspaceFilters: resumeSheetInfo.filters,
                  restoreWorkspaceColOrder: resumeSheetInfo.colOrder,
                  persistWorkspace: false,
                })
              }
              title={`Resume ${resumeSheetInfo.name}`}
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Resume Last Sheet
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void refreshSummaryListOnly()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
          {canCreateSheet && (
            <Button
              size="sm"
              onClick={() => {
                setCreateOpen(true);
                if (!createProductId && products.length > 0) {
                  setCreateProductId(products[0].id);
                }
              }}
              className="bg-[var(--color-brand)] hover:bg-blue-700 text-white"
            >
              <Plus className="w-4 h-4 mr-1.5" /> New Manual Sheet
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Search sheet name, ID, product, creator…"
              className="pl-8 h-8 text-xs bg-white"
            />
          </div>
          <select
            value={listProductFilter}
            onChange={(e) => setListProductFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="all">All Products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={listOriginFilter}
            onChange={(e) => setListOriginFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="all">All Origins</option>
            <option value="created_by_me">Created by Me</option>
            <option value="assigned_by_admin">Assigned by Super Admin</option>
            <option value="team_sheet">Team Sheet</option>
          </select>
          <select
            value={listTemplateFilter}
            onChange={(e) => setListTemplateFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="all">All Templates</option>
            {availableTemplateOptions.map((tpl) => (
              <option key={tpl} value={tpl}>
                {tpl}
              </option>
            ))}
          </select>
          <select
            value={listStatusFilter}
            onChange={(e) => setListStatusFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="active">Active (Not Archived)</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="awaiting_review">Awaiting Review</option>
            <option value="approved">Approved</option>
            <option value="archived">Archived</option>
            <option value="all">All Statuses</option>
          </select>
          <Input
            type="date"
            value={listDateFrom}
            onChange={(e) => setListDateFrom(e.target.value)}
            className="h-8 w-[135px] text-xs bg-white"
            title="Updated From"
          />
          <Input
            type="date"
            value={listDateTo}
            onChange={(e) => setListDateTo(e.target.value)}
            className="h-8 w-[135px] text-xs bg-white"
            title="Updated To"
          />
          {(listSearch ||
            listProductFilter !== 'all' ||
            listOriginFilter !== 'all' ||
            listTemplateFilter !== 'all' ||
            listStatusFilter !== 'active' ||
            listDateFrom ||
            listDateTo) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setListSearch('');
                setListProductFilter('all');
                setListOriginFilter('all');
                setListTemplateFilter('all');
                setListStatusFilter('active');
                setListDateFrom('');
                setListDateTo('');
              }}
            >
              Clear
            </Button>
          )}
          <span className="text-xs text-slate-500 ml-auto tabular-nums">
            {filteredListSheets.length} sheet{filteredListSheets.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {listError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between">
          <span>{listError}</span>
          <button type="button" onClick={() => void loadSheets()} className="underline font-semibold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {loadingList ? (
        <Card>
          <CardContent className="py-12 flex items-center justify-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--color-brand)]" />
            Loading manual sheets…
          </CardContent>
        </Card>
      ) : filteredListSheets.length === 0 ? (
        <Card>
          <CardHeader className="text-center pt-10 pb-2">
            <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <CardTitle className="text-base">No manual sheets found</CardTitle>
            <CardDescription>
              Create a manual sheet to enter leads row-by-row with autosave and sync them to the central Lead Register.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-10 pt-3 flex justify-center">
            {canCreateSheet && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4 mr-1.5" /> Create Manual Sheet
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Sheet Name</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Sheet ID</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Product</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Template Name</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Version</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Created By</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Sheet Origin</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Assigned Date</th>
                  <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">Total Rows</th>
                  <th className="px-3 py-3 font-semibold text-center whitespace-nowrap">Status</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Last Updated</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredListSheets.map((s) => {
                  const st = SHEET_STATUS_BADGE[s.status] || SHEET_STATUS_BADGE.draft;
                  const orig = SHEET_ORIGIN_BADGE[s.sheetOrigin] || SHEET_ORIGIN_BADGE.team_sheet;
                  const canManage =
                    !isReadOnlyRole &&
                    s.status !== 'archived' &&
                    (role === 'super_admin' || s.createdById === userId || s.assignedToId === userId);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenSheet(s.id)}
                            className="font-semibold text-slate-900 hover:text-[var(--color-brand)] text-left cursor-pointer"
                          >
                            {s.name}
                          </button>
                          {s.isDefault && (
                            <span className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                              Default
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {s.sheetCode}
                      </td>
                      <td className="px-3 py-3 text-slate-700 text-xs whitespace-nowrap">
                        {s.productName || '—'}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {s.templateName || 'Standard Lead Entry'}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {s.templateVersion || 'Default'}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {s.createdByName || '—'}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold',
                            orig.className,
                          )}
                        >
                          {orig.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {s.assignedAt ? formatDateTime(s.assignedAt) : '—'}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-900">{s.totalRows}</div>
                        <div className="text-[10px] text-slate-500">
                          <span className="text-emerald-700">{s.validRows}V</span> ·{' '}
                          <span className="text-red-600">{s.invalidRows}I</span> ·{' '}
                          <span className="text-blue-700">{s.linkedLeadsCount}L</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold',
                            st.className,
                          )}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 whitespace-nowrap">
                        <div>{formatDateTime(s.updatedAt)}</div>
                        <div className="text-[10px] text-slate-400">
                          Created {formatDateTime(s.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleOpenSheet(s.id)}
                            className="h-7 px-2.5 text-xs"
                          >
                            Open
                          </Button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(s);
                                setRenameValue(s.name);
                              }}
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
                              title="Rename"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailsTarget(s)}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExport(s, 'xlsx')}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title="Download Excel"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canManage && !s.isDefault && (
                            <button
                              type="button"
                              onClick={() => setArchiveTarget(s)}
                              className="p-1.5 rounded hover:bg-red-50 text-slate-500 hover:text-red-600 cursor-pointer"
                              title="Archive"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create New Manual Sheet Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">Create New Manual Sheet</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSheet} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sheet Name <span className="text-red-500">*</span>
                </label>
                <Input
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g., March NBA Workshop Calls"
                  required
                  minLength={2}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Product <span className="text-red-500">*</span>
                </label>
                <select
                  value={createProductId}
                  onChange={(e) => setCreateProductId(e.target.value)}
                  required
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
                >
                  <option value="">Select a product…</option>
                  {products
                    .filter((p) => p.active !== false)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Approved Template (optional)
                </label>
                <select
                  value={createTemplateId}
                  onChange={(e) => setCreateTemplateId(e.target.value)}
                  disabled={loadingTemplates}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
                >
                  <option value="">Standard Lead Entry (default columns)</option>
                  {approvedTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.activeVersion?.versionLabel || 'Approved'})
                      {t.productName ? ` — ${t.productName}` : ''}
                    </option>
                  ))}
                </select>
                {loadingTemplates && (
                  <p className="text-[11px] text-slate-500 mt-1">Loading approved templates…</p>
                )}
                {createTemplateId && (
                  <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-xs text-blue-900">
                    {(() => {
                      const sel = approvedTemplates.find((t) => t.id === createTemplateId);
                      if (!sel) return null;
                      return (
                        <>
                          <p className="font-semibold">
                            {sel.name} · {sel.activeVersion?.versionLabel}
                          </p>
                          <p className="text-blue-800/80 mt-0.5">
                            {sel.description || 'Approved active template.'} Existing sheet columns stay locked to this version snapshot.
                          </p>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes (optional)
                </label>
                <Input
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Purpose or source campaign for this manual sheet"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={creating}
                  className="bg-[var(--color-brand)] hover:bg-blue-700 text-white"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Create Sheet
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">Rename Sheet</h2>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRenameSubmit} className="p-5 space-y-4">
              <Input
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                minLength={2}
                required
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRenameTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={renaming}>
                  {renaming && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Save Name
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Info className="w-4 h-4 text-[var(--color-brand)]" /> Sheet Details
              </h2>
              <button
                type="button"
                onClick={() => setDetailsTarget(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Name</span><span className="font-medium text-right">{detailsTarget.name}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Code</span><span className="font-mono text-xs">{detailsTarget.sheetCode}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Product</span><span>{detailsTarget.productName || '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Template</span><span>{detailsTarget.templateName} ({detailsTarget.templateVersion})</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Owner</span><span>{detailsTarget.createdByName}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Total / Valid / Invalid</span><span>{detailsTarget.totalRows} / {detailsTarget.validRows} / {detailsTarget.invalidRows}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Linked Leads</span><span>{detailsTarget.linkedLeadsCount}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Version</span><span>v{detailsTarget.version}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Created</span><span>{formatDateTime(detailsTarget.createdAt)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Last Updated</span><span>{formatDateTime(detailsTarget.updatedAt)}</span></div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-between gap-2 bg-slate-50">
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => void handleExport(detailsTarget, 'csv')}>
                  CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => void handleExport(detailsTarget, 'xlsx')}>
                  Excel
                </Button>
              </div>
              <Button size="sm" onClick={() => setDetailsTarget(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {/* Archive Confirmation Modal */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900">Archive Manual Sheet?</h2>
            </div>
            <div className="p-5 text-sm text-slate-600">
              Are you sure you want to archive <strong>{archiveTarget.name}</strong>? It will become read-only. Any leads already linked to the central Lead Register remain safe.
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <Button variant="outline" size="sm" onClick={() => setArchiveTarget(null)}>Cancel</Button>
              <Button
                size="sm"
                onClick={handleConfirmArchive}
                disabled={archiving}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {archiving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Archive Sheet
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Request Permanent Field Modal */}
      {fieldReqOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Request New Permanent Field
              </h2>
              <button
                type="button"
                onClick={() => setFieldReqOpen(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitFieldRequest} className="p-5 space-y-3">
              <p className="text-xs text-slate-500">
                Submit a request for a permanent CRM column. Requests are checked against existing columns to avoid duplicates.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Field Name *</label>
                  <Input
                    value={reqLabel}
                    onChange={(e) => setReqLabel(e.target.value)}
                    placeholder="e.g., Accreditation Cycle Year"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                  <select
                    value={reqType}
                    onChange={(e) =>
                      setReqType(
                        e.target.value as 'text' | 'tel' | 'email' | 'number' | 'date' | 'select' | 'textarea',
                      )
                    }
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800"
                  >
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="date">Date</option>
                    <option value="tel">Phone</option>
                    <option value="email">Email</option>
                    <option value="select">Dropdown</option>
                    <option value="textarea">Long text</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Usage</label>
                <Input
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Why this field should be added to the template"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="submit" size="sm" disabled={submittingReq}>
                  {submittingReq && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Submit Request
                </Button>
              </div>
            </form>
            {fieldRequests.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 max-h-44 overflow-y-auto">
                <p className="text-[11px] font-semibold text-slate-600 uppercase mb-2">
                  Submitted Requests
                </p>
                <div className="space-y-1.5">
                  {fieldRequests.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between text-xs bg-white rounded border border-slate-200 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-slate-800">{r.fieldLabel}</span>
                        <span className="text-slate-400 ml-1.5">({r.suggestedType})</span>
                      </div>
                      <span className="rounded bg-amber-50 border border-amber-200 text-amber-800 px-1.5 py-0.5 text-[10px] font-semibold capitalize">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
