import * as React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Globe,
  Megaphone,
  Percent,
  Plus,
  SearchCheck,
  Target,
  Upload,
  UserX,
  Users,
} from 'lucide-react';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import {
  computeCampaignStats,
  computeOrgSummary,
  computeOwnerWorkload,
  computeSeoStats,
} from '@/src/lib/analytics';
import { cn, computeDupSet, groupLeads, matchLead, pct } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { DashboardLayout } from './DashboardLayout';
import { KPIOverviewCard } from './KPIOverviewCard';
import {
  CampaignBarChart,
  MonthlyTrendBarChart,
  OwnerWorkloadChart,
  ProductBarChart,
  SeoVsOtherChart,
  SourceBarChart,
  WeeklyTrendAreaChart,
} from './DashboardCharts';
import { AllocatedWorkPanel } from './AllocatedWorkPanel';

interface MarketingManagerDashboardProps {
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNavigate: (page: PageId) => void;
  onOpenNewLead: () => void;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
}

export function MarketingManagerDashboard({
  leads,
  team,
  settings,
  owners,
  filters,
  onFiltersChange,
  onGoLeads,
  onNavigate,
  onOpenNewLead,
  onOpenPeriodicReport,
  seenTick,
}: MarketingManagerDashboardProps) {
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const summary = React.useMemo(() => computeOrgSummary(filtered), [filtered]);
  const campaigns = React.useMemo(() => computeCampaignStats(filtered), [filtered]);
  const workload = React.useMemo(() => computeOwnerWorkload(filtered, team), [filtered, team]);
  const seo = React.useMemo(() => computeSeoStats(filtered), [filtered]);
  const sources = React.useMemo(() => groupLeads(filtered, 'source'), [filtered]);

  const assignedCount = summary.total - summary.unassigned;
  const followUpCompletion = summary.open
    ? Math.max(0, Math.round(((summary.open - summary.noFollowUp - summary.overdue) / summary.open) * 100))
    : null;

  return (
    <DashboardLayout
      role="marketing_manager"
      leads={leads}
      scopedLeads={leads}
      scopeLabel="All marketing channels"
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
          <Button variant="outline" size="sm" onClick={() => onNavigate('import')}>
            <Upload className="w-3.5 h-3.5" />
            Import leads
          </Button>
          <Button size="sm" onClick={onOpenNewLead}>
            <Plus className="w-3.5 h-3.5" />
            New enquiry
          </Button>
        </>
      }
    >
      {/* Lead Generation KPIs */}
      <section aria-label="Marketing KPI overview" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KPIOverviewCard
          label="Total leads generated"
          value={summary.total}
          icon={Megaphone}
          onClick={() => onGoLeads({})}
        />
        <KPIOverviewCard
          label="Qualified leads"
          value={summary.qualified}
          icon={Target}
          accent="text-teal-700 bg-teal-50"
          subtitle={pct(summary.qualified, summary.total)}
          onClick={() => onGoLeads({ special: 'qualified' })}
        />
        <KPIOverviewCard
          label="Converted (Won)"
          value={summary.won}
          icon={CheckCircle2}
          accent="text-emerald-700 bg-emerald-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Conversion rate"
          value={pct(summary.won, summary.total)}
          icon={Percent}
          accent="text-[var(--color-brand)] bg-blue-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Assigned vs unassigned"
          value={`${assignedCount} / ${summary.unassigned}`}
          icon={summary.unassigned ? UserX : Users}
          accent={summary.unassigned ? 'text-amber-700 bg-amber-50' : 'text-slate-600 bg-slate-100'}
          onClick={() => onGoLeads(summary.unassigned ? { owner: '__none' } : {})}
        />
        <KPIOverviewCard
          label="SEO / Website share"
          value={seo.seoShare == null ? '–' : `${seo.seoShare}%`}
          icon={Globe}
          accent="text-emerald-700 bg-emerald-50"
          subtitle={summary.total === 0 ? 'No data available' : `${seo.seoLeads.length} leads`}
          onClick={() => onGoLeads({ special: 'seo' })}
        />
      </section>

      {/* Interlinked SEO Performance Section (shared live CRM source with SEOManagerDashboard) */}
      <Card className="border-emerald-200/80 bg-gradient-to-r from-emerald-50/50 via-white to-white">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <SearchCheck className="w-4.5 h-4.5" />
              </div>
              <div>
                <CardTitle className="flex items-center gap-2 flex-wrap">
                  Connected SEO performance
                  <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Synced with SEO Manager view
                  </span>
                </CardTitle>
                <CardDescription>
                  Attributed from the same CRM records (Website contact form, Demo request, and organic/SEO-tagged campaigns; paid Google ads excluded).
                </CardDescription>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onGoLeads({ special: 'seo' })}
              className="shrink-0"
            >
              View SEO leads
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <span className="text-[11px] font-medium text-slate-500">SEO / Website leads</span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {seo.seoLeads.length}
              </div>
              <span className="text-[10px] text-slate-500">
                {seo.seoShare == null ? 'No enquiries yet' : `${seo.seoShare}% of total enquiries`}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <span className="text-[11px] font-medium text-slate-500">Website forms &amp; demos</span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {seo.websiteLeads.length}
              </div>
              <span className="text-[10px] text-slate-500">
                {seo.formSubmissions} forms · {seo.demoRequests} demos
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <span className="text-[11px] font-medium text-slate-500">SEO qualified</span>
              <div className="text-xl font-bold text-teal-700 tabular-nums mt-0.5">
                {seo.seoQualified}
              </div>
              <span className="text-[10px] text-slate-500">
                {seo.seoLeads.length === 0
                  ? 'No SEO leads yet'
                  : `${pct(seo.seoQualified, seo.seoLeads.length)} qualified rate`}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <span className="text-[11px] font-medium text-slate-500">SEO conversion</span>
              <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {seo.seoConvRate == null ? '–' : `${seo.seoConvRate}%`}
              </div>
              <span className="text-[10px] text-slate-500">
                {seo.nonSeoConvRate == null ? 'No other channel leads' : `vs ${seo.nonSeoConvRate}% other channels`}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <span className="text-[11px] font-medium text-slate-500">Last 30d SEO leads</span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {seo.last30}
              </div>
              <span className="text-[10px] text-slate-500">
                Prev 30d: {seo.prev30}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Trends & SEO Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WeeklyTrendAreaChart
          leads={filtered}
          onGoLeads={onGoLeads}
          splitSeo
          title="Weekly lead generation (SEO vs Other)"
          description="Track how SEO/website enquiries pace alongside other marketing channels."
        />
        <SeoVsOtherChart leads={filtered} onGoLeads={onGoLeads} />
      </div>

      {/* Campaign Performance Table & Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Campaign performance</CardTitle>
            <CardDescription>Click any campaign row to inspect its leads in All Leads.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-5 py-2.5">Campaign</th>
                    <th className="text-right px-3 py-2.5">Leads</th>
                    <th className="text-right px-3 py-2.5">Assigned</th>
                    <th className="text-right px-3 py-2.5">Qualified</th>
                    <th className="text-right px-3 py-2.5">Won</th>
                    <th className="text-right px-5 py-2.5">Conv.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campaigns.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-400">
                        No campaigns available
                      </td>
                    </tr>
                  ) : (
                    campaigns.map((c) => (
                      <tr
                        key={c.name}
                        onClick={() =>
                          onGoLeads({ campaign: c.name === '(no campaign)' ? '' : c.name })
                        }
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-2.5 font-medium text-slate-800 max-w-[230px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{c.name}</span>
                            {c.isSeo && (
                              <span className="shrink-0 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                                SEO
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{c.leads}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{c.assigned}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-teal-700">{c.qualified}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-emerald-700">{c.won}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                          {c.convRate == null ? '–' : `${c.convRate}%`}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        <CampaignBarChart leads={filtered} onGoLeads={onGoLeads} />
      </div>

      {/* Team Coordination & Source Quality */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <OwnerWorkloadChart leads={filtered} onGoLeads={onGoLeads} />
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Team coordination &amp; source quality</CardTitle>
            <CardDescription>
              {followUpCompletion == null
                ? 'No open leads yet. Conversion by source will appear once enquiries are logged.'
                : `Follow-up health (${followUpCompletion}% on track) and conversion by source.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <span className="text-[10px] font-medium text-slate-500">Assigned</span>
                <div className="text-lg font-bold text-slate-900 tabular-nums">{assignedCount}</div>
              </div>
              <button
                type="button"
                onClick={() => onGoLeads({ owner: '__none' })}
                className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-2.5 text-left cursor-pointer hover:bg-amber-50"
              >
                <span className="text-[10px] font-medium text-amber-800">Unassigned</span>
                <div className="text-lg font-bold text-amber-700 tabular-nums">{summary.unassigned}</div>
              </button>
              <button
                type="button"
                onClick={() => onGoLeads({ special: 'overdue' })}
                className="rounded-lg border border-red-200/80 bg-red-50/50 p-2.5 text-left cursor-pointer hover:bg-red-50"
              >
                <span className="text-[10px] font-medium text-red-700 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Overdue
                </span>
                <div className="text-lg font-bold text-red-600 tabular-nums">{summary.overdue}</div>
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-100 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-100">
                    <th className="text-left px-3 py-2">Source</th>
                    <th className="text-right px-2 py-2">Leads</th>
                    <th className="text-right px-2 py-2">Qual.</th>
                    <th className="text-right px-2 py-2">Won</th>
                    <th className="text-right px-3 py-2">Conv.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sources.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-xs text-slate-400">
                        No data available
                      </td>
                    </tr>
                  ) : (
                    sources.map((s) => (
                      <tr
                        key={s.k}
                        onClick={() => onGoLeads({ source: s.k === '(not set)' ? '' : s.k })}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-3 py-2 font-medium text-slate-800 truncate max-w-[160px]">{s.k}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{s.n}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-teal-700">{s.q}</td>
                        <td className="px-2 py-2 text-right tabular-nums text-emerald-700 font-medium">{s.w}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-700">{pct(s.w, s.n)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="text-[11px] text-slate-500">
              Active owners handling marketing leads:{' '}
              <span className="font-medium text-slate-700">
                {workload.filter((w) => w.name !== 'Unassigned').map((w) => `${w.name} (${w.open})`).join(', ') || 'None'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Source & Product Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SourceBarChart leads={filtered} onGoLeads={onGoLeads} />
        <ProductBarChart leads={filtered} onGoLeads={onGoLeads} />
        <div className="lg:col-span-2">
          <MonthlyTrendBarChart leads={filtered} />
        </div>
      </div>

      <AllocatedWorkPanel
        title="My Allocated Marketing Sheets & Records"
        description="Uploaded sheets and central records allocated specifically to your Marketing Manager account."
      />
    </DashboardLayout>
  );
}
