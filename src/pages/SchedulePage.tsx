import * as React from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  History,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Video,
  X,
} from 'lucide-react';
import type { UserRole } from '@/src/lib/roles';
import {
  SCHEDULE_OUTCOMES,
  SCHEDULE_STATUSES,
  scheduleApi,
  type CalendarEvent,
  type MeetingRecord,
  type ScheduleOptions,
  type ScheduleOversight,
  type VisitRecord,
} from '@/src/services/scheduleApi';
import { cn, fmtD, today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';

interface SchedulePageProps {
  role: UserRole;
  activeTab: 'meetings' | 'visits' | 'calendar';
  onTabChange: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onOpenLead: (id: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

function statusPillClass(st: string) {
  switch (st) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Confirmed':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Planned':
    case 'Due Today':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Missed':
    case 'Overdue':
    case 'Cancelled':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Rescheduled':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function SchedulePage({
  role,
  activeTab,
  onTabChange,
  onOpenLead,
  onNotify,
}: SchedulePageProps) {
  const isSA = role === 'super_admin' || role === 'director' || role === 'marketing_manager';
  const canEdit = role === 'super_admin' || role === 'executive' || role === 'marketing_manager';

  const [options, setOptions] = React.useState<ScheduleOptions>({ leads: [], executives: [], products: [], institutions: [] });
  const [oversight, setOversight] = React.useState<ScheduleOversight | null>(null);
  const [meetings, setMeetings] = React.useState<MeetingRecord[]>([]);
  const [visits, setVisits] = React.useState<VisitRecord[]>([]);
  const [calEvents, setCalEvents] = React.useState<CalendarEvent[]>([]);
  const [calToday, setCalToday] = React.useState(today());
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  // Shared filters
  const [q, setQ] = React.useState('');
  const [ownerFilter, setOwnerFilter] = React.useState('all');
  const [productFilter, setProductFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [missingOutcomeOnly, setMissingOutcomeOnly] = React.useState(false);

  // Calendar state
  const [calView, setCalView] = React.useState<'month' | 'week' | 'day' | 'list'>('month');
  const [calType, setCalType] = React.useState('all');
  const [calAnchor, setCalAnchor] = React.useState(today());
  const [selectedEvent, setSelectedEvent] = React.useState<CalendarEvent | null>(null);

  // Modals
  const [meetingModal, setMeetingModal] = React.useState<{ open: boolean; editing: MeetingRecord | null }>({ open: false, editing: null });
  const [visitModal, setVisitModal] = React.useState<{ open: boolean; editing: VisitRecord | null }>({ open: false, editing: null });
  const [historyModal, setHistoryModal] = React.useState<{ open: boolean; title: string; entries: any[] }>({ open: false, title: '', entries: [] });
  const [saving, setSaving] = React.useState(false);

  // Forms
  const [mForm, setMForm] = React.useState<Record<string, string>>({});
  const [vForm, setVForm] = React.useState<Record<string, string>>({});

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    if (onNotify) onNotify(msg, type);
  };

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [opts, mtgs, vsts, cal] = await Promise.all([
        scheduleApi.options(),
        scheduleApi.listMeetings({
          owner: ownerFilter !== 'all' ? ownerFilter : undefined,
          product: productFilter !== 'all' ? productFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          missingOutcome: missingOutcomeOnly || undefined,
          q: q.trim() || undefined,
        }),
        scheduleApi.listVisits({
          owner: ownerFilter !== 'all' ? ownerFilter : undefined,
          product: productFilter !== 'all' ? productFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          missingOutcome: missingOutcomeOnly || undefined,
          q: q.trim() || undefined,
        }),
        scheduleApi.calendar({
          eventType: calType,
          owner: ownerFilter !== 'all' ? ownerFilter : undefined,
          product: productFilter !== 'all' ? productFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
      ]);
      setOptions(opts);
      setMeetings(mtgs.meetings);
      setVisits(vsts.visits);
      setCalEvents(cal.events);
      setCalToday(cal.today);
      if (isSA) {
        const ov = await scheduleApi.oversight().catch(() => null);
        setOversight(ov);
      }
    } catch (e) {
      setError((e as Error).message || 'Could not load schedule data.');
    } finally {
      setLoading(false);
    }
  }, [ownerFilter, productFilter, statusFilter, missingOutcomeOnly, q, calType, isSA]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openMeetingForm = (m?: MeetingRecord) => {
    setMForm(
      m
        ? {
            title: m.title,
            leadId: m.leadId || '',
            institutionName: m.institutionName,
            contactPerson: m.contactPerson,
            contactPhone: m.contactPhone,
            meetingType: m.meetingType,
            meetingDate: m.meetingDate,
            startTime: m.startTime,
            endTime: m.endTime,
            mode: m.mode,
            location: m.location,
            meetLink: m.meetLink,
            ownerName: m.ownerName,
            productName: m.productName,
            agenda: m.agenda,
            remarks: m.remarks,
            status: m.status,
            outcome: m.outcome,
            outcomeOverrideReason: m.outcomeOverrideReason,
            nextAction: m.nextAction,
            nextFollowUpDate: m.nextFollowUpDate,
          }
        : {
            title: '',
            leadId: '',
            institutionName: '',
            contactPerson: '',
            contactPhone: '',
            meetingType: 'Demo',
            meetingDate: calToday,
            startTime: '11:00',
            endTime: '11:45',
            mode: 'Online',
            location: '',
            meetLink: '',
            ownerName: '',
            productName: '',
            agenda: '',
            remarks: '',
            status: 'Planned',
            outcome: '',
            outcomeOverrideReason: '',
            nextAction: '',
            nextFollowUpDate: '',
          },
    );
    setMeetingModal({ open: true, editing: m || null });
  };

  const openVisitForm = (v?: VisitRecord) => {
    setVForm(
      v
        ? {
            title: v.title,
            leadId: v.leadId || '',
            institutionName: v.institutionName,
            contactPerson: v.contactPerson,
            contactNumber: v.contactNumber,
            area: v.area,
            city: v.city,
            fullAddress: v.fullAddress,
            visitReason: v.visitReason,
            visitDate: v.visitDate,
            startTime: v.startTime,
            endTime: v.endTime,
            ownerName: v.ownerName,
            productName: v.productName,
            peopleMet: v.peopleMet,
            remarks: v.remarks,
            status: v.status,
            outcome: v.outcome,
            outcomeOverrideReason: v.outcomeOverrideReason,
            nextAction: v.nextAction,
            nextFollowUpDate: v.nextFollowUpDate,
            supportingNotes: v.supportingNotes,
          }
        : {
            title: '',
            leadId: '',
            institutionName: '',
            contactPerson: '',
            contactNumber: '',
            area: '',
            city: '',
            fullAddress: '',
            visitReason: 'Institutional Demo / Presentation',
            visitDate: calToday,
            startTime: '10:30',
            endTime: '12:00',
            ownerName: '',
            productName: '',
            peopleMet: '',
            remarks: '',
            status: 'Planned',
            outcome: '',
            outcomeOverrideReason: '',
            nextAction: '',
            nextFollowUpDate: '',
            supportingNotes: '',
          },
    );
    setVisitModal({ open: true, editing: v || null });
  };

  const saveMeeting = async () => {
    if (!mForm.title?.trim() || !mForm.meetingDate) {
      notify('Title and meeting date are required.', 'error');
      return;
    }
    if (mForm.meetLink && !isSafeHttpsUrl(mForm.meetLink)) {
      notify('Google Meet link must start with https://', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...mForm,
        leadId: mForm.leadId || null,
      };
      if (meetingModal.editing) {
        await scheduleApi.updateMeeting(meetingModal.editing.id, payload);
        notify('Meeting updated.');
      } else {
        await scheduleApi.createMeeting(payload);
        notify('Meeting scheduled.');
      }
      setMeetingModal({ open: false, editing: null });
      await loadAll();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveVisit = async () => {
    if (!vForm.title?.trim() || !vForm.visitDate) {
      notify('Title and visit date are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...vForm,
        leadId: vForm.leadId || null,
      };
      if (visitModal.editing) {
        await scheduleApi.updateVisit(visitModal.editing.id, payload);
        notify('Visit updated.');
      } else {
        await scheduleApi.createVisit(payload);
        notify('Visit scheduled.');
      }
      setVisitModal({ open: false, editing: null });
      await loadAll();
    } catch (e) {
      notify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (kind: 'meeting' | 'visit', id: string, code: string) => {
    try {
      const res = kind === 'meeting'
        ? await scheduleApi.meetingHistory(id)
        : await scheduleApi.visitHistory(id);
      setHistoryModal({ open: true, title: `${code} History`, entries: res.history });
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };

  // Calendar grid helpers
  const monthDays = React.useMemo(() => {
    const [y, m] = calAnchor.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const startDow = first.getUTCDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<{ date: string; inMonth: boolean }> = [];
    for (let i = startDow; i > 0; i--) {
      const dt = new Date(Date.UTC(y, m - 1, 1 - i));
      cells.push({ date: dt.toISOString().slice(0, 10), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const next = addDaysIso(cells[cells.length - 1].date, 1);
      cells.push({ date: next, inMonth: false });
    }
    return cells;
  }, [calAnchor]);

  const weekDays = React.useMemo(() => {
    const [y, m, d] = calAnchor.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = dt.getUTCDay();
    const diffMon = dow === 0 ? -6 : 1 - dow;
    const mon = addDaysIso(calAnchor, diffMon);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(mon, i));
  }, [calAnchor]);

  const shiftAnchor = (dir: -1 | 1) => {
    if (calView === 'day') setCalAnchor((a) => addDaysIso(a, dir));
    else if (calView === 'week') setCalAnchor((a) => addDaysIso(a, dir * 7));
    else {
      const [y, m] = calAnchor.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1 + dir, 1));
      setCalAnchor(dt.toISOString().slice(0, 10));
    }
  };

  const eventChipCls = (type: CalendarEvent['type']) =>
    type === 'followup'
      ? 'bg-blue-100 text-blue-800 border-blue-300'
      : type === 'meeting'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
        : 'bg-orange-100 text-orange-800 border-orange-300';

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Meetings, Visits &amp; Calendar</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Shared central schedule across Executive and Super Admin portals. Manual Google Meet links only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          {canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={() => openVisitForm()}>
                <MapPin className="w-3.5 h-3.5" />
                New Visit
              </Button>
              <Button size="sm" onClick={() => openMeetingForm()}>
                <Plus className="w-3.5 h-3.5" />
                New Meeting
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Super Admin Oversight KPI Strip */}
      {isSA && oversight && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {[
            { label: 'Upcoming Meetings', val: oversight.totals.meetingsUpcoming, cls: 'text-blue-700' },
            { label: 'Completed Meetings', val: oversight.totals.meetingsCompleted, cls: 'text-emerald-700' },
            { label: 'Upcoming Visits', val: oversight.totals.visitsUpcoming, cls: 'text-teal-700' },
            { label: 'Completed Visits', val: oversight.totals.visitsCompleted, cls: 'text-emerald-700' },
            { label: 'Missing Outcomes', val: oversight.totals.missingOutcomes, cls: oversight.totals.missingOutcomes ? 'text-red-600' : 'text-slate-600' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
              <div className="text-[11px] font-medium text-slate-500">{k.label}</div>
              <div className={cn('font-display text-2xl font-bold tabular-nums mt-0.5', k.cls)}>{k.val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Main Module Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 gap-1">
        {([
          { id: 'meetings', label: `Meetings (${meetings.length})`, icon: Video },
          { id: 'visits', label: `Visits (${visits.length})`, icon: MapPin },
          { id: 'calendar', label: `Calendar (${calEvents.length})`, icon: CalendarDays },
        ] as const).map((tItem) => {
          const Icon = tItem.icon;
          const active = activeTab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => onTabChange(tItem.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                active ? 'bg-[var(--color-brand)] text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-end gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, code, lead, institution…" className="pl-8 h-9 text-xs" />
          </div>
          {isSA && (
            <FieldLabel className="w-[155px]">
              <span>Executive</span>
              <SelectNative value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="h-9 text-xs">
                <option value="all">All executives</option>
                {options.executives.map((ex) => <option key={ex.id} value={ex.name}>{ex.name}</option>)}
              </SelectNative>
            </FieldLabel>
          )}
          <FieldLabel className="w-[155px]">
            <span>Product</span>
            <SelectNative value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All products</option>
              {options.products.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </SelectNative>
          </FieldLabel>
          <FieldLabel className="w-[140px]">
            <span>Status</span>
            <SelectNative value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All statuses</option>
              {SCHEDULE_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
            </SelectNative>
          </FieldLabel>
          {activeTab !== 'calendar' && isSA && (
            <label className="flex items-center gap-1.5 text-xs text-slate-700 pb-2 cursor-pointer">
              <input type="checkbox" checked={missingOutcomeOnly} onChange={(e) => setMissingOutcomeOnly(e.target.checked)} />
              Missing outcome only
            </label>
          )}
        </CardContent>
      </Card>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {/* MEETINGS TAB */}
      {activeTab === 'meetings' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="text-left px-4 py-2.5">Code / Title</th>
                  <th className="text-left px-3 py-2.5">Lead / Institution</th>
                  <th className="text-left px-3 py-2.5">Date &amp; Time</th>
                  <th className="text-left px-3 py-2.5">Mode / Meet Link</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-left px-3 py-2.5">Outcome</th>
                  <th className="text-left px-3 py-2.5">Owner</th>
                  <th className="text-right px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">Loading meetings…</td></tr>
                ) : meetings.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">No meetings found.</td></tr>
                ) : (
                  meetings.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-[11px] text-slate-500">{m.meetingCode}</div>
                        <div className="font-semibold text-slate-900">{m.title}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {m.leadId ? (
                          <button type="button" onClick={() => onOpenLead(m.leadId!)} className="font-semibold text-[var(--color-brand)] hover:underline cursor-pointer">
                            {m.leadName} ({m.leadToken})
                          </button>
                        ) : <span className="text-slate-600">{m.contactPerson || 'Institution-only'}</span>}
                        {m.institutionName && <div className="text-[11px] text-slate-500">{m.institutionName}</div>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        <div className="font-semibold">{fmtD(m.meetingDate)}</div>
                        <div className="text-[11px] text-slate-500">{[m.startTime, m.endTime].filter(Boolean).join(' – ') || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div>{m.mode}</div>
                        {m.meetLink && isSafeHttpsUrl(m.meetLink) && (
                          <a href={m.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-brand)] hover:underline mt-0.5">
                            Open Meet <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={cn('rounded-md border px-2 py-0.5 text-[11px] font-semibold', statusPillClass(m.status))}>{m.status}</span>
                      </td>
                      <td className="px-3 py-2.5">{m.outcome || (m.outcomeOverrideReason ? <span className="text-amber-700 italic">Note: {m.outcomeOverrideReason}</span> : '—')}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{m.ownerName || '—'}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => void openHistory('meeting', m.id, m.meetingCode)}><History className="w-3.5 h-3.5" /></Button>
                        {canEdit && <Button size="sm" variant="outline" onClick={() => openMeetingForm(m)}>Edit</Button>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* VISITS TAB */}
      {activeTab === 'visits' && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="text-left px-4 py-2.5">Code / Title</th>
                  <th className="text-left px-3 py-2.5">Lead / Institution</th>
                  <th className="text-left px-3 py-2.5">Date &amp; Time</th>
                  <th className="text-left px-3 py-2.5">Location</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-left px-3 py-2.5">Outcome</th>
                  <th className="text-left px-3 py-2.5">Owner</th>
                  <th className="text-right px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">Loading visits…</td></tr>
                ) : visits.length === 0 ? (
                  <tr><td colSpan={8} className="text-center py-10 text-slate-400">No visits found.</td></tr>
                ) : (
                  visits.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-[11px] text-slate-500">{v.visitCode}</div>
                        <div className="font-semibold text-slate-900">{v.title}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {v.leadId ? (
                          <button type="button" onClick={() => onOpenLead(v.leadId!)} className="font-semibold text-[var(--color-brand)] hover:underline cursor-pointer">
                            {v.leadName} ({v.leadToken})
                          </button>
                        ) : <span className="text-slate-600">{v.contactPerson || 'Institution-only'}</span>}
                        {v.institutionName && <div className="text-[11px] text-slate-500">{v.institutionName}</div>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                        <div className="font-semibold">{fmtD(v.visitDate)}</div>
                        <div className="text-[11px] text-slate-500">{[v.startTime, v.endTime].filter(Boolean).join(' – ') || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[200px] truncate">{[v.area, v.city].filter(Boolean).join(', ') || v.fullAddress || '—'}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={cn('rounded-md border px-2 py-0.5 text-[11px] font-semibold', statusPillClass(v.status))}>{v.status}</span>
                      </td>
                      <td className="px-3 py-2.5">{v.outcome || (v.outcomeOverrideReason ? <span className="text-amber-700 italic">Note: {v.outcomeOverrideReason}</span> : '—')}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{v.ownerName || '—'}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => void openHistory('visit', v.id, v.visitCode)}><History className="w-3.5 h-3.5" /></Button>
                        {canEdit && <Button size="sm" variant="outline" onClick={() => openVisitForm(v)}>Edit</Button>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* CALENDAR TAB */}
      {activeTab === 'calendar' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => shiftAnchor(-1)}><ChevronLeft className="w-4 h-4" /></Button>
              <Button size="sm" variant="outline" onClick={() => setCalAnchor(calToday)}>Today</Button>
              <Button size="sm" variant="outline" onClick={() => shiftAnchor(1)}><ChevronRight className="w-4 h-4" /></Button>
              <span className="font-display font-bold text-sm text-slate-900 ml-2">{calAnchor.slice(0, calView === 'month' ? 7 : 10)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SelectNative value={calType} onChange={(e) => setCalType(e.target.value)} className="h-8 text-xs w-auto">
                <option value="all">All events</option>
                <option value="followup">Follow-ups only</option>
                <option value="meeting">Meetings only</option>
                <option value="visit">Visits only</option>
              </SelectNative>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                {(['month', 'week', 'day', 'list'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setCalView(v)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer',
                      calView === v ? 'bg-white text-[var(--color-brand)] shadow-xs' : 'text-slate-600',
                    )}
                  >
                    {v === 'list' ? 'Agenda' : v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Blue – Follow-ups
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Green – Meetings
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" /> Orange – Visits
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'followup', label: 'Follow-ups' },
                  { id: 'meeting', label: 'Meetings' },
                  { id: 'visit', label: 'Visits' },
                ] as const
              ).map((chip) => {
                const active = calType === chip.id;
                const activeClass =
                  chip.id === 'followup'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : chip.id === 'meeting'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : chip.id === 'visit'
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-[var(--color-brand)] text-white border-[var(--color-brand)]';
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCalType(chip.id)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                      active
                        ? activeClass
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100',
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {calView === 'month' && (
            <Card className="overflow-hidden">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 text-center">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="py-2">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {monthDays.map((cell) => {
                  const dayEvents = calEvents.filter((ev) => ev.date === cell.date);
                  const isToday = cell.date === calToday;
                  return (
                    <div key={cell.date} className={cn('min-h-[96px] p-1.5 space-y-1', !cell.inMonth && 'bg-slate-50/60')}>
                      <div className={cn('text-[11px] font-semibold tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-full', isToday ? 'bg-[var(--color-brand)] text-white' : cell.inMonth ? 'text-slate-700' : 'text-slate-400')}>
                        {Number(cell.date.slice(8))}
                      </div>
                      <div className="space-y-0.5">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setSelectedEvent(ev)}
                            className={cn('w-full text-left truncate rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer', eventChipCls(ev.type))}
                          >
                            {ev.startTime ? `${ev.startTime} ` : ''}{ev.title}
                          </button>
                        ))}
                        {dayEvents.length > 3 && (
                          <div className="text-[10px] text-slate-500 pl-1">+{dayEvents.length - 3} more</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {calView === 'week' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
              {weekDays.map((dateStr) => {
                const dayEvents = calEvents.filter((ev) => ev.date === dateStr);
                return (
                  <Card key={dateStr} className={cn(dateStr === calToday && 'ring-2 ring-[var(--color-brand)]/40')}>
                    <CardContent className="p-2.5 space-y-1.5">
                      <div className="text-xs font-bold text-slate-800 border-b border-slate-100 pb-1">{fmtD(dateStr)}</div>
                      {dayEvents.length === 0 ? (
                        <div className="text-[11px] text-slate-400 py-3">No events</div>
                      ) : dayEvents.map((ev) => (
                        <button key={ev.id} type="button" onClick={() => setSelectedEvent(ev)} className={cn('w-full text-left rounded border p-1.5 text-[11px] cursor-pointer', eventChipCls(ev.type))}>
                          <div className="font-semibold truncate">{ev.title}</div>
                          <div className="text-[10px] opacity-80">{ev.startTime || ev.status}</div>
                        </button>
                      ))}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {calView === 'day' && (
            <Card>
              <CardContent className="p-4 space-y-2">
                <h3 className="font-display text-sm font-bold text-slate-900">{fmtD(calAnchor)}</h3>
                {calEvents.filter((e) => e.date === calAnchor).length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">No events scheduled on this day.</p>
                ) : calEvents.filter((e) => e.date === calAnchor).map((ev) => (
                  <button key={ev.id} type="button" onClick={() => setSelectedEvent(ev)} className="w-full text-left rounded-lg border border-slate-200 hover:bg-slate-50 p-3 flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={cn('rounded border px-2 py-0.5 text-[10px] font-bold uppercase', eventChipCls(ev.type))}>{ev.type}</span>
                        <span className="font-semibold text-sm text-slate-900">{ev.title}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{[ev.startTime, ev.location, ev.ownerName].filter(Boolean).join(' · ')}</div>
                    </div>
                    <span className={cn('rounded-md border px-2 py-0.5 text-[11px] font-semibold', statusPillClass(ev.status))}>{ev.status}</span>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {calView === 'list' && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="text-left px-4 py-2.5">Date / Time</th>
                      <th className="text-left px-3 py-2.5">Type</th>
                      <th className="text-left px-3 py-2.5">Event</th>
                      <th className="text-left px-3 py-2.5">Lead / Institute</th>
                      <th className="text-left px-3 py-2.5">Status</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {calEvents.length === 0 ? (
                      <tr><td colSpan={6} className="text-center py-8 text-slate-400">No events found.</td></tr>
                    ) : calEvents.map((ev) => (
                      <tr key={ev.id} onClick={() => setSelectedEvent(ev)} className="hover:bg-slate-50 cursor-pointer">
                        <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{fmtD(ev.date)} {ev.startTime}</td>
                        <td className="px-3 py-2.5"><span className={cn('rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase', eventChipCls(ev.type))}>{ev.type}</span></td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{ev.title}</td>
                        <td className="px-3 py-2.5">{ev.leadName || ev.institutionName || '—'}</td>
                        <td className="px-3 py-2.5"><span className={cn('rounded border px-2 py-0.5 text-[11px] font-semibold', statusPillClass(ev.status))}>{ev.status}</span></td>
                        <td className="px-3 py-2.5">{ev.ownerName || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Calendar Event Detail Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setSelectedEvent(null); }}>
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className={cn('rounded border px-2 py-0.5 text-[10px] font-bold uppercase', eventChipCls(selectedEvent.type))}>{selectedEvent.type} · {selectedEvent.eventCode}</span>
                <h3 className="font-display text-base font-bold text-slate-900 mt-1">{selectedEvent.title}</h3>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedEvent(null)}><X className="w-4 h-4" /></Button>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <div><b>Date:</b> {fmtD(selectedEvent.date)} {selectedEvent.startTime && `at ${selectedEvent.startTime}`}{selectedEvent.endTime ? ` – ${selectedEvent.endTime}` : ''}</div>
              <div><b>Status:</b> {selectedEvent.status}{selectedEvent.outcome ? ` · Outcome: ${selectedEvent.outcome}` : ''}</div>
              <div><b>Owner:</b> {selectedEvent.ownerName || '—'}</div>
              {selectedEvent.institutionName && <div><b>Institution:</b> {selectedEvent.institutionName}</div>}
              {selectedEvent.location && <div><b>Location / Method:</b> {selectedEvent.location}</div>}
              {selectedEvent.remarks && <div className="pt-1"><b>Remarks:</b> {selectedEvent.remarks}</div>}
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              {selectedEvent.meetLink && isSafeHttpsUrl(selectedEvent.meetLink) && (
                <a href={selectedEvent.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-blue-700">
                  Open Meet <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {selectedEvent.leadId && (
                <Button size="sm" variant="outline" onClick={() => { onOpenLead(selectedEvent.leadId!); setSelectedEvent(null); }}>
                  Open Lead
                </Button>
              )}
              {selectedEvent.type === 'meeting' && canEdit && (
                <Button size="sm" onClick={() => {
                  const found = meetings.find((m) => m.id === selectedEvent.sourceId);
                  setSelectedEvent(null);
                  if (found) openMeetingForm(found);
                }}>Edit Meeting</Button>
              )}
              {selectedEvent.type === 'visit' && canEdit && (
                <Button size="sm" onClick={() => {
                  const found = visits.find((v) => v.id === selectedEvent.sourceId);
                  setSelectedEvent(null);
                  if (found) openVisitForm(found);
                }}>Edit Visit</Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Meeting Create/Edit Modal */}
      {meetingModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setMeetingModal({ open: false, editing: null }); }}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">{meetingModal.editing ? `Edit Meeting (${meetingModal.editing.meetingCode})` : 'Schedule Meeting'}</h3>
              <Button variant="ghost" size="icon" onClick={() => setMeetingModal({ open: false, editing: null })}><X className="w-4 h-4" /></Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldLabel className="sm:col-span-2"><span>Title *</span><Input value={mForm.title || ''} onChange={(e) => setMForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. NBA Tool Product Demo" /></FieldLabel>
              <FieldLabel>
                <span>Related Lead (optional)</span>
                <SelectNative value={mForm.leadId || ''} onChange={(e) => {
                  const lid = e.target.value;
                  const found = options.leads.find((l) => l.id === lid);
                  setMForm((p) => ({
                    ...p,
                    leadId: lid,
                    ...(found ? { institutionName: found.institute || p.institutionName, contactPerson: found.name || p.contactPerson, contactPhone: found.phone || p.contactPhone, productName: found.product || p.productName } : {}),
                  }));
                }}>
                  <option value="">No lead (institution-only)</option>
                  {options.leads.map((l) => <option key={l.id} value={l.id}>{l.token ? `${l.token} — ` : ''}{l.name}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel><span>Institution / Organisation</span><Input value={mForm.institutionName || ''} onChange={(e) => setMForm((p) => ({ ...p, institutionName: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Contact Person</span><Input value={mForm.contactPerson || ''} onChange={(e) => setMForm((p) => ({ ...p, contactPerson: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Contact Phone</span><Input value={mForm.contactPhone || ''} onChange={(e) => setMForm((p) => ({ ...p, contactPhone: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Date *</span><Input type="date" value={mForm.meetingDate || ''} onChange={(e) => setMForm((p) => ({ ...p, meetingDate: e.target.value }))} /></FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel><span>Start</span><Input type="time" value={mForm.startTime || ''} onChange={(e) => setMForm((p) => ({ ...p, startTime: e.target.value }))} /></FieldLabel>
                <FieldLabel><span>End</span><Input type="time" value={mForm.endTime || ''} onChange={(e) => setMForm((p) => ({ ...p, endTime: e.target.value }))} /></FieldLabel>
              </div>
              <FieldLabel>
                <span>Mode</span>
                <SelectNative value={mForm.mode || 'Online'} onChange={(e) => setMForm((p) => ({ ...p, mode: e.target.value }))}>
                  <option value="Online">Online</option>
                  <option value="In-person">In-person</option>
                  <option value="Other">Other</option>
                </SelectNative>
              </FieldLabel>
              <FieldLabel><span>Meeting Type</span><Input value={mForm.meetingType || ''} onChange={(e) => setMForm((p) => ({ ...p, meetingType: e.target.value }))} /></FieldLabel>
              <FieldLabel className="sm:col-span-2"><span>Manual Google Meet Link (https:// only)</span><Input type="url" value={mForm.meetLink || ''} onChange={(e) => setMForm((p) => ({ ...p, meetLink: e.target.value }))} placeholder="https://meet.google.com/xxx-xxxx-xxx" /></FieldLabel>
              <FieldLabel><span>Location</span><Input value={mForm.location || ''} onChange={(e) => setMForm((p) => ({ ...p, location: e.target.value }))} /></FieldLabel>
              <FieldLabel>
                <span>Product</span>
                <SelectNative value={mForm.productName || ''} onChange={(e) => setMForm((p) => ({ ...p, productName: e.target.value }))}>
                  <option value="">Select product…</option>
                  {options.products.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </SelectNative>
              </FieldLabel>
              {isSA && (
                <FieldLabel>
                  <span>Assigned Owner</span>
                  <SelectNative value={mForm.ownerName || ''} onChange={(e) => setMForm((p) => ({ ...p, ownerName: e.target.value }))}>
                    <option value="">Default (self)</option>
                    {options.executives.map((ex) => <option key={ex.id} value={ex.name}>{ex.name}</option>)}
                  </SelectNative>
                </FieldLabel>
              )}
              <FieldLabel>
                <span>Status</span>
                <SelectNative value={mForm.status || 'Planned'} onChange={(e) => setMForm((p) => ({ ...p, status: e.target.value }))}>
                  {SCHEDULE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Outcome (separate from status)</span>
                <SelectNative value={mForm.outcome || ''} onChange={(e) => setMForm((p) => ({ ...p, outcome: e.target.value }))}>
                  <option value="">— None yet —</option>
                  {SCHEDULE_OUTCOMES.map((o) => <option key={o} value={o}>{o}</option>)}
                </SelectNative>
              </FieldLabel>
              {mForm.status === 'Completed' && !mForm.outcome && (
                <FieldLabel className="sm:col-span-2"><span>Documented reason for no outcome *</span><Input value={mForm.outcomeOverrideReason || ''} onChange={(e) => setMForm((p) => ({ ...p, outcomeOverrideReason: e.target.value }))} placeholder="Explain why Completed has no outcome" /></FieldLabel>
              )}
              <FieldLabel className="sm:col-span-2"><span>Agenda / Remarks</span><Textarea value={mForm.remarks || ''} onChange={(e) => setMForm((p) => ({ ...p, remarks: e.target.value }))} /></FieldLabel>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" onClick={() => setMeetingModal({ open: false, editing: null })}>Cancel</Button>
              <Button onClick={() => void saveMeeting()} disabled={saving}>Save Meeting</Button>
            </div>
          </div>
        </div>
      )}

      {/* Visit Create/Edit Modal */}
      {visitModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setVisitModal({ open: false, editing: null }); }}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">{visitModal.editing ? `Edit Visit (${visitModal.editing.visitCode})` : 'Schedule Visit'}</h3>
              <Button variant="ghost" size="icon" onClick={() => setVisitModal({ open: false, editing: null })}><X className="w-4 h-4" /></Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldLabel className="sm:col-span-2"><span>Title *</span><Input value={vForm.title || ''} onChange={(e) => setVForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Campus Visit — Principal Meeting" /></FieldLabel>
              <FieldLabel>
                <span>Related Lead (optional)</span>
                <SelectNative value={vForm.leadId || ''} onChange={(e) => {
                  const lid = e.target.value;
                  const found = options.leads.find((l) => l.id === lid);
                  setVForm((p) => ({
                    ...p,
                    leadId: lid,
                    ...(found ? { institutionName: found.institute || p.institutionName, contactPerson: found.name || p.contactPerson, contactNumber: found.phone || p.contactNumber, productName: found.product || p.productName } : {}),
                  }));
                }}>
                  <option value="">No lead (institution-only)</option>
                  {options.leads.map((l) => <option key={l.id} value={l.id}>{l.token ? `${l.token} — ` : ''}{l.name}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel><span>Institution / Organisation</span><Input value={vForm.institutionName || ''} onChange={(e) => setVForm((p) => ({ ...p, institutionName: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Contact Person</span><Input value={vForm.contactPerson || ''} onChange={(e) => setVForm((p) => ({ ...p, contactPerson: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Contact Number</span><Input value={vForm.contactNumber || ''} onChange={(e) => setVForm((p) => ({ ...p, contactNumber: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Area</span><Input value={vForm.area || ''} onChange={(e) => setVForm((p) => ({ ...p, area: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>City</span><Input value={vForm.city || ''} onChange={(e) => setVForm((p) => ({ ...p, city: e.target.value }))} /></FieldLabel>
              <FieldLabel className="sm:col-span-2"><span>Full Address</span><Input value={vForm.fullAddress || ''} onChange={(e) => setVForm((p) => ({ ...p, fullAddress: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>Date *</span><Input type="date" value={vForm.visitDate || ''} onChange={(e) => setVForm((p) => ({ ...p, visitDate: e.target.value }))} /></FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel><span>Start</span><Input type="time" value={vForm.startTime || ''} onChange={(e) => setVForm((p) => ({ ...p, startTime: e.target.value }))} /></FieldLabel>
                <FieldLabel><span>End</span><Input type="time" value={vForm.endTime || ''} onChange={(e) => setVForm((p) => ({ ...p, endTime: e.target.value }))} /></FieldLabel>
              </div>
              <FieldLabel><span>Visit Reason</span><Input value={vForm.visitReason || ''} onChange={(e) => setVForm((p) => ({ ...p, visitReason: e.target.value }))} /></FieldLabel>
              <FieldLabel><span>People Met</span><Input value={vForm.peopleMet || ''} onChange={(e) => setVForm((p) => ({ ...p, peopleMet: e.target.value }))} /></FieldLabel>
              {isSA && (
                <FieldLabel>
                  <span>Assigned Owner</span>
                  <SelectNative value={vForm.ownerName || ''} onChange={(e) => setVForm((p) => ({ ...p, ownerName: e.target.value }))}>
                    <option value="">Default (self)</option>
                    {options.executives.map((ex) => <option key={ex.id} value={ex.name}>{ex.name}</option>)}
                  </SelectNative>
                </FieldLabel>
              )}
              <FieldLabel>
                <span>Status</span>
                <SelectNative value={vForm.status || 'Planned'} onChange={(e) => setVForm((p) => ({ ...p, status: e.target.value }))}>
                  {SCHEDULE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Outcome (separate from status)</span>
                <SelectNative value={vForm.outcome || ''} onChange={(e) => setVForm((p) => ({ ...p, outcome: e.target.value }))}>
                  <option value="">— None yet —</option>
                  {SCHEDULE_OUTCOMES.map((o) => <option key={o} value={o}>{o}</option>)}
                </SelectNative>
              </FieldLabel>
              {vForm.status === 'Completed' && !vForm.outcome && (
                <FieldLabel className="sm:col-span-2"><span>Documented reason for no outcome *</span><Input value={vForm.outcomeOverrideReason || ''} onChange={(e) => setVForm((p) => ({ ...p, outcomeOverrideReason: e.target.value }))} /></FieldLabel>
              )}
              <FieldLabel className="sm:col-span-2"><span>Remarks &amp; Supporting Notes</span><Textarea value={vForm.remarks || ''} onChange={(e) => setVForm((p) => ({ ...p, remarks: e.target.value }))} /></FieldLabel>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" onClick={() => setVisitModal({ open: false, editing: null })}>Cancel</Button>
              <Button onClick={() => void saveVisit()} disabled={saving}>Save Visit</Button>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setHistoryModal({ open: false, title: '', entries: [] }); }}>
          <div className="w-full max-w-lg max-h-[80vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">{historyModal.title}</h3>
              <Button variant="ghost" size="icon" onClick={() => setHistoryModal({ open: false, title: '', entries: [] })}><X className="w-4 h-4" /></Button>
            </div>
            {historyModal.entries.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No audit history yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {historyModal.entries.map((h: any) => (
                  <li key={h.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <div className="flex justify-between gap-2 font-semibold text-slate-800">
                      <span>{String(h.event || '').replace(/_/g, ' ')}</span>
                      <span className="text-slate-400 font-normal">{fmtD(h.createdAt)}</span>
                    </div>
                    {h.actorEmail && <div className="text-[10px] text-slate-500">by {h.actorEmail}</div>}
                    {h.newValue && <div className="text-[11px] text-slate-600 mt-1">{JSON.stringify(h.newValue)}</div>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
