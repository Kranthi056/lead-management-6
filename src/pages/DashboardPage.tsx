import * as React from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Archive,
  BarChart3,
  CheckCircle2,
  Clock,
  CopyCheck,
  Percent,
  Sparkles,
  TrendingUp,
  UserX,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  QUALIFIED_STATUSES,
  REPORT_PERIODS,
  STATUS_COLOR_HEX,
  STATUS_NAMES,
} from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters, RoleMode } from '@/src/lib/types';
import {
  addDays,
  cn,
  computeDupSet,
  dayDiff,
  fmtD,
  groupLeads,
  isOpen,
  matchLead,
  median,
  outcome,
  pct,
  phoneKey,
  storageGet,
  storageSet,
  today,
  ymd,
} from '@/src/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FilterBar } from '@/src/components/shared/FilterBar';

interface DashboardPageProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  currentUser: string;
  role: RoleMode;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
}

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
  fontSize: '12px',
  color: '#0f172a',
};

export function DashboardPage({
  leads,
  settings,
  owners,
  filters,
  onFiltersChange,
  onGoLeads,
  currentUser,
  role,
  onOpenPeriodicReport,
  seenTick,
}: DashboardPageProps) {
  const t = today();
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const repScope = role === 'Super admin' || !currentUser ? '__all' : currentUser;
  const scopedLeads = React.useMemo(
    () => leads.filter((l) => (repScope === '__all' ? true : l.owner === repScope)),
    [leads, repScope],
  );

  const periodicCards = React.useMemo(() => {
    void seenTick;
    return REPORT_PERIODS.map((p) => {
      const a = scopedLeads.filter((l) => {
        const d = (l.enquiryDate || '').slice(0, 10);
        return d && d <= t && d >= addDays(t, -(p.days - 1));
      });
      const b = scopedLeads.filter((l) => {
        const d = (l.enquiryDate || '').slice(0, 10);
        return d && d <= addDays(t, -p.days) && d >= addDays(t, -(p.days * 2 - 1));
      });
      const won = a.filter((l) => l.status === 'Won').length;
      const seen = storageGet(`leaddesk.repseen.${p.days}`);
      const isNew = !seen || seen < addDays(t, -(p.days - 1));
      const delta = b.length ? Math.round(((a.length - b.length) / b.length) * 100) : null;
      return { ...p, count: a.length, won, delta, isNew };
    });
  }, [scopedLeads, t, seenTick]);

  const unreadCount = periodicCards.filter((c) => c.isNew).length;

  // Core KPIs
  const total = filtered.length;
  const fresh = filtered.filter((l) => l.status === 'New').length;
  const running = filtered.filter((l) => outcome(l) === 'Running').length;
  const won = filtered.filter((l) => l.status === 'Won').length;
  const closed = filtered.filter((l) => outcome(l) === 'Closed').length;
  const overdue = filtered.filter(
    (l) => isOpen(l) && l.nextFollowUp && l.nextFollowUp < t,
  ).length;
  const openCount = filtered.filter(isOpen).length;
  const qualified = filtered.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length;
  const unassigned = filtered.filter((l) => !l.owner).length;
  const dupCount = filtered.filter((l) => dupSet.has(l.id)).length;
  const rt = filtered
    .filter((l) => l.notes && l.notes.length && l.enquiryDate)
    .map((l) => Math.max(0, dayDiff(l.enquiryDate, l.notes[0].at)));
  const medResp = median(rt);

  const primaryKpis = [
    {
      label: 'Total leads',
      value: total,
      icon: Users,
      accent: 'text-[var(--color-brand)] bg-blue-50',
      patch: {} as Partial<LeadFilters>,
    },
    {
      label: 'New leads',
      value: fresh,
      icon: Sparkles,
      accent: fresh ? 'text-blue-700 bg-blue-50' : 'text-slate-500 bg-slate-100',
      patch: { status: 'New' },
    },
    {
      label: 'Running leads',
      value: running,
      icon: Activity,
      accent: 'text-amber-700 bg-amber-50',
      patch: { special: 'oc_Running' },
    },
    {
      label: 'Converted',
      value: won,
      icon: CheckCircle2,
      accent: 'text-emerald-700 bg-emerald-50',
      patch: { status: 'Won' },
    },
    {
      label: 'Closed leads',
      value: closed,
      icon: Archive,
      accent: 'text-slate-600 bg-slate-100',
      patch: { special: 'oc_Closed' },
    },
    {
      label: 'Overdue follow-ups',
      value: overdue,
      icon: AlertCircle,
      accent: overdue ? 'text-red-700 bg-red-50' : 'text-slate-500 bg-slate-100',
      valueClass: overdue ? 'text-red-600' : 'text-slate-900',
      patch: { special: 'overdue' },
    },
    {
      label: 'Conversion rate',
      value: pct(won, total),
      icon: Percent,
      accent: 'text-teal-700 bg-teal-50',
      patch: { status: 'Won' },
    },
  ];

  // Chart datasets
  const sourceData = React.useMemo(
    () =>
      groupLeads(filtered, 'source').map((r) => ({
        name: r.k,
        Active: r.n - r.w,
        Won: r.w,
        total: r.n,
      })),
    [filtered],
  );

  const funnelData = React.useMemo(() => {
    const contacted = filtered.filter((l) => l.status !== 'New').length;
    return [
      { label: 'All leads', n: total, patch: {}, color: '#1240e0' },
      { label: 'Contacted', n: contacted, patch: {}, color: '#2563eb' },
      { label: 'Qualified', n: qualified, patch: { special: 'qualified' }, color: '#0d9488' },
      { label: 'Won', n: won, patch: { status: 'Won' }, color: '#0f7a3a' },
    ];
  }, [filtered, total, qualified, won]);

  const productData = React.useMemo(
    () =>
      groupLeads(filtered, 'product').map((r) => ({
        name: r.k,
        Active: r.n - r.w,
        Won: r.w,
        total: r.n,
      })),
    [filtered],
  );

  const statusData = React.useMemo(
    () =>
      STATUS_NAMES.map((s) => ({
        name: s,
        value: filtered.filter((l) => l.status === s).length,
        color: STATUS_COLOR_HEX[s] || '#64748b',
      })).filter((r) => r.value > 0),
    [filtered],
  );

  const ownerData = React.useMemo(() => {
    const map = new Map<string, { name: string; OnTrack: number; Overdue: number; total: number }>();
    for (const l of filtered) {
      if (!isOpen(l)) continue;
      const k = l.owner || 'Unassigned';
      const entry = map.get(k) ?? { name: k, OnTrack: 0, Overdue: 0, total: 0 };
      entry.total++;
      if (l.nextFollowUp && l.nextFollowUp < t) entry.Overdue++;
      else entry.OnTrack++;
      map.set(k, entry);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [filtered, t]);

  const campaignData = React.useMemo(
    () =>
      groupLeads(filtered, 'campaign').map((r) => ({
        name: r.k,
        Leads: r.n,
        Won: r.w,
      })),
    [filtered],
  );

  const weeklyData = React.useMemo(() => {
    const map = new Map<string, { key: string; label: string; leads: number; won: number }>();
    for (const l of filtered) {
      if (!l.enquiryDate) continue;
      const [y, m, d] = l.enquiryDate.slice(0, 10).split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
      const key = ymd(dt);
      const entry = map.get(key) ?? {
        key,
        label: fmtD(key).slice(0, 6),
        leads: 0,
        won: 0,
      };
      entry.leads++;
      if (l.status === 'Won') entry.won++;
      map.set(key, entry);
    }
    return [...map.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).slice(-12);
  }, [filtered]);

  const dqItems = React.useMemo(() => {
    const complete = total
      ? Math.round((filtered.filter((l) => l.source && l.campaign).length / total) * 100)
      : null;
    return {
      complete,
      checks: [
        {
          special: 'dupes',
          label: 'Possible duplicates',
          detail: 'Same phone or email',
          count: filtered.filter((l) => dupSet.has(l.id)).length,
          critical: true,
        },
        {
          special: 'nophone',
          label: 'Missing phone number',
          detail: 'No contact number stored',
          count: filtered.filter((l) => !phoneKey(l.phone)).length,
        },
        {
          special: 'badphone',
          label: 'Short phone numbers',
          detail: 'Fewer than 10 digits',
          count: filtered.filter((l) => phoneKey(l.phone) && phoneKey(l.phone).length < 10).length,
        },
        {
          special: 'noemail',
          label: 'Missing email address',
          detail: 'Neither personal nor work email',
          count: filtered.filter((l) => !l.email && !l.workEmail).length,
        },
        {
          special: 'nosrc',
          label: 'Missing source or campaign',
          detail: 'Incomplete attribution data',
          count: filtered.filter((l) => !l.source || !l.campaign).length,
        },
        {
          special: 'nofu',
          label: 'No follow-up date set',
          detail: 'Open leads excluding New',
          count: filtered.filter((l) => isOpen(l) && !l.nextFollowUp && l.status !== 'New').length,
        },
      ],
    };
  }, [filtered, total, dupSet]);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Periodic Reports Ready Strip */}
      <Card>
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-[var(--color-brand)] flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Your reports are ready
                </h2>
                <p className="text-xs text-slate-500">
                  {unreadCount > 0
                    ? `${unreadCount} report${unreadCount > 1 ? 's have' : ' has'} not been opened yet · `
                    : ''}
                  {repScope === '__all' ? 'Whole team' : repScope} · click any card to preview, print, or download.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {periodicCards.map((c) => (
              <button
                key={c.days}
                type="button"
                onClick={() => {
                  storageSet(`leaddesk.repseen.${c.days}`, t);
                  onOpenPeriodicReport(c.days);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-[var(--color-brand)]/60 p-3 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-700 group-hover:text-[var(--color-brand)]">
                    {c.name} report
                  </span>
                  {c.isNew && (
                    <span className="rounded bg-red-600 text-white text-[9px] font-bold px-1.5 py-0.5 leading-none">
                      NEW
                    </span>
                  )}
                </div>
                <div className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums leading-none">
                  {c.count}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {c.won} converted ·{' '}
                  {c.delta == null ? (
                    c.label
                  ) : c.delta === 0 ? (
                    'flat vs prev'
                  ) : (
                    <span className={c.delta > 0 ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                      {c.delta > 0 ? '▲' : '▼'} {Math.abs(c.delta)}%
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Dashboard Filters */}
      <FilterBar
        filters={filters}
        onChange={(patch) => onFiltersChange(patch)}
        onReset={() =>
          onFiltersChange({ range: 'all', from: '', to: '', source: '', product: '', campaign: '', owner: '' })
        }
        leads={leads}
        sources={settings.sources}
        products={settings.products}
        campaigns={settings.campaigns}
        owners={owners}
      />

      {/* Primary KPI Overview */}
      <section aria-label="KPI overview" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {primaryKpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.label}
              type="button"
              onClick={() => onGoLeads(k.patch)}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-card hover:border-[var(--color-brand)]/50 hover:shadow-md transition-all text-left cursor-pointer group flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 group-hover:text-slate-700">
                  {k.label}
                </span>
                <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', k.accent)}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div
                className={cn(
                  'font-display text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums leading-none',
                  k.valueClass || 'text-slate-900',
                )}
              >
                {k.value}
              </div>
            </button>
          );
        })}
      </section>

      {/* Secondary Snapshot Strip */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-card grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'open' })}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer rounded-l-xl"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <TrendingUp className="w-3 h-3" /> Open pipeline
          </span>
          <span className="text-base font-bold text-slate-900 tabular-nums">{openCount}</span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'qualified' })}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500">Qualified leads</span>
          <span className="block text-base font-bold text-teal-700 tabular-nums">{qualified}</span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ owner: '__none' })}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <UserX className="w-3 h-3" /> Unassigned
          </span>
          <span className={cn('block text-base font-bold tabular-nums', unassigned ? 'text-amber-700' : 'text-slate-900')}>
            {unassigned}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'dupes' })}
          className="px-4 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <CopyCheck className="w-3 h-3" /> Possible duplicates
          </span>
          <span className={cn('block text-base font-bold tabular-nums', dupCount ? 'text-red-600' : 'text-slate-900')}>
            {dupCount}
          </span>
        </button>
        <div className="px-4 py-3 text-left">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Median response
          </span>
          <span className="block text-base font-bold text-slate-900 tabular-nums">
            {medResp == null ? '–' : `${medResp} ${medResp === 1 ? 'day' : 'days'}`}
          </span>
        </div>
      </div>

      {/* Section: Acquisition & Conversion */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Leads by source */}
        <Card>
          <CardHeader>
            <CardTitle>Leads by source</CardTitle>
            <CardDescription>Green = Converted (Won). Click a bar to filter All leads.</CardDescription>
          </CardHeader>
          <CardContent>
            {sourceData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No data for current filters.</p>
            ) : (
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={sourceData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={135}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Won"
                      stackId="a"
                      fill="#0f7a3a"
                      radius={[0, 0, 0, 0]}
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({ source: data.name === '(not set)' ? '' : String(data.name) })
                      }
                    />
                    <Bar
                      dataKey="Active"
                      stackId="a"
                      fill="#1240e0"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({ source: data.name === '(not set)' ? '' : String(data.name) })
                      }
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 2. Conversion funnel */}
        <Card>
          <CardHeader>
            <CardTitle>Conversion funnel</CardTitle>
            <CardDescription>How far enquiries have progressed. Click a stage to view leads.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3.5 pt-2">
              {funnelData.map((step, i) => {
                const widthPct = total ? Math.max(step.n ? 8 : 0, Math.round((step.n / total) * 100)) : 0;
                const conv = pct(step.n, total);
                const prev = i > 0 ? funnelData[i - 1].n : total;
                const dropOff = i > 0 ? pct(step.n, prev) : total ? '100%' : '–';
                return (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => onGoLeads(step.patch)}
                    className="w-full text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-slate-800 group-hover:text-[var(--color-brand)]">
                        {step.label}
                      </span>
                      <span className="tabular-nums text-slate-500">
                        <b className="text-slate-900 text-sm mr-1.5">{step.n}</b>
                        {conv} of total
                        {i > 0 && <span className="ml-2 text-slate-400">({dropOff} of prev)</span>}
                      </span>
                    </div>
                    <div className="h-9 w-full rounded-lg bg-slate-100 overflow-hidden flex items-center">
                      <div
                        className="h-full rounded-lg transition-all duration-300 flex items-center justify-end pr-2.5"
                        style={{ width: `${widthPct}%`, backgroundColor: step.color }}
                      >
                        {widthPct >= 22 && (
                          <span className="text-[11px] font-semibold text-white tabular-nums">
                            {conv}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* 3. Leads by product / application */}
        <Card>
          <CardHeader>
            <CardTitle>Leads by product / application</CardTitle>
            <CardDescription>Comparative demand and won conversions per product.</CardDescription>
          </CardHeader>
          <CardContent>
            {productData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No data for current filters.</p>
            ) : (
              <div className="h-[270px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={productData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Active"
                      stackId="p"
                      fill="#0d9488"
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({ product: data.name === '(not set)' ? '' : String(data.name) })
                      }
                    />
                    <Bar
                      dataKey="Won"
                      stackId="p"
                      fill="#0f7a3a"
                      radius={[4, 4, 0, 0]}
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({ product: data.name === '(not set)' ? '' : String(data.name) })
                      }
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 4. Leads by status (Donut chart) */}
        <Card>
          <CardHeader>
            <CardTitle>Leads by status</CardTitle>
            <CardDescription>Distribution across all CRM stages. Click a slice or item to filter.</CardDescription>
          </CardHeader>
          <CardContent>
            {statusData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No data for current filters.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] items-center gap-3">
                <div className="h-[250px] relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={95}
                        paddingAngle={2}
                        cursor="pointer"
                        onClick={(data) => onGoLeads({ status: String(data.name) })}
                      >
                        {statusData.map((s) => (
                          <Cell key={s.name} fill={s.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {total}
                    </span>
                    <span className="text-[11px] text-slate-500">Leads</span>
                  </div>
                </div>
                <div className="space-y-1.5 max-h-[250px] overflow-y-auto pr-1">
                  {statusData.map((s) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => onGoLeads({ status: s.name })}
                      className="w-full flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-md hover:bg-slate-50 transition-colors cursor-pointer text-left"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span className="truncate text-slate-700">{s.name}</span>
                      </span>
                      <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                        {s.value}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 5. Owner workload */}
        <Card>
          <CardHeader>
            <CardTitle>Owner workload</CardTitle>
            <CardDescription>Open leads per executive. Red = overdue follow-ups.</CardDescription>
          </CardHeader>
          <CardContent>
            {ownerData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No open leads in current filters.</p>
            ) : (
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ownerData}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12, fill: '#334155' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="OnTrack"
                      name="On track"
                      stackId="o"
                      fill="#1240e0"
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({
                          owner: data.name === 'Unassigned' ? '__none' : String(data.name),
                          special: 'open',
                        })
                      }
                    />
                    <Bar
                      dataKey="Overdue"
                      stackId="o"
                      fill="#c8231b"
                      radius={[0, 4, 4, 0]}
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({
                          owner: data.name === 'Unassigned' ? '__none' : String(data.name),
                          special: 'overdue',
                        })
                      }
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 6. Leads by campaign */}
        <Card>
          <CardHeader>
            <CardTitle>Leads by campaign</CardTitle>
            <CardDescription>Click a bar to view leads attributed to that campaign.</CardDescription>
          </CardHeader>
          <CardContent>
            {campaignData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No data for current filters.</p>
            ) : (
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={campaignData} margin={{ top: 8, right: 16, left: 0, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#334155' }}
                      angle={-15}
                      textAnchor="end"
                      interval={0}
                      height={54}
                    />
                    <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="Leads"
                      fill="#0f2547"
                      radius={[4, 4, 0, 0]}
                      cursor="pointer"
                      onClick={(data) =>
                        onGoLeads({ campaign: data.name === '(not set)' ? '' : String(data.name) })
                      }
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 7. New leads per week */}
        <Card>
          <CardHeader>
            <CardTitle>New leads per week</CardTitle>
            <CardDescription>Weekly enquiry volume over the last 12 active weeks.</CardDescription>
          </CardHeader>
          <CardContent>
            {weeklyData.length === 0 ? (
              <p className="text-sm text-slate-400 py-12 text-center">No dated leads in current filters.</p>
            ) : (
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={weeklyData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                    <defs>
                      <linearGradient id="weeklyFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1240e0" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#1240e0" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5a6578' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Area
                      type="monotone"
                      dataKey="leads"
                      name="New leads"
                      stroke="#1240e0"
                      strokeWidth={2.5}
                      fill="url(#weeklyFill)"
                      activeDot={{
                        r: 5,
                        cursor: 'pointer',
                        onClick: (_e: unknown, payload: unknown) => {
                          const p = payload as { payload?: { key?: string } };
                          if (p?.payload?.key) {
                            onGoLeads({
                              range: 'custom',
                              from: p.payload.key,
                              to: addDays(p.payload.key, 6),
                            });
                          }
                        },
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 8. Data quality attention cards */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle>Data quality</CardTitle>
                <CardDescription>Fix these so reports and follow-ups stay reliable.</CardDescription>
              </div>
              <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                {dqItems.complete == null ? 'No data' : `${dqItems.complete}% attributed`}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {dqItems.checks.map((item) => {
                const hasIssue = item.count > 0;
                return (
                  <button
                    key={item.special}
                    type="button"
                    onClick={() => onGoLeads({ special: item.special })}
                    className={cn(
                      'rounded-lg border p-3 text-left transition-all cursor-pointer flex items-start justify-between gap-2',
                      hasIssue
                        ? item.critical
                          ? 'border-red-200 bg-red-50/60 hover:bg-red-50'
                          : 'border-amber-200/80 bg-amber-50/40 hover:bg-amber-50'
                        : 'border-emerald-200/70 bg-emerald-50/40 hover:bg-emerald-50',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{item.detail}</p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums shrink-0',
                        hasIssue
                          ? item.critical
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700',
                      )}
                    >
                      {hasIssue ? (
                        <>
                          <AlertTriangle className="w-3 h-3" />
                          {item.count}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3" />0
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
