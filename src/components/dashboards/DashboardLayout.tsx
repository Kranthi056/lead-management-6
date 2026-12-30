import * as React from 'react';
import { BarChart3 } from 'lucide-react';
import { REPORT_PERIODS } from '@/src/lib/config';
import type { DateFilters, Lead } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { addDays, storageGet, storageSet, today } from '@/src/lib/utils';
import { Card } from '@/src/components/ui/card';
import { FilterBar } from '@/src/components/shared/FilterBar';

interface DashboardLayoutProps {
  role: UserRole;
  title?: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  leads: Lead[];
  scopedLeads?: Lead[];
  scopeLabel?: string;
  sources: string[];
  products: string[];
  campaigns: string[];
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onOpenPeriodicReport: (days: number) => void;
  seenTick: number;
  showFilterBar?: boolean;
  showPeriodicReports?: boolean;
  children: React.ReactNode;
}

export function DashboardLayout({
  role,
  title,
  subtitle,
  headerActions,
  leads,
  scopedLeads,
  scopeLabel,
  sources,
  products,
  campaigns,
  owners,
  filters,
  onFiltersChange,
  onOpenPeriodicReport,
  seenTick,
  showFilterBar = true,
  showPeriodicReports = true,
  children,
}: DashboardLayoutProps) {
  const t = today();
  const roleDef = ROLES[role];
  const reportLeads = scopedLeads ?? leads;

  const periodicCards = React.useMemo(() => {
    void seenTick;
    return REPORT_PERIODS.map((p) => {
      const a = reportLeads.filter((l) => {
        const d = (l.enquiryDate || '').slice(0, 10);
        return d && d <= t && d >= addDays(t, -(p.days - 1));
      });
      const b = reportLeads.filter((l) => {
        const d = (l.enquiryDate || '').slice(0, 10);
        return d && d <= addDays(t, -p.days) && d >= addDays(t, -(p.days * 2 - 1));
      });
      const won = a.filter((l) => l.status === 'Won').length;
      const seen = storageGet(`leaddesk.repseen.${p.days}`);
      const isNew = reportLeads.length > 0 && (!seen || seen < addDays(t, -(p.days - 1)));
      const delta = b.length ? Math.round(((a.length - b.length) / b.length) * 100) : null;
      return { ...p, count: a.length, won, delta, isNew };
    });
  }, [reportLeads, t, seenTick]);

  const unreadCount = periodicCards.filter((c) => c.isNew).length;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Role Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {title || roleDef.dashboardTitle}
            </h1>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${roleDef.badgeClass}`}
            >
              {roleDef.label}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {subtitle || roleDef.dashboardSubtitle}
          </p>
        </div>
        {headerActions && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">{headerActions}</div>
        )}
      </div>

      {/* Periodic Reports Ready Strip */}
      {showPeriodicReports && (
        <Card>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-[var(--color-brand)] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Your reports are ready</h2>
                  <p className="text-xs text-slate-500">
                    {unreadCount > 0
                      ? `${unreadCount} report${unreadCount > 1 ? 's have' : ' has'} not been opened yet · `
                      : ''}
                    {scopeLabel || 'Whole team'} · click any card to preview, print, or download.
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
                      <span
                        className={
                          c.delta > 0 ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'
                        }
                      >
                        {c.delta > 0 ? '▲' : '▼'} {Math.abs(c.delta)}%
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Shared Dashboard Filters */}
      {showFilterBar && (
        <FilterBar
          filters={filters}
          onChange={onFiltersChange}
          onReset={() =>
            onFiltersChange({
              range: 'all',
              from: '',
              to: '',
              source: '',
              product: '',
              campaign: '',
              owner: '',
            })
          }
          leads={leads}
          sources={sources}
          products={products}
          campaigns={campaigns}
          owners={owners}
        />
      )}

      {children}
    </div>
  );
}
