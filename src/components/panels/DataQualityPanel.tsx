import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Lead } from '@/src/lib/types';
import { computeDataQuality } from '@/src/lib/analytics';
import { cn } from '@/src/lib/utils';

interface DataQualityPanelProps {
  leads: Lead[];
  onGoLeads: (patch: Record<string, string>) => void;
}

export function DataQualityPanel({ leads, onGoLeads }: DataQualityPanelProps) {
  const dq = computeDataQuality(leads);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs px-1">
        <span className="text-slate-500 font-medium">Source & campaign attribution</span>
        <span className="font-bold text-slate-900 tabular-nums">
          {dq.completeness == null ? 'No data' : `${dq.completeness}%`}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald-600 transition-all"
          style={{ width: `${dq.completeness ?? 0}%` }}
        />
      </div>

      <div className="space-y-1.5 pt-1">
        {dq.checks.map((c) => {
          const warn = c.count > 0;
          return (
            <button
              key={c.special}
              type="button"
              onClick={() => onGoLeads({ special: c.special })}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
                {warn ? (
                  <AlertTriangle
                    className={cn(
                      'w-3.5 h-3.5 shrink-0',
                      c.critical ? 'text-red-500' : 'text-amber-500',
                    )}
                  />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                )}
                <span className="truncate">{c.label}</span>
              </span>
              <span
                className={cn(
                  'text-xs font-bold tabular-nums shrink-0',
                  warn ? (c.critical ? 'text-red-600' : 'text-amber-700') : 'text-emerald-600',
                )}
              >
                {c.count}
              </span>
            </button>
          );
        })}

        {dq.missingOwner > 0 && (
          <button
            type="button"
            onClick={() => onGoLeads({ owner: '__none' })}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 text-left transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">Missing lead owner</span>
            </span>
            <span className="text-xs font-bold tabular-nums text-amber-700 shrink-0">
              {dq.missingOwner}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
