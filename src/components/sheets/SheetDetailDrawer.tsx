import * as React from 'react';
import {
  Archive,
  ArrowUpRight,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Info,
  Layers,
  Link2,
  Loader2,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';
import {
  getAllowedNextStatuses,
  getLifecycleStatusMeta,
  getSheetEventMeta,
  getSheetStatusMeta,
  resolveEffectiveSheetStatus,
} from '@/src/lib/sheetRules';
import { cn, fmtD } from '@/src/lib/utils';
import {
  allocationsApi,
  formatRoleBadge,
  type EligibleEmployee,
} from '@/src/services/allocationsApi';
import {
  manualSheetsApi,
  type SheetAssignmentRecord,
} from '@/src/services/manualSheetsApi';
import type { SheetDetail } from '@/src/services/sheetsApi';
import { Button } from '@/src/components/ui/button';
import { StatusBadge } from '@/src/components/ui/crm-badges';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';

interface SheetDetailDrawerProps {
  open: boolean;
  sheet: SheetDetail | null;
  loading: boolean;
  error: string;
  initialSection?: 'details' | 'history';
  role?: UserRole;
  onClose: () => void;
  onDownload: (sheet: SheetDetail) => Promise<void>;
  onArchive: (sheet: SheetDetail, reason: string) => Promise<void>;
  onOpenLead: (leadId: string) => void;
  onViewLeadsForSheet?: (sheetId: string, productName?: string) => void;
  onAllocateSheet?: (sheetId: string) => void;
  onAssigned?: (sheetId: string) => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

function fmtDateTime(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${fmtD(iso)} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function roleLabel(role: string) {
  return ROLES[role as UserRole]?.label || role || '—';
}

export function SheetDetailDrawer({
  open,
  sheet,
  loading,
  error,
  initialSection = 'details',
  role = 'super_admin',
  onClose,
  onDownload,
  onArchive,
  onOpenLead,
  onViewLeadsForSheet,
  onAllocateSheet,
  onAssigned,
  onNotify,
}: SheetDetailDrawerProps) {
  const isSuperAdmin = role === 'super_admin';
  const [section, setSection] = React.useState<'details' | 'leads' | 'batches' | 'history'>(
    initialSection,
  );
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiveReason, setArchiveReason] = React.useState('');
  const [archiving, setArchiving] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);

  const [assignOpen, setAssignOpen] = React.useState(false);
  const [employees, setEmployees] = React.useState<EligibleEmployee[]>([]);
  const [employeesLoading, setEmployeesLoading] = React.useState(false);
  const [assignRole, setAssignRole] = React.useState<'executive' | 'marketing_manager' | 'seo_manager'>('executive');
  const [assignUserId, setAssignUserId] = React.useState('');
  const [assignDate, setAssignDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [assignNote, setAssignNote] = React.useState('');
  const [assignBusy, setAssignBusy] = React.useState(false);
  const [assignmentHistory, setAssignmentHistory] = React.useState<SheetAssignmentRecord[]>([]);

  React.useEffect(() => {
    if (open) {
      setSection(initialSection === 'history' ? 'history' : 'details');
      setArchiveOpen(false);
      setArchiveReason('');
      setAssignOpen(false);
      setAssignNote('');
      setAssignDate(new Date().toISOString().slice(0, 10));
    }
  }, [open, sheet?.id, initialSection]);

  React.useEffect(() => {
    if (!open || !sheet || sheet.sheetType !== 'manual') {
      setAssignmentHistory([]);
      return;
    }
    let cancelled = false;
    manualSheetsApi
      .getAssignments(sheet.id)
      .then((list) => {
        if (!cancelled) setAssignmentHistory(list);
      })
      .catch(() => {
        if (!cancelled) setAssignmentHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sheet?.id, sheet?.sheetType, sheet?.assignedToId]);

  React.useEffect(() => {
    if (!assignOpen || !isSuperAdmin) return;
    let cancelled = false;
    setEmployeesLoading(true);
    allocationsApi
      .getEmployees(assignRole)
      .then((list) => {
        if (!cancelled) setEmployees(list);
      })
      .catch(() => {
        if (!cancelled) setEmployees([]);
      })
      .finally(() => {
        if (!cancelled) setEmployeesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assignOpen, assignRole, isSuperAdmin]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet || !assignUserId) return;
    setAssignBusy(true);
    try {
      await manualSheetsApi.assign(sheet.id, {
        assignedToId: assignUserId,
        assignmentDate: assignDate,
        note: assignNote.trim(),
      });
      const updatedHistory = await manualSheetsApi.getAssignments(sheet.id).catch(() => []);
      setAssignmentHistory(updatedHistory);
      setAssignOpen(false);
      setAssignNote('');
      onNotify?.(`Sheet ${sheet.sheetCode} assigned successfully.`, 'success');
      await onAssigned?.(sheet.id);
    } catch (err) {
      onNotify?.((err as Error).message || 'Could not assign sheet.', 'error');
    } finally {
      setAssignBusy(false);
    }
  };

  if (!open) return null;

  const effectiveStatus = sheet
    ? sheet.effectiveStatus || resolveEffectiveSheetStatus(sheet.status, sheet.importStatus)
    : null;
  const statusMeta = effectiveStatus ? getLifecycleStatusMeta(effectiveStatus) : null;
  const allowedNext = sheet ? getAllowedNextStatuses(sheet.status) : [];
  const canArchive = isSuperAdmin && sheet ? allowedNext.includes('archived') : false;
  const batches = sheet?.importBatches || [];

  const handleDownload = async () => {
    if (!sheet) return;
    setDownloading(true);
    try {
      await onDownload(sheet);
    } finally {
      setDownloading(false);
    }
  };

  const handleConfirmArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet) return;
    setArchiving(true);
    try {
      await onArchive(sheet, archiveReason.trim());
      setArchiveOpen(false);
      setArchiveReason('');
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="w-full max-w-[680px] bg-white h-full shadow-2xl flex flex-col animate-fade-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <FileSpreadsheet className="w-4 h-4 text-[var(--color-brand)] shrink-0" />
              <span className="font-mono text-xs font-semibold text-slate-500">
                {sheet?.sheetCode || 'Sheet Details'}
              </span>
              {statusMeta && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                    statusMeta.badgeClass,
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full', statusMeta.dotClass)} />
                  {statusMeta.label}
                </span>
              )}
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate mt-1">
              {sheet?.name || (loading ? 'Loading sheet…' : 'Sheet')}
            </h2>
            {sheet && (
              <p className="text-xs text-slate-500 mt-0.5">
                Created by <span className="font-medium text-slate-700">{sheet.createdByName || '—'}</span>
                {' · '}
                {roleLabel(sheet.creatorRole)}
                {' · '}
                Updated {fmtDateTime(sheet.updatedAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet details"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navigation */}
        {sheet && (
          <div className="px-5 border-b border-slate-200 flex items-center gap-1 bg-slate-50/60 shrink-0 overflow-x-auto">
            {(
              [
                { id: 'details', label: 'Overview', icon: Info },
                { id: 'leads', label: `Linked Leads (${sheet.linkedLeads.length})`, icon: Link2 },
                { id: 'batches', label: `Batches (${batches.length})`, icon: Layers },
                { id: 'history', label: `History (${sheet.history.length})`, icon: History },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSection(t.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                    section === t.id
                      ? 'border-[var(--color-brand)] text-[var(--color-brand)]'
                      : 'border-transparent text-slate-500 hover:text-slate-800',
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--color-brand)]" />
              Loading sheet record…
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && sheet && section === 'details' && (
            <>
              {/* A. Basic Information */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Basic Information
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div>
                    <div className="text-slate-400 font-medium">Sheet ID</div>
                    <div className="font-mono font-semibold text-slate-900 mt-0.5">{sheet.sheetCode}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Sheet Name</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{sheet.name}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Created By</div>
                    <div className="text-slate-800 mt-0.5">{sheet.createdByName || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Creator Role</div>
                    <div className="text-slate-800 mt-0.5">{roleLabel(sheet.creatorRole)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Creation Date</div>
                    <div className="text-slate-800 mt-0.5 tabular-nums">{fmtDateTime(sheet.createdAt)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Last Updated Date</div>
                    <div className="text-slate-800 mt-0.5 tabular-nums">{fmtDateTime(sheet.updatedAt)}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Current Status</div>
                    <div className="mt-1">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                          statusMeta?.badgeClass,
                        )}
                      >
                        <span className={cn('w-1.5 h-1.5 rounded-full', statusMeta?.dotClass)} />
                        {statusMeta?.label}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Associated Template</div>
                    <div className="text-slate-800 mt-0.5">
                      {sheet.templateName || <span className="text-slate-400">Not assigned</span>}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Template Version</div>
                    <div className="font-mono text-slate-800 mt-0.5">
                      {sheet.templateVersion || <span className="text-slate-400 font-sans">—</span>}
                    </div>
                  </div>
                  {sheet.productName && (
                    <div>
                      <div className="text-slate-400 font-medium">Product</div>
                      <div className="text-slate-800 mt-0.5">{sheet.productName}</div>
                    </div>
                  )}
                  {sheet.originalFilename && (
                    <div>
                      <div className="text-slate-400 font-medium">Original Filename</div>
                      <div className="text-slate-800 mt-0.5 truncate" title={sheet.originalFilename}>
                        {sheet.originalFilename}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-slate-400 font-medium">Sheet Type</div>
                    <div className="mt-0.5">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                          sheet.sheetType === 'manual'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200',
                        )}
                      >
                        {sheet.sheetType === 'manual' ? 'Manual Sheet' : 'Uploaded Sheet'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Assigned To</div>
                    <div className="text-slate-800 mt-0.5">
                      {sheet.assignedToName ? (
                        <span>
                          <span className="font-semibold">{sheet.assignedToName}</span>
                          {sheet.assignedToRole ? (
                            <span className="text-slate-500"> · {formatRoleBadge(sheet.assignedToRole)}</span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not assigned</span>
                      )}
                    </div>
                  </div>
                  {sheet.assignedAt && (
                    <div>
                      <div className="text-slate-400 font-medium">Assigned Date</div>
                      <div className="text-slate-800 mt-0.5 tabular-nums">
                        {fmtDateTime(sheet.assignedAt)}
                        {sheet.assignedByName ? ` · by ${sheet.assignedByName}` : ''}
                      </div>
                    </div>
                  )}
                  {sheet.assignmentNote && (
                    <div className="sm:col-span-2">
                      <div className="text-slate-400 font-medium">Assignment Note</div>
                      <div className="text-slate-700 mt-0.5">{sheet.assignmentNote}</div>
                    </div>
                  )}
                  {sheet.description && (
                    <div className="sm:col-span-2">
                      <div className="text-slate-400 font-medium">Description</div>
                      <div className="text-slate-700 mt-0.5">{sheet.description}</div>
                    </div>
                  )}
                  {sheet.status === 'archived' && (
                    <div className="sm:col-span-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-800">Archived:</span>{' '}
                      {fmtDateTime(sheet.archivedAt)}
                      {sheet.archivedReason ? ` · Reason: ${sheet.archivedReason}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {/* B. Sheet Summary */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Sheet Summary &amp; Central Lead Metrics
                </div>
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Total Rows', value: sheet.totalRows, tone: 'text-slate-900' },
                    { label: 'Valid Rows', value: sheet.validRows, tone: 'text-emerald-700' },
                    { label: 'Invalid Rows', value: sheet.invalidRows, tone: sheet.invalidRows > 0 ? 'text-red-600' : 'text-slate-900' },
                    { label: 'Linked Central Leads', value: sheet.linkedLeadsCount, tone: 'text-[var(--color-brand)]' },
                    { label: 'New Leads Created', value: sheet.newLeadsCount ?? 0, tone: 'text-cyan-700' },
                    { label: 'Existing Matched', value: sheet.existingMatchedCount ?? 0, tone: 'text-indigo-700' },
                    { label: 'Duplicate Rows', value: sheet.duplicateRowsCount ?? 0, tone: (sheet.duplicateRowsCount ?? 0) > 0 ? 'text-amber-700' : 'text-slate-600' },
                    { label: 'Assigned Leads', value: sheet.assignedLeadsCount ?? 0, tone: 'text-emerald-700' },
                    { label: 'Unassigned Leads', value: sheet.unassignedLeadsCount ?? 0, tone: (sheet.unassignedLeadsCount ?? 0) > 0 ? 'text-amber-700' : 'text-slate-600' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-slate-200/80 bg-slate-50/50 px-3 py-2.5"
                    >
                      <div className="text-[11px] font-medium text-slate-500">{item.label}</div>
                      <div className={cn('text-lg font-bold tabular-nums mt-0.5', item.tone)}>
                        {item.value.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Manual Sheet Assignment History & Admin Reassign */}
              {sheet.sheetType === 'manual' && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Employee Assignment &amp; History
                    </span>
                    {isSuperAdmin && sheet.status !== 'archived' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          setAssignRole(
                            sheet.assignedToRole === 'marketing_manager' || sheet.assignedToRole === 'seo_manager'
                              ? sheet.assignedToRole
                              : 'executive',
                          );
                          setAssignUserId(sheet.assignedToId || '');
                          setAssignOpen((v) => !v);
                        }}
                      >
                        <Users className="w-3 h-3" />
                        {sheet.assignedToId ? 'Reassign' : 'Assign Employee'}
                      </Button>
                    )}
                  </div>
                  <div className="p-4 space-y-3">
                    {assignOpen && isSuperAdmin && (
                      <form
                        onSubmit={handleAssignSubmit}
                        className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <FieldLabel htmlFor="drawer-assign-role">Assignment Role</FieldLabel>
                            <SelectNative
                              id="drawer-assign-role"
                              value={assignRole}
                              onChange={(e) => {
                                setAssignRole(e.target.value as 'executive' | 'marketing_manager' | 'seo_manager');
                                setAssignUserId('');
                              }}
                              className="mt-1 bg-white"
                            >
                              <option value="executive">Executive</option>
                              <option value="marketing_manager">Marketing Manager</option>
                              <option value="seo_manager">SEO Manager</option>
                            </SelectNative>
                          </div>
                          <div>
                            <FieldLabel htmlFor="drawer-assign-emp">Active Employee</FieldLabel>
                            <SelectNative
                              id="drawer-assign-emp"
                              value={assignUserId}
                              onChange={(e) => setAssignUserId(e.target.value)}
                              className="mt-1 bg-white"
                              disabled={employeesLoading}
                              required
                            >
                              <option value="">
                                {employeesLoading ? 'Loading active users…' : 'Select employee…'}
                              </option>
                              {employees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.email})
                                </option>
                              ))}
                            </SelectNative>
                          </div>
                          <div>
                            <FieldLabel htmlFor="drawer-assign-date">Assignment Date</FieldLabel>
                            <Input
                              id="drawer-assign-date"
                              type="date"
                              value={assignDate}
                              onChange={(e) => setAssignDate(e.target.value)}
                              className="mt-1 bg-white"
                            />
                          </div>
                          <div>
                            <FieldLabel htmlFor="drawer-assign-note">Note (optional)</FieldLabel>
                            <Input
                              id="drawer-assign-note"
                              value={assignNote}
                              onChange={(e) => setAssignNote(e.target.value)}
                              placeholder="Assignment instruction…"
                              className="mt-1 bg-white"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => setAssignOpen(false)} disabled={assignBusy}>
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" disabled={assignBusy || !assignUserId}>
                            {assignBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                            Save Assignment
                          </Button>
                        </div>
                      </form>
                    )}
                    {assignmentHistory.length === 0 ? (
                      <div className="text-xs text-slate-500">
                        {sheet.assignedToName
                          ? `Currently assigned to ${sheet.assignedToName}.`
                          : 'No employee assignment recorded yet.'}
                      </div>
                    ) : (
                      <ol className="space-y-2">
                        {assignmentHistory.map((item) => (
                          <li
                            key={item.id}
                            className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs flex flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-semibold text-slate-800">
                                {item.previousAssigneeName
                                  ? `${item.previousAssigneeName} → ${item.assignedToName}`
                                  : `Assigned to ${item.assignedToName}`}
                                <span className="font-normal text-slate-500">
                                  {' '}({formatRoleBadge(item.assignedToRole)})
                                </span>
                              </span>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {fmtDateTime(item.assignedAt)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              By {item.assignedByName || 'System'} ({roleLabel(item.assignedByRole)})
                              {item.note ? ` · ${item.note}` : ''}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              )}

              {/* Lifecycle Governance Status */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Lifecycle Transition Rules
                </div>
                <p className="text-xs text-slate-600">
                  {statusMeta?.description || 'Status is governed by the central sheet workflow.'}
                </p>
                {allowedNext.length > 0 ? (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    <span className="text-[11px] text-slate-400 mr-1">Permitted next states:</span>
                    {allowedNext.map((st) => {
                      const m = getSheetStatusMeta(st);
                      return (
                        <span
                          key={st}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                            m.badgeClass,
                          )}
                        >
                          {m.label}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    This sheet is archived. No further status transitions are permitted.
                  </p>
                )}
                <p className="text-[11px] text-slate-400 pt-1">
                  Detailed approval and correction workflows are scheduled for Phase 2C. Archiving never deletes linked central lead records.
                </p>
              </div>
            </>
          )}

          {!loading && !error && sheet && section === 'leads' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-500">
                Central lead records referenced by <span className="font-mono font-semibold text-slate-700">{sheet.sheetCode}</span>.
                One central Lead ID may be referenced by multiple sheets.
              </div>
              {sheet.linkedLeads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-xs text-slate-500">
                  No central lead records are linked to this sheet yet.
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                  {sheet.linkedLeads.map((l) => (
                    <button
                      key={l.refId}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLead(l.leadId);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-semibold text-[var(--color-brand)]">
                            {l.leadToken || l.leadId}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 truncate">{l.name}</span>
                          <StatusBadge status={l.status} className="text-[10px] py-0 px-1.5" />
                          {l.isArchived && (
                            <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0 text-[10px] text-slate-500">
                              Archived Lead
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {[
                            l.institute,
                            l.owner || 'Unassigned',
                            l.sheetRefId ? `Row ${l.sheetRefId}` : '',
                            l.source,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {fmtD(l.importedAt)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && !error && sheet && section === 'batches' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-500">
                Import batch processing history and exact template snapshots for{' '}
                <span className="font-mono font-semibold text-slate-700">{sheet.sheetCode}</span>.
              </div>
              {batches.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-xs text-slate-500">
                  No import batches recorded for this sheet yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {batches.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-[var(--color-brand)]">
                            {b.batchCode}
                          </span>
                          <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                            {b.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {fmtDateTime(b.createdAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                        <span>File: <b className="text-slate-800">{b.originalFilename || '—'}</b></span>
                        {b.templateName && (
                          <span>
                            Template: <b className="text-slate-800">{b.templateName}</b>{' '}
                            <span className="font-mono text-slate-500">{b.templateVersion}</span>
                          </span>
                        )}
                        <span>By: <b className="text-slate-800">{b.uploadedByName || '—'}</b></span>
                        {b.confirmedByName && (
                          <span>Confirmed by: <b className="text-slate-800">{b.confirmedByName}</b></span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1 text-[11px]">
                        <div><span className="text-slate-400">Rows</span><div className="font-semibold tabular-nums">{b.totalRows}</div></div>
                        <div><span className="text-slate-400">Valid</span><div className="font-semibold text-emerald-700 tabular-nums">{b.validRows}</div></div>
                        <div><span className="text-slate-400">Invalid</span><div className="font-semibold text-red-600 tabular-nums">{b.invalidRows}</div></div>
                        <div><span className="text-slate-400">New</span><div className="font-semibold text-cyan-700 tabular-nums">{b.newCount}</div></div>
                        <div><span className="text-slate-400">Matched</span><div className="font-semibold text-indigo-700 tabular-nums">{b.existingCount}</div></div>
                        <div><span className="text-slate-400">Dups</span><div className="font-semibold text-amber-700 tabular-nums">{b.possibleDupCount + b.inFileDupCount}</div></div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!loading && !error && sheet && section === 'history' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-500">
                Genuine recorded lifecycle events for <span className="font-mono font-semibold text-slate-700">{sheet.sheetCode}</span>.
              </div>
              {sheet.history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center text-xs text-slate-500">
                  No history events have been recorded for this sheet yet.
                </div>
              ) : (
                <ol className="space-y-2.5">
                  {sheet.history.map((h) => {
                    const meta = getSheetEventMeta(h.event);
                    return (
                      <li
                        key={h.id}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                              meta.toneClass,
                            )}
                          >
                            {meta.label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {fmtDateTime(h.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1.5 text-slate-700">
                          <span className="font-medium text-slate-900">
                            {h.actorName || h.actorEmail || 'System'}
                          </span>
                          {h.actorRole && (
                            <span className="text-slate-400"> · {roleLabel(h.actorRole)}</span>
                          )}
                          {h.fromStatus && h.toStatus && h.fromStatus !== h.toStatus && (
                            <span className="text-slate-500">
                              {' '}
                              — {getSheetStatusMeta(h.fromStatus).label} → {getSheetStatusMeta(h.toStatus).label}
                            </span>
                          )}
                        </div>
                        {h.note && <div className="mt-1 text-[11px] text-slate-500">{h.note}</div>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}

          {/* Inline Archive Confirmation */}
          {sheet && archiveOpen && canArchive && (
            <form
              onSubmit={handleConfirmArchive}
              className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3"
            >
              <div className="flex items-start gap-2">
                <Archive className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900">
                  <div className="font-semibold">Archive {sheet.sheetCode}?</div>
                  <div className="text-amber-800/90 mt-0.5">
                    This moves the sheet to Archived status. All {sheet.linkedLeadsCount} linked central lead record(s) and their activity history will remain preserved.
                  </div>
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="archive-reason">Reason (optional)</FieldLabel>
                <Input
                  id="archive-reason"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="e.g. Cycle completed, superseded by newer submission"
                  className="mt-1 bg-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setArchiveOpen(false)}
                  disabled={archiving}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={archiving}>
                  {archiving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  Confirm Archive
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Footer Actions */}
        {sheet && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0 flex-wrap">
            <div className="text-[11px] text-slate-400">
              Delete is restricted to preserve lead history.
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {onAllocateSheet && (isSuperAdmin || role === 'marketing_manager') && (
                <Button
                  size="sm"
                  onClick={() => {
                    onClose();
                    onAllocateSheet(sheet.id);
                  }}
                >
                  <Users className="w-3.5 h-3.5" />
                  Allocate Leads
                </Button>
              )}
              {onViewLeadsForSheet && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onClose();
                    onViewLeadsForSheet(sheet.id, sheet.productName || undefined);
                  }}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  View in All Leads
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleDownload} disabled={downloading}>
                {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Download Sheet
              </Button>
              {canArchive && !archiveOpen && (
                <Button variant="outline" size="sm" onClick={() => setArchiveOpen(true)}>
                  <Archive className="w-3.5 h-3.5" />
                  Archive Sheet
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
