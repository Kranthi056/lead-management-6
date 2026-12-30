import * as React from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  IndianRupee,
  Percent,
  Sparkles,
  TrendingUp,
  UserX,
  Users,
} from 'lucide-react';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import {
  computeCampaignStats,
  computeDataQuality,
  computeOrgSummary,
  computeOwnerWorkload,
} from '@/src/lib/analytics';
import { cn, computeDupSet, matchLead, money, pct } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { OwnerChip } from '@/src/components/ui/crm-badges';
import { DashboardLayout } from './DashboardLayout';
import { KPIOverviewCard } from './KPIOverviewCard';
import {
  MonthlyTrendBarChart,
  ProductBarChart,
  SourceBarChart,
  WeeklyTrendAreaChart,
} from './DashboardCharts';

interface DirectorDashboardProps {
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNavigate: (page: PageId) => void;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
}

export function DirectorDashboard({
  leads,
  team,
  settings,
  owners,
  filters,
  onFiltersChange,
  onGoLeads,
  onNavigate,
  onOpenPeriodicReport,
  seenTick,
}: DirectorDashboardProps) {
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const summary = React.useMemo(() => computeOrgSummary(filtered), [filtered]);
  const campaigns = React.useMemo(() => computeCampaignStats(filtered), [filtered]);
  const workload = React.useMemo(() => computeOwnerWorkload(filtered, team), [filtered, team]);
  const dq = React.useMemo(() => computeDataQuality(filtered), [filtered]);

  const underperformingCampaigns = campaigns.filter(
    (c) => c.name !== '(no campaign)' && c.leads >= 3 && c.convRate != null && c.convRate < 10,
  );
  const overloadedOwners = workload.filter((w) => w.name !== 'Unassigned' && w.overdue >= 3);
  const topDqIssues = dq.checks.reduce((acc, c) => acc + c.count, 0);

  return (
    <DashboardLayout
      role="director"
      leads={leads}
      scopedLeads={leads}
      scopeLabel="Executive business view"
      sources={settings.sources}
      products={settings.products}
      campaigns={settings.campaigns}
      owners={owners}
      filters={filters}
      onFiltersChange={onFiltersChange}
      onOpenPeriodicReport={onOpenPeriodicReport}
      seenTick={seenTick}
      headerActions={
        <>
          <Button variant="outline" size="sm" onClick={() => onNavigate('perf')}>
            <TrendingUp className="w-3.5 h-3.5" />
            Performance
          </Button>
          <Button size="sm" onClick={() => onNavigate('reports')}>
            <BarChart3 className="w-3.5 h-3.5" />
            Open reports
          </Button>
        </>
      }
    >
      {/* Executive Business Summary */}
      <section aria-label="Executive KPI summary" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <KPIOverviewCard
          label="Total enquiries"
          value={summary.total}
          icon={Users}
          onClick={() => onGoLeads({})}
        />
        <KPIOverviewCard
          label="New enquiries"
          value={summary.fresh}
          icon={Sparkles}
          accent="text-blue-700 bg-blue-50"
          onClick={() => onGoLeads({ status: 'New' })}
        />
        <KPIOverviewCard
          label="Active leads"
          value={summary.open}
          icon={Activity}
          accent="text-amber-700 bg-amber-50"
          onClick={() => onGoLeads({ special: 'open' })}
        />
        <KPIOverviewCard
          label="Converted"
          value={summary.won}
          icon={CheckCircle2}
          accent="text-emerald-700 bg-emerald-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Conversion rate"
          value={pct(summary.won, summary.total)}
          icon={Percent}
          accent="text-teal-700 bg-teal-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Open pipeline value"
          value={money(summary.pipelineValue)}
          icon={IndianRupee}
          accent="text-[var(--color-brand)] bg-blue-50"
          subtitle="Active deals"
          onClick={() => onNavigate('funnel')}
        />
        <KPIOverviewCard
          label="Won deal value"
          value={money(summary.wonValue)}
          icon={Award}
          accent="text-emerald-700 bg-emerald-50"
          valueClass="text-emerald-700"
          subtitle="Converted"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
      </section>

      {/* Management Attention Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'overdue' })}
          className={cn(
            'rounded-xl border p-4 text-left shadow-card transition-all cursor-pointer',
            summary.overdue
              ? 'border-red-200 bg-red-50/50 hover:bg-red-50'
              : 'border-slate-200 bg-white hover:bg-slate-50',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">High overdue load</span>
            <AlertCircle className={cn('w-4 h-4', summary.overdue ? 'text-red-600' : 'text-slate-400')} />
          </div>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
            {summary.overdue} <span className="text-xs font-medium text-slate-500">overdue</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {overloadedOwners.length
              ? `${overloadedOwners.map((o) => o.name).join(', ')} have 3+ overdue`
              : 'No executive exceeds 3 overdue follow-ups'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onGoLeads({ owner: '__none' })}
          className={cn(
            'rounded-xl border p-4 text-left shadow-card transition-all cursor-pointer',
            summary.unassigned
              ? 'border-amber-200 bg-amber-50/50 hover:bg-amber-50'
              : 'border-slate-200 bg-white hover:bg-slate-50',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">Unassigned leads</span>
            <UserX className={cn('w-4 h-4', summary.unassigned ? 'text-amber-600' : 'text-slate-400')} />
          </div>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">{summary.unassigned}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {filtered.length === 0
              ? 'No enquiries yet'
              : summary.unassigned
                ? 'Needs executive allocation'
                : 'All enquiries assigned'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('perf')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-card hover:bg-slate-50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">Low-converting campaigns</span>
            <AlertTriangle className={cn('w-4 h-4', underperformingCampaigns.length ? 'text-amber-600' : campaigns.length === 0 ? 'text-slate-400' : 'text-emerald-600')} />
          </div>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
            {underperformingCampaigns.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
            {campaigns.filter((c) => c.name !== '(no campaign)').length === 0
              ? 'No campaigns available'
              : underperformingCampaigns.length
                ? underperformingCampaigns.slice(0, 2).map((c) => c.name).join(', ')
                : 'All active campaigns >= 10% conv.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onGoLeads({ special: 'dupes' })}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-card hover:bg-slate-50 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">Data completeness</span>
            <CheckCircle2 className={cn('w-4 h-4', dq.completeness == null ? 'text-slate-400' : dq.completeness >= 90 ? 'text-emerald-600' : 'text-amber-600')} />
          </div>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
            {dq.completeness == null ? '–' : `${dq.completeness}%`}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {filtered.length === 0 ? 'No data available' : `${topDqIssues} data quality flags detected`}
          </p>
        </button>
      </div>

      {/* Performance Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WeeklyTrendAreaChart leads={filtered} onGoLeads={onGoLeads} />
        <MonthlyTrendBarChart leads={filtered} />
      </div>

      {/* Marketing Overview Table + Team Performance Table */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Marketing campaign conversion</CardTitle>
            <CardDescription>Enquiry volume, won deals, and revenue value by campaign.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-5 py-2.5">Campaign</th>
                    <th className="text-right px-3 py-2.5">Leads</th>
                    <th className="text-right px-3 py-2.5">Won</th>
                    <th className="text-right px-3 py-2.5">Conv.</th>
                    <th className="text-right px-5 py-2.5">Won value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campaigns.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-400">
                        No campaigns available
                      </td>
                    </tr>
                  ) : (
                    campaigns.slice(0, 7).map((c) => (
                      <tr
                        key={c.name}
                        onClick={() =>
                          onGoLeads({ campaign: c.name === '(no campaign)' ? '' : c.name })
                        }
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-2.5 font-medium text-slate-800 max-w-[210px] truncate">
                          {c.name}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{c.leads}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-medium">{c.won}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                          {c.convRate == null ? '–' : `${c.convRate}%`}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums font-medium text-slate-900">
                          {c.wonValue ? money(c.wonValue) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Team performance &amp; conversion</CardTitle>
            <CardDescription>Executive workload, overdue count, and 30-day logged activity.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-5 py-2.5">Executive</th>
                    <th className="text-right px-3 py-2.5">Total</th>
                    <th className="text-right px-3 py-2.5">Won</th>
                    <th className="text-right px-3 py-2.5">Conv.</th>
                    <th className="text-right px-3 py-2.5">Overdue</th>
                    <th className="text-right px-5 py-2.5">30d act.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workload.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">
                        No team members or assigned leads yet.
                      </td>
                    </tr>
                  ) : (
                    workload.map((row) => (
                      <tr
                        key={row.name}
                        onClick={() =>
                          onGoLeads({ owner: row.name === 'Unassigned' ? '__none' : row.name })
                        }
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-2.5">
                          <OwnerChip owner={row.name === 'Unassigned' ? '' : row.name} />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{row.total}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-medium">{row.won}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                          {row.convRate == null ? '–' : `${row.convRate}%`}
                        </td>
                        <td className={cn('px-3 py-2.5 text-right tabular-nums font-semibold', row.overdue ? 'text-red-600' : 'text-slate-400')}>
                          {row.overdue}
                        </td>
                        <td className="px-5 py-2.5 text-right tabular-nums text-slate-600">
                          {row.activities30d}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sources & Products Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SourceBarChart leads={filtered} onGoLeads={onGoLeads} />
        <ProductBarChart leads={filtered} onGoLeads={onGoLeads} />
      </div>
    </DashboardLayout>
  );
}
