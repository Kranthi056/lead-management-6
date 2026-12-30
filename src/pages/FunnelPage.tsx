import * as React from 'react';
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
import {
  CLOSED_STATUSES,
  FUNNEL_STAGES,
  LAST_STAGE_INDEX,
  LOST_STATUSES,
  PIPELINE_COLUMNS,
} from '@/src/lib/config';
import type { AppSettings, DateFilters, Lead } from '@/src/lib/types';
import {
  cn,
  computeDupSet,
  leadVal,
  matchLead,
  money,
  pct,
  reached,
} from '@/src/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FilterBar } from '@/src/components/shared/FilterBar';

interface FunnelPageProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  filters: DateFilters;
  onFiltersChange: (patch: Partial<DateFilters>) => void;
  onOpenLead: (id: string) => void;
  onMoveLeadToStatus: (id: string, targetStatus: string) => Promise<void>;
}

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
  fontSize: '12px',
  color: '#0f172a',
};

export function FunnelPage({
  leads,
  settings,
  owners,
  filters,
  onFiltersChange,
  onOpenLead,
  onMoveLeadToStatus,
}: FunnelPageProps) {
  const [dragId, setDragId] = React.useState<string | null>(null);
  const [hoverCol, setHoverCol] = React.useState<string | null>(null);

  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);
  const filtered = React.useMemo(
    () => leads.filter((l) => matchLead(l, filters, dupSet)),
    [leads, filters, dupSet],
  );

  const stageCounts = React.useMemo(() => {
    const labels = FUNNEL_STAGES.map((x, i) =>
      i === 0 ? 'All leads' : x === 'Interested' ? 'Qualified (interested)' : x,
    );
    const counts = labels.map((_, i) => filtered.filter((l) => reached(l) >= i).length);
    return { labels, counts, max: Math.max(1, counts[0]) };
  }, [filtered]);

  const valueRows = React.useMemo(
    () =>
      PIPELINE_COLUMNS.map(([col, statuses]) => {
        const ls = filtered.filter((l) => statuses.includes(l.status));
        return {
          col,
          statuses,
          value: ls.reduce((a, l) => a + leadVal(l), 0),
          count: ls.length,
        };
      }),
    [filtered],
  );

  const openVal = valueRows
    .filter((r) => r.statuses.every((s) => !CLOSED_STATUSES.includes(s)))
    .reduce((a, r) => a + r.value, 0);
  const wonVal = valueRows
    .filter((r) => r.statuses.includes('Won'))
    .reduce((a, r) => a + r.value, 0);

  const handleDrop = async (col: string, statuses: string[]) => {
    setHoverCol(null);
    const id = dragId;
    setDragId(null);
    if (!id) return;
    const lead = leads.find((l) => l.id === id);
    if (!lead || statuses.includes(lead.status)) return;
    const target = statuses.includes(col) ? col : statuses[0];
    await onMoveLeadToStatus(id, target);
  };

  return (
    <div className="space-y-5 animate-fade-in">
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

      {/* Funnel + Pipeline Value */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Sales funnel</CardTitle>
            <CardDescription>
              Leads that reached each stage, and the share moving from the stage before.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {stageCounts.labels.map((label, i) => {
              const n = stageCounts.counts[i];
              const prev = i > 0 ? stageCounts.counts[i - 1] : n;
              const widthPct = Math.round((n / stageCounts.max) * 100);
              const isWon = i === LAST_STAGE_INDEX;
              return (
                <div
                  key={label}
                  className="grid grid-cols-[135px_1fr_40px_92px] gap-2.5 items-center text-xs"
                >
                  <span className="font-medium text-slate-700 truncate">{label}</span>
                  <div className="h-7 rounded-md bg-slate-100 overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-md transition-all duration-300',
                        isWon ? 'bg-emerald-600' : 'bg-[var(--color-brand)]',
                      )}
                      style={{ width: `${Math.max(n ? 4 : 0, widthPct)}%` }}
                    />
                  </div>
                  <span className="font-display font-bold text-sm text-right text-slate-900 tabular-nums">
                    {n}
                  </span>
                  <span className="text-[11px] text-slate-500 text-right tabular-nums whitespace-nowrap">
                    {i === 0 ? (filtered.length === 0 ? '–' : '100%') : `${pct(n, prev)} prev`}
                  </span>
                </div>
              );
            })}
            <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
              Overall conversion:{' '}
              <b className="text-slate-900">
                {pct(stageCounts.counts[LAST_STAGE_INDEX], stageCounts.counts[0])}
              </b>{' '}
              of leads became {FUNNEL_STAGES[LAST_STAGE_INDEX]}. Lost:{' '}
              {LOST_STATUSES.map((s, idx) => (
                <React.Fragment key={s}>
                  {idx > 0 && ', '}
                  <b className="text-slate-800">
                    {filtered.filter((l) => l.status === s).length}
                  </b>{' '}
                  {s.toLowerCase()}
                </React.Fragment>
              ))}
              .
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>Pipeline value</CardTitle>
                <CardDescription>
                  Sum of expected value on leads currently in each stage.
                </CardDescription>
              </div>
              <div className="flex gap-3 text-right text-xs tabular-nums">
                <div>
                  <span className="block text-[10px] uppercase text-slate-400 font-semibold">Open</span>
                  <span className="font-bold text-slate-900">{money(openVal)}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-emerald-600 font-semibold">Won</span>
                  <span className="font-bold text-emerald-700">{money(wonVal)}</span>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filtered.length === 0 || valueRows.every((r) => r.value === 0) ? (
              <p className="text-sm text-slate-400 py-20 text-center">No data available</p>
            ) : (
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={valueRows} layout="vertical" margin={{ left: 6, right: 18 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 10, fill: '#5a6578' }}
                      tickFormatter={(v) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                    />
                    <YAxis type="category" dataKey="col" width={105} tick={{ fontSize: 11, fill: '#334155' }} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(val) => [money(Number(val)), 'Value']}
                    />
                    <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                      {valueRows.map((r) => (
                        <Cell
                          key={r.col}
                          fill={
                            r.col === 'Won'
                              ? '#0f7a3a'
                              : r.col === 'Lost'
                                ? '#94a3b8'
                                : '#1240e0'
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Drag-and-Drop Pipeline Board */}
      <div>
        <div className="mb-3">
          <h3 className="font-display text-base font-bold text-slate-900">Pipeline board</h3>
          <p className="text-xs text-slate-500">
            Drag a card to another column to update its stage, or click a card to open details.
          </p>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-4 items-start">
          {PIPELINE_COLUMNS.map(([col, statuses]) => {
            const colLeads = filtered
              .filter((l) => statuses.includes(l.status))
              .sort((a, b) => ((b.updatedAt || '') < (a.updatedAt || '') ? -1 : 1));
            const colValue = colLeads.reduce((a, l) => a + leadVal(l), 0);
            const isOver = hoverCol === col;

            return (
              <div
                key={col}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (hoverCol !== col) setHoverCol(col);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setHoverCol((prev) => (prev === col ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(col, statuses);
                }}
                className={cn(
                  'w-[248px] shrink-0 rounded-xl border bg-slate-100/80 p-2.5 min-h-[260px] transition-colors',
                  isOver
                    ? 'border-[var(--color-brand)] border-dashed bg-blue-50/70'
                    : 'border-slate-200',
                )}
              >
                <div className="flex items-center justify-between px-1 mb-0.5">
                  <h4 className="font-display text-xs font-bold text-slate-800 uppercase tracking-wide">
                    {col}
                  </h4>
                  <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
                    {colLeads.length}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 px-1 mb-2.5 tabular-nums min-h-[16px]">
                  {colValue ? money(colValue) : ''}
                </div>

                <div className="space-y-2">
                  {colLeads.slice(0, 60).map((l) => (
                    <div
                      key={l.id}
                      draggable
                      onDragStart={(e) => {
                        setDragId(l.id);
                        e.dataTransfer.setData('text/plain', l.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setHoverCol(null);
                      }}
                      onClick={() => onOpenLead(l.id)}
                      className={cn(
                        'rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs hover:border-[var(--color-brand)]/60 cursor-grab active:cursor-grabbing transition-all text-xs space-y-1',
                        dragId === l.id && 'opacity-50',
                      )}
                    >
                      <div className="font-semibold text-slate-900 leading-snug">{l.name}</div>
                      {(l.institute || l.phone) && (
                        <div className="text-[11px] text-slate-500 truncate">
                          {l.institute || l.phone}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                        <span className="truncate">
                          {[l.product, l.owner].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        {leadVal(l) > 0 ? (
                          <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                            {money(leadVal(l))}
                          </span>
                        ) : (
                          <span />
                        )}
                        {statuses.length > 1 && (
                          <span className="text-[10px] rounded bg-slate-100 text-slate-600 px-1.5 py-0.5">
                            {l.status}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {colLeads.length > 60 && (
                    <p className="text-[11px] text-slate-500 text-center py-1">
                      +{colLeads.length - 60} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
