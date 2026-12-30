import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, Info, RefreshCw } from 'lucide-react';
import { STATUS_NAMES, type PageId } from '@/src/lib/config';
import type { AppSettings, Lead, LeadFilters, TeamMember, UploadedSheetOption } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import {
  performanceApi,
  type PerformanceMetrics,
  type PerformanceResponse,
} from '@/src/services/performanceApi';
import { cn, today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';
import { OwnerChip } from '@/src/components/ui/crm-badges';

interface PerformancePageProps {
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  role: UserRole;
  sheetOptions?: UploadedSheetOption[];
  currentUser: string;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNavigate?: (page: PageId) => void;
  onNavigateSchedule?: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onNavigateFollowUps?: (tab: 'overdue' | 'due_today' | 'upcoming' | 'no_followup' | 'completed') => void;
}

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
  fontSize: '12px',
  color: '#0f172a',
};

export function PerformancePage({
  settings,
  role,
  sheetOptions = [],
  currentUser,
  onGoLeads,
  onNavigateSchedule,
  onNavigateFollowUps,
}: PerformancePageProps) {
  const isExecutive = role === 'executive';
  const [period, setPeriod] = React.useState('month');
  const [customFrom, setCustomFrom] = React.useState(today());
  const [customTo, setCustomTo] = React.useState(today());
  const [execFilter, setExecFilter] = React.useState('all');
  const [productFilter, setProductFilter] = React.useState('all');
  const [campaignFilter, setCampaignFilter] = React.useState('all');
  const [sheetFilter, setSheetFilter] = React.useState('all');
  const [statusFilter, setStatusFilter] = React.useState('all');
  const [defsOpen, setDefsOpen] = React.useState(false);

  const [data, setData] = React.useState<PerformanceResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        period,
        from: period === 'custom' ? customFrom : undefined,
        to: period === 'custom' ? customTo : undefined,
        product: productFilter,
        campaign: campaignFilter,
        sheetId: sheetFilter,
        status: statusFilter,
        ...(isExecutive ? {} : { executive: execFilter }),
      };
      const res = isExecutive
        ? await performanceApi.me(params)
        : await performanceApi.overview(params);
      setData(res);
    } catch (e) {
      setError((e as Error).message || 'Could not load performance metrics.');
    } finally {
      setLoading(false);
    }
  }, [isExecutive, period, customFrom, customTo, productFilter, campaignFilter, sheetFilter, statusFilter, execFilter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const totals: PerformanceMetrics | null = data?.totals || null;
  const rows = data?.byExecutive || [];

  const execOptions = React.useMemo(() => {
    const names = new Set<string>();
    rows.forEach((r) => names.add(r.ownerName));
    settings.owners.forEach((o) => names.add(o));
    return Array.from(names).filter(Boolean).sort();
  }, [rows, settings.owners]);

  const drillOwner = isExecutive ? currentUser : execFilter !== 'all' ? execFilter : '';

  const kpiCards = totals
    ? [
        { label: 'Total Assigned Leads', value: totals.totalAssignedLeads, cls: 'text-slate-900', onClick: () => onGoLeads({ owner: drillOwner, product: productFilter !== 'all' ? productFilter : '', campaign: campaignFilter !== 'all' ? campaignFilter : '', sheetId: sheetFilter !== 'all' ? sheetFilter : '', status: '' }) },
        { label: 'New', value: totals.newLeads, cls: 'text-blue-700', onClick: () => onGoLeads({ owner: drillOwner, status: 'New' }) },
        { label: 'Contacted (period)', value: totals.contactedLeads, cls: 'text-slate-800', onClick: () => onGoLeads({ owner: drillOwner, status: 'Contacted' }) },
        { label: 'Interested', value: totals.interestedLeads, cls: 'text-teal-700', onClick: () => onGoLeads({ owner: drillOwner, status: 'Interested' }) },
        { label: 'Won / Converted', value: totals.wonLeads, cls: 'text-emerald-700', onClick: () => onGoLeads({ owner: drillOwner, status: 'Won' }) },
        { label: 'Lost', value: totals.lostLeads, cls: 'text-red-700', onClick: () => onGoLeads({ owner: drillOwner, status: 'Not interested' }) },
        { label: 'Conversion Rate', value: `${totals.conversionRate.toFixed(1)}%`, cls: 'text-emerald-700', onClick: () => onGoLeads({ owner: drillOwner, status: 'Won' }) },
        { label: 'Total Follow-ups', value: totals.totalFollowUps, cls: 'text-slate-900', onClick: () => onNavigateFollowUps?.('upcoming') },
        { label: 'Completed Follow-ups', value: totals.completedFollowUps, cls: 'text-emerald-700', onClick: () => onNavigateFollowUps?.('completed') },
        { label: 'Pending Follow-ups', value: totals.pendingFollowUps, cls: 'text-amber-700', onClick: () => onNavigateFollowUps?.('due_today') },
        { label: 'Overdue Follow-ups', value: totals.overdueFollowUps, cls: totals.overdueFollowUps ? 'text-red-600' : 'text-slate-500', onClick: () => onNavigateFollowUps?.('overdue') },
        { label: 'Meetings Scheduled', value: totals.meetingsScheduled, cls: 'text-blue-700', onClick: () => onNavigateSchedule?.('meetings') },
        { label: 'Meetings Completed', value: totals.meetingsCompleted, cls: 'text-emerald-700', onClick: () => onNavigateSchedule?.('meetings') },
        { label: 'Visits Scheduled', value: totals.visitsScheduled, cls: 'text-teal-700', onClick: () => onNavigateSchedule?.('visits') },
        { label: 'Visits Completed', value: totals.visitsCompleted, cls: 'text-emerald-700', onClick: () => onNavigateSchedule?.('visits') },
      ]
    : [];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            {isExecutive ? 'My Performance' : 'Executive Performance Oversight'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data ? `Period: ${data.range.label} (${data.range.from} to ${data.range.to}, ${data.timezone}) · Distinct Lead IDs only (no double-counting across sheets).` : 'Loading live performance metrics…'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
          <FieldLabel>
            <span>Date Period</span>
            <SelectNative value={period} onChange={(e) => setPeriod(e.target.value)} className="h-9 text-xs">
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="quarter">This Quarter</option>
              <option value="custom">Custom Date Range</option>
            </SelectNative>
          </FieldLabel>
          {period === 'custom' && (
            <>
              <FieldLabel>
                <span>From</span>
                <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-9 text-xs" />
              </FieldLabel>
              <FieldLabel>
                <span>To</span>
                <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="h-9 text-xs" />
              </FieldLabel>
            </>
          )}
          {!isExecutive && (
            <FieldLabel>
              <span>Executive</span>
              <SelectNative value={execFilter} onChange={(e) => setExecFilter(e.target.value)} className="h-9 text-xs">
                <option value="all">All executives</option>
                {execOptions.map((o) => <option key={o} value={o}>{o}</option>)}
              </SelectNative>
            </FieldLabel>
          )}
          <FieldLabel>
            <span>Product</span>
            <SelectNative value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All products</option>
              {settings.products.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectNative>
          </FieldLabel>
          <FieldLabel>
            <span>Campaign</span>
            <SelectNative value={campaignFilter} onChange={(e) => setCampaignFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All campaigns</option>
              {settings.campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
            </SelectNative>
          </FieldLabel>
          <FieldLabel>
            <span>Uploaded Sheet</span>
            <SelectNative value={sheetFilter} onChange={(e) => setSheetFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All sheets</option>
              {sheetOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </SelectNative>
          </FieldLabel>
          <FieldLabel>
            <span>Lead Status</span>
            <SelectNative value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 text-xs">
              <option value="all">All statuses</option>
              {STATUS_NAMES.map((s) => <option key={s} value={s}>{s}</option>)}
            </SelectNative>
          </FieldLabel>
        </CardContent>
      </Card>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {/* Clickable KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {kpiCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            className="rounded-xl border border-slate-200 bg-white hover:border-[var(--color-brand)]/50 hover:bg-blue-50/30 p-3.5 text-left transition-all cursor-pointer"
          >
            <div className="text-[11px] font-medium text-slate-500">{c.label}</div>
            <div className={cn('font-display text-2xl font-bold tabular-nums mt-1', c.cls)}>{c.value}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Click to view records</div>
          </button>
        ))}
      </div>

      {/* Executive Comparison (SA / Org view) */}
      {!isExecutive && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="text-base">Executive-wise Performance Breakdown</CardTitle>
            <CardDescription>Click an executive row to filter leads assigned to that person.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-slate-200 bg-slate-50/90 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-4 py-2.5">Executive</th>
                    <th className="text-right px-2.5 py-2.5">Assigned</th>
                    <th className="text-right px-2.5 py-2.5">New</th>
                    <th className="text-right px-2.5 py-2.5">Contacted</th>
                    <th className="text-right px-2.5 py-2.5">Interested</th>
                    <th className="text-right px-2.5 py-2.5">Won</th>
                    <th className="text-right px-2.5 py-2.5">Lost</th>
                    <th className="text-right px-2.5 py-2.5">Conv.</th>
                    <th className="text-right px-2.5 py-2.5">FU Done/Pend/Over</th>
                    <th className="text-right px-2.5 py-2.5">Meetings</th>
                    <th className="text-right px-4 py-2.5">Visits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr><td colSpan={11} className="text-center py-8 text-slate-400">No executive activity in this period.</td></tr>
                  ) : rows.map((r) => (
                    <tr
                      key={r.ownerName}
                      onClick={() => onGoLeads({ owner: r.ownerName })}
                      className="hover:bg-slate-50 cursor-pointer tabular-nums"
                    >
                      <td className="px-4 py-2.5"><OwnerChip owner={r.ownerName} /></td>
                      <td className="px-2.5 py-2.5 text-right font-semibold">{r.totalAssignedLeads}</td>
                      <td className="px-2.5 py-2.5 text-right text-blue-700">{r.newLeads}</td>
                      <td className="px-2.5 py-2.5 text-right">{r.contactedLeads}</td>
                      <td className="px-2.5 py-2.5 text-right text-teal-700">{r.interestedLeads}</td>
                      <td className="px-2.5 py-2.5 text-right font-semibold text-emerald-700">{r.wonLeads}</td>
                      <td className="px-2.5 py-2.5 text-right text-red-600">{r.lostLeads}</td>
                      <td className="px-2.5 py-2.5 text-right font-semibold">{r.conversionRate.toFixed(1)}%</td>
                      <td className="px-2.5 py-2.5 text-right">
                        <span className="text-emerald-700">{r.completedFollowUps}</span>/
                        <span className="text-amber-700">{r.pendingFollowUps}</span>/
                        <span className={r.overdueFollowUps ? 'text-red-600 font-semibold' : 'text-slate-400'}>{r.overdueFollowUps}</span>
                      </td>
                      <td className="px-2.5 py-2.5 text-right">{r.meetingsCompleted}/{r.meetingsScheduled}</td>
                      <td className="px-4 py-2.5 text-right">{r.visitsCompleted}/{r.visitsScheduled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Lead Outcomes</CardTitle>
            <CardDescription className="text-xs">Distinct leads across pipeline stages.</CardDescription>
          </CardHeader>
          <CardContent className="h-[240px]">
            {rows.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="ownerName" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="newLeads" name="New" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="interestedLeads" name="Interested" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="wonLeads" name="Won" fill="#0f7a3a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="lostLeads" name="Lost" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Follow-ups, Meetings &amp; Visits</CardTitle>
            <CardDescription className="text-xs">Activity execution within selected period.</CardDescription>
          </CardHeader>
          <CardContent className="h-[240px]">
            {rows.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">No data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="ownerName" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="completedFollowUps" name="FU Done" fill="#0f7a3a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="overdueFollowUps" name="FU Overdue" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="meetingsCompleted" name="Meetings Done" fill="#1240e0" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="visitsCompleted" name="Visits Done" fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transparent Metric Definitions */}
      <Card>
        <CardContent className="p-4">
          <button
            type="button"
            onClick={() => setDefsOpen((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Info className="w-4 h-4 text-[var(--color-brand)]" />
              Metric Calculation Definitions &amp; Date Basis
            </span>
            {defsOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
          </button>
          {defsOpen && data?.definitions && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {data.definitions.map((d) => (
                <div key={d.key} className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                  <div className="font-semibold text-slate-800">{d.label}</div>
                  <div className="text-slate-600 mt-0.5">{d.formula}</div>
                  <div className="text-[10px] text-slate-400 mt-1">Date basis: {d.dateBasis}</div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
