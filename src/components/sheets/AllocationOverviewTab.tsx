import * as React from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  allocationsApi,
  formatRoleBadge,
  type AllocationOverviewResponse,
  type EligibleEmployee,
} from '@/src/services/allocationsApi';
import { importsApi } from '@/src/services/importsApi';
import type { Product } from '@/src/lib/types';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input, SelectNative } from '@/src/components/ui/input';

interface AllocationOverviewTabProps {
  onAllocateSheet: (sheetId: string) => void;
  onOpenLead: (leadId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshSignal?: number;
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

function statusPill(status: string): string {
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

export function AllocationOverviewTab({
  onAllocateSheet,
  onOpenLead,
  onNotify,
  refreshSignal = 0,
}: AllocationOverviewTabProps) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [overview, setOverview] = React.useState<AllocationOverviewResponse | null>(null);
  const [employees, setEmployees] = React.useState<EligibleEmployee[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);

  const [subView, setSubView] = React.useState<'sheets' | 'history' | 'unassigned'>('sheets');
  const [search, setSearch] = React.useState('');
  const [productId, setProductId] = React.useState('');
  const [sheetId, setSheetId] = React.useState('');
  const [employeeId, setEmployeeId] = React.useState('');
  const [role, setRole] = React.useState('');
  const [status, setStatus] = React.useState('');

  const [reassignTarget, setReassignTarget] = React.useState<{
    leadId: string;
    leadToken: string;
    leadName: string;
    sheetId: string | null;
    currentOwner: string;
  } | null>(null);
  const [reassignEmpId, setReassignEmpId] = React.useState('');
  const [reassignNote, setReassignNote] = React.useState('');
  const [reassignBusy, setReassignBusy] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, emps, prods] = await Promise.all([
        allocationsApi.getOverview({
          search: search.trim() || undefined,
          productId: productId || undefined,
          sheetId: sheetId || undefined,
          employeeId: employeeId || undefined,
          role: role || undefined,
          status: status || undefined,
        }),
        allocationsApi.getEmployees(),
        importsApi.getProducts(true).catch(() => [] as Product[]),
      ]);
      setOverview(ov);
      setEmployees(emps);
      setProducts(prods);
    } catch (err) {
      setError((err as Error).message || 'Could not load allocation overview.');
    } finally {
      setLoading(false);
    }
  }, [search, productId, sheetId, employeeId, role, status]);

  React.useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const handleConfirmReassign = async () => {
    if (!reassignTarget || !reassignEmpId) {
      onNotify('Select a target employee.', 'error');
      return;
    }
    setReassignBusy(true);
    try {
      await allocationsApi.reassignLead({
        leadId: reassignTarget.leadId,
        sheetId: reassignTarget.sheetId,
        targetUserId: reassignEmpId,
        note: reassignNote.trim() || undefined,
      });
      setReassignTarget(null);
      setReassignEmpId('');
      setReassignNote('');
      await loadData();
      onNotify('Lead reassigned and audit history recorded.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setReassignBusy(false);
    }
  };

  const kpis = overview?.kpis;

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: 'Uploaded Sheets', value: kpis?.totalSheets ?? 0, tone: 'text-slate-900' },
          { label: 'Unique Central Leads', value: kpis?.totalUniqueLeads ?? 0, tone: 'text-slate-900' },
          { label: 'Active Allocations', value: kpis?.totalActiveAllocations ?? 0, tone: 'text-emerald-700' },
          { label: 'Unassigned Entries', value: kpis?.totalUnassignedEntries ?? 0, tone: 'text-amber-700' },
          { label: 'Reassigned History', value: kpis?.totalReassigned ?? 0, tone: 'text-indigo-700' },
          { label: 'Allocation Failed', value: kpis?.totalFailed ?? 0, tone: kpis?.totalFailed ? 'text-red-700' : 'text-slate-500' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">{k.label}</div>
            <div className={`text-xl font-bold tabular-nums mt-0.5 ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sheet, product, employee, lead ID…"
                className="pl-8 h-9 text-xs"
              />
            </div>
            <SelectNative value={productId} onChange={(e) => setProductId(e.target.value)} className="h-9 text-xs">
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectNative>
            <SelectNative value={sheetId} onChange={(e) => setSheetId(e.target.value)} className="h-9 text-xs">
              <option value="">All Sheets</option>
              {(overview?.sheets || []).map((s) => (
                <option key={s.sheetId} value={s.sheetId}>
                  {s.sheetName}
                </option>
              ))}
            </SelectNative>
            <SelectNative value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="h-9 text-xs">
              <option value="">All Employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({formatRoleBadge(e.role)})
                </option>
              ))}
            </SelectNative>
            <div className="flex gap-2">
              <SelectNative value={role} onChange={(e) => setRole(e.target.value)} className="h-9 text-xs">
                <option value="">All Roles</option>
                <option value="executive">Executive</option>
                <option value="marketing_manager">Marketing Manager</option>
                <option value="seo_manager">SEO Manager</option>
              </SelectNative>
              <SelectNative value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 text-xs">
                <option value="">All Status</option>
                <option value="assigned">Assigned</option>
                <option value="partially_assigned">Partial</option>
                <option value="unassigned">Unassigned</option>
                <option value="reassigned">Reassigned</option>
                <option value="failed">Failed</option>
              </SelectNative>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: 'sheets', label: `Sheets (${overview?.sheets.length ?? 0})` },
                  { id: 'history', label: `History (${overview?.allocations.length ?? 0})` },
                  { id: 'unassigned', label: `Unassigned (${overview?.unassignedLeads.length ?? 0})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubView(t.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    subView === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Active inline reassign modal */}
      {reassignTarget && (
        <Card className="border-2 border-[var(--color-brand)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              Authorised Reassignment — {reassignTarget.leadToken || reassignTarget.leadId} ({reassignTarget.leadName})
            </CardTitle>
            <CardDescription>
              Current owner: <b>{reassignTarget.currentOwner || 'Unassigned'}</b>. Reassignment preserves previous allocation history and activities.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div className="min-w-[240px] flex-1">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">New Active Employee</label>
              <SelectNative value={reassignEmpId} onChange={(e) => setReassignEmpId(e.target.value)} className="h-9 text-xs">
                <option value="">Select active employee…</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} — {emp.email} ({formatRoleBadge(emp.role)})
                  </option>
                ))}
              </SelectNative>
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Reason / Note (optional)</label>
              <Input
                value={reassignNote}
                onChange={(e) => setReassignNote(e.target.value)}
                placeholder="Reason for reassignment…"
                className="h-9 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setReassignTarget(null)} disabled={reassignBusy}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void handleConfirmReassign()} disabled={reassignBusy || !reassignEmpId}>
                {reassignBusy ? 'Saving…' : 'Confirm Reassign'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {loading && !overview ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading allocation overview…
        </div>
      ) : subView === 'sheets' ? (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[920px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left px-3 py-2.5 font-semibold">Uploaded Sheet</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Product</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Total Rows</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Unique Leads</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Assigned</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Unassigned</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Employees & Roles</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Latest Allocation</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview?.sheets || []).length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      No uploaded sheets match the current filters.
                    </td>
                  </tr>
                ) : (
                  (overview?.sheets || []).map((s) => (
                    <tr key={s.sheetId} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-[10px] text-slate-500">{s.sheetCode}</div>
                        <div className="font-semibold text-slate-900">{s.sheetName}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{s.productName || '—'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{s.totalRows}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-slate-900">{s.uniqueCentralLeads}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{s.assignedLeads}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-amber-700">{s.unassignedLeads}</td>
                      <td className="px-3 py-2.5">
                        {s.employees.length === 0 ? (
                          <span className="text-slate-400">None yet</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {s.employees.map((e, i) => (
                              <span
                                key={`${e.userId || e.name}-${i}`}
                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] text-slate-700"
                              >
                                {e.name} ({formatRoleBadge(e.role)}: {e.activeLeadCount})
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                        {fmtDateTime(s.latestAssignedAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap ${statusPill(s.allocationStatus)}`}>
                          {s.allocationStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => onAllocateSheet(s.sheetId)}>
                          <Users className="w-3.5 h-3.5" />
                          Allocate
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : subView === 'history' ? (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[920px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left px-3 py-2.5 font-semibold">Central Lead</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Sheet / Product</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Employee</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Role</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Previous Owner</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Allocated By</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Date</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview?.allocations || []).length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      No allocation history records found.
                    </td>
                  </tr>
                ) : (
                  (overview?.allocations || []).map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <div className="font-mono text-[10px] text-slate-500">{a.leadToken || a.leadId}</div>
                        <div className="font-medium text-slate-900">{a.leadName}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800">{a.sheetName || '—'}</div>
                        <div className="text-[11px] text-slate-500">{a.productName || '—'}</div>
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-800">{a.assignedToName}</td>
                      <td className="px-3 py-2 text-slate-600">{formatRoleBadge(a.assignedToRole)}</td>
                      <td className="px-3 py-2 text-slate-600">{a.previousOwner || 'Unassigned'}</td>
                      <td className="px-3 py-2 text-slate-600">{a.assignedByName}</td>
                      <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmtDateTime(a.assignedAt)}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium capitalize ${statusPill(a.status)}`}>
                          {a.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" size="sm" onClick={() => onOpenLead(a.leadId)}>
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                        {a.status === 'active' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setReassignTarget({
                                leadId: a.leadId,
                                leadToken: a.leadToken,
                                leadName: a.leadName,
                                sheetId: a.sheetId,
                                currentOwner: a.assignedToName,
                              })
                            }
                          >
                            Reassign
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="text-left px-3 py-2.5 font-semibold">Central Lead ID</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Lead Name</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Product</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Uploaded Sheet</th>
                  <th className="text-right px-3 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview?.unassignedLeads || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-emerald-700 font-medium">
                      All unique central leads across uploaded sheets are assigned.
                    </td>
                  </tr>
                ) : (
                  (overview?.unassignedLeads || []).map((u) => (
                    <tr key={`${u.sheetId}-${u.leadId}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-700">{u.leadToken || u.leadId}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{u.leadName}</td>
                      <td className="px-3 py-2 text-slate-700">{u.product || '—'}</td>
                      <td className="px-3 py-2 text-slate-700">{u.sheetName}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" size="sm" onClick={() => onOpenLead(u.leadId)}>
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => onAllocateSheet(u.sheetId)}>
                          Allocate
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
