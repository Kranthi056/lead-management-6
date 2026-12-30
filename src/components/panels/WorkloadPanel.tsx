import type { Lead, TeamMember } from '@/src/lib/types';
import { computeOwnerWorkload } from '@/src/lib/analytics';
import { cn } from '@/src/lib/utils';

interface WorkloadPanelProps {
  leads: Lead[];
  team: TeamMember[];
  onGoLeads: (patch: Record<string, string>) => void;
}

export function WorkloadPanel({ leads, team, onGoLeads }: WorkloadPanelProps) {
  const rows = computeOwnerWorkload(leads, team);
  const maxOpen = Math.max(1, ...rows.map((r) => r.open));

  if (!rows.length) {
    return <p className="text-xs text-slate-400">No owner workload recorded yet.</p>;
  }

  return (
    <div className="space-y-2.5">
      {rows.map((r) => {
        const pctWidth = Math.round((r.open / maxOpen) * 100);
        const overPct = r.open ? Math.round((r.overdue / r.open) * 100) : 0;
        return (
          <button
            key={r.name}
            type="button"
            onClick={() =>
              onGoLeads({
                owner: r.name === 'Unassigned' ? '__none' : r.name,
                special: 'open',
              })
            }
            className="w-full text-left rounded-lg border border-slate-100 hover:border-slate-200 hover:bg-slate-50/90 p-2.5 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={cn(
                  'font-semibold truncate',
                  r.name === 'Unassigned' ? 'text-red-600' : 'text-slate-800',
                )}
              >
                {r.name}
              </span>
              <span className="tabular-nums text-slate-600 shrink-0">
                <b className="text-slate-900">{r.open}</b> open
                {r.overdue > 0 && (
                  <span className="ml-1.5 text-red-600 font-semibold">{r.overdue} overdue</span>
                )}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="h-full bg-[var(--color-brand)] transition-all"
                style={{ width: `${Math.max(0, pctWidth - Math.round((pctWidth * overPct) / 100))}%` }}
              />
              {r.overdue > 0 && (
                <div
                  className="h-full bg-red-500 transition-all"
                  style={{ width: `${Math.max(4, Math.round((pctWidth * overPct) / 100))}%` }}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
              <span>{r.pendingToday} due today</span>
              <span>{r.convRate == null ? 'No data' : `${r.convRate}% conv`}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
