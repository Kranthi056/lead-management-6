import * as React from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ACTIVITY_CHANNELS, STATUS_NAMES } from '@/src/lib/config';
import type { Lead } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import {
  followUpsApi,
  type FollowUpListResponse,
  type FollowUpRecord,
} from '@/src/services/followUpsApi';
import { cn, fmtD, today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';
import { StatusBadge } from '@/src/components/ui/crm-badges';

export type FollowUpTab = 'overdue' | 'due_today' | 'upcoming' | 'no_followup' | 'completed';

interface FollowupsPageProps {
  leads: Lead[];
  role: UserRole;
  owners: string[];
  products: string[];
  initialTab?: FollowUpTab;
  currentUser: string;
  onOpenLead: (id: string) => void;
  onDataChanged?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function FollowupsPage({
  leads,
  role,
  owners,
  products,
  initialTab = 'overdue',
  onOpenLead,
  onDataChanged,
  onNotify,
}: FollowupsPageProps) {
  const [tab, setTab] = React.useState<FollowUpTab>(initialTab);
  const [ownerFilter, setOwnerFilter] = React.useState('all');
  const [productFilter, setProductFilter] = React.useState('all');
  const [q, setQ] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [data, setData] = React.useState<FollowUpListResponse | null>(null);

  const [selectedFu, setSelectedFu] = React.useState<FollowUpRecord | null>(null);
  const [editRemarks, setEditRemarks] = React.useState('');
  const [editOutcome, setEditOutcome] = React.useState('');
  const [editLeadStatus, setEditLeadStatus] = React.useState('');
  const [nextDate, setNextDate] = React.useState('');
  const [nextTime, setNextTime] = React.useState('');
  const [nextMethod, setNextMethod] = React.useState('Call');
  const [nextRemarks, setNextRemarks] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [newLeadId, setNewLeadId] = React.useState('');
  const [newDate, setNewDate] = React.useState(today());
  const [newTime, setNewTime] = React.useState('10:00');
  const [newMethod, setNewMethod] = React.useState('Call');
  const [newRemarks, setNewRemarks] = React.useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    if (onNotify) onNotify(msg, type);
  };

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await followUpsApi.list({
        bucket: tab === 'no_followup' ? 'all' : tab,
        owner: ownerFilter !== 'all' ? ownerFilter : undefined,
        product: productFilter !== 'all' ? productFilter : undefined,
        q: q.trim() || undefined,
      });
      setData(res);
    } catch (e) {
      setError((e as Error).message || 'Could not load follow-ups.');
    } finally {
      setLoading(false);
    }
  }, [tab, ownerFilter, productFilter, q]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const openDetail = (fu: FollowUpRecord) => {
    setSelectedFu(fu);
    setEditRemarks(fu.remarks);
    setEditOutcome(fu.outcome);
    setEditLeadStatus(fu.leadStatus);
    setNextDate('');
    setNextTime('');
    setNextMethod(fu.method || 'Call');
    setNextRemarks('');
  };

  const handleUpdateFu = async (markStatus?: 'completed' | 'cancelled') => {
    if (!selectedFu) return;
    if (markStatus === 'completed' && !editOutcome.trim() && !editRemarks.trim()) {
      notify('Add an outcome or remarks before marking completed.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await followUpsApi.update(selectedFu.id, {
        remarks: editRemarks,
        outcome: editOutcome,
        status: markStatus || (selectedFu.status as 'scheduled' | 'completed' | 'cancelled'),
        ...(markStatus === 'completed' ? { updateLeadStatus: editLeadStatus } : {}),
        ...(nextDate
          ? {
              scheduleNextDate: nextDate,
              scheduleNextTime: nextTime,
              scheduleNextMethod: nextMethod,
              scheduleNextRemarks: nextRemarks,
            }
          : {}),
      });
      notify(
        res.nextFollowUp
          ? `Follow-up saved and next follow-up ${res.nextFollowUp.followUpCode} scheduled.`
          : markStatus === 'completed'
            ? 'Follow-up marked completed.'
            : 'Follow-up updated.',
      );
      setSelectedFu(null);
      await load();
      onDataChanged?.();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    if (!newLeadId || !newDate) {
      notify('Select a lead and follow-up date.', 'error');
      return;
    }
    setSaving(true);
    try {
      await followUpsApi.create({
        leadId: newLeadId,
        followUpDate: newDate,
        followUpTime: newTime,
        method: newMethod,
        remarks: newRemarks,
      });
      notify('Follow-up scheduled.');
      setCreateOpen(false);
      setNewLeadId('');
      setNewRemarks('');
      await load();
      onDataChanged?.();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const counts = data?.counts || {
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    noFollowUp: 0,
    completed: 0,
    cancelled: 0,
    totalOpen: 0,
  };

  const isSA = role === 'super_admin' || role === 'director' || role === 'marketing_manager';
  const isReadOnly = role === 'director';
  const selectableLeads = leads.filter((l) => (role === 'executive' ? l.status !== 'Won' : true));

  const tabs: Array<{ id: FollowUpTab; label: string; count: number; cls: string; icon: React.ReactNode }> = [
    { id: 'overdue', label: 'Overdue', count: counts.overdue, cls: 'text-red-700', icon: <AlertCircle className="w-3.5 h-3.5" /> },
    { id: 'due_today', label: 'Due Today', count: counts.dueToday, cls: 'text-amber-700', icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'upcoming', label: 'Upcoming', count: counts.upcoming, cls: 'text-blue-700', icon: <CalendarClock className="w-3.5 h-3.5" /> },
    { id: 'no_followup', label: 'No Follow-up', count: counts.noFollowUp, cls: 'text-slate-600', icon: <CalendarClock className="w-3.5 h-3.5" /> },
    { id: 'completed', label: 'Completed', count: counts.completed, cls: 'text-emerald-700', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Follow-ups</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Due Today ({data?.today || today()}) is tracked separately from Overdue. Scheduling a next follow-up always preserves prior history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {!isReadOnly && (
            <Button size="sm" onClick={() => { setCreateOpen(true); setNewLeadId(''); }}>
              <Plus className="w-3.5 h-3.5" />
              Schedule Follow-up
            </Button>
          )}
        </div>
      </div>

      {/* Classification Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {tabs.map((tItem) => {
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              className={cn(
                'rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer',
                active
                  ? 'border-[var(--color-brand)] bg-blue-50/70 shadow-xs'
                  : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <div className={cn('flex items-center gap-1.5 text-xs font-semibold', tItem.cls)}>
                {tItem.icon}
                <span className="truncate">{tItem.label}</span>
              </div>
              <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {tItem.count}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-end gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search lead, code, institute, phone, remarks…"
              className="pl-8 h-9 text-xs"
            />
          </div>
          {isSA && (
            <FieldLabel className="w-[170px]">
              <span>Executive</span>
              <SelectNative value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="h-9 text-xs">
                <option value="all">All executives</option>
                {owners.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </SelectNative>
            </FieldLabel>
          )}
          <FieldLabel className="w-[170px]">
            <span>Product</span>
            <SelectNative value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All products</option>
              {products.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </SelectNative>
          </FieldLabel>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* List */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'no_followup' ? (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="text-left px-4 py-2.5">Lead ID</th>
                  <th className="text-left px-3 py-2.5">Name / Institute</th>
                  <th className="text-left px-3 py-2.5">Phone</th>
                  <th className="text-left px-3 py-2.5">Product</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-left px-3 py-2.5">Owner</th>
                  <th className="text-right px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="text-center py-10 text-slate-400">Loading…</td></tr>
                ) : !data?.noFollowUpLeads.length ? (
                  <tr><td colSpan={7} className="text-center py-10 text-slate-400">All open leads have a follow-up scheduled.</td></tr>
                ) : (
                  data.noFollowUpLeads.map((l) => (
                    <tr key={l.leadId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-700">{l.leadToken}</td>
                      <td className="px-3 py-2.5">
                        <button type="button" onClick={() => onOpenLead(l.leadId)} className="font-semibold text-slate-900 hover:text-[var(--color-brand)] cursor-pointer text-left">
                          {l.leadName}
                        </button>
                        {l.leadInstitute && <div className="text-[11px] text-slate-500">{l.leadInstitute}</div>}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">{l.leadPhone || '—'}</td>
                      <td className="px-3 py-2.5">{l.leadProduct || '—'}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={l.leadStatus} /></td>
                      <td className="px-3 py-2.5">{l.leadOwner || '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        {!isReadOnly && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setNewLeadId(l.leadId);
                              setNewDate(data?.today || today());
                              setCreateOpen(true);
                            }}
                          >
                            Schedule
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="text-left px-4 py-2.5">Code</th>
                  <th className="text-left px-3 py-2.5">Lead</th>
                  <th className="text-left px-3 py-2.5">Date / Time</th>
                  <th className="text-left px-3 py-2.5">Method</th>
                  <th className="text-left px-3 py-2.5">Remarks / Outcome</th>
                  <th className="text-left px-3 py-2.5">Lead Status</th>
                  <th className="text-left px-3 py-2.5">Owner</th>
                  <th className="text-right px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">Loading…</td></tr>
                ) : !data?.followUps.length ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">No follow-ups in this tab.</td></tr>
                ) : (
                  data.followUps.map((f) => (
                    <tr key={f.id} onClick={() => openDetail(f)} className="hover:bg-slate-50 cursor-pointer">
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-700 whitespace-nowrap">{f.followUpCode}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{f.leadName}</div>
                        <div className="text-[11px] text-slate-500">{[f.leadToken, f.leadInstitute].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        <div className={cn('font-semibold', f.bucket === 'overdue' ? 'text-red-600' : f.bucket === 'due_today' ? 'text-amber-700' : 'text-slate-800')}>
                          {fmtD(f.followUpDate)}
                        </div>
                        {f.followUpTime && <div className="text-[11px] text-slate-500">{f.followUpTime}</div>}
                      </td>
                      <td className="px-3 py-2.5">{f.method}</td>
                      <td className="px-3 py-2.5 max-w-[260px]">
                        {f.outcome && <div className="font-semibold text-emerald-700">{f.outcome}</div>}
                        <div className="text-slate-600 truncate">{f.remarks || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5"><StatusBadge status={f.leadStatus} /></td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{f.executiveName || f.leadOwner || '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); openDetail(f); }}>
                          {f.status === 'completed' ? 'View' : 'Manage'}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Follow-up Detail Drawer */}
      {selectedFu && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end"
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedFu(null); }}
        >
          <div className="w-full max-w-[520px] bg-white h-full overflow-y-auto shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <div className="font-mono text-xs text-slate-500">{selectedFu.followUpCode} · {selectedFu.leadToken}</div>
                <h2 className="font-display text-lg font-bold text-slate-900">{selectedFu.leadName}</h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  {fmtD(selectedFu.followUpDate)}{selectedFu.followUpTime ? ` at ${selectedFu.followUpTime}` : ''} · {selectedFu.method} · Status: <b>{selectedFu.status}</b>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedFu(null)}><X className="w-4 h-4" /></Button>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
              <div>
                <div className="font-semibold text-slate-800">{selectedFu.leadInstitute || 'No institute'}</div>
                <div className="text-slate-500">{selectedFu.leadPhone} · {selectedFu.leadProduct || 'No product'}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => onOpenLead(selectedFu.leadId)}>Open Lead</Button>
            </div>

            <div className="space-y-3">
              <FieldLabel>
                <span>Remarks</span>
                <Textarea value={editRemarks} onChange={(e) => setEditRemarks(e.target.value)} disabled={isReadOnly} className="min-h-[70px]" />
              </FieldLabel>
              <FieldLabel>
                <span>Outcome</span>
                <Input value={editOutcome} onChange={(e) => setEditOutcome(e.target.value)} disabled={isReadOnly} placeholder="e.g. Requested quotation, Callback promised…" />
              </FieldLabel>
              {selectedFu.status === 'scheduled' && !isReadOnly && (
                <>
                  <FieldLabel>
                    <span>Update Lead Status (when completing)</span>
                    <SelectNative value={editLeadStatus} onChange={(e) => setEditLeadStatus(e.target.value)}>
                      {STATUS_NAMES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </SelectNative>
                  </FieldLabel>

                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-900">Schedule Next Follow-up (creates a new record)</div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <FieldLabel>
                        <span>Next Date</span>
                        <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} className="bg-white" />
                      </FieldLabel>
                      <FieldLabel>
                        <span>Time</span>
                        <Input type="time" value={nextTime} onChange={(e) => setNextTime(e.target.value)} className="bg-white" />
                      </FieldLabel>
                    </div>
                    <FieldLabel>
                      <span>Method</span>
                      <SelectNative value={nextMethod} onChange={(e) => setNextMethod(e.target.value)} className="bg-white">
                        {ACTIVITY_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </SelectNative>
                    </FieldLabel>
                    <FieldLabel>
                      <span>Next Remarks</span>
                      <Input value={nextRemarks} onChange={(e) => setNextRemarks(e.target.value)} placeholder="Agenda for next call" className="bg-white" />
                    </FieldLabel>
                  </div>
                </>
              )}
            </div>

            {selectedFu.completedAt && (
              <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                Completed by <b>{selectedFu.completedByName || '—'}</b> on {fmtD(selectedFu.completedAt)}.
              </div>
            )}

            {!isReadOnly && (
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
                <Button variant="outline" onClick={() => void handleUpdateFu()} disabled={saving}>Save Remarks</Button>
                {selectedFu.status === 'scheduled' && (
                  <Button onClick={() => void handleUpdateFu('completed')} disabled={saving}>
                    <CheckCircle2 className="w-4 h-4" />
                    {nextDate ? 'Complete & Schedule Next' : 'Mark Completed'}
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Schedule New Follow-up Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setCreateOpen(false); }}
        >
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Schedule Follow-up</h3>
              <Button variant="ghost" size="icon" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></Button>
            </div>
            <div className="space-y-3">
              <FieldLabel>
                <span>Lead *</span>
                <SelectNative value={newLeadId} onChange={(e) => setNewLeadId(e.target.value)}>
                  <option value="">Select lead…</option>
                  {selectableLeads.map((l) => (
                    <option key={l.id} value={l.id}>{l.token ? `${l.token} — ` : ''}{l.name}{l.institute ? ` (${l.institute})` : ''}</option>
                  ))}
                </SelectNative>
              </FieldLabel>
              <div className="grid grid-cols-2 gap-3">
                <FieldLabel>
                  <span>Date *</span>
                  <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
                </FieldLabel>
                <FieldLabel>
                  <span>Time</span>
                  <Input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
                </FieldLabel>
              </div>
              <FieldLabel>
                <span>Method</span>
                <SelectNative value={newMethod} onChange={(e) => setNewMethod(e.target.value)}>
                  {ACTIVITY_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Remarks</span>
                <Textarea value={newRemarks} onChange={(e) => setNewRemarks(e.target.value)} placeholder="Purpose of follow-up…" />
              </FieldLabel>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button onClick={() => void handleCreate()} disabled={saving}>Schedule</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
