import * as React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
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
import { QUALIFIED_STATUSES } from '@/src/lib/config';
import type { Lead, LeadFilters } from '@/src/lib/types';
import {
  computeCampaignStats,
  computeDataQuality,
  computeMonthlyTrend,
  computeOwnerWorkload,
  computeSeoStats,
  computeStatusDistribution,
  computeWeeklyTrend,
} from '@/src/lib/analytics';
import { addDays, cn, groupLeads, pct } from '@/src/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';

export const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  boxShadow: '0 8px 24px rgba(15,23,42,0.1)',
  fontSize: '12px',
  color: '#0f172a',
};

interface ChartClickProps {
  leads: Lead[];
  onGoLeads: (patch: Partial<LeadFilters>) => void;
}

export function SourceBarChart({ leads, onGoLeads }: ChartClickProps) {
  const data = React.useMemo(
    () =>
      groupLeads(leads, 'source').map((r) => ({
        name: r.k,
        Active: r.n - r.w,
        Won: r.w,
      })),
    [leads],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leads by source</CardTitle>
        <CardDescription>Green = Converted (Won). Click a bar to filter All Leads.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={135} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="Won"
                  stackId="a"
                  fill="#0f7a3a"
                  cursor="pointer"
                  onClick={(d) => onGoLeads({ source: d.name === '(not set)' ? '' : String(d.name) })}
                />
                <Bar
                  dataKey="Active"
                  stackId="a"
                  fill="#1240e0"
                  radius={[0, 4, 4, 0]}
                  cursor="pointer"
                  onClick={(d) => onGoLeads({ source: d.name === '(not set)' ? '' : String(d.name) })}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ConversionFunnelCard({ leads, onGoLeads }: ChartClickProps) {
  const total = leads.length;
  const contacted = leads.filter((l) => l.status !== 'New').length;
  const qualified = leads.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length;
  const won = leads.filter((l) => l.status === 'Won').length;

  const steps = [
    { label: 'All leads', n: total, patch: {}, color: '#1240e0' },
    { label: 'Contacted', n: contacted, patch: {}, color: '#2563eb' },
    { label: 'Qualified', n: qualified, patch: { special: 'qualified' }, color: '#0d9488' },
    { label: 'Won', n: won, patch: { status: 'Won' }, color: '#0f7a3a' },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Conversion funnel</CardTitle>
        <CardDescription>How far enquiries have progressed. Click a stage to view leads.</CardDescription>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="space-y-3.5 pt-1">
            {steps.map((step, i) => {
              const widthPct = total ? Math.max(step.n ? 8 : 0, Math.round((step.n / total) * 100)) : 0;
              const conv = pct(step.n, total);
              const prev = i > 0 ? steps[i - 1].n : total;
              const dropOff = i > 0 ? pct(step.n, prev) : '100%';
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
                        <span className="text-[11px] font-semibold text-white tabular-nums">{conv}</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ProductBarChart({ leads, onGoLeads }: ChartClickProps) {
  const data = React.useMemo(
    () =>
      groupLeads(leads, 'product').map((r) => ({
        name: r.k,
        Active: r.n - r.w,
        Won: r.w,
      })),
    [leads],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leads by product / application</CardTitle>
        <CardDescription>Comparative demand and won conversions per product.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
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
                  onClick={(d) => onGoLeads({ product: d.name === '(not set)' ? '' : String(d.name) })}
                />
                <Bar
                  dataKey="Won"
                  stackId="p"
                  fill="#0f7a3a"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(d) => onGoLeads({ product: d.name === '(not set)' ? '' : String(d.name) })}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function StatusDonutChart({ leads, onGoLeads }: ChartClickProps) {
  const data = React.useMemo(() => computeStatusDistribution(leads), [leads]);
  const total = leads.length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leads by status</CardTitle>
        <CardDescription>Distribution across all CRM stages. Click a slice or item to filter.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_175px] items-center gap-3">
            <div className="h-[245px] relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={90}
                    paddingAngle={2}
                    cursor="pointer"
                    onClick={(d) => onGoLeads({ status: String(d.name) })}
                  >
                    {data.map((s) => (
                      <Cell key={s.name} fill={s.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-2xl font-bold text-slate-900 tabular-nums">{total}</span>
                <span className="text-[11px] text-slate-500">Leads</span>
              </div>
            </div>
            <div className="space-y-1.5 max-h-[245px] overflow-y-auto pr-1">
              {data.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  onClick={() => onGoLeads({ status: s.name })}
                  className="w-full flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-md hover:bg-slate-50 transition-colors cursor-pointer text-left"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
                    <span className="truncate text-slate-700">{s.name}</span>
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">{s.value}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function OwnerWorkloadChart({ leads, onGoLeads }: ChartClickProps) {
  const data = React.useMemo(
    () =>
      computeOwnerWorkload(leads)
        .filter((r) => r.open > 0)
        .map((r) => ({ name: r.name, OnTrack: r.onTrack, Overdue: r.overdue })),
    [leads],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Owner workload</CardTitle>
        <CardDescription>Open leads per executive. Red = overdue follow-ups.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 4 }}>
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
                  onClick={(d) =>
                    onGoLeads({
                      owner: d.name === 'Unassigned' ? '__none' : String(d.name),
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
                  onClick={(d) =>
                    onGoLeads({
                      owner: d.name === 'Unassigned' ? '__none' : String(d.name),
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
  );
}

export function CampaignBarChart({ leads, onGoLeads }: ChartClickProps) {
  const data = React.useMemo(() => computeCampaignStats(leads), [leads]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leads by campaign</CardTitle>
        <CardDescription>Click a bar to view leads attributed to that campaign.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No campaigns available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 28 }}>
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
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="leads"
                  name="Leads"
                  fill="#0f2547"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(d) => onGoLeads({ campaign: d.name === '(no campaign)' ? '' : String(d.name) })}
                />
                <Bar
                  dataKey="won"
                  name="Won"
                  fill="#0f7a3a"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(d) =>
                    onGoLeads({ campaign: d.name === '(no campaign)' ? '' : String(d.name), status: 'Won' })
                  }
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function WeeklyTrendAreaChart({
  leads,
  onGoLeads,
  splitSeo = false,
  title = 'New leads per week',
  description = 'Weekly enquiry volume over the last 12 active weeks.',
}: ChartClickProps & { splitSeo?: boolean; title?: string; description?: string }) {
  const data = React.useMemo(() => computeWeeklyTrend(leads, 12), [leads]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="weeklyTotalFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1240e0" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#1240e0" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="weeklySeoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5a6578' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                {splitSeo && <Legend wrapperStyle={{ fontSize: '12px' }} />}
                {splitSeo ? (
                  <>
                    <Area
                      type="monotone"
                      dataKey="seo"
                      name="SEO / Website"
                      stroke="#059669"
                      strokeWidth={2.25}
                      fill="url(#weeklySeoFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="other"
                      name="Other channels"
                      stroke="#1240e0"
                      strokeWidth={2}
                      fill="url(#weeklyTotalFill)"
                    />
                  </>
                ) : (
                  <Area
                    type="monotone"
                    dataKey="leads"
                    name="New leads"
                    stroke="#1240e0"
                    strokeWidth={2.5}
                    fill="url(#weeklyTotalFill)"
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
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MonthlyTrendBarChart({ leads }: { leads: Lead[] }) {
  const data = React.useMemo(() => computeMonthlyTrend(leads, 6), [leads]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Monthly lead trend</CardTitle>
        <CardDescription>Total enquiries vs converted deals over the last 6 months.</CardDescription>
      </CardHeader>
      <CardContent>
        {leads.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5a6578' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="leads" name="Enquiries" fill="#1240e0" radius={[4, 4, 0, 0]} />
                <Bar dataKey="won" name="Converted" fill="#0f7a3a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function SeoVsOtherChart({ leads, onGoLeads }: ChartClickProps) {
  const seo = React.useMemo(() => computeSeoStats(leads), [leads]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>SEO / Website vs other channels</CardTitle>
        <CardDescription>
          {leads.length === 0
            ? 'Live CRM comparison across the same database.'
            : `Live CRM comparison across the same database (${seo.seoShare}% SEO/website share).`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {leads.length === 0 ? (
          <p className="text-sm text-slate-400 py-12 text-center">No data available</p>
        ) : (
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={seo.comparison} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5a6578' }} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="Leads"
                  fill="#1240e0"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(d) => {
                    if (d.name === 'SEO / Website') onGoLeads({ special: 'seo' });
                    else onGoLeads({});
                  }}
                />
                <Bar dataKey="Qualified" fill="#0d9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Won" fill="#0f7a3a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function DataQualityGrid({ leads, onGoLeads }: ChartClickProps) {
  const dq = React.useMemo(() => computeDataQuality(leads), [leads]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle>Data quality</CardTitle>
            <CardDescription>Fix these so reports and follow-ups stay reliable.</CardDescription>
          </div>
          <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
            {dq.completeness == null ? 'No data' : `${dq.completeness}% attributed`}
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {dq.checks.map((item) => {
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
                  <p className="text-xs font-semibold text-slate-900 truncate">{item.label}</p>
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
  );
}
