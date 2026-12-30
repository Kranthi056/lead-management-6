import { cn } from '@/src/lib/utils';
import type { LeadOutcome } from '@/src/lib/types';

const STATUS_STYLES: Record<string, string> = {
  New: 'bg-blue-50 text-blue-700 border-blue-200/80',
  Contacted: 'bg-slate-100 text-slate-700 border-slate-200',
  'Follow-up': 'bg-amber-50 text-amber-800 border-amber-200/80',
  Interested: 'bg-teal-50 text-teal-800 border-teal-200/80',
  'Demo scheduled': 'bg-sky-50 text-sky-800 border-sky-200/80',
  'Proposal sent': 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
  Won: 'bg-emerald-600 text-white border-emerald-600',
  'Not interested': 'bg-red-50 text-red-700 border-red-200/80',
  'No response': 'bg-slate-100 text-slate-600 border-slate-200',
  Invalid: 'bg-slate-100 text-slate-400 border-slate-200 line-through',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200',
        className,
      )}
    >
      {status}
    </span>
  );
}

const OUTCOME_STYLES: Record<LeadOutcome, string> = {
  Running: 'bg-amber-50/70 text-amber-700 border-amber-200',
  Converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function OutcomeBadge({ outcome, className }: { outcome: LeadOutcome; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        OUTCOME_STYLES[outcome],
        className,
      )}
    >
      {outcome}
    </span>
  );
}

export function OwnerChip({ owner }: { owner: string }) {
  if (!owner) {
    return (
      <span className="inline-flex items-center text-xs font-semibold text-red-600">
        Unassigned
      </span>
    );
  }
  const initial = owner.slice(0, 1).toUpperCase();
  const colors = [
    'bg-blue-100 text-blue-700',
    'bg-teal-100 text-teal-700',
    'bg-indigo-100 text-indigo-700',
    'bg-amber-100 text-amber-800',
  ];
  const idx = owner.charCodeAt(0) % colors.length;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-800 whitespace-nowrap">
      <span
        className={cn(
          'inline-flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold shrink-0',
          colors[idx],
        )}
      >
        {initial}
      </span>
      {owner}
    </span>
  );
}
