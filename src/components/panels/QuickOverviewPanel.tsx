import { AlertCircle, Clock, User, Users } from 'lucide-react';
import type { Lead } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { computeOrgSummary } from '@/src/lib/analytics';
import { cn } from '@/src/lib/utils';

interface QuickOverviewPanelProps {
  leads: Lead[];
  currentUser: string;
  role: UserRole;
  onGoLeads: (patch: Record<string, string>) => void;
}

export function QuickOverviewPanel({
  leads,
  currentUser,
  role,
  onGoLeads,
}: QuickOverviewPanelProps) {
  const roleDef = ROLES[role];
  const scoped = roleDef.permissions.scopeToOwnLeads
    ? leads.filter((l) => !l.owner || l.owner === currentUser)
    : leads;
  const mine = currentUser ? leads.filter((l) => l.owner === currentUser) : scoped;
  const stats = computeOrgSummary(role === 'executive' ? mine : scoped);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
        <div className="w-8 h-8 rounded-lg bg-[var(--color-brand)] text-white flex items-center justify-center text-xs font-bold shrink-0">
          {currentUser ? currentUser.slice(0, 1).toUpperCase() : <User className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {currentUser || 'Team View'}
          </div>
          <div className="text-[11px] text-slate-500 truncate">{roleDef.label}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            onGoLeads(role === 'executive' && currentUser ? { owner: currentUser } : {})
          }
          className="rounded-lg border border-slate-200 bg-white hover:border-[var(--color-brand)]/60 p-2.5 text-left transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
            <Users className="w-3 h-3" />
            {role === 'executive' ? 'Assigned' : 'Total leads'}
          </span>
          <span className="block font-display text-lg font-bold text-slate-900 tabular-nums mt-0.5">
            {stats.total}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onGoLeads({ special: 'open' })}
          className="rounded-lg border border-slate-200 bg-white hover:border-[var(--color-brand)]/60 p-2.5 text-left transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-medium text-slate-500 block">Open</span>
          <span className="block font-display text-lg font-bold text-blue-700 tabular-nums mt-0.5">
            {stats.open}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onGoLeads({ special: 'overdue' })}
          className={cn(
            'rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
            stats.overdue > 0
              ? 'border-red-200 bg-red-50/60 hover:bg-red-50'
              : 'border-slate-200 bg-white hover:border-slate-300',
          )}
        >
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-600">
            <AlertCircle className={cn('w-3 h-3', stats.overdue ? 'text-red-600' : 'text-slate-400')} />
            Overdue
          </span>
          <span
            className={cn(
              'block font-display text-lg font-bold tabular-nums mt-0.5',
              stats.overdue ? 'text-red-600' : 'text-slate-900',
            )}
          >
            {stats.overdue}
          </span>
        </button>

        <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-left">
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
            <Clock className="w-3 h-3 text-amber-600" />
            Due today
          </span>
          <span className="block font-display text-lg font-bold text-amber-700 tabular-nums mt-0.5">
            {stats.dueToday}
          </span>
        </div>
      </div>
    </div>
  );
}
