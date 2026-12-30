import * as React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart2,
  CheckCircle2,
  FileText,
  Globe,
  Link2Off,
  Megaphone,
  MousePointerClick,
  Percent,
  SearchCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters } from '@/src/lib/types';
import { computeCampaignStats, computeOrgSummary, computeSeoStats } from '@/src/lib/analytics';
import { cn, computeDupSet, matchLead, pct } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { DashboardLayout } from './DashboardLayout';
import { KPIOverviewCard } from './KPIOverviewCard';
import { SeoVsOtherChart, WeeklyTrendAreaChart } from './DashboardCharts';
import { AllocatedWorkPanel } from './AllocatedWorkPanel';

interface SEOManagerDashboardProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNavigate: (page: PageId) => void;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
}

export function SEOManagerDashboard({
  leads,
  settings,
  owners,
  filters,
  onFiltersChange,
  onGoLeads,
  onNavigate,
  onOpenPeriodicReport,
  seenTick,
}: SEOManagerDashboardProps) {
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const seo = React.useMemo(() => computeSeoStats(filtered), [filtered]);
  const org = React.useMemo(() => computeOrgSummary(filtered), [filtered]);
  const allCampaigns = React.useMemo(() => computeCampaignStats(filtered), [filtered]);
  const periodDelta = seo.prev30 ? Math.round(((seo.last30 - seo.prev30) / seo.prev30) * 100) : null;

  return (
    <DashboardLayout
      role="seo_manager"
      leads={leads}
      scopedLeads={seo.seoLeads}
      scopeLabel="SEO & website enquiries"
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
          <Button variant="outline" size="sm" onClick={() => onGoLeads({ special: 'website' })}>
            <Globe className="w-3.5 h-3.5" />
            Website enquiries
          </Button>
          <Button size="sm" onClick={() => onGoLeads({ special: 'seo' })}>
            <SearchCheck className="w-3.5 h-3.5" />
            All SEO leads
          </Button>
        </>
      }
    >
      {/* Attribution basis banner */}
      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Attribution basis:</strong> Counts real CRM records from{' '}
          <em>Website contact form</em>, <em>Demo request</em>, and organic/SEO-tagged campaigns (paid <em>Google ads</em> excluded). Synced with Marketing Manager view.
        </span>
        <span className="font-semibold tabular-nums shrink-0">
          {org.total === 0
            ? 'No CRM leads yet'
            : `${seo.seoLeads.length} / ${org.total} CRM leads (${seo.seoShare}%)`}
        </span>
      </div>

      {/* SEO Lead Generation KPIs */}
      <section aria-label="SEO lead KPI overview" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KPIOverviewCard
          label="Website enquiries"
          value={seo.websiteLeads.length}
          icon={Globe}
          accent="text-emerald-700 bg-emerald-50"
          onClick={() => onGoLeads({ special: 'website' })}
        />
        <KPIOverviewCard
          label="SEO-attributed leads"
          value={seo.seoLeads.length}
          icon={SearchCheck}
          accent="text-emerald-700 bg-emerald-50"
          subtitle={seo.seoShare == null ? 'No data available' : `${seo.seoShare}% share`}
          onClick={() => onGoLeads({ special: 'seo' })}
        />
        <KPIOverviewCard
          label="Contact form leads"
          value={seo.formSubmissions}
          icon={FileText}
          accent="text-blue-700 bg-blue-50"
          onClick={() => onGoLeads({ source: 'Website contact form' })}
        />
        <KPIOverviewCard
          label="Demo requests"
          value={seo.demoRequests}
          icon={MousePointerClick}
          accent="text-teal-700 bg-teal-50"
          onClick={() => onGoLeads({ source: 'Demo request' })}
        />
        <KPIOverviewCard
          label="Organic conversion"
          value={seo.seoConvRate == null ? '–' : `${seo.seoConvRate}%`}
          icon={Percent}
          accent="text-emerald-700 bg-emerald-50"
          subtitle={seo.seoLeads.length === 0 ? 'No SEO leads yet' : `${seo.seoWon} won deals`}
          onClick={() => onGoLeads({ special: 'seo' })}
        />
        <KPIOverviewCard
          label="Last 30d vs prev 30d"
          value={seo.last30}
          icon={TrendingUp}
          accent="text-[var(--color-brand)] bg-blue-50"
          delta={
            periodDelta == null
              ? { text: `Prev: ${seo.prev30}`, tone: 'neutral' }
              : {
                  text: `${periodDelta >= 0 ? '▲' : '▼'} ${Math.abs(periodDelta)}%`,
                  tone: periodDelta >= 0 ? 'positive' : 'negative',
                }
          }
          subtitle={`Prev: ${seo.prev30}`}
        />
      </section>

      {/* External Website Analytics Integration Placeholders (ZERO fabricated metrics) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-dashed border-slate-300 bg-slate-50/50">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                  <BarChart2 className="w-4 h-4" />
                </div>
                <CardTitle className="text-sm">Google Analytics 4</CardTitle>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                <Link2Off className="w-3 h-3" /> Not connected
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-600 leading-relaxed">
              Organic sessions, user engagement, and traffic trends will appear here once GA4 is connected. No placeholder numbers are displayed.
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-500">
              Expected metrics: Organic sessions · Engaged sessions · Goal completions
            </div>
          </CardContent>
        </Card>

        <Card className="border-dashed border-slate-300 bg-slate-50/50">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                  <SearchCheck className="w-4 h-4" />
                </div>
                <CardTitle className="text-sm">Google Search Console</CardTitle>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                <Link2Off className="w-3 h-3" /> Not connected
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-600 leading-relaxed">
              Search impressions, organic clicks, average CTR, and top search queries will populate here after Search Console authorization.
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-500">
              Expected metrics: Impressions · Clicks · Average position · Queries
            </div>
          </CardContent>
        </Card>

        <Card className="border-dashed border-slate-300 bg-slate-50/50">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
                  <Globe className="w-4 h-4" />
                </div>
                <CardTitle className="text-sm">Landing Page Traffic</CardTitle>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                <Link2Off className="w-3 h-3" /> Not connected
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-slate-600 leading-relaxed">
              Page-level visits and landing-page conversion rates require analytics integration and UTM capture on web forms.
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-500">
              CRM currently tracks {seo.formSubmissions} contact forms &amp; {seo.demoRequests} demo requests.
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts: Weekly SEO vs Other + Channel Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WeeklyTrendAreaChart
          leads={filtered}
          onGoLeads={onGoLeads}
          splitSeo
          title="SEO / Website vs other channels (weekly)"
          description="Weekly enquiry pacing calculated strictly from CRM lead records."
        />
        <SeoVsOtherChart leads={filtered} onGoLeads={onGoLeads} />
      </div>

      {/* SEO Lead Quality Breakdown & Connected Marketing Context */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.2fr_1fr] gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>SEO lead quality breakdown</CardTitle>
            <CardDescription>
              Downstream sales progression of SEO &amp; website enquiries
              {seo.avgDaysOpen == null ? '.' : ` (avg. ${seo.avgDaysOpen}d open).`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onGoLeads({ special: 'seo' })}
              className="rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white p-3 text-left cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500">Total SEO leads</span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {seo.seoLeads.length}
              </div>
            </button>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <span className="text-[11px] font-medium text-slate-500">Assigned to sales</span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {seo.seoAssigned}
              </div>
              <span className="text-[10px] text-slate-500">
                {seo.seoLeads.length === 0
                  ? 'No SEO leads yet'
                  : `${pct(seo.seoAssigned, seo.seoLeads.length)} assigned`}
              </span>
            </div>
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-3">
              <span className="text-[11px] font-medium text-amber-800">Pending contact</span>
              <div className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
                {seo.seoPending}
              </div>
            </div>
            <div className="rounded-lg border border-teal-200/80 bg-teal-50/40 p-3">
              <span className="text-[11px] font-medium text-teal-800 flex items-center gap-1">
                <Target className="w-3 h-3" /> Qualified
              </span>
              <div className="text-xl font-bold text-teal-700 tabular-nums mt-0.5">
                {seo.seoQualified}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-3">
              <span className="text-[11px] font-medium text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Converted (Won)
              </span>
              <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {seo.seoWon}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                <AlertCircle className="w-3 h-3 text-red-500" /> Overdue / Unqual.
              </span>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                <span className={cn(seo.seoOverdue ? 'text-red-600' : 'text-slate-700')}>
                  {seo.seoOverdue}
                </span>
                <span className="text-slate-400 font-normal"> / </span>
                <span className="text-slate-600">{seo.seoUnqualified}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-teal-200/80">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-teal-700" />
                <CardTitle>Connected marketing context</CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('reports')} className="h-7 px-2 text-xs">
                SEO report <ArrowUpRight className="w-3 h-3" />
              </Button>
            </div>
            <CardDescription>
              How SEO contributes to total marketing enquiries across all CRM channels.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <span className="text-[10px] font-medium text-slate-500">All CRM leads</span>
                <div className="text-lg font-bold text-slate-900 tabular-nums">{org.total}</div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
                <span className="text-[10px] font-medium text-emerald-800">SEO share</span>
                <div className="text-lg font-bold text-emerald-700 tabular-nums">
                  {seo.seoShare == null ? '–' : `${seo.seoShare}%`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <span className="text-[10px] font-medium text-slate-500">Other conv.</span>
                <div className="text-lg font-bold text-slate-900 tabular-nums">
                  {seo.nonSeoConvRate == null ? '–' : `${seo.nonSeoConvRate}%`}
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              {allCampaigns.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No campaigns available</p>
              ) : (
                allCampaigns.slice(0, 4).map((c) => {
                  const widthPct = org.total ? Math.max(4, Math.round((c.leads / org.total) * 100)) : 0;
                  return (
                    <div key={c.name} className="text-xs">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="truncate text-slate-700 font-medium flex items-center gap-1.5">
                          {c.name}
                          {c.isSeo && (
                            <span className="rounded bg-emerald-50 border border-emerald-200 px-1 text-[9px] font-bold text-emerald-700">
                              SEO
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-slate-500 shrink-0">
                          {c.leads} ({c.convRate == null ? '–' : `${c.convRate}% won`})
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={cn('h-full rounded-full', c.isSeo ? 'bg-emerald-500' : 'bg-[#1240e0]')}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SEO Campaign Tracking Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>SEO campaign tracking (live CRM data)</CardTitle>
              <CardDescription>
                Campaigns generating website or organic-attributed leads in the CRM.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => onNavigate('reports')}>
              Export SEO report
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {seo.seoCampaigns.length === 0 ? (
            <p className="text-sm text-slate-400 py-10 text-center">
              No SEO-attributed campaigns found in the current filter range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-5 py-2.5">Campaign</th>
                    <th className="text-right px-3 py-2.5">SEO leads</th>
                    <th className="text-right px-3 py-2.5">Assigned</th>
                    <th className="text-right px-3 py-2.5">Qualified</th>
                    <th className="text-right px-3 py-2.5">Won</th>
                    <th className="text-right px-5 py-2.5">Conv. rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {seo.seoCampaigns.map((c) => (
                    <tr
                      key={c.name}
                      onClick={() => onGoLeads({ campaign: c.name, special: 'seo' })}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-2.5 font-medium text-slate-800">{c.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{c.leads}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{c.assigned}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-teal-700">{c.qualified}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium text-emerald-700">{c.won}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                        {c.convRate == null ? '–' : `${c.convRate}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AllocatedWorkPanel
        title="My Allocated SEO Sheets & Records"
        description="Uploaded sheets and central records allocated specifically to your SEO Manager account."
      />
    </DashboardLayout>
  );
}
