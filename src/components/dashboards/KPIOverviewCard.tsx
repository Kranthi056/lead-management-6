import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface KPIOverviewCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  accent?: string;
  valueClass?: string;
  subtitle?: string;
  delta?: { text: string; tone?: 'positive' | 'negative' | 'neutral' };
  onClick?: () => void;
  className?: string;
}

export function KPIOverviewCard({
  label,
  value,
  icon: Icon,
  accent = 'text-[var(--color-brand)] bg-blue-50',
  valueClass = 'text-slate-900',
  subtitle,
  delta,
  onClick,
  className,
}: KPIOverviewCardProps) {
  const sharedClass = cn(
    'rounded-xl border border-slate-200 bg-white p-4 shadow-card text-left flex flex-col justify-between gap-2.5 transition-all',
    onClick && 'hover:border-[var(--color-brand)]/50 hover:shadow-md cursor-pointer group',
    className,
  );

  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-slate-500 group-hover:text-slate-700 leading-tight">
          {label}
        </span>
        <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', accent)}>
          <Icon className="w-3.5 h-3.5" />
        </span>
      </div>
      <div>
        <div
          className={cn(
            'font-display text-2xl sm:text-[26px] font-bold tracking-tight tabular-nums leading-none',
            valueClass,
          )}
        >
          {value}
        </div>
        {(subtitle || delta) && (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[11px] leading-tight">
            {delta && (
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  delta.tone === 'positive'
                    ? 'text-emerald-700'
                    : delta.tone === 'negative'
                      ? 'text-red-600'
                      : 'text-slate-600',
                )}
              >
                {delta.text}
              </span>
            )}
            {subtitle && <span className="text-slate-500 truncate">{subtitle}</span>}
          </div>
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={sharedClass}>
        {inner}
      </button>
    );
  }

  return <div className={sharedClass}>{inner}</div>;
}
