import * as React from 'react';
import {
  Activity,
  AlertCircle,
  Archive,
  BarChart3,
  CheckCircle2,
  Clock,
  CopyCheck,
  Download,
  Percent,
  PhoneOff,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import { computeDataQuality, computeOrgSummary, computeOwnerWorkload } from '@/src/lib/analytics';
import { cn, computeDupSet, matchLead, pct } from '@/src/lib/utils';
import { exportLeads } from '@/src/lib/excel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { OwnerChip } from '@/src/components/ui/crm-badges';
import { DashboardLayout } from './DashboardLayout';
import { KPIOverviewCard } from './KPIOverviewCard';
import {
  CampaignBarChart,
  ConversionFunnelCard,
  DataQualityGrid,
  OwnerWorkloadChart,
  ProductBarChart,
  SourceBarChart,
  StatusDonutChart,
  WeeklyTrendAreaChart,
} from './DashboardCharts';

interface SuperAdminDashboardProps {
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNavigate: (page: PageId) => void;
  onAddMember: () => void;
  onOpenNewLead: () => void;
  onOpenPeriodicReport: (days: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  seenTick: number;
}

export function SuperAdminDashboard({
  leads,
  team,
  settings,
  owners,
  filters,
  onFiltersChange,
  onGoLeads,
  onNavigate,
  onAddMember,
  onOpenNewLead,
  onOpenPeriodicReport,
  onNotify,
  seenTick,
}: SuperAdminDashboardProps) {
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const summary = React.useMemo(() => computeOrgSummary(filtered), [filtered]);
  const workload = React.useMemo(() => computeOwnerWorkload(filtered, team), [filtered, team]);
  const dq = React.useMemo(() => computeDataQuality(filtered), [filtered]);
  const dupCount = React.useMemo(
    () => filtered.filter((l) => dupSet.has(l.id)).length,
    [filtered, dupSet],
  );

  const activeTeamCount = team.filter((m) => m.active !== false).length;
  const inactiveTeamCount = team.length - activeTeamCount;
  const totalAct30d = workload.reduce((acc, w) => acc + w.activities30d, 0);

  const handleExport = async () => {
    try {
      const msg = await exportLeads(filtered, 'xlsx', settings.followUpGapDays);
      onNotify(msg);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    }
  };

  return (
    <DashboardLayout
      role="super_admin"
      leads={leads}
      scopedLeads={leads}
      scopeLabel="Whole organization"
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
          <Button variant="outline" size="sm" onClick={() => onNavigate('users')}>
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-brand)]" />
            User Management
          </Button>
          <Button variant="outline" size="sm" onClick={onAddMember}>
            <UserPlus className="w-3.5 h-3.5" />
            Add executive
          </Button>
          <Button size="sm" onClick={onOpenNewLead}>
            <Plus className="w-3.5 h-3.5" />
            New enquiry
          </Button>
        </>
      }
    >
      {/* Organization KPI Overview */}
      <section aria-label="Organization KPI overview" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        <KPIOverviewCard
          label="Total leads"
          value={summary.total}
          icon={Users}
          onClick={() => onGoLeads({})}
        />
        <KPIOverviewCard
          label="New leads"
          value={summary.fresh}
          icon={Sparkles}
          accent={summary.fresh ? 'text-blue-700 bg-blue-50' : 'text-slate-500 bg-slate-100'}
          onClick={() => onGoLeads({ status: 'New' })}
        />
        <KPIOverviewCard
          label="Running"
          value={summary.running}
          icon={Activity}
          accent="text-amber-700 bg-amber-50"
          onClick={() => onGoLeads({ special: 'oc_Running' })}
        />
        <KPIOverviewCard
          label="Converted"
          value={summary.won}
          icon={CheckCircle2}
          accent="text-emerald-700 bg-emerald-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Closed"
          value={summary.closed}
          icon={Archive}
          accent="text-slate-600 bg-slate-100"
          onClick={() => onGoLeads({ special: 'oc_Closed' })}
        />
        <KPIOverviewCard
          label="Conversion rate"
          value={pct(summary.won, summary.total)}
          icon={Percent}
          accent="text-teal-700 bg-teal-50"
          onClick={() => onGoLeads({ status: 'Won' })}
        />
        <KPIOverviewCard
          label="Overdue"
          value={summary.overdue}
          icon={AlertCircle}
          accent={summary.overdue ? 'text-red-700 bg-red-50' : 'text-slate-500 bg-slate-100'}
          valueClass={summary.overdue ? 'text-red-600' : 'text-slate-900'}
          onClick={() => onGoLeads({ special: 'overdue' })}
        />
        <KPIOverviewCard
          label="Team members"
          value={team.length}
          icon={Users}
          accent="text-slate-700 bg-slate-100"
          subtitle={`${activeTeamCount} active`}
          onClick={() => onNavigate('team')}
        />
      </section>

      {/* Operational Monitoring Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => onGoLeads({ owner: '__none' })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-card hover:border-amber-300 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <UserX className="w-3.5 h-3.5 text-amber-600" /> Unassigned
          </span>
          <span className={cn('block text-xl font-bold tabular-nums mt-0.5', summary.unassigned ? 'text-amber-700' : 'text-slate-900')}>
            {summary.unassigned}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'nofu' })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-card hover:border-amber-300 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> No follow-up date
          </span>
          <span className={cn('block text-xl font-bold tabular-nums mt-0.5', summary.noFollowUp ? 'text-amber-700' : 'text-slate-900')}>
            {summary.noFollowUp}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'overdue' })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-card hover:border-red-300 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 text-red-600" /> Overdue items
          </span>
          <span className={cn('block text-xl font-bold tabular-nums mt-0.5', summary.overdue ? 'text-red-600' : 'text-slate-900')}>
            {summary.overdue}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onGoLeads({ special: 'dupes' })}
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-card hover:border-red-300 transition-colors cursor-pointer"
        >
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <CopyCheck className="w-3.5 h-3.5 text-red-600" /> Possible duplicates
          </span>
          <span className={cn('block text-xl font-bold tabular-nums mt-0.5', dupCount ? 'text-red-600' : 'text-slate-900')}>
            {dupCount}
          </span>
        </button>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-card">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-500" /> Median response
          </span>
          <span className="block text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {summary.medResp == null ? '–' : `${summary.medResp}d`}
          </span>
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <PhoneOff className="w-3.5 h-3.5 text-slate-400" /> Call outcome sync
          </span>
          <span className="block text-xs font-semibold text-slate-700 mt-1">
            Telephony not connected
          </span>
          <span className="block text-[10px] text-slate-500 leading-tight mt-0.5">
            Automated call-connect metrics pending integration.
          </span>
        </div>
      </div>

      {/* Team Management Summary & Admin Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <CardTitle>Team management summary</CardTitle>
                <CardDescription>
                  {team.length} total ({activeTeamCount} active, {inactiveTeamCount} inactive) ·{' '}
                  {totalAct30d} logged activities in the last 30 days.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => onNavigate('team')}>
                Manage team
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-5 py-2.5">Owner</th>
                    <th className="text-right px-3 py-2.5">Total</th>
                    <th className="text-right px-3 py-2.5">Open</th>
                    <th className="text-right px-3 py-2.5">Overdue</th>
                    <th className="text-right px-3 py-2.5">Won</th>
                    <th className="text-right px-5 py-2.5">30d activity</th>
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
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-2.5">
                          <OwnerChip owner={row.name === 'Unassigned' ? '' : row.name} />
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                          {row.total}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-900">
                          {row.open}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2.5 text-right tabular-nums font-semibold',
                            row.overdue ? 'text-red-600' : 'text-slate-400',
                          )}
                        >
                          {row.overdue}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-medium">
                          {row.won}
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

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Admin shortcuts</CardTitle>
            <CardDescription>
              Direct access to workspace setup, imports, reports, and data hygiene{' '}
              {dq.completeness == null ? '(no leads yet).' : `(${dq.completeness}% attributed).`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5">
            <Button variant="outline" className="justify-start h-10 col-span-2 border-blue-200 bg-blue-50/40 hover:bg-blue-50" onClick={() => onNavigate('users')}>
              <ShieldCheck className="w-4 h-4 text-[var(--color-brand)]" />
              User Management &amp; Invites
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={onAddMember}>
              <UserPlus className="w-4 h-4 text-[var(--color-brand)]" />
              Add executive
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={() => onNavigate('team')}>
              <Users className="w-4 h-4 text-slate-600" />
              Manage team
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={() => onNavigate('import')}>
              <Upload className="w-4 h-4 text-teal-600" />
              Import leads
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={handleExport}>
              <Download className="w-4 h-4 text-emerald-600" />
              Export Excel
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={() => onNavigate('setup')}>
              <Settings className="w-4 h-4 text-slate-600" />
              Settings
            </Button>
            <Button variant="outline" className="justify-start h-10" onClick={() => onNavigate('reports')}>
              <BarChart3 className="w-4 h-4 text-[var(--color-brand)]" />
              Reports
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SourceBarChart leads={filtered} onGoLeads={onGoLeads} />
        <ConversionFunnelCard leads={filtered} onGoLeads={onGoLeads} />
        <ProductBarChart leads={filtered} onGoLeads={onGoLeads} />
        <StatusDonutChart leads={filtered} onGoLeads={onGoLeads} />
        <OwnerWorkloadChart leads={filtered} onGoLeads={onGoLeads} />
        <CampaignBarChart leads={filtered} onGoLeads={onGoLeads} />
        <WeeklyTrendAreaChart leads={filtered} onGoLeads={onGoLeads} />
        <DataQualityGrid leads={filtered} onGoLeads={onGoLeads} />
      </div>
    </DashboardLayout>
  );
}
