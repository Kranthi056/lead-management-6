import * as React from 'react';
import { flexRender } from '@tanstack/react-table';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from '@tanstack/react-table/legacy';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  GripVertical,
  Loader2,
  Pencil,
  RotateCcw,
  Save,
} from 'lucide-react';
import { STATUS_NAMES } from '@/src/lib/config';
import type { AppSettings, Lead, LeadFilters, UploadedSheetOption } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { exportLeads } from '@/src/lib/excel';
import type { LeadColumnConfig } from '@/src/services/columnsApi';
import {
  autoFU,
  cn,
  computeDupSet,
  fmtD,
  isOpen,
  lastNote,
  matchLead,
  outcome,
  SPECIAL_LABELS,
  today,
} from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Checkbox } from '@/src/components/ui/checkbox';
import { SelectNative } from '@/src/components/ui/input';
import { OutcomeBadge, OwnerChip, StatusBadge } from '@/src/components/ui/crm-badges';
import { FilterBar } from '@/src/components/shared/FilterBar';

interface LeadsPageProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  sheetOptions?: UploadedSheetOption[];
  latestSheet?: UploadedSheetOption | null;
  columnConfigs?: LeadColumnConfig[];
  columnOrder?: string[];
  onColumnOrderChange?: (order: string[]) => Promise<void> | void;
  filters: LeadFilters;
  onFiltersChange: (patch: Partial<LeadFilters>) => void;
  onResetFilters: () => void;
  role: UserRole;
  currentUser: string;
  currentUserId?: string;
  selectedLeadId?: string | null;
  onSelectLead?: (id: string) => void;
  onOpenLead: (id: string) => void;
  onUpdateLead?: (
    id: string,
    patch: Partial<Lead> & { actor?: string; expectedVersion?: number },
  ) => Promise<Lead>;
  onBulkUpdate: (ids: string[], field: 'owner' | 'status', value: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type SaveState = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error' | 'conflict';

interface RowDraft {
  fields: Record<string, string>;
  customFields: Record<string, string>;
  baseVersion?: number;
  status: SaveState;
  error?: string;
  conflictLead?: Lead;
}

const DEFAULT_FALLBACK_KEYS = [
  'token',
  'name',
  'phone',
  'source',
  'campaign',
  'enquiry',
  'owner',
  'status',
  'nextFollowUp',
  'enquiryDate',
  'autoFU',
  'latestNote',
];

const INLINE_EDITABLE_CORE_KEYS = new Set([
  'name',
  'phone',
  'email',
  'workEmail',
  'institute',
  'designation',
  'city',
  'state',
  'source',
  'product',
  'campaign',
  'enquiry',
  'status',
  'value',
]);

function readLeadFieldValue(lead: Lead, key: string, isCore: boolean): string {
  if (!isCore) {
    return String(lead.customFields?.[key] ?? '');
  }
  const raw = (lead as unknown as Record<string, unknown>)[key];
  return raw === null || raw === undefined ? '' : String(raw);
}

function compareCentralLeadIdAsc(
  a: { token?: string | null; id: string },
  b: { token?: string | null; id: string },
): number {
  const ta = String(a.token || '').trim();
  const tb = String(b.token || '').trim();
  if (!ta && tb) return 1;
  if (ta && !tb) return -1;
  if (ta && tb && ta !== tb) {
    const ma = ta.match(/^(.*?)(\d+)$/);
    const mb = tb.match(/^(.*?)(\d+)$/);
    if (ma && mb && ma[1].toLowerCase() === mb[1].toLowerCase()) {
      const na = Number(ma[2]);
      const nb = Number(mb[2]);
      if (na !== nb) return na - nb;
    }
    const cmp = ta.localeCompare(tb, undefined, { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
  }
  return a.id.localeCompare(b.id);
}

export function LeadsPage({
  leads,
  settings,
  owners,
  sheetOptions = [],
  latestSheet = null,
  columnConfigs = [],
  columnOrder = [],
  onColumnOrderChange,
  filters,
  onFiltersChange,
  onResetFilters,
  role,
  currentUser,
  currentUserId,
  selectedLeadId,
  onSelectLead,
  onOpenLead,
  onUpdateLead,
  onBulkUpdate,
  onNotify,
}: LeadsPageProps) {
  const perms = ROLES[role].permissions;
  const canBulk = perms.canBulkEdit;
  const canInlineEdit =
    Boolean(onUpdateLead) &&
    (role === 'super_admin' || role === 'marketing_manager' || role === 'executive');

  const t = today();
  const visibleLeads = React.useMemo(() => {
    if (!perms.scopeToOwnLeads) return leads;
    const normUser = (currentUser || '').trim().toLowerCase();
    return leads.filter((l) => {
      if (Array.isArray(l.assignedToIds) && l.assignedToIds.length > 0) {
        return Boolean(currentUserId) && l.assignedToIds.includes(currentUserId!);
      }
      const normOwner = (l.owner || '').trim().toLowerCase();
      return Boolean(normOwner && normUser && normOwner === normUser);
    });
  }, [leads, perms.scopeToOwnLeads, currentUser, currentUserId]);
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkOwner, setBulkOwner] = React.useState('');
  const [bulkStatus, setBulkStatus] = React.useState('');
  const [bulkBusy, setBulkBusy] = React.useState(false);

  // Column ordering & DnD state
  const [localOrder, setLocalOrder] = React.useState<string[]>(columnOrder);
  const [dragKey, setDragKey] = React.useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = React.useState<string | null>(null);
  const [columnsPopoverOpen, setColumnsPopoverOpen] = React.useState(false);

  React.useEffect(() => {
    setLocalOrder(columnOrder);
  }, [columnOrder]);

  // Inline editing + 10s autosave state
  const [editMode, setEditMode] = React.useState(false);
  const [drafts, setDrafts] = React.useState<Record<string, RowDraft>>({});
  const [globalSaveState, setGlobalSaveState] = React.useState<SaveState>('idle');
  const [lastSavedAt, setLastSavedAt] = React.useState<string | null>(null);

  const draftsRef = React.useRef<Record<string, RowDraft>>({});
  draftsRef.current = drafts;
  const leadsRef = React.useRef<Lead[]>(leads);
  leadsRef.current = leads;
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingInFlightRef = React.useRef(false);

  const activeColumns = React.useMemo<LeadColumnConfig[]>(() => {
    const EXECUTIVE_REQUIRED_COLUMNS: Array<{
      fieldKey: string;
      displayName: string;
      dataType: string;
      defaultOrder: number;
    }> = [
      { fieldKey: 'token', displayName: 'Central Lead ID', dataType: 'text', defaultOrder: 10 },
      { fieldKey: 'name', displayName: 'Name / Institute', dataType: 'text', defaultOrder: 20 },
      { fieldKey: 'phone', displayName: 'Phone / Email', dataType: 'tel', defaultOrder: 30 },
      { fieldKey: 'product', displayName: 'Product', dataType: 'select', defaultOrder: 40 },
      { fieldKey: 'sourceSheetName', displayName: 'Source Sheet', dataType: 'text', defaultOrder: 50 },
      { fieldKey: 'campaign', displayName: 'Campaign', dataType: 'text', defaultOrder: 60 },
      { fieldKey: 'source', displayName: 'Source', dataType: 'select', defaultOrder: 70 },
      { fieldKey: 'enquiry', displayName: 'Enquiry', dataType: 'textarea', defaultOrder: 80 },
      { fieldKey: 'status', displayName: 'Lead Status', dataType: 'select', defaultOrder: 90 },
      { fieldKey: 'allocationDate', displayName: 'Allocation Date', dataType: 'date', defaultOrder: 100 },
      { fieldKey: 'nextFollowUp', displayName: 'Next Follow-up', dataType: 'date', defaultOrder: 110 },
      { fieldKey: 'updatedAt', displayName: 'Last Updated', dataType: 'date', defaultOrder: 120 },
    ];

    if (role === 'executive') {
      const byKey = new Map(columnConfigs.map((c) => [c.fieldKey, c]));
      return EXECUTIVE_REQUIRED_COLUMNS.map((reqCol) => {
        const existing = byKey.get(reqCol.fieldKey);
        if (existing) {
          return {
            ...existing,
            displayName: reqCol.displayName,
            defaultOrder: reqCol.defaultOrder,
            isActive: true,
            showInAllLeads: true,
            isArchived: false,
          };
        }
        return {
          id: `exec_${reqCol.fieldKey}`,
          fieldKey: reqCol.fieldKey,
          displayName: reqCol.displayName,
          dataType: reqCol.dataType,
          isCore: true,
          isActive: true,
          showInAllLeads: true,
          isArchived: false,
          sourceStatus: 'core',
          detectedFromSheetId: null,
          detectedFromSheetName: '',
          detectedHeader: '',
          defaultOrder: reqCol.defaultOrder,
          options: [],
          createdAt: '',
          updatedAt: '',
        };
      });
    }

    if (columnConfigs.length > 0) {
      return columnConfigs
        .filter(
          (c) =>
            c.isActive &&
            !c.isArchived &&
            c.showInAllLeads &&
            c.sourceStatus !== 'detected_pending',
        )
        .sort((a, b) => a.defaultOrder - b.defaultOrder || a.displayName.localeCompare(b.displayName));
    }
    return DEFAULT_FALLBACK_KEYS.map((k, idx) => ({
      id: `fallback_${k}`,
      fieldKey: k,
      displayName:
        k === 'token'
          ? 'Token / Outcome'
          : k === 'name'
            ? 'Name / Institute'
            : k === 'phone'
              ? 'Contact'
              : k === 'source'
                ? 'Source / Product'
                : k === 'nextFollowUp'
                  ? 'Next follow-up'
                  : k === 'enquiryDate'
                    ? 'Enquiry date'
                    : k === 'autoFU'
                      ? 'Auto follow-up'
                      : k === 'latestNote'
                        ? 'Latest note'
                        : k.charAt(0).toUpperCase() + k.slice(1),
      dataType: k === 'enquiryDate' || k === 'nextFollowUp' ? 'date' : 'text',
      isCore: true,
      isActive: true,
      showInAllLeads: true,
      isArchived: false,
      sourceStatus: 'core',
      detectedFromSheetId: null,
      detectedFromSheetName: '',
      detectedHeader: '',
      defaultOrder: (idx + 1) * 10,
      options: [],
      createdAt: '',
      updatedAt: '',
    }));
  }, [columnConfigs, role]);

  const orderedColumnConfigs = React.useMemo(() => {
    if (localOrder.length === 0) return activeColumns;
    const rank = new Map<string, number>();
    localOrder.forEach((k, i) => rank.set(k, i));
    return [...activeColumns].sort((a, b) => {
      const ra = rank.has(a.fieldKey) ? rank.get(a.fieldKey)! : 9999 + a.defaultOrder;
      const rb = rank.has(b.fieldKey) ? rank.get(b.fieldKey)! : 9999 + b.defaultOrder;
      return ra - rb;
    });
  }, [activeColumns, localOrder]);

  const persistOrder = React.useCallback(
    async (nextOrder: string[]) => {
      setLocalOrder(nextOrder);
      if (onColumnOrderChange) {
        try {
          await onColumnOrderChange(nextOrder);
        } catch (e) {
          onNotify((e as Error).message || 'Could not save column order.', 'error');
        }
      }
    },
    [onColumnOrderChange, onNotify],
  );

  const reorderColumns = React.useCallback(
    (sourceKey: string, targetKey: string) => {
      if (sourceKey === targetKey) return;
      const keys = orderedColumnConfigs.map((c) => c.fieldKey);
      const fromIdx = keys.indexOf(sourceKey);
      const toIdx = keys.indexOf(targetKey);
      if (fromIdx === -1 || toIdx === -1) return;
      const next = [...keys];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      void persistOrder(next);
    },
    [orderedColumnConfigs, persistOrder],
  );

  const shiftColumn = (key: string, delta: -1 | 1) => {
    const keys = orderedColumnConfigs.map((c) => c.fieldKey);
    const idx = keys.indexOf(key);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= keys.length) return;
    const next = [...keys];
    const [moved] = next.splice(idx, 1);
    next.splice(nextIdx, 0, moved);
    void persistOrder(next);
  };

  const restoreDefaultOrder = () => {
    void persistOrder([]);
    onNotify('Column order restored to default.');
  };

  // Dirty-only PATCH flush engine
  const flushDirtyDrafts = React.useCallback(async () => {
    if (!onUpdateLead || savingInFlightRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const currentDrafts = draftsRef.current;
    const pendingIds = Object.keys(currentDrafts).filter(
      (id) => currentDrafts[id].status === 'unsaved' || currentDrafts[id].status === 'error',
    );
    if (pendingIds.length === 0) return;

    savingInFlightRef.current = true;
    setGlobalSaveState('saving');

    let hadError = false;
    let hadConflict = false;
    let savedAny = false;

    for (const id of pendingIds) {
      const draft = draftsRef.current[id];
      const original = leadsRef.current.find((l) => l.id === id);
      if (!draft || !original) continue;

      const patch: Partial<Lead> & { actor?: string; expectedVersion?: number } = {};
      let dirtyCount = 0;

      for (const [k, v] of Object.entries(draft.fields)) {
        const origVal = readLeadFieldValue(original, k, true);
        if (v !== origVal) {
          (patch as Record<string, unknown>)[k] = v;
          dirtyCount += 1;
        }
      }

      const customPatch: Record<string, string> = {};
      for (const [k, v] of Object.entries(draft.customFields)) {
        const origVal = readLeadFieldValue(original, k, false);
        if (v !== origVal) {
          customPatch[k] = v;
          dirtyCount += 1;
        }
      }
      if (Object.keys(customPatch).length > 0) {
        patch.customFields = customPatch;
      }

      if (dirtyCount === 0) {
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        continue;
      }

      patch.actor = currentUser;
      if (typeof draft.baseVersion === 'number') {
        patch.expectedVersion = draft.baseVersion;
      }

      setDrafts((prev) => ({
        ...prev,
        [id]: { ...prev[id], status: 'saving', error: undefined },
      }));

      try {
        await onUpdateLead(id, patch);
        savedAny = true;
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      } catch (e) {
        const err = e as Error & { status?: number; code?: string; currentLead?: Lead };
        if (err.status === 409 || err.code === 'VERSION_CONFLICT') {
          hadConflict = true;
          setDrafts((prev) => ({
            ...prev,
            [id]: {
              ...prev[id],
              status: 'conflict',
              error: 'Updated by another user.',
              conflictLead: err.currentLead,
            },
          }));
        } else {
          hadError = true;
          setDrafts((prev) => ({
            ...prev,
            [id]: {
              ...prev[id],
              status: 'error',
              error: err.message || 'Save failed',
            },
          }));
        }
      }
    }

    savingInFlightRef.current = false;
    if (hadConflict) {
      setGlobalSaveState('conflict');
    } else if (hadError) {
      setGlobalSaveState('error');
    } else if (savedAny) {
      setGlobalSaveState('saved');
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } else {
      setGlobalSaveState('idle');
    }
  }, [onUpdateLead, currentUser]);

  const scheduleAutosave = React.useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flushDirtyDrafts();
    }, 10000);
  }, [flushDirtyDrafts]);

  const updateDraftCell = React.useCallback(
    (lead: Lead, fieldKey: string, isCore: boolean, value: string) => {
      setDrafts((prev) => {
        const existing = prev[lead.id] || {
          fields: {},
          customFields: {},
          baseVersion: lead.version,
          status: 'unsaved' as SaveState,
        };
        const nextDraft: RowDraft = {
          ...existing,
          baseVersion: existing.baseVersion ?? lead.version,
          status: existing.status === 'conflict' ? 'conflict' : 'unsaved',
          fields: isCore ? { ...existing.fields, [fieldKey]: value } : existing.fields,
          customFields: !isCore
            ? { ...existing.customFields, [fieldKey]: value }
            : existing.customFields,
        };
        return { ...prev, [lead.id]: nextDraft };
      });
      setGlobalSaveState((cur) => (cur === 'conflict' ? 'conflict' : 'unsaved'));
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  // Flush pending edits on visibilitychange, beforeunload, and unmount
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasPending = Object.values(draftsRef.current).some(
        (d) => d.status === 'unsaved' || d.status === 'saving',
      );
      if (hasPending) {
        void flushDirtyDrafts();
        e.preventDefault();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushDirtyDrafts();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
      if (timerRef.current) clearTimeout(timerRef.current);
      void flushDirtyDrafts();
    };
  }, [flushDirtyDrafts]);

  const filtered = React.useMemo(
    () => visibleLeads.filter((l) => matchLead(l, filters, dupSet)).sort(compareCentralLeadIdAsc),
    [visibleLeads, filters, dupSet],
  );

  React.useEffect(() => {
    setSelectedIds((prev) => {
      const valid = new Set(leads.map((l) => l.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [leads]);

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((l) => selectedIds.has(l.id));

  const toggleAllFiltered = () => {
    if (allFilteredSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(filtered.map((l) => l.id)));
  };

  const conflictEntries = React.useMemo(
    () => Object.entries(drafts).filter(([, d]) => d.status === 'conflict'),
    [drafts],
  );

  const unsavedCount = React.useMemo(
    () => Object.values(drafts).filter((d) => d.status === 'unsaved' || d.status === 'error').length,
    [drafts],
  );

  const renderInlineEditor = React.useCallback(
    (lead: Lead, col: LeadColumnConfig) => {
      const draft = drafts[lead.id];
      const val = col.isCore
        ? draft?.fields[col.fieldKey] ?? readLeadFieldValue(lead, col.fieldKey, true)
        : draft?.customFields[col.fieldKey] ?? readLeadFieldValue(lead, col.fieldKey, false);

      const inputClass =
        'w-full min-w-[110px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-[var(--color-brand)] focus:outline-none focus:ring-1 focus:ring-[var(--color-brand)]';

      if (col.isCore && col.fieldKey === 'status') {
        return (
          <select
            value={val}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateDraftCell(lead, 'status', true, e.target.value)}
            className={inputClass}
          >
            {STATUS_NAMES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        );
      }

      if (col.isCore && col.fieldKey === 'source') {
        const opts = Array.from(new Set([...settings.sources, val].filter(Boolean)));
        return (
          <select
            value={val}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateDraftCell(lead, 'source', true, e.target.value)}
            className={inputClass}
          >
            <option value="">—</option>
            {opts.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        );
      }

      if (!col.isCore && col.dataType === 'select' && col.options.length > 0) {
        return (
          <select
            value={val}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateDraftCell(lead, col.fieldKey, false, e.target.value)}
            className={inputClass}
          >
            <option value="">—</option>
            {col.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
            {val && !col.options.includes(val) && <option value={val}>{val}</option>}
          </select>
        );
      }

      return (
        <input
          type={
            col.dataType === 'date'
              ? 'date'
              : col.dataType === 'email'
                ? 'email'
                : col.dataType === 'tel'
                  ? 'tel'
                  : col.dataType === 'number'
                    ? 'number'
                    : 'text'
          }
          value={val}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => updateDraftCell(lead, col.fieldKey, col.isCore, e.target.value)}
          className={cn(inputClass, col.fieldKey === 'enquiry' && 'min-w-[170px]')}
        />
      );
    },
    [drafts, settings.sources, updateDraftCell],
  );

  const columns = React.useMemo<LegacyColumnDef<Lead, unknown>[]>(() => {
    const cols: LegacyColumnDef<Lead, unknown>[] = [];
    if (canBulk) {
      cols.push({
        id: 'select',
        enableSorting: false,
        header: () => (
          <div onClick={(e) => e.stopPropagation()} className="flex items-center">
            <Checkbox
              checked={allFilteredSelected}
              onCheckedChange={toggleAllFiltered}
              aria-label="Select all filtered leads"
            />
          </div>
        ),
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()} className="flex items-center">
            <Checkbox
              checked={selectedIds.has(row.original.id)}
              onCheckedChange={() => toggleOne(row.original.id)}
              aria-label={`Select ${row.original.name}`}
            />
          </div>
        ),
      });
    }

    for (const col of orderedColumnConfigs) {
      const k = col.fieldKey;
      const isEditable =
        editMode && canInlineEdit && (col.isCore ? INLINE_EDITABLE_CORE_KEYS.has(k) : true);

      if (k === 'token') {
        cols.push({
          id: 'token',
          accessorKey: 'token',
          header: col.displayName,
          sortFn: (rowA: { original: Lead }, rowB: { original: Lead }) =>
            compareCentralLeadIdAsc(rowA.original, rowB.original),
          cell: ({ row }) => {
            const l = row.original;
            return (
              <div className="space-y-1">
                <div className="font-mono text-xs font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                  {l.token || '—'}
                </div>
                <OutcomeBadge outcome={outcome(l)} />
              </div>
            );
          },
        });
      } else if (k === 'name') {
        cols.push({
          id: 'name',
          accessorKey: 'name',
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            if (isEditable) {
              return (
                <div className="space-y-1 min-w-[180px]" onClick={(e) => e.stopPropagation()}>
                  {renderInlineEditor(l, col)}
                  <input
                    type="text"
                    value={drafts[l.id]?.fields.institute ?? (l.institute || '')}
                    placeholder="Institution"
                    onChange={(e) => updateDraftCell(l, 'institute', true, e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 focus:border-[var(--color-brand)] focus:bg-white focus:outline-none"
                  />
                </div>
              );
            }
            const isDup = dupSet.has(l.id);
            return (
              <div className="min-w-[180px] max-w-[260px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={cn(
                      'font-semibold text-sm',
                      isDup ? 'text-red-700' : 'text-slate-900',
                    )}
                  >
                    {l.name || '(no name)'}
                  </span>
                  {isDup && (
                    <span className="rounded bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 leading-none">
                      Duplicate
                    </span>
                  )}
                  {l.status === 'Won' && role === 'executive' && (
                    <span className="rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-semibold px-1.5 py-0.5 leading-none">
                      Won · Locked
                    </span>
                  )}
                </div>
                {(l.designation || l.institute) && (
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {[l.designation, l.institute].filter(Boolean).join(', ')}
                  </div>
                )}
              </div>
            );
          },
        });
      } else if (k === 'phone') {
        cols.push({
          id: 'phone',
          accessorKey: 'phone',
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            if (isEditable) {
              return (
                <div className="space-y-1 min-w-[150px]" onClick={(e) => e.stopPropagation()}>
                  {renderInlineEditor(l, col)}
                  <input
                    type="email"
                    value={drafts[l.id]?.fields.email ?? (l.email || '')}
                    placeholder="Email"
                    onChange={(e) => updateDraftCell(l, 'email', true, e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 focus:border-[var(--color-brand)] focus:bg-white focus:outline-none"
                  />
                </div>
              );
            }
            return (
              <div className="whitespace-nowrap">
                <div className="text-xs font-medium text-slate-800 tabular-nums">{l.phone}</div>
                <div className="text-xs text-slate-500">{l.email || l.workEmail}</div>
              </div>
            );
          },
        });
      } else if (k === 'source') {
        cols.push({
          id: 'source',
          accessorKey: 'source',
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            if (isEditable) return renderInlineEditor(l, col);
            if (role === 'executive') {
              return <div className="text-xs text-slate-700 whitespace-nowrap">{l.source || '—'}</div>;
            }
            return (
              <div className="min-w-[130px]">
                <div className="text-xs font-medium text-slate-800">{l.source || '—'}</div>
                <div className="text-xs text-slate-500">{l.product}</div>
              </div>
            );
          },
        });
      } else if (k === 'sourceSheetName') {
        cols.push({
          id: 'sourceSheetName',
          accessorFn: (l) => l.sourceSheetName || l.sheetReferences?.[0]?.sheetName || '',
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            const sheetName = l.sourceSheetName || l.sheetReferences?.[0]?.sheetName || '';
            const sheetCode = l.sourceSheetCode || l.sheetReferences?.[0]?.sheetCode || '';
            if (!sheetName) return <span className="text-xs text-slate-300">—</span>;
            return (
              <div className="min-w-[140px] max-w-[200px]">
                <div className="text-xs font-medium text-slate-800 truncate" title={sheetName}>
                  {sheetName}
                </div>
                {sheetCode && (
                  <div className="font-mono text-[10px] text-slate-400">{sheetCode}</div>
                )}
              </div>
            );
          },
        });
      } else if (k === 'allocationDate') {
        cols.push({
          id: 'allocationDate',
          accessorFn: (l) => l.allocationDate || '',
          header: col.displayName,
          cell: ({ row }) => {
            const dt = row.original.allocationDate;
            if (!dt) return <span className="text-xs text-slate-300">—</span>;
            return (
              <span className="text-xs text-slate-700 whitespace-nowrap tabular-nums">
                {fmtD(dt)}
              </span>
            );
          },
        });
      } else if (k === 'updatedAt') {
        cols.push({
          id: 'updatedAt',
          accessorFn: (l) => l.updatedAt || '',
          header: col.displayName,
          cell: ({ row }) => {
            const dt = row.original.updatedAt;
            if (!dt) return <span className="text-xs text-slate-300">—</span>;
            return (
              <span className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
                {fmtD(dt)}
              </span>
            );
          },
        });
      } else if (k === 'owner') {
        cols.push({
          id: 'owner',
          accessorKey: 'owner',
          header: col.displayName,
          cell: ({ row }) => <OwnerChip owner={row.original.owner} />,
        });
      } else if (k === 'status') {
        cols.push({
          id: 'status',
          accessorKey: 'status',
          header: col.displayName,
          cell: ({ row }) =>
            isEditable ? renderInlineEditor(row.original, col) : <StatusBadge status={row.original.status} />,
        });
      } else if (k === 'nextFollowUp') {
        cols.push({
          id: 'nextFollowUp',
          accessorKey: 'nextFollowUp',
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            const fu = l.nextFollowUp;
            if (!fu) return <span className="text-xs text-slate-300">—</span>;
            const isOver = isOpen(l) && fu < t;
            const isDueToday = isOpen(l) && fu === t;
            return (
              <span
                className={cn(
                  'text-xs whitespace-nowrap tabular-nums',
                  isOver
                    ? 'text-red-600 font-semibold'
                    : isDueToday
                      ? 'text-amber-700 font-semibold'
                      : 'text-slate-700',
                )}
              >
                {fmtD(fu)}
              </span>
            );
          },
        });
      } else if (k === 'enquiryDate') {
        cols.push({
          id: 'enquiryDate',
          accessorKey: 'enquiryDate',
          header: col.displayName,
          cell: ({ row }) => (
            <span className="text-xs text-slate-700 whitespace-nowrap tabular-nums">
              {fmtD(row.original.enquiryDate)}
            </span>
          ),
        });
      } else if (k === 'autoFU') {
        cols.push({
          id: 'autoFU',
          accessorFn: (l) => autoFU(l, settings.followUpGapDays),
          header: col.displayName,
          cell: ({ row }) => {
            const a = autoFU(row.original, settings.followUpGapDays);
            if (!a) return null;
            const dueNow = a <= t;
            return (
              <div className="whitespace-nowrap tabular-nums">
                <div className={cn('text-xs', dueNow ? 'text-red-600 font-semibold' : 'text-slate-700')}>
                  {fmtD(a)}
                </div>
                {a < t && <div className="text-[10px] font-semibold text-red-600">overdue</div>}
                {a === t && <div className="text-[10px] font-semibold text-amber-700">due today</div>}
              </div>
            );
          },
        });
      } else if (k === 'latestNote') {
        cols.push({
          id: 'latestNote',
          enableSorting: false,
          header: col.displayName,
          cell: ({ row }) => {
            const n = lastNote(row.original);
            if (!n) return null;
            return (
              <div className="text-xs text-slate-500 max-w-[230px] line-clamp-2">
                <span className="text-slate-700 font-medium">{fmtD(n.at)}:</span>{' '}
                {n.text.slice(0, 110)}
              </div>
            );
          },
        });
      } else {
        // Generic core field (campaign, enquiry, email, institute, value, etc.) or custom field
        cols.push({
          id: k,
          accessorFn: (l) => readLeadFieldValue(l, k, col.isCore),
          header: col.displayName,
          cell: ({ row }) => {
            const l = row.original;
            if (isEditable) return renderInlineEditor(l, col);
            const val = readLeadFieldValue(l, k, col.isCore);
            if (!val) return <span className="text-xs text-slate-300">—</span>;
            return (
              <div
                className={cn(
                  'text-xs text-slate-700',
                  k === 'enquiry' ? 'max-w-[220px] line-clamp-2' : 'whitespace-nowrap max-w-[180px] truncate',
                )}
                title={val}
              >
                {val}
              </div>
            );
          },
        });
      }
    }

    return cols;
  }, [
    canBulk,
    allFilteredSelected,
    selectedIds,
    orderedColumnConfigs,
    editMode,
    canInlineEdit,
    dupSet,
    settings.followUpGapDays,
    t,
    drafts,
    renderInlineEditor,
    updateDraftCell,
    role,
  ]);

  const table = useLegacyTable({
    data: filtered,
    columns,
    initialState: {
      sorting: [{ id: 'token', desc: false }],
      pagination: { pageSize: 25, pageIndex: 0 },
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const specialLabel = filters.special
    ? SPECIAL_LABELS[filters.special] || filters.special
    : '';

  const runBulk = async (field: 'owner' | 'status', value: string) => {
    if (!value) {
      onNotify('Choose a value first.', 'error');
      return;
    }
    setBulkBusy(true);
    try {
      await onBulkUpdate([...selectedIds], field, value);
      setSelectedIds(new Set());
      setBulkOwner('');
      setBulkStatus('');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      const msg = await exportLeads(filtered, 'xlsx', settings.followUpGapDays);
      onNotify(msg);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    }
  };

  const handleToggleEditMode = async () => {
    if (editMode && unsavedCount > 0) {
      await flushDirtyDrafts();
    }
    setEditMode((v) => !v);
  };

  const handleResolveConflictLoadLatest = (leadId: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[leadId];
      return next;
    });
    const remaining = Object.values(draftsRef.current).some(
      (d, idx) => Object.keys(draftsRef.current)[idx] !== leadId && d.status === 'conflict',
    );
    if (!remaining) setGlobalSaveState('idle');
    onNotify('Loaded latest server record.');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        onReset={onResetFilters}
        leads={leads}
        sources={settings.sources}
        products={settings.products}
        campaigns={settings.campaigns}
        owners={owners}
        sheetOptions={sheetOptions}
        showSearch
        showStatus
        showSheetFilter={sheetOptions.length > 0 || role !== 'executive'}
        showEnquiryFilter
        hideOwnerFilter={perms.scopeToOwnLeads}
      />

      {sheetOptions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            {filters.sheetId && filters.sheetId !== '__none' ? (
              (() => {
                const activeSh = sheetOptions.find((s) => s.id === filters.sheetId);
                if (!activeSh) return <span>Filtering by selected sheet.</span>;
                const isLatest = latestSheet?.id === activeSh.id;
                return (
                  <span>
                    Showing sheet <b className="text-slate-900">{activeSh.name}</b>{' '}
                    <span className="font-mono text-[11px] text-slate-500">({activeSh.sheetCode})</span>
                    {activeSh.productName ? ` · ${activeSh.productName}` : ''}
                    {isLatest ? ' · Latest upload' : ''}
                  </span>
                );
              })()
            ) : filters.sheetId === '__none' ? (
              <span>Showing manual / unlinked leads without an uploaded sheet.</span>
            ) : (
              <span>
                Showing <b>all sheets</b>
                {filters.product ? ` for ${filters.product}` : ''}.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {latestSheet && filters.sheetId !== latestSheet.id && (
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({
                    product: latestSheet.productName || '',
                    sheetId: latestSheet.id,
                    special: '',
                  })
                }
                className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
              >
                Jump to latest ({latestSheet.name})
              </button>
            )}
            {filters.sheetId && (
              <button
                type="button"
                onClick={() => onFiltersChange({ sheetId: '', special: '' })}
                className="text-slate-600 font-semibold hover:underline cursor-pointer"
              >
                Show all sheets{filters.product ? ` (${filters.product})` : ''}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optimistic Concurrency Conflict Banner */}
      {conflictEntries.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {conflictEntries.length} lead{conflictEntries.length === 1 ? '' : 's'} changed by
              another user while you were editing. Your draft was not saved to prevent overwriting.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {conflictEntries.map(([id, d]) => {
              const name = d.conflictLead?.name || leads.find((l) => l.id === id)?.name || id;
              return (
                <div
                  key={id}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-2.5 py-1"
                >
                  <span className="font-semibold text-slate-800">{name}</span>
                  <button
                    type="button"
                    onClick={() => handleResolveConflictLoadLatest(id)}
                    className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
                  >
                    Load Latest
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveConflictLoadLatest(id)}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bulk action bar */}
      {canBulk && selectedIds.size > 0 && (
        <div className="rounded-xl bg-[var(--color-navy)] text-white px-4 py-2.5 flex flex-wrap items-center gap-2.5 shadow-card">
          <span className="text-sm font-semibold tabular-nums mr-1">
            {selectedIds.size} selected
          </span>
          <SelectNative
            value={bulkOwner}
            onChange={(e) => setBulkOwner(e.target.value)}
            className="h-8 w-auto min-w-[140px] bg-white text-slate-900 border-0 text-xs"
          >
            <option value="">Assign owner…</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </SelectNative>
          <Button
            size="sm"
            variant="secondary"
            disabled={bulkBusy || !bulkOwner}
            onClick={() => runBulk('owner', bulkOwner)}
          >
            Assign
          </Button>
          <SelectNative
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value)}
            className="h-8 w-auto min-w-[140px] bg-white text-slate-900 border-0 text-xs"
          >
            <option value="">Set status…</option>
            {STATUS_NAMES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNative>
          <Button
            size="sm"
            variant="secondary"
            disabled={bulkBusy || !bulkStatus}
            onClick={() => runBulk('status', bulkStatus)}
          >
            Apply
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelectedIds(new Set())}
            className="text-slate-200 hover:text-white hover:bg-slate-800 ml-auto"
          >
            Clear
          </Button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-sm text-slate-600 tabular-nums flex flex-wrap items-center gap-2">
          <span>
            <b className="text-slate-900">{filtered.length}</b> of{' '}
            <b className="text-slate-900">{visibleLeads.length}</b>{' '}
            {role === 'executive' ? 'unique assigned leads' : 'unique central leads'}
          </span>
          {filters.sheetId && (
            <button
              type="button"
              onClick={() => onFiltersChange({ sheetId: '', product: '' })}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
            >
              <span>
                Sheet:{' '}
                {sheetOptions.find((s) => s.id === filters.sheetId)?.name ||
                  (filters.sheetId === '__none' ? 'Unlinked leads' : filters.sheetId)}
              </span>
              <span className="font-semibold underline ml-1">Show all sheets</span>
            </button>
          )}
          {specialLabel && (
            <span className="inline-flex items-center rounded-md bg-blue-50 text-[var(--color-brand)] border border-blue-200/80 px-2 py-0.5 text-xs font-medium">
              Showing {specialLabel}
            </span>
          )}
          {editMode && globalSaveState !== 'idle' && (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium',
                globalSaveState === 'saving' && 'bg-blue-50 border-blue-200 text-blue-700',
                globalSaveState === 'saved' && 'bg-emerald-50 border-emerald-200 text-emerald-700',
                globalSaveState === 'unsaved' && 'bg-amber-50 border-amber-200 text-amber-800',
                globalSaveState === 'error' && 'bg-red-50 border-red-200 text-red-700',
                globalSaveState === 'conflict' && 'bg-amber-100 border-amber-300 text-amber-900',
              )}
            >
              {globalSaveState === 'saving' && <Loader2 className="w-3 h-3 animate-spin" />}
              {globalSaveState === 'saved' && <CheckCircle2 className="w-3 h-3" />}
              {(globalSaveState === 'error' || globalSaveState === 'conflict') && (
                <AlertTriangle className="w-3 h-3" />
              )}
              {globalSaveState === 'saving' && 'Saving…'}
              {globalSaveState === 'saved' && `Saved${lastSavedAt ? ` (${lastSavedAt})` : ''}`}
              {globalSaveState === 'unsaved' &&
                `Unsaved changes (${unsavedCount}) · autosaves in 10s`}
              {globalSaveState === 'error' && (
                <button
                  type="button"
                  onClick={() => void flushDirtyDrafts()}
                  className="underline cursor-pointer"
                >
                  Save failed — Retry
                </button>
              )}
              {globalSaveState === 'conflict' && 'Conflict detected'}
            </span>
          )}
          {perms.canViewSeoSection && (
            <div className="inline-flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => onFiltersChange({ special: filters.special === 'seo' ? '' : 'seo' })}
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                  filters.special === 'seo'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
                )}
              >
                SEO leads
              </button>
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({ special: filters.special === 'website' ? '' : 'website' })
                }
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                  filters.special === 'website'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-teal-700 border-teal-200 hover:bg-teal-50',
                )}
              >
                Website enquiries
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 relative">
          {canInlineEdit && (
            <>
              <Button
                variant={editMode ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => void handleToggleEditMode()}
              >
                <Pencil className="w-3.5 h-3.5" />
                {editMode ? 'Done Editing' : 'Edit Mode'}
              </Button>
              {editMode && unsavedCount > 0 && (
                <Button size="sm" onClick={() => void flushDirtyDrafts()}>
                  <Save className="w-3.5 h-3.5" />
                  Save Now
                </Button>
              )}
            </>
          )}

          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setColumnsPopoverOpen((o) => !o)}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Columns
            </Button>
            {columnsPopoverOpen && (
              <div className="absolute right-0 mt-1.5 z-40 w-64 rounded-xl border border-slate-200 bg-white shadow-popover p-3 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-semibold text-slate-800">Column Order</span>
                  <button
                    type="button"
                    onClick={restoreDefaultOrder}
                    className="text-[11px] font-semibold text-[var(--color-brand)] hover:underline cursor-pointer"
                  >
                    Restore Default
                  </button>
                </div>
                <p className="text-[10px] text-slate-500">
                  Drag table headers or use arrows to reorder. Saved per user.
                </p>
                <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {orderedColumnConfigs.map((c, idx) => (
                    <li
                      key={c.fieldKey}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <span className="truncate text-slate-700">{c.displayName}</span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => shiftColumn(c.fieldKey, -1)}
                          aria-label={`Move ${c.displayName} left`}
                          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedColumnConfigs.length - 1}
                          onClick={() => shiftColumn(c.fieldKey, 1)}
                          aria-label={`Move ${c.displayName} right`}
                          className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="pt-1 border-t border-slate-100 text-right">
                  <button
                    type="button"
                    onClick={() => setColumnsPopoverOpen(false)}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          <Button variant="ghost" size="sm" onClick={onResetFilters}>
            <RotateCcw className="w-3.5 h-3.5" />
            Reset filters
          </Button>
          {perms.canExportReports && (
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export this list
            </Button>
          )}
        </div>
      </div>

      {/* TanStack Data Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr
                  key={hg.id}
                  className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  {hg.headers.map((header) => {
                    const colId = header.column.id;
                    const isDraggable = colId !== 'select';
                    const canSort = header.column.getCanSort();
                    const sortState = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        draggable={isDraggable}
                        onDragStart={
                          isDraggable
                            ? (e) => {
                                setDragKey(colId);
                                e.dataTransfer.effectAllowed = 'move';
                              }
                            : undefined
                        }
                        onDragOver={
                          isDraggable
                            ? (e) => {
                                if (dragKey && dragKey !== colId) {
                                  e.preventDefault();
                                  setDragOverKey(colId);
                                }
                              }
                            : undefined
                        }
                        onDragLeave={
                          isDraggable
                            ? () => {
                                if (dragOverKey === colId) setDragOverKey(null);
                              }
                            : undefined
                        }
                        onDrop={
                          isDraggable
                            ? (e) => {
                                e.preventDefault();
                                if (dragKey && dragKey !== colId) {
                                  reorderColumns(dragKey, colId);
                                }
                                setDragKey(null);
                                setDragOverKey(null);
                              }
                            : undefined
                        }
                        onDragEnd={() => {
                          setDragKey(null);
                          setDragOverKey(null);
                        }}
                        onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                        className={cn(
                          'text-left px-3.5 py-3 whitespace-nowrap select-none transition-colors',
                          canSort && 'cursor-pointer hover:text-slate-800',
                          dragOverKey === colId && 'bg-blue-100/70 border-l-2 border-[var(--color-brand)]',
                        )}
                      >
                        <div className="inline-flex items-center gap-1">
                          {isDraggable && (
                            <GripVertical className="w-3 h-3 text-slate-300 shrink-0 cursor-grab" />
                          )}
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {canSort &&
                            (sortState === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[var(--color-brand)]" />
                            ) : sortState === 'desc' ? (
                              <ArrowDown className="w-3 h-3 text-[var(--color-brand)]" />
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-slate-300" />
                            ))}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-12 text-center text-slate-500">
                    {visibleLeads.length === 0 ? 'No leads found' : 'No leads match these filters.'}
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const isDup = dupSet.has(row.original.id);
                  const isSelected = selectedLeadId === row.original.id;
                  const rowDraft = drafts[row.original.id];
                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        if (editMode) return;
                        onSelectLead?.(row.original.id);
                        onOpenLead(row.original.id);
                      }}
                      className={cn(
                        'transition-colors align-top',
                        !editMode && 'cursor-pointer',
                        rowDraft?.status === 'conflict'
                          ? 'bg-amber-50/80'
                          : rowDraft?.status === 'unsaved'
                            ? 'bg-blue-50/40'
                            : isSelected
                              ? 'bg-blue-50/70'
                              : isDup
                                ? 'bg-red-50/45 hover:bg-red-50/80'
                                : 'hover:bg-slate-50/90',
                      )}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className={cn(
                            'px-3.5 py-3',
                            isDup && cell.column.id === 'select' && 'border-l-2 border-red-500',
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filtered.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>Rows per page</span>
              <select
                value={table.getState().pagination.pageSize}
                onChange={(e) => table.setPageSize(Number(e.target.value))}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-800"
              >
                {[15, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              <span>
                Page <b>{table.getState().pagination.pageIndex + 1}</b> of{' '}
                <b>{Math.max(1, table.getPageCount())}</b>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                className="h-7 w-7 p-0"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                className="h-7 w-7 p-0"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

