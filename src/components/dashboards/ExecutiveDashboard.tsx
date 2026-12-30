import * as React from 'react';
import {
  Activity,
  AlertCircle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Inbox,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { STATUS_COLOR_HEX, STATUS_NAMES, type PageId } from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters } from '@/src/lib/types';
import { executiveApi, type ExecutiveOverviewResponse } from '@/src/services/executiveApi';
import { cn, fmtD } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';
import { StatusBadge } from '@/src/components/ui/crm-badges';
import { KPIOverviewCard } from './KPIOverviewCard';

interface ExecutiveDashboardProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  currentUser: string;
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onOpenLead: (id: string) => void;
  onOpenNewLead: () => void;
  onNavigate: (page: PageId) => void;
  onNavigateSchedule?: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onNavigateFollowUps?: (tab: 'overdue' | 'due_today' | 'upcoming' | 'no_followup' | 'completed') => void;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
}

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function activityIcon(channel: string) {
  switch (channel) {
    case 'Call':
      return { icon: Phone, tone: 'text-blue-700 bg-blue-50' };
    case 'WhatsApp':
      return { icon: MessageCircle, tone: 'text-emerald-700 bg-emerald-50' };
    case 'Email':
      return { icon: Mail, tone: 'text-teal-700 bg-teal-50' };
    case 'Meeting':
    case 'Demo':
      return { icon: Users, tone: 'text-indigo-700 bg-indigo-50' };
    case 'Sheet':
      return { icon: FileSpreadsheet, tone: 'text-amber-700 bg-amber-50' };
    case 'Created':
      return { icon: Plus, tone: 'text-blue-700 bg-blue-50' };
    case 'Assigned':
      return { icon: UserCheck, tone: 'text-teal-700 bg-teal-50' };
    default:
      return { icon: Activity, tone: 'text-slate-700 bg-slate-100' };
  }
}

export function ExecutiveDashboard({
  leads,
  settings,
  currentUser: _currentUser,
  filters,
  onFiltersChange,
  onGoLeads,
  onOpenLead,
  onOpenNewLead,
  onNavigate,
  onNavigateSchedule,
  onNavigateFollowUps,
}: ExecutiveDashboardProps) {
  const [statusFilter, setStatusFilter] = React.useState('');
  const [overview, setOverview] = React.useState<ExecutiveOverviewResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [refreshTick, setRefreshTick] = React.useState(0);

  // Refresh whenever filters change or leads array updates after edits/logging
  React.useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await executiveApi.getOverview({
          range: filters.range,
          from: filters.from,
          to: filters.to,
          product: filters.product,
          source: filters.source,
          campaign: filters.campaign,
          status: statusFilter,
        });
        if (active) setOverview(res);
      } catch (err) {
        if (active) setError((err as Error).message || 'Could not load executive dashboard.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [
    filters.range,
    filters.from,
    filters.to,
    filters.product,
    filters.source,
    filters.campaign,
    statusFilter,
    leads.length,
    refreshTick,
  ]);

  const hasFilters =
    filters.range !== 'all' ||
    Boolean(filters.from) ||
    Boolean(filters.to) ||
    Boolean(filters.product) ||
    Boolean(filters.source) ||
    Boolean(filters.campaign) ||
    Boolean(statusFilter);

  const resetFilters = () => {
    setStatusFilter('');
    onFiltersChange({
      range: 'all',
      from: '',
      to: '',
      product: '',
      source: '',
      campaign: '',
      owner: '',
    });
  };

  const productOptions = overview?.filterOptions.products.length
    ? overview.filterOptions.products
    : settings.products;
  const sourceOptions = overview?.filterOptions.sources.length
    ? overview.filterOptions.sources
    : settings.sources;
  const campaignOptions = overview?.filterOptions.campaigns.length
    ? overview.filterOptions.campaigns
    : settings.campaigns;
  const statusOptions = overview?.filterOptions.statuses.length
    ? [...new Set([...STATUS_NAMES, ...overview.filterOptions.statuses])]
    : STATUS_NAMES;

  const cards = overview?.cards;
  const fu = overview?.followUpSummary;
  const perf = overview?.personalPerformance;

  const goFiltered = (patch: Partial<LeadFilters>) => {
    onGoLeads({
      range: filters.range,
      from: filters.from,
      to: filters.to,
      product: filters.product,
      source: filters.source,
      campaign: filters.campaign,
      status: statusFilter,
      owner: '',
      ...patch,
    });
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {overview?.executiveName ? `${overview.executiveName}'s` : 'My'} Executive Dashboard
            </h1>
            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 whitespace-nowrap">
              Executive
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Personal overview of your assigned leads, daily follow-ups, recent activity, and working pace.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => onNavigate('manual_sheets')}>
            <FileSpreadsheet className="w-3.5 h-3.5" />
            My Manual Sheets
          </Button>
          <Button size="sm" onClick={onOpenNewLead}>
            <Plus className="w-3.5 h-3.5" />
            New Enquiry
          </Button>
        </div>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <FieldLabel>
              <span>Date range</span>
              <SelectNative
                value={filters.range}
                onChange={(e) => onFiltersChange({ range: e.target.value })}
              >
                <option value="all">All time</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="custom">Custom range</option>
              </SelectNative>
            </FieldLabel>

            {filters.range === 'custom' && (
              <>
                <FieldLabel>
                  <span>From</span>
                  <Input
                    type="date"
                    value={filters.from}
                    onChange={(e) => onFiltersChange({ from: e.target.value })}
                  />
                </FieldLabel>
                <FieldLabel>
                  <span>To</span>
                  <Input
                    type="date"
                    value={filters.to}
                    onChange={(e) => onFiltersChange({ to: e.target.value })}
                  />
                </FieldLabel>
              </>
            )}

            <FieldLabel>
              <span>Product</span>
              <SelectNative
                value={filters.product}
                onChange={(e) => onFiltersChange({ product: e.target.value })}
              >
                <option value="">All products</option>
                {productOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </SelectNative>
            </FieldLabel>

            <FieldLabel>
              <span>Source</span>
              <SelectNative
                value={filters.source}
                onChange={(e) => onFiltersChange({ source: e.target.value })}
              >
                <option value="">All sources</option>
                {sourceOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </SelectNative>
            </FieldLabel>

            <FieldLabel>
              <span>Campaign</span>
              <SelectNative
                value={filters.campaign}
                onChange={(e) => onFiltersChange({ campaign: e.target.value })}
              >
                <option value="">All campaigns</option>
                {campaignOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectNative>
            </FieldLabel>

            <FieldLabel>
              <span>Lead status</span>
              <SelectNative
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </SelectNative>
            </FieldLabel>

            {hasFilters && (
              <div className="flex items-end">
                <Button variant="ghost" size="sm" onClick={resetFilters} className="text-slate-600">
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* Section 1: Overview Cards (11 metrics, genuine DB values only) */}
          <section aria-label="Assigned leads overview" className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
              <KPIOverviewCard
                label="Total Assigned Leads"
                value={cards?.totalAssigned ?? 0}
                icon={Users}
                onClick={() => goFiltered({ status: '', special: '' })}
              />
              <KPIOverviewCard
                label="New Leads"
                value={cards?.newLeads ?? 0}
                icon={Sparkles}
                accent="text-blue-700 bg-blue-50"
                onClick={() => goFiltered({ status: 'New', special: '' })}
              />
              <KPIOverviewCard
                label="Contacted Leads"
                value={cards?.contactedLeads ?? 0}
                icon={PhoneCall}
                accent="text-slate-700 bg-slate-100"
                onClick={() => goFiltered({ status: 'Contacted', special: '' })}
              />
              <KPIOverviewCard
                label="Interested Leads"
                value={cards?.interestedLeads ?? 0}
                icon={ThumbsUp}
                accent="text-teal-700 bg-teal-50"
                onClick={() => goFiltered({ status: 'Interested', special: '' })}
              />
              <KPIOverviewCard
                label="Won Leads"
                value={cards?.wonLeads ?? 0}
                icon={CheckCircle2}
                accent="text-emerald-700 bg-emerald-50"
                onClick={() => goFiltered({ status: 'Won', special: '' })}
              />
              <KPIOverviewCard
                label="Lost / Not Interested"
                value={cards?.lostLeads ?? 0}
                icon={ThumbsDown}
                accent="text-red-700 bg-red-50"
                onClick={() => goFiltered({ status: 'Not interested', special: '' })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <KPIOverviewCard
                label="Pending Follow-ups"
                value={cards?.pendingFollowUps ?? 0}
                icon={CalendarClock}
                accent="text-blue-700 bg-blue-50"
                onClick={() => onNavigate('followups')}
              />
              <KPIOverviewCard
                label="Follow-ups Due Today"
                value={cards?.dueTodayFollowUps ?? 0}
                icon={Clock}
                accent="text-amber-700 bg-amber-50"
                valueClass={cards?.dueTodayFollowUps ? 'text-amber-700' : 'text-slate-900'}
                onClick={() => goFiltered({ status: '', special: 'due_today' })}
              />
              <KPIOverviewCard
                label="Overdue Follow-ups"
                value={cards?.overdueFollowUps ?? 0}
                icon={AlertCircle}
                accent={cards?.overdueFollowUps ? 'text-red-700 bg-red-50' : 'text-slate-500 bg-slate-100'}
                valueClass={cards?.overdueFollowUps ? 'text-red-600' : 'text-slate-900'}
                onClick={() => goFiltered({ status: '', special: 'overdue' })}
              />

              <KPIOverviewCard
                label="Upcoming Meetings"
                value={cards?.upcomingMeetings ?? 0}
                icon={CalendarDays}
                accent="text-blue-700 bg-blue-50"
                onClick={() => (onNavigateSchedule ? onNavigateSchedule('meetings') : onNavigate('schedule'))}
              />

              <KPIOverviewCard
                label="Upcoming Visits"
                value={cards?.upcomingVisits ?? 0}
                icon={MapPin}
                accent="text-emerald-700 bg-emerald-50"
                onClick={() => (onNavigateSchedule ? onNavigateSchedule('visits') : onNavigate('schedule'))}
              />
            </div>
          </section>

          {/* Section 2: Follow-up Summary & Personal Performance Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle>Follow-up Summary</CardTitle>
                    <CardDescription>
                      Today&apos;s follow-ups are kept separate from overdue items.
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => onNavigate('followups')}>
                    Open queue
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[
                  {
                    label: 'Due Today',
                    count: fu?.dueToday ?? 0,
                    tone: 'border-amber-200 bg-amber-50/50 hover:bg-amber-50 text-amber-800',
                    dot: 'bg-amber-500',
                    tab: 'due_today' as const,
                  },
                  {
                    label: 'Upcoming',
                    count: fu?.upcoming ?? 0,
                    tone: 'border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-blue-800',
                    dot: 'bg-blue-500',
                    tab: 'upcoming' as const,
                  },
                  {
                    label: 'Overdue',
                    count: fu?.overdue ?? 0,
                    tone: 'border-red-200 bg-red-50/50 hover:bg-red-50 text-red-700',
                    dot: 'bg-red-500',
                    tab: 'overdue' as const,
                  },
                  {
                    label: 'Completed',
                    count: (fu as any)?.completed ?? (cards as any)?.completedFollowUps ?? 0,
                    tone: 'border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 text-emerald-700',
                    dot: 'bg-emerald-500',
                    tab: 'completed' as const,
                  },
                  {
                    label: 'No Follow-up',
                    count: fu?.noFollowUp ?? 0,
                    tone: 'border-slate-200 bg-slate-50/70 hover:bg-slate-100 text-slate-700',
                    dot: 'bg-slate-400',
                    tab: 'no_followup' as const,
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      onNavigateFollowUps ? onNavigateFollowUps(item.tab) : onNavigate('followups')
                    }
                    className={cn(
                      'rounded-xl border p-3 text-left transition-colors cursor-pointer',
                      item.tone,
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium">
                      <span className={cn('w-2 h-2 rounded-full', item.dot)} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="mt-2 font-display text-2xl font-bold tabular-nums leading-none">
                      {item.count}
                    </div>
                    <div className="mt-1 text-[10px] opacity-80">Open list</div>
                  </button>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Personal Performance Summary</CardTitle>
                <CardDescription>
                  Actual counts from your assigned CRM records (detailed analytics arrive in Phase 3F).
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Leads assigned', value: perf?.leadsAssigned ?? 0 },
                  { label: 'Leads contacted', value: perf?.leadsContacted ?? 0 },
                  { label: 'Leads interested', value: perf?.leadsInterested ?? 0 },
                  { label: 'Leads won', value: perf?.leadsWon ?? 0 },
                  { label: 'Follow-ups completed', value: perf?.followUpsCompleted ?? 0 },
                  { label: 'Pending follow-ups', value: perf?.pendingFollowUps ?? 0 },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5"
                  >
                    <div className="text-[11px] font-medium text-slate-500">{m.label}</div>
                    <div className="font-display text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                      {m.value}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Section 3: Status Chart & Clickable Breakdowns */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Leads by Current Status</CardTitle>
                <CardDescription>
                  Distribution of your assigned leads matching active filters. Click a bar or status pill to open those leads.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!overview || overview.breakdowns.byStatus.length === 0 ? (
                  <div className="h-[230px] flex flex-col items-center justify-center text-sm text-slate-400 gap-1.5">
                    <Inbox className="w-6 h-6 text-slate-300" />
                    <span>No assigned leads match the current filters.</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="h-[220px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={overview.breakdowns.byStatus}
                          margin={{ top: 8, right: 12, left: -16, bottom: 8 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 11, fill: '#475569' }}
                            interval={0}
                            angle={-15}
                            textAnchor="end"
                            height={44}
                          />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                          <Tooltip
                            contentStyle={{
                              borderRadius: '8px',
                              border: '1px solid #e2e8f0',
                              fontSize: '12px',
                            }}
                          />
                          <Bar
                            dataKey="count"
                            name="Leads"
                            radius={[6, 6, 0, 0]}
                            cursor="pointer"
                            onClick={(data) => {
                              const label = (data as { label?: string })?.label;
                              if (label && label !== 'Unspecified') {
                                goFiltered({ status: label, special: '' });
                              }
                            }}
                          >
                            {overview.breakdowns.byStatus.map((entry) => (
                              <Cell
                                key={entry.label}
                                fill={STATUS_COLOR_HEX[entry.label] || '#1240e0'}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {overview.breakdowns.byStatus.map((row) => (
                        <button
                          key={row.label}
                          type="button"
                          onClick={() =>
                            row.label !== 'Unspecified' && goFiltered({ status: row.label, special: '' })
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 px-2.5 py-1 text-xs text-slate-700 cursor-pointer transition-colors"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: STATUS_COLOR_HEX[row.label] || '#1240e0' }}
                          />
                          <span>{row.label}</span>
                          <span className="font-bold tabular-nums">{row.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Product / Source / Campaign Breakdowns */}
            <div className="grid grid-cols-1 gap-4">
              {[
                {
                  title: 'Leads by Product',
                  rows: overview?.breakdowns.byProduct || [],
                  onPick: (val: string) => goFiltered({ product: val === 'Unspecified' ? '' : val }),
                },
                {
                  title: 'Leads by Source',
                  rows: overview?.breakdowns.bySource || [],
                  onPick: (val: string) => goFiltered({ source: val === 'Unspecified' ? '' : val }),
                },
                {
                  title: 'Leads by Campaign',
                  rows: overview?.breakdowns.byCampaign || [],
                  onPick: (val: string) => goFiltered({ campaign: val === 'Unspecified' ? '' : val }),
                },
              ].map((block) => (
                <Card key={block.title}>
                  <CardHeader className="py-3 px-4">
                    <CardTitle className="text-sm">{block.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="px-4 pb-3 pt-0">
                    {block.rows.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2">No leads in this view.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-[120px] overflow-y-auto">
                        {block.rows.slice(0, 6).map((r) => (
                          <button
                            key={r.label}
                            type="button"
                            onClick={() => block.onPick(r.label)}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            <span className="text-slate-700 truncate">{r.label}</span>
                            <span className="font-bold text-slate-900 tabular-nums shrink-0">
                              {r.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* Section 4: Recently Assigned & Recently Updated Leads */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {[
              {
                title: 'Recently Assigned Leads',
                desc: 'Latest leads created or assigned to your queue.',
                rows: overview?.recentlyAssigned || [],
                dateField: 'createdAt' as const,
              },
              {
                title: 'Recently Updated Leads',
                desc: 'Assigned leads with the most recent updates.',
                rows: overview?.recentlyUpdated || [],
                dateField: 'updatedAt' as const,
              },
            ].map((tbl) => (
              <Card key={tbl.title}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm">{tbl.title}</CardTitle>
                      <CardDescription className="text-xs">{tbl.desc}</CardDescription>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => goFiltered({ special: '' })}
                    >
                      View all
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {tbl.rows.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No leads found for your account yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-y border-slate-100 bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            <th className="text-left px-4 py-2">Lead</th>
                            <th className="text-left px-3 py-2">Product</th>
                            <th className="text-left px-3 py-2">Status</th>
                            <th className="text-left px-4 py-2">Follow-up / Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tbl.rows.map((l) => (
                            <tr
                              key={l.id}
                              onClick={() => onOpenLead(l.id)}
                              className="hover:bg-slate-50 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-2.5">
                                <div className="font-semibold text-slate-900">{l.name}</div>
                                <div className="text-[10px] text-slate-500 truncate max-w-[180px]">
                                  {l.institute || l.phone || l.token}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-slate-600">{l.product || '—'}</td>
                              <td className="px-3 py-2.5">
                                <StatusBadge status={l.status} />
                              </td>
                              <td className="px-4 py-2.5 whitespace-nowrap">
                                <div className="text-slate-700 tabular-nums">
                                  {l.nextFollowUp ? fmtD(l.nextFollowUp) : 'No follow-up'}
                                </div>
                                <div className="text-[10px] text-slate-400 tabular-nums">
                                  {formatDateTime(l[tbl.dateField])}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Section 5: Genuine Recent Activity */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Recent Activity</CardTitle>
                  <CardDescription>
                    Genuine actions recorded on your leads and manual sheets with timestamps.
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => onNavigate('activity')}>
                  Activity module
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!overview || overview.recentActivities.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400 flex flex-col items-center gap-1.5">
                  <XCircle className="w-5 h-5 text-slate-300" />
                  <span>No activity recorded yet. Start by creating an enquiry or logging a call on an assigned lead.</span>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {overview.recentActivities.map((item) => {
                    const meta = activityIcon(item.channel);
                    const Icon = meta.icon;
                    return (
                      <li key={item.id} className="py-2.5 flex items-start gap-3">
                        <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5', meta.tone)}>
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {item.channel}
                            </span>
                            {item.leadName && item.leadId && (
                              <button
                                type="button"
                                onClick={() => onOpenLead(item.leadId!)}
                                className="text-xs font-medium text-[var(--color-brand)] hover:underline cursor-pointer"
                              >
                                {item.leadName}
                                {item.leadToken ? ` (${item.leadToken})` : ''}
                              </button>
                            )}
                            {item.status && <StatusBadge status={item.status} />}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 break-words">{item.text}</p>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {formatDateTime(item.timestamp)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
