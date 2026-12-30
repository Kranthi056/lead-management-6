import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  AllocationConflictError,
  allocationsApi,
  formatRoleBadge,
  type EligibleEmployee,
  type SheetAllocationDetailResponse,
} from '@/src/services/allocationsApi';
import { Button } from '@/src/components/ui/button';
import { Input, SelectNative, Textarea, FieldLabel } from '@/src/components/ui/input';

interface SheetAllocationPanelProps {
  sheetId: string;
  onClose?: () => void;
  onOpenLead?: (leadId: string) => void;
  onAllocated?: () => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function roleBadgeClass(role: string): string {
  if (role === 'executive') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (role === 'marketing_manager') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (role === 'seo_manager') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function allocStatusBadge(status: string): string {
  switch (status) {
    case 'Assigned':
    case 'active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Partially Assigned':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Allocation Failed':
    case 'failed':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'reassigned':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function SheetAllocationPanel({
  sheetId,
  onClose,
  onOpenLead,
  onAllocated,
  onNotify,
}: SheetAllocationPanelProps) {
  const [loading, setLoading] = React.useState(true);
  const [loadingEmployees, setLoadingEmployees] = React.useState(false);
  const [error, setError] = React.useState('');
  const [detail, setDetail] = React.useState<SheetAllocationDetailResponse | null>(null);
  const [employees, setEmployees] = React.useState<EligibleEmployee[]>([]);

  const [roleFilter, setRoleFilter] = React.useState<'all' | 'executive' | 'marketing_manager' | 'seo_manager'>('all');
  const [leadSearch, setLeadSearch] = React.useState('');
  const [selectedLeadIds, setSelectedLeadIds] = React.useState<Set<string>>(new Set());
  const [mode, setMode] = React.useState<'single' | 'round_robin' | 'custom_counts' | 'manual'>('single');
  const [singleEmpId, setSingleEmpId] = React.useState('');
  const [selectedEmpIds, setSelectedEmpIds] = React.useState<string[]>([]);
  const [customCounts, setCustomCounts] = React.useState<Record<string, string>>({});
  const [manualMap, setManualMap] = React.useState<Record<string, string>>({});
  const [allowReassign, setAllowReassign] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [conflictWarning, setConflictWarning] = React.useState<AllocationConflictError['alreadyAssignedLeads']>([]);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detailRes, empRes] = await Promise.all([
        allocationsApi.getSheetDetail(sheetId),
        allocationsApi.getEmployees(),
      ]);
      setDetail(detailRes);
      setEmployees(empRes);
      const unassigned = detailRes.leads.filter((l) => !l.owner && l.roleAllocations.length === 0);
      setSelectedLeadIds(
        new Set((unassigned.length > 0 ? unassigned : detailRes.leads).map((l) => l.id)),
      );
    } catch (err) {
      setError((err as Error).message || 'Could not load sheet allocation details.');
    } finally {
      setLoading(false);
    }
  }, [sheetId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const refreshEmployees = async () => {
    setLoadingEmployees(true);
    try {
      const empRes = await allocationsApi.getEmployees();
      setEmployees(empRes);
      onNotify(`Loaded ${empRes.length} active eligible employee(s) from User Management.`);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setLoadingEmployees(false);
    }
  };

  const visibleEmployees = React.useMemo(() => {
    if (roleFilter === 'all') return employees;
    return employees.filter((e) => e.role === roleFilter);
  }, [employees, roleFilter]);

  const filteredLeads = React.useMemo(() => {
    if (!detail) return [];
    const q = leadSearch.trim().toLowerCase();
    if (!q) return detail.leads;
    return detail.leads.filter((l) => {
      const hay = `${l.token} ${l.name} ${l.phone} ${l.email} ${l.institute} ${l.product} ${l.campaign} ${l.owner}`.toLowerCase();
      return hay.includes(q);
    });
  }, [detail, leadSearch]);

  const toggleLead = (id: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleEmp = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const leadById = React.useMemo(
    () => new Map((detail?.leads || []).map((l) => [l.id, l])),
    [detail],
  );

  // Preview plan & existing assignment count
  const preview = React.useMemo(() => {
    const leadIds = [...selectedLeadIds].filter((id) => leadById.has(id));
    const assignments: Array<{ leadId: string; emp: EligibleEmployee }> = [];

    if (mode === 'single') {
      const emp = singleEmpId ? empById.get(singleEmpId) : undefined;
      if (emp) leadIds.forEach((lid) => assignments.push({ leadId: lid, emp }));
    } else if (mode === 'round_robin') {
      const emps = selectedEmpIds
        .map((id) => empById.get(id))
        .filter((e): e is EligibleEmployee => Boolean(e));
      if (emps.length > 0) {
        leadIds.forEach((lid, idx) => assignments.push({ leadId: lid, emp: emps[idx % emps.length] }));
      }
    } else if (mode === 'custom_counts') {
      let cursor = 0;
      for (const e of visibleEmployees) {
        const n = Math.max(0, parseInt(customCounts[e.id] || '0', 10) || 0);
        for (let i = 0; i < n && cursor < leadIds.length; i++, cursor++) {
          assignments.push({ leadId: leadIds[cursor], emp: e });
        }
      }
    } else if (mode === 'manual') {
      for (const lid of leadIds) {
        const emp = manualMap[lid] ? empById.get(manualMap[lid]) : undefined;
        if (emp) assignments.push({ leadId: lid, emp });
      }
    }

    let existingConflicts = 0;
    const empCounts = new Map<string, { emp: EligibleEmployee; count: number }>();
    for (const a of assignments) {
      const l = leadById.get(a.leadId);
      if (l) {
        const hasSameRole =
          a.emp.role === 'executive'
            ? Boolean(l.owner)
            : l.roleAllocations.some((ra) => ra.assignedToRole === a.emp.role && ra.status === 'active');
        if (hasSameRole) existingConflicts += 1;
      }
      const prev = empCounts.get(a.emp.id);
      if (!prev) empCounts.set(a.emp.id, { emp: a.emp, count: 1 });
      else prev.count += 1;
    }

    return {
      totalSelected: leadIds.length,
      totalAssigned: assignments.length,
      newAssignments: Math.max(0, assignments.length - existingConflicts),
      existingConflicts,
      breakdown: [...empCounts.values()],
    };
  }, [selectedLeadIds, leadById, mode, singleEmpId, selectedEmpIds, visibleEmployees, customCounts, manualMap, empById]);

  const openConfirmStep = () => {
    setConflictWarning([]);
    if (preview.totalAssigned === 0) {
      onNotify('Select at least one lead and one active employee first.', 'error');
      return;
    }
    if (preview.existingConflicts > 0 && !allowReassign) {
      onNotify(
        `${preview.existingConflicts} selected lead(s) are already assigned. Tick "Allow authorised reassignment" or select unassigned leads only.`,
        'error',
      );
      return;
    }
    setConfirmOpen(true);
  };

  const executeAllocation = async (forceReassign = false) => {
    if (!detail) return;
    const leadIds = [...selectedLeadIds].filter((id) => leadById.has(id));
    setSubmitting(true);
    setConflictWarning([]);
    try {
      const res = await allocationsApi.allocateSheet(detail.sheet.id, {
        batchId: detail.sheet.latestBatchId,
        mode,
        leadIds,
        ...(mode === 'single' ? { employeeIds: [singleEmpId] } : {}),
        ...(mode === 'round_robin' ? { employeeIds: selectedEmpIds } : {}),
        ...(mode === 'custom_counts'
          ? {
              customCounts: visibleEmployees
                .map((e) => ({ employeeId: e.id, count: Math.max(0, parseInt(customCounts[e.id] || '0', 10) || 0) }))
                .filter((x) => x.count > 0),
            }
          : {}),
        ...(mode === 'manual'
          ? {
              manualAssignments: leadIds
                .filter((lid) => Boolean(manualMap[lid]))
                .map((lid) => ({ leadId: lid, employeeId: manualMap[lid] })),
            }
          : {}),
        allowReassign: allowReassign || forceReassign,
        note: note.trim() || undefined,
      });

      setDetail(res.detail);
      setNote('');
      setConfirmOpen(false);
      setAllowReassign(false);
      if (onAllocated) await onAllocated();
      onNotify(
        `Allocated ${res.totalAllocated} record(s): ${res.newAssignments} new, ${res.reassignments} reassigned.`,
      );
    } catch (err) {
      if (err instanceof AllocationConflictError) {
        setConflictWarning(err.alreadyAssignedLeads);
        setConfirmOpen(true);
      } else {
        onNotify((err as Error).message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading sheet allocation details & active employees…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="p-6 space-y-3">
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || 'Sheet allocation details unavailable.'}
        </div>
        {onClose && (
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
    );
  }

  const s = detail.sheet;

  return (
    <div className="space-y-5">
      {/* Header & Sheet Metrics */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-slate-500">{s.sheetCode}</span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${allocStatusBadge(s.allocationStatus)}`}>
              {s.allocationStatus}
            </span>
          </div>
          <h3 className="text-lg font-bold text-slate-900 truncate">{s.name}</h3>
          <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
            <span>Product: <b>{s.productName || '—'}</b></span>
            <span>Template: <b>{s.templateName ? `${s.templateName}${s.templateVersion ? ` (${s.templateVersion})` : ''}` : 'Standard'}</b></span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refreshEmployees} disabled={loadingEmployees}>
            <RefreshCw className={`w-3.5 h-3.5 ${loadingEmployees ? 'animate-spin' : ''}`} />
            Refresh Employees
          </Button>
          {onClose && (
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close allocation panel">
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Clear Distinction: Uploaded Rows vs Unique Central Leads */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-[11px] text-slate-500">Total Uploaded Rows</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums">{s.totalRows}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[11px] text-slate-500">Unique Central Leads</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums">{s.uniqueCentralLeads}</div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
          <div className="text-[11px] text-emerald-700">Already Assigned</div>
          <div className="text-lg font-bold text-emerald-800 tabular-nums">{s.assignedLeads}</div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
          <div className="text-[11px] text-amber-800">Unassigned Leads</div>
          <div className="text-lg font-bold text-amber-900 tabular-nums">{s.unassignedLeads}</div>
        </div>
      </div>

      {detail.leads.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          No confirmed central leads are linked to this sheet yet. Confirm the import batch before allocating leads.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Select leads */}
          <div className="lg:col-span-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Central Leads ({selectedLeadIds.size} selected of {detail.leads.length})
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
                  onClick={() =>
                    setSelectedLeadIds(
                      new Set(detail.leads.filter((l) => !l.owner && l.roleAllocations.length === 0).map((l) => l.id)),
                    )
                  }
                >
                  Unassigned only
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
                  onClick={() => setSelectedLeadIds(new Set(detail.leads.map((l) => l.id)))}
                >
                  Complete sheet
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  className="text-slate-500 hover:underline cursor-pointer"
                  onClick={() => setSelectedLeadIds(new Set())}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={leadSearch}
                onChange={(e) => setLeadSearch(e.target.value)}
                placeholder="Search by Lead ID, name, phone, institute, owner…"
                className="pl-8 h-8 text-xs"
              />
            </div>

            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {filteredLeads.map((lead) => {
                const checked = selectedLeadIds.has(lead.id);
                const nonExecAllocs = lead.roleAllocations.filter((ra) => ra.assignedToRole !== 'executive');
                return (
                  <div
                    key={lead.id}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${checked ? 'bg-indigo-50/40' : 'bg-white'}`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleLead(lead.id)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-medium text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] text-slate-500">{lead.token || lead.id}</span>
                          <span className="truncate">{lead.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {lead.institute || lead.phone || lead.email || '—'} ·{' '}
                          {lead.owner ? (
                            <span className="text-emerald-700 font-medium">Exec Owner: {lead.owner}</span>
                          ) : (
                            <span className="text-amber-700 font-medium">Unassigned</span>
                          )}
                        </div>
                        {nonExecAllocs.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {nonExecAllocs.map((ra) => (
                              <span
                                key={ra.id}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] ${roleBadgeClass(ra.assignedToRole)}`}
                              >
                                {formatRoleBadge(ra.assignedToRole)}: {ra.assignedToName}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </label>
                    {mode === 'manual' && checked && (
                      <SelectNative
                        value={manualMap[lead.id] || ''}
                        onChange={(e) => setManualMap((prev) => ({ ...prev, [lead.id]: e.target.value }))}
                        className="w-44 h-7 text-[11px]"
                      >
                        <option value="">Select employee…</option>
                        {visibleEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({formatRoleBadge(emp.role)})
                          </option>
                        ))}
                      </SelectNative>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Active User Management Employees & Controls */}
          <div className="lg:col-span-6 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <FieldLabel>
                <span>Filter by Role</span>
                <SelectNative
                  value={roleFilter}
                  onChange={(e) =>
                    setRoleFilter(e.target.value as 'all' | 'executive' | 'marketing_manager' | 'seo_manager')
                  }
                >
                  <option value="all">All Eligible Roles ({employees.length})</option>
                  <option value="executive">
                    Executive ({employees.filter((e) => e.role === 'executive').length})
                  </option>
                  <option value="marketing_manager">
                    Marketing Manager ({employees.filter((e) => e.role === 'marketing_manager').length})
                  </option>
                  <option value="seo_manager">
                    SEO Manager ({employees.filter((e) => e.role === 'seo_manager').length})
                  </option>
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Allocation Mode</span>
                <SelectNative
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as 'single' | 'round_robin' | 'custom_counts' | 'manual')
                  }
                >
                  <option value="single">Single Employee</option>
                  <option value="round_robin">Round-Robin (Multiple Employees)</option>
                  <option value="custom_counts">Custom Counts per Employee</option>
                  <option value="manual">Manual Lead-by-Lead</option>
                </SelectNative>
              </FieldLabel>
            </div>

            {visibleEmployees.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-800 space-y-1">
                <div className="font-semibold">No active, verified employees found for this role.</div>
                <p>
                  Employees are loaded live from <b>User Management / Account Control</b>. Only activated, email-verified Executive, Marketing Manager, and SEO Manager accounts appear here.
                </p>
              </div>
            ) : mode === 'single' ? (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700 block">Select Active Employee</span>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {visibleEmployees.map((emp) => {
                    const active = singleEmpId === emp.id;
                    return (
                      <label
                        key={emp.id}
                        className={`px-3 py-2 flex items-start justify-between gap-2 text-xs cursor-pointer ${
                          active ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <input
                            type="radio"
                            name="single_alloc_emp"
                            checked={active}
                            onChange={() => setSingleEmpId(emp.id)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{emp.name}</div>
                            <div className="text-[11px] text-slate-500 truncate">{emp.email}</div>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium ${roleBadgeClass(emp.role)}`}>
                            {formatRoleBadge(emp.role)}
                          </span>
                          <span className="text-[10px] text-emerald-700 font-medium capitalize">{emp.status}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : mode === 'round_robin' ? (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700 block">
                  Select Employees ({selectedEmpIds.length} selected)
                </span>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {visibleEmployees.map((emp) => (
                    <label
                      key={emp.id}
                      className="px-3 py-2 flex items-start justify-between gap-2 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedEmpIds.includes(emp.id)}
                          onChange={() => toggleEmp(emp.id)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{emp.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">{emp.email}</div>
                        </div>
                      </div>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0 ${roleBadgeClass(emp.role)}`}>
                        {formatRoleBadge(emp.role)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : mode === 'custom_counts' ? (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {visibleEmployees.map((emp) => (
                  <div key={emp.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{emp.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {emp.email} · {formatRoleBadge(emp.role)}
                      </div>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      value={customCounts[emp.id] || ''}
                      onChange={(e) => setCustomCounts((prev) => ({ ...prev, [emp.id]: e.target.value }))}
                      placeholder="0"
                      className="w-20 h-7 text-xs tabular-nums shrink-0"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                Pick an active employee beside each selected lead on the left. Only active, verified accounts from User Management are listed.
              </div>
            )}

            <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={allowReassign}
                onChange={(e) => setAllowReassign(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <b className="text-slate-800">Allow authorised reassignment</b> of already-assigned leads (preserves previous owner history and audit log).
              </span>
            </label>

            <FieldLabel>
              <span>Allocation Note (optional)</span>
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional handover or priority instruction…"
                className="min-h-[56px] text-xs"
                maxLength={400}
              />
            </FieldLabel>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs space-y-1">
              <div className="font-semibold text-slate-800">
                Preview: {preview.totalAssigned} lead(s) ({preview.newAssignments} new
                {preview.existingConflicts > 0 ? `, ${preview.existingConflicts} already assigned` : ''})
              </div>
              {preview.breakdown.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {preview.breakdown.map((b) => (
                    <span
                      key={b.emp.id}
                      className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px]"
                    >
                      {b.emp.name} ({formatRoleBadge(b.emp.role)}): <b className="ml-1 tabular-nums">{b.count}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <Button onClick={openConfirmStep} disabled={submitting || preview.totalAssigned === 0}>
                <Users className="w-4 h-4" />
                Review & Allocate ({preview.totalAssigned})
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal / Step */}
      {confirmOpen && (
        <div className="rounded-xl border-2 border-[var(--color-brand)] bg-indigo-50/40 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              {conflictWarning.length > 0 || preview.existingConflicts > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[var(--color-brand)] shrink-0" />
              )}
              <h4 className="text-sm font-bold text-slate-900">Confirm Sheet Allocation</h4>
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded bg-white border border-slate-200 px-2.5 py-1.5">
              <div className="text-slate-500">Sheet</div>
              <div className="font-semibold text-slate-900 truncate">{s.name}</div>
            </div>
            <div className="rounded bg-white border border-slate-200 px-2.5 py-1.5">
              <div className="text-slate-500">Product</div>
              <div className="font-semibold text-slate-900 truncate">{s.productName || '—'}</div>
            </div>
            <div className="rounded bg-white border border-slate-200 px-2.5 py-1.5">
              <div className="text-slate-500">New Assignments</div>
              <div className="font-semibold text-emerald-700 tabular-nums">{preview.newAssignments}</div>
            </div>
            <div className="rounded bg-white border border-slate-200 px-2.5 py-1.5">
              <div className="text-slate-500">Reassignments</div>
              <div className="font-semibold text-amber-700 tabular-nums">{preview.existingConflicts}</div>
            </div>
          </div>
          <div className="text-xs text-slate-700 space-y-1">
            <div>
              <b>Target employee(s):</b>{' '}
              {preview.breakdown.map((b) => `${b.emp.name} (${formatRoleBadge(b.emp.role)}: ${b.count})`).join(', ')}
            </div>
            {preview.breakdown.some((b) => b.emp.role === 'marketing_manager' || b.emp.role === 'seo_manager') && (
              <div className="text-[11px] text-slate-600">
                Note: Marketing Manager and SEO Manager allocations appear in their authorised work areas without changing Executive lead ownership.
              </div>
            )}
            {conflictWarning.length > 0 && (
              <div className="rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 space-y-1">
                <div className="font-semibold">
                  {conflictWarning.length} lead(s) already have an active owner for this role:
                </div>
                <ul className="list-disc list-inside max-h-24 overflow-y-auto">
                  {conflictWarning.map((c) => (
                    <li key={`${c.leadId}-${c.role}`}>
                      {c.leadToken || c.leadId} ({c.leadName}) — currently assigned to <b>{c.currentOwner}</b> → <b>{c.newOwner}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => void executeAllocation(conflictWarning.length > 0)}
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving…
                </>
              ) : conflictWarning.length > 0 ? (
                'Confirm Authorised Reassignment'
              ) : (
                'Confirm & Save Allocation'
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Allocation History Table */}
      <div className="space-y-2 pt-3 border-t border-slate-200">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Sheet Allocation History ({detail.history.length})
        </h4>
        {detail.history.length === 0 ? (
          <p className="text-xs text-slate-400">No allocations have been recorded for this sheet yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-64 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left px-3 py-2 font-semibold">Central Lead</th>
                  <th className="text-left px-3 py-2 font-semibold">Assigned To</th>
                  <th className="text-left px-3 py-2 font-semibold">Role</th>
                  <th className="text-left px-3 py-2 font-semibold">Previous Owner</th>
                  <th className="text-left px-3 py-2 font-semibold">Allocated By</th>
                  <th className="text-left px-3 py-2 font-semibold">Status</th>
                  <th className="text-left px-3 py-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detail.history.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-[10px] text-slate-500">{a.leadToken || a.leadId}</span>
                        {onOpenLead && (
                          <button
                            type="button"
                            onClick={() => onOpenLead(a.leadId)}
                            className="text-[var(--color-brand)] hover:underline cursor-pointer"
                            title="Open central lead"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="font-medium text-slate-900">{a.leadName}</div>
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">{a.assignedToName}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium ${roleBadgeClass(a.assignedToRole)}`}>
                        {formatRoleBadge(a.assignedToRole)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{a.previousOwner || 'Unassigned'}</td>
                    <td className="px-3 py-2 text-slate-600">{a.assignedByName}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium capitalize ${allocStatusBadge(a.status)}`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDateTime(a.assignedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
