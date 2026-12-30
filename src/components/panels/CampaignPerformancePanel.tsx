import type { Lead } from '@/src/lib/types';
import { computeCampaignStats } from '@/src/lib/analytics';

interface CampaignPerformancePanelProps {
  leads: Lead[];
  onGoLeads: (patch: Record<string, string>) => void;
  limit?: number;
}

export function CampaignPerformancePanel({
  leads,
  onGoLeads,
  limit = 5,
}: CampaignPerformancePanelProps) {
  const rows = computeCampaignStats(leads)
    .filter((r) => r.name !== '(no campaign)')
    .slice(0, limit);

  if (!rows.length) {
    return (
      <p className="text-xs text-slate-400">
        No campaigns attributed yet. Tag enquiries with a campaign to compare performance.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <button
          key={r.name}
          type="button"
          onClick={() => onGoLeads({ campaign: r.name })}
          className="w-full text-left rounded-lg border border-slate-100 hover:border-slate-200 hover:bg-slate-50/90 p-2.5 transition-colors cursor-pointer space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 truncate">{r.name}</span>
            {r.isSeo && (
              <span className="rounded bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 text-[9px] font-bold shrink-0">
                SEO
              </span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>
              <b className="text-slate-800">{r.leads}</b> leads · {r.assigned} assigned
            </span>
            <span>
              <b className="text-emerald-700">{r.won}</b> won ({r.convRate == null ? '–' : `${r.convRate}%`})
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
