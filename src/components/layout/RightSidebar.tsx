import * as React from 'react';
import {
  Activity,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Database,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { computeOrgSummary, computeStageDistribution } from '@/src/lib/analytics';
import { cn, fmtD, isOpen, leadVal, money, outcome, today } from '@/src/lib/utils';
import { QuickOverviewPanel } from '@/src/components/panels/QuickOverviewPanel';
import { WorkloadPanel } from '@/src/components/panels/WorkloadPanel';
import { DataQualityPanel } from '@/src/components/panels/DataQualityPanel';
import { CampaignPerformancePanel } from '@/src/components/panels/CampaignPerformancePanel';
import { ActivityPanel } from '@/src/components/panels/ActivityPanel';
import { OutcomeBadge, OwnerChip, StatusBadge } from '@/src/components/ui/crm-badges';

export function ContextPanel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="py-4 border-b border-slate-100 last:border-b-0">
      <h4 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3">
        <Icon className="w-3.5 h-3.5 text-slate-400" />
        {title}
      </h4>
      {children}
    </section>
  );
}

interface RightSidebarProps {
  open: boolean;
  mobileOpen: boolean;
  onToggleDesktop: () => void;
  onCloseMobile: () => void;
  activePage: PageId;
  role: UserRole;
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  currentUser: string;
  selectedLead: Lead | null;
  onOpenLead: (id: string) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
}

export function RightSidebar({
  open,
  mobileOpen,
  onToggleDesktop,
  onCloseMobile,
  activePage,
  role,
  leads,
  team,
  settings,
  currentUser,
  selectedLead,
  onOpenLead,
  onGoLeads,
}: RightSidebarProps) {
  const roleDef = ROLES[role];
  const t = today();

  const scopedLeads = React.useMemo(
    () =>
      roleDef.permissions.scopeToOwnLeads
        ? leads.filter((l) => !l.owner || l.owner === currentUser)
        : leads,
    [leads, roleDef.permissions.scopeToOwnLeads, currentUser],
  );

  const summary = React.useMemo(() => computeOrgSummary(scopedLeads), [scopedLeads]);
  const stages = React.useMemo(() => computeStageDistribution(scopedLeads), [scopedLeads]);

  const panelBody = (
    <div className="px-4 pb-6">
      {/* DASHBOARD */}
      {activePage === 'dashboard' && (
        <>
          <ContextPanel title="Quick Overview" icon={UserCheck}>
            <QuickOverviewPanel
              leads={leads}
              currentUser={currentUser}
              role={role}
              onGoLeads={onGoLeads}
            />
          </ContextPanel>
          {role !== 'executive' && (
            <ContextPanel title="Owner Workload" icon={TrendingUp}>
              <WorkloadPanel leads={scopedLeads} team={team} onGoLeads={onGoLeads} />
            </ContextPanel>
          )}
          <ContextPanel title="Data Quality" icon={ShieldCheck}>
            <DataQualityPanel leads={scopedLeads} onGoLeads={onGoLeads} />
          </ContextPanel>
          {role !== 'executive' && (
            <ContextPanel title="Campaign Performance" icon={BarChart3}>
              <CampaignPerformancePanel leads={scopedLeads} onGoLeads={onGoLeads} limit={4} />
            </ContextPanel>
          )}
          {role === 'executive' && (
            <ContextPanel title="Recent Activity" icon={Activity}>
              <ActivityPanel leads={scopedLeads} onOpenLead={onOpenLead} limit={6} />
            </ContextPanel>
          )}
        </>
      )}

      {/* ALL LEADS */}
      {activePage === 'leads' && (
        <>
          <ContextPanel title="Selected Lead" icon={UserCheck}>
            {selectedLead ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {selectedLead.name || '(no name)'}
                      </div>
                      {selectedLead.token && (
                        <div className="font-mono text-[10px] font-semibold text-slate-500">
                          {selectedLead.token}
                        </div>
                      )}
                    </div>
                    <OutcomeBadge outcome={outcome(selectedLead)} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={selectedLead.status} />
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 pt-1 border-t border-slate-200/70">
                    {selectedLead.institute && <div>{selectedLead.institute}</div>}
                    {selectedLead.phone && <div className="tabular-nums">{selectedLead.phone}</div>}
                    {(selectedLead.email || selectedLead.workEmail) && (
                      <div className="truncate">{selectedLead.email || selectedLead.workEmail}</div>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-400">Owner</span>
                      <OwnerChip owner={selectedLead.owner} />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Next follow-up</span>
                      <span className={cn('font-semibold tabular-nums', selectedLead.nextFollowUp && selectedLead.nextFollowUp < t && isOpen(selectedLead) ? 'text-red-600' : 'text-slate-700')}>
                        {selectedLead.nextFollowUp ? fmtD(selectedLead.nextFollowUp) : 'Not set'}
                      </span>
                    </div>
                    {leadVal(selectedLead) > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Value</span>
                        <span className="font-bold text-emerald-700 tabular-nums">
                          {money(leadVal(selectedLead))}
                        </span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenLead(selectedLead.id)}
                    className="w-full h-8 rounded-lg bg-[var(--color-brand)] text-white text-xs font-medium hover:bg-[var(--color-brand-hover)] transition-colors cursor-pointer flex items-center justify-center gap-1"
                  >
                    Open lead details
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Recent notes ({selectedLead.notes.length})
                  </div>
                  {selectedLead.notes.length === 0 ? (
                    <p className="text-xs text-slate-400">No notes yet.</p>
                  ) : (
                    selectedLead.notes
                      .slice()
                      .reverse()
                      .slice(0, 3)
                      .map((n, idx) => (
                        <div key={n.id || idx} className="rounded-lg bg-slate-50 border border-slate-100 p-2 text-[11px]">
                          <div className="text-slate-400 flex items-center justify-between">
                            <span>{n.by || 'System'} {n.ch ? `· ${n.ch}` : ''}</span>
                            <span className="tabular-nums">{fmtD(n.at).slice(0, 6)}</span>
                          </div>
                          <p className="text-slate-700 mt-0.5 line-clamp-2">{n.text}</p>
                        </div>
                      ))
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                Click any lead row in the table to view its owner, follow-up date, and recent activity here.
              </p>
            )}
          </ContextPanel>
          <ContextPanel title="Data Quality" icon={ShieldCheck}>
            <DataQualityPanel leads={scopedLeads} onGoLeads={onGoLeads} />
          </ContextPanel>
        </>
      )}

      {/* FOLLOW-UPS */}
      {activePage === 'followups' && (
        <>
          <ContextPanel title="Follow-up Summary" icon={CalendarClock}>
            <div className="space-y-2">
              {[
                { label: 'Overdue', value: summary.overdue, cls: 'text-red-600 bg-red-50 border-red-200' },
                { label: 'Due today', value: summary.dueToday, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
                { label: 'Upcoming (7 days)', value: summary.upcoming7, cls: 'text-blue-700 bg-blue-50 border-blue-200' },
                { label: 'New to contact', value: summary.fresh, cls: 'text-slate-700 bg-slate-50 border-slate-200' },
              ].map((item) => (
                <div
                  key={item.label}
                  className={cn('rounded-lg border px-3 py-2 flex items-center justify-between text-xs', item.cls)}
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-display text-base font-bold tabular-nums">{item.value}</span>
                </div>
              ))}
            </div>
          </ContextPanel>
          <ContextPanel title="Recent Activity" icon={Activity}>
            <ActivityPanel leads={scopedLeads} onOpenLead={onOpenLead} limit={6} />
          </ContextPanel>
        </>
      )}

      {/* SALES PIPELINE */}
      {activePage === 'funnel' && (
        <>
          <ContextPanel title="Pipeline Summary" icon={Layers}>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="text-[10px] text-slate-500">Open value</div>
                <div className="font-display text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {money(summary.pipelineValue)}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                <div className="text-[10px] text-emerald-700">Won value</div>
                <div className="font-display text-sm font-bold text-emerald-800 tabular-nums mt-0.5">
                  {money(summary.wonValue)}
                </div>
              </div>
            </div>
          </ContextPanel>
          <ContextPanel title="Stage Distribution" icon={BarChart3}>
            <div className="space-y-2">
              {stages.map((st) => {
                const maxC = Math.max(1, ...stages.map((s) => s.count));
                return (
                  <div key={st.col} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-700">{st.col}</span>
                      <span className="tabular-nums text-slate-500">
                        <b className="text-slate-900">{st.count}</b>
                        {st.value > 0 && <span className="ml-1.5">{money(st.value)}</span>}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          st.isWon ? 'bg-emerald-600' : st.isClosed ? 'bg-slate-400' : 'bg-[var(--color-brand)]',
                        )}
                        style={{ width: `${Math.round((st.count / maxC) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </ContextPanel>
          <ContextPanel title="Recent Activity" icon={Activity}>
            <ActivityPanel leads={scopedLeads} onOpenLead={onOpenLead} limit={5} />
          </ContextPanel>
        </>
      )}

      {/* TEAM / PERFORMANCE */}
      {(activePage === 'team' || activePage === 'perf') && (
        <>
          <ContextPanel title="Team Workload" icon={TrendingUp}>
            <WorkloadPanel leads={scopedLeads} team={team} onGoLeads={onGoLeads} />
          </ContextPanel>
          <ContextPanel title="Recent Activity" icon={Activity}>
            <ActivityPanel leads={scopedLeads} onOpenLead={onOpenLead} limit={6} />
          </ContextPanel>
        </>
      )}

      {/* REPORTS */}
      {activePage === 'reports' && (
        <>
          <ContextPanel title="Key Performance Indicators" icon={BarChart3}>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 p-2.5">
                <div className="text-[10px] text-slate-500">Total leads</div>
                <div className="font-display text-lg font-bold tabular-nums">{summary.total}</div>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <div className="text-[10px] text-slate-500">Conversion</div>
                <div className="font-display text-lg font-bold text-emerald-700 tabular-nums">
                  {summary.convRate == null ? '–' : `${summary.convRate}%`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <div className="text-[10px] text-slate-500">Qualified</div>
                <div className="font-display text-lg font-bold text-teal-700 tabular-nums">
                  {summary.qualified}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <div className="text-[10px] text-slate-500">Overdue</div>
                <div className="font-display text-lg font-bold text-red-600 tabular-nums">
                  {summary.overdue}
                </div>
              </div>
            </div>
          </ContextPanel>
          <ContextPanel title="Campaign Performance" icon={TrendingUp}>
            <CampaignPerformancePanel leads={scopedLeads} onGoLeads={onGoLeads} limit={5} />
          </ContextPanel>
        </>
      )}

      {/* IMPORT / EXPORT */}
      {activePage === 'import' && (
        <>
          <ContextPanel title="Data Quality" icon={ShieldCheck}>
            <DataQualityPanel leads={leads} onGoLeads={onGoLeads} />
          </ContextPanel>
          <ContextPanel title="Quick Overview" icon={Database}>
            <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
              <p>
                <b className="text-slate-900">{leads.length}</b> total leads currently stored in SQLite.
              </p>
              <p>
                Duplicates are automatically detected using normalized phone numbers, personal emails, and work emails.
              </p>
            </div>
          </ContextPanel>
        </>
      )}

      {/* SETTINGS */}
      {activePage === 'setup' && (
        <ContextPanel title="Configuration Summary" icon={CheckCircle2}>
          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span>Auto follow-up gap</span>
              <span className="font-bold text-slate-900 tabular-nums">{settings.followUpGapDays} days</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span>Lead sources</span>
              <span className="font-bold text-slate-900 tabular-nums">{settings.sources.length}</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span>Products / apps</span>
              <span className="font-bold text-slate-900 tabular-nums">{settings.products.length}</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span>Campaigns</span>
              <span className="font-bold text-slate-900 tabular-nums">{settings.campaigns.length}</span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span>Leads with token</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                {leads.filter((l) => Boolean(l.token)).length} / {leads.length}
              </span>
            </div>
          </div>
        </ContextPanel>
      )}

      {/* HELP */}
      {activePage === 'help' && (
        <ContextPanel title="Quick Overview" icon={UserCheck}>
          <QuickOverviewPanel
            leads={leads}
            currentUser={currentUser}
            role={role}
            onGoLeads={onGoLeads}
          />
        </ContextPanel>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Contextual Right Sidebar */}
      <aside
        aria-label="Context panel"
        className={cn(
          'hidden xl:flex flex-col shrink-0 bg-white border-l border-slate-200 transition-all duration-200 ease-out overflow-hidden',
          open ? 'w-[300px]' : 'w-[44px]',
        )}
      >
        <div
          className={cn(
            'h-12 border-b border-slate-100 flex items-center shrink-0',
            open ? 'justify-between px-4' : 'justify-center',
          )}
        >
          {open && (
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap">
              Context Panel
            </span>
          )}
          <button
            type="button"
            onClick={onToggleDesktop}
            title={open ? 'Collapse context panel' : 'Expand context panel'}
            aria-label={open ? 'Collapse context panel' : 'Expand context panel'}
            className="w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            {open ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>
        </div>
        {open && <div className="flex-1 overflow-y-auto">{panelBody}</div>}
      </aside>

      {/* Tablet / Mobile Slide-over Right Panel */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end xl:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside className="w-full max-w-[320px] bg-white h-full shadow-2xl flex flex-col animate-fade-in">
            <div className="h-14 border-b border-slate-200 px-4 flex items-center justify-between shrink-0">
              <span className="text-sm font-bold text-slate-900">Context Panel</span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close context panel"
                className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{panelBody}</div>
          </aside>
        </div>
      )}
    </>
  );
}
