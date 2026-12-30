import * as React from 'react';
import {
  Activity,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ACTIVITY_CHANNELS, STATUS_NAMES } from '@/src/lib/config';
import type { Lead } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import {
  activitiesApi,
  type ActivityFeedFilterOptions,
  type ActivityFeedItem,
} from '@/src/services/activitiesApi';
import { cn, fmtD, today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';
import { StatusBadge } from '@/src/components/ui/crm-badges';

const ACTIVITY_TYPE_META: Record<string, { label: string; cls: string }> = {
  lead_created: { label: 'Lead Created', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  lead_imported: { label: 'Lead Imported', cls: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  lead_assigned: { label: 'Assigned', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  lead_reassigned: { label: 'Reassigned', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  lead_field_changed: { label: 'Field Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  lead_info_updated: { label: 'Lead Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  phone_updated: { label: 'Phone Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  email_updated: { label: 'Email Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  campaign_updated: { label: 'Campaign Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  product_updated: { label: 'Product Updated', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  owner_updated: { label: 'Owner Updated', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  lead_status_changed: { label: 'Status Changed', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  lead_won: { label: 'Lead Won', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  lead_archived: { label: 'Archived', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
  lead_restored: { label: 'Restored', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  followup_created: { label: 'Follow-up Created', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  followup_updated: { label: 'Follow-up Updated', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  followup_completed: { label: 'Follow-up Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  meeting_created: { label: 'Meeting Created', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  meeting_updated: { label: 'Meeting Updated', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  visit_created: { label: 'Visit Created', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  visit_updated: { label: 'Visit Updated', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  remarks_added: { label: 'Remarks Added', cls: 'bg-slate-50 text-slate-700 border-slate-200' },
};

function formatActivityType(t?: string): { label: string; cls: string } {
  if (!t) return { label: 'Activity', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  return ACTIVITY_TYPE_META[t] || {
    label: t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

function fmtRole(r?: string): string {
  if (!r) return '';
  return ROLES[r as UserRole]?.label || r.replace(/_/g, ' ');
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function startOfWeekIso(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function startOfMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function fmtDateTimeTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ActivitiesPageProps {
  leads: Lead[];
  role: UserRole;
  owners: string[];
  onOpenLead: (id: string) => void;
  onDataChanged?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function ActivitiesPage({
  leads,
  role,
  owners,
  onOpenLead,
  onDataChanged,
  onNotify,
}: ActivitiesPageProps) {
  const [channel, setChannel] = React.useState('all');
  const [employee, setEmployee] = React.useState('all');
  const [actorRole, setActorRole] = React.useState('all');
  const [product, setProduct] = React.useState('all');
  const [campaign, setCampaign] = React.useState('all');
  const [sheetName, setSheetName] = React.useState('all');
  const [activityType, setActivityType] = React.useState('all');
  const [leadStatus, setLeadStatus] = React.useState('all');
  const [datePreset, setDatePreset] = React.useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'>('all');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [q, setQ] = React.useState('');
  const [items, setItems] = React.useState<ActivityFeedItem[]>([]);
  const [summary, setSummary] = React.useState<{ total: number; byChannel: Record<string, number> }>({ total: 0, byChannel: {} });
  const [filterOptions, setFilterOptions] = React.useState<ActivityFeedFilterOptions>({
    employees: [],
    roles: [],
    products: [],
    campaigns: [],
    sheets: [],
    activityTypes: [],
    statuses: [],
  });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [leadId, setLeadId] = React.useState('');
  const [newCh, setNewCh] = React.useState<string>('Call');
  const [newDate, setNewDate] = React.useState(today());
  const [newStatus, setNewStatus] = React.useState('');
  const [newOutcome, setNewOutcome] = React.useState('');
  const [newNextDate, setNewNextDate] = React.useState('');
  const [newScheduleFu, setNewScheduleFu] = React.useState(false);
  const [newText, setNewText] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const [editing, setEditing] = React.useState<ActivityFeedItem | null>(null);
  const [editText, setEditText] = React.useState('');
  const [editOutcome, setEditOutcome] = React.useState('');

  const isSA = role === 'super_admin' || role === 'director' || role === 'marketing_manager';
  const isReadOnly = role === 'director';
  const selectableLeads = leads.filter((l) => (role === 'executive' ? l.status !== 'Won' : true));

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    if (onNotify) onNotify(msg, type);
  };

  const applyPreset = (preset: 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom') => {
    setDatePreset(preset);
    if (preset === 'all') {
      setFrom('');
      setTo('');
    } else if (preset === 'today') {
      const t = today();
      setFrom(t);
      setTo(t);
    } else if (preset === 'yesterday') {
      const y = isoDateOffset(-1);
      setFrom(y);
      setTo(y);
    } else if (preset === 'week') {
      setFrom(startOfWeekIso());
      setTo(today());
    } else if (preset === 'month') {
      setFrom(startOfMonthIso());
      setTo(today());
    }
  };

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await activitiesApi.list({
        channel: channel !== 'all' ? channel : undefined,
        employee: employee !== 'all' ? employee : undefined,
        role: actorRole !== 'all' ? actorRole : undefined,
        product: product !== 'all' ? product : undefined,
        campaign: campaign !== 'all' ? campaign : undefined,
        sheetName: sheetName !== 'all' ? sheetName : undefined,
        activityType: activityType !== 'all' ? activityType : undefined,
        leadStatus: leadStatus !== 'all' ? leadStatus : undefined,
        from: from || undefined,
        to: to || undefined,
        q: q.trim() || undefined,
      });
      setItems(res.activities);
      setSummary(res.summary);
      if (res.filterOptions) setFilterOptions(res.filterOptions);
    } catch (e) {
      setError((e as Error).message || 'Could not load activity log.');
    } finally {
      setLoading(false);
    }
  }, [channel, employee, actorRole, product, campaign, sheetName, activityType, leadStatus, from, to, q]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const groupedItems = React.useMemo(() => {
    const groups: Array<{ date: string; entries: ActivityFeedItem[] }> = [];
    const byDate = new Map<string, ActivityFeedItem[]>();
    for (const item of items) {
      const key = item.at || (item.createdAt || '').slice(0, 10) || 'Unknown';
      const arr = byDate.get(key) || [];
      arr.push(item);
      byDate.set(key, arr);
    }
    const sortedDates = Array.from(byDate.keys()).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
    for (const date of sortedDates) {
      groups.push({ date, entries: byDate.get(date) || [] });
    }
    return groups;
  }, [items]);

  const employeeList = filterOptions.employees.length > 0 ? filterOptions.employees : owners;

  const handleCreate = async () => {
    if (!leadId || !newText.trim()) {
      notify('Select a lead and enter activity remarks.', 'error');
      return;
    }
    setSaving(true);
    try {
      // Idempotent client key prevents duplicate saves on double-click
      const key = `ui-act:${leadId}:${newCh}:${newDate}:${newText.trim().slice(0, 60)}`;
      await activitiesApi.create({
        leadId,
        channel: newCh,
        date: newDate,
        status: newStatus || undefined,
        outcome: newOutcome,
        nextActionDate: newNextDate,
        scheduleFollowUp: newScheduleFu,
        text: newText.trim(),
        sourceEventKey: key,
      });
      notify('Activity logged.');
      setCreateOpen(false);
      setLeadId('');
      setNewText('');
      setNewOutcome('');
      setNewNextDate('');
      setNewStatus('');
      setNewScheduleFu(false);
      await load();
      onDataChanged?.();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing || !editText.trim()) return;
    setSaving(true);
    try {
      await activitiesApi.update(editing.id, {
        text: editText.trim(),
        outcome: editOutcome,
      });
      notify('Activity updated.');
      setEditing(null);
      await load();
      onDataChanged?.();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Lead Activity</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSA
              ? 'Organization-wide chronological log of calls, WhatsApps, emails, meetings, demos, visits, and updates.'
              : 'Chronological activity log for your assigned leads.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {!isReadOnly && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Log Activity
            </Button>
          )}
        </div>
      </div>

      {/* Channel summary chips */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setChannel('all')}
          className={cn(
            'rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer',
            channel === 'all' ? 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50',
          )}
        >
          All ({summary.total})
        </button>
        {ACTIVITY_CHANNELS.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setChannel(ch)}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer',
              channel === ch ? 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50',
            )}
          >
            {ch} ({summary.byChannel[ch] || 0})
          </button>
        ))}
      </div>

      {/* Date Preset Buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: 'All Dates' },
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'week', label: 'This Week' },
            { id: 'month', label: 'This Month' },
            { id: 'custom', label: 'Custom Range' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className={cn(
              'rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors',
              datePreset === p.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 space-y-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search remarks, lead, old/new value, sheet, user…"
                className="pl-8 h-9 text-xs"
              />
            </div>
            <FieldLabel className="w-[155px]">
              <span>Activity Type</span>
              <SelectNative value={activityType} onChange={(e) => setActivityType(e.target.value)} className="h-9 text-xs">
                <option value="all">All types</option>
                {(filterOptions.activityTypes.length > 0 ? filterOptions.activityTypes : Object.keys(ACTIVITY_TYPE_META)).map((t) => (
                  <option key={t} value={t}>{formatActivityType(t).label}</option>
                ))}
              </SelectNative>
            </FieldLabel>
            <FieldLabel className="w-[140px]">
              <span>Lead Status</span>
              <SelectNative value={leadStatus} onChange={(e) => setLeadStatus(e.target.value)} className="h-9 text-xs">
                <option value="all">All statuses</option>
                {(filterOptions.statuses.length > 0 ? filterOptions.statuses : STATUS_NAMES).map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </SelectNative>
            </FieldLabel>
            {isSA && (
              <>
                <FieldLabel className="w-[155px]">
                  <span>Employee</span>
                  <SelectNative value={employee} onChange={(e) => setEmployee(e.target.value)} className="h-9 text-xs">
                    <option value="all">All employees</option>
                    {employeeList.map((o) => <option key={o} value={o}>{o}</option>)}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel className="w-[145px]">
                  <span>Role</span>
                  <SelectNative value={actorRole} onChange={(e) => setActorRole(e.target.value)} className="h-9 text-xs">
                    <option value="all">All roles</option>
                    {(filterOptions.roles.length > 0 ? filterOptions.roles : ['super_admin', 'executive', 'marketing_manager', 'seo_manager', 'director']).map((r) => (
                      <option key={r} value={r}>{fmtRole(r)}</option>
                    ))}
                  </SelectNative>
                </FieldLabel>
              </>
            )}
            <FieldLabel className="w-[150px]">
              <span>Product</span>
              <SelectNative value={product} onChange={(e) => setProduct(e.target.value)} className="h-9 text-xs">
                <option value="all">All products</option>
                {filterOptions.products.map((p) => <option key={p} value={p}>{p}</option>)}
              </SelectNative>
            </FieldLabel>
            <FieldLabel className="w-[150px]">
              <span>Campaign</span>
              <SelectNative value={campaign} onChange={(e) => setCampaign(e.target.value)} className="h-9 text-xs">
                <option value="all">All campaigns</option>
                {filterOptions.campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
              </SelectNative>
            </FieldLabel>
            <FieldLabel className="w-[175px]">
              <span>Source Sheet</span>
              <SelectNative value={sheetName} onChange={(e) => setSheetName(e.target.value)} className="h-9 text-xs">
                <option value="all">All sheets</option>
                {filterOptions.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </SelectNative>
            </FieldLabel>
            <FieldLabel className="w-[135px]">
              <span>From</span>
              <Input
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setDatePreset('custom');
                }}
                className="h-9 text-xs"
              />
            </FieldLabel>
            <FieldLabel className="w-[135px]">
              <span>To</span>
              <Input
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setDatePreset('custom');
                }}
                className="h-9 text-xs"
              />
            </FieldLabel>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                setChannel('all');
                setEmployee('all');
                setActorRole('all');
                setProduct('all');
                setCampaign('all');
                setSheetName('all');
                setActivityType('all');
                setLeadStatus('all');
                setQ('');
                applyPreset('all');
              }}
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Date-grouped Chronological Timeline (Newest First) */}
      {loading ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-slate-400">
            Loading activities…
          </CardContent>
        </Card>
      ) : groupedItems.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-slate-400">
            <div className="flex flex-col items-center gap-1.5">
              <Activity className="w-5 h-5 text-slate-300" />
              <span>No activities match these filters.</span>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {groupedItems.map((group) => (
            <Card key={group.date} className="overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">{fmtD(group.date)}</span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {group.entries.length} event{group.entries.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {group.entries.map((a) => {
                  const typeMeta = formatActivityType(a.activityType);
                  const prodLabel = a.productName || a.leadProduct;
                  const campLabel = a.campaignName || a.leadCampaign;
                  return (
                    <div key={a.id} className="px-4 py-3 hover:bg-slate-50/70 flex flex-col sm:flex-row sm:items-start gap-3 text-xs">
                      <div className="sm:w-[115px] shrink-0 tabular-nums">
                        <div className="font-mono text-[11px] font-semibold text-slate-500">{a.activityCode}</div>
                        <div className="text-[11px] text-slate-400">{fmtDateTimeTime(a.createdAt) || fmtD(a.at)}</div>
                        <span className="inline-block mt-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {a.channel}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold', typeMeta.cls)}>
                            {typeMeta.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenLead(a.leadId)}
                            className="font-semibold text-[var(--color-brand)] hover:underline cursor-pointer text-left"
                          >
                            {a.leadName}
                          </button>
                          <span className="font-mono text-[11px] text-slate-400">{a.leadToken}</span>
                          {a.statusChangedTo && <StatusBadge status={a.statusChangedTo} />}
                        </div>
                        <div className="text-slate-700 whitespace-pre-wrap">{a.text}</div>
                        {(a.oldValue || a.newValue) && (
                          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]">
                            <span className="text-slate-500 line-through">{a.oldValue || '—'}</span>
                            <span className="text-slate-400">→</span>
                            <span className="font-semibold text-slate-900">{a.newValue || '—'}</span>
                          </div>
                        )}
                        {a.outcome && (
                          <div className="text-[11px] font-semibold text-emerald-700">Outcome: {a.outcome}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 pt-0.5">
                          <span>
                            By <strong className="text-slate-700">{a.by || 'System'}</strong>
                            {a.actorRole ? ` (${fmtRole(a.actorRole)})` : ''}
                          </span>
                          {a.sourceSheetName && (
                            <span>
                              Sheet: <strong className="text-slate-700">{a.sourceSheetName}</strong>
                            </span>
                          )}
                          {prodLabel && (
                            <span>
                              Product: <strong className="text-slate-700">{prodLabel}</strong>
                            </span>
                          )}
                          {campLabel && (
                            <span>
                              Campaign: <strong className="text-slate-700">{campLabel}</strong>
                            </span>
                          )}
                          {a.nextActionDate && (
                            <span className="tabular-nums">Next: {fmtD(a.nextActionDate)}</span>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">
                        {!isReadOnly && !(role === 'executive' && a.leadStatus === 'Won') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditing(a);
                              setEditText(a.text);
                              setEditOutcome(a.outcome);
                            }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Log Activity Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setCreateOpen(false); }}>
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Log Lead Activity</h3>
              <Button variant="ghost" size="icon" onClick={() => setCreateOpen(false)}><X className="w-4 h-4" /></Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldLabel className="sm:col-span-2">
                <span>Lead *</span>
                <SelectNative value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                  <option value="">Select lead…</option>
                  {selectableLeads.map((l) => (
                    <option key={l.id} value={l.id}>{l.token ? `${l.token} — ` : ''}{l.name}{l.institute ? ` (${l.institute})` : ''}</option>
                  ))}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Activity Type</span>
                <SelectNative value={newCh} onChange={(e) => setNewCh(e.target.value)}>
                  {ACTIVITY_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Date</span>
                <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
              </FieldLabel>
              <FieldLabel>
                <span>Outcome</span>
                <Input value={newOutcome} onChange={(e) => setNewOutcome(e.target.value)} placeholder="e.g. Interested, No answer" />
              </FieldLabel>
              <FieldLabel>
                <span>Update Lead Status (optional)</span>
                <SelectNative value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                  <option value="">Keep current status</option>
                  {STATUS_NAMES.map((s) => <option key={s} value={s}>{s}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel className="sm:col-span-2">
                <span>Remarks *</span>
                <Textarea value={newText} onChange={(e) => setNewText(e.target.value)} placeholder="What was discussed?" className="min-h-[80px]" />
              </FieldLabel>
              <FieldLabel>
                <span>Next Action Date (optional)</span>
                <Input type="date" value={newNextDate} onChange={(e) => setNewNextDate(e.target.value)} />
              </FieldLabel>
              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={newScheduleFu} onChange={(e) => setNewScheduleFu(e.target.checked)} disabled={!newNextDate} />
                  Also create Follow-up entry
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button onClick={() => void handleCreate()} disabled={saving}>Save Activity</Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Activity Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setEditing(null); }}>
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Edit Activity ({editing.activityCode})</h3>
              <Button variant="ghost" size="icon" onClick={() => setEditing(null)}><X className="w-4 h-4" /></Button>
            </div>
            <FieldLabel>
              <span>Outcome</span>
              <Input value={editOutcome} onChange={(e) => setEditOutcome(e.target.value)} />
            </FieldLabel>
            <FieldLabel>
              <span>Remarks</span>
              <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} className="min-h-[90px]" />
            </FieldLabel>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={() => void handleSaveEdit()} disabled={saving}>Save Changes</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
