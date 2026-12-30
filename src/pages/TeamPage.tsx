import * as React from 'react';
import { Lock, Plus } from 'lucide-react';
import type { Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { cn, isOpen, today, uniqueValues } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { OwnerChip } from '@/src/components/ui/crm-badges';
import { AccountControlPanel } from '@/src/components/account/AccountControlPanel';

interface TeamPageProps {
  team: TeamMember[];
  leads: Lead[];
  role: UserRole;
  onAddMember: () => void;
  onEditMember: (member: TeamMember | null, ghostName?: string) => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export function TeamPage({
  team,
  leads,
  role,
  onEditMember,
  onGoLeads,
  onNotify,
}: TeamPageProps) {
  const isAdmin = ROLES[role].permissions.canManageTeam;
  const [addFocusTick, setAddFocusTick] = React.useState(0);
  const t = today();

  const members = React.useMemo(() => {
    const list: TeamMember[] = [...team];
    const known = new Set(list.map((m) => m.name));
    for (const o of uniqueValues(leads, 'owner', [])) {
      if (!known.has(o)) {
        list.push({
          id: '',
          name: o,
          role: '(not on team list)',
          products: '',
          active: true,
          phone: '',
          email: '',
          joined: '',
          ghost: true,
        });
      }
    }
    return list.sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name));
  }, [team, leads]);

  const activeCount = team.filter((m) => m.active !== false).length;

  const statsFor = (name: string) => {
    const ls = leads.filter((l) => l.owner === name);
    const won = ls.filter((l) => l.status === 'Won').length;
    return {
      n: ls.length,
      open: ls.filter(isOpen).length,
      won,
      conv: ls.length ? `${Math.round((won / ls.length) * 100)}%` : '–',
      over: ls.filter((l) => isOpen(l) && l.nextFollowUp && l.nextFollowUp < t).length,
      fresh: ls.filter((l) => l.status === 'New').length,
    };
  };

  const teamTableCard = (
    <Card className="overflow-hidden min-w-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th className="text-left px-4 py-3">Executive</th>
              <th className="text-left px-3 py-3">Role</th>
              <th className="text-left px-3 py-3">Contact</th>
              <th className="text-left px-3 py-3">Status</th>
              <th className="text-left px-3 py-3">Login</th>
              <th className="text-right px-3 py-3">Leads</th>
              <th className="text-right px-3 py-3">Open</th>
              <th className="text-right px-3 py-3">Won</th>
              <th className="text-right px-3 py-3">Conversion</th>
              <th className="text-right px-3 py-3">Overdue</th>
              <th className="text-right px-4 py-3">Not yet called</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-10 text-center text-slate-400">
                  No team members yet.
                </td>
              </tr>
            ) : (
              members.map((m) => {
                const st = statsFor(m.name);
                return (
                  <tr
                    key={m.id || m.name}
                    onClick={() => {
                      if (m.id) onEditMember(m);
                      else if (isAdmin) onEditMember(null, m.name);
                      else onGoLeads({ owner: m.name });
                    }}
                    className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <OwnerChip owner={m.name} />
                      {m.products && (
                        <div className="text-xs text-slate-500 mt-0.5 pl-6">{m.products}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-700 whitespace-nowrap">{m.role || 'Executive'}</td>
                    <td className="px-3 py-3">
                      <div className="text-xs text-slate-800 tabular-nums">{m.phone}</div>
                      <div className="text-xs text-slate-500">{m.email}</div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-xs font-medium',
                          m.active === false
                            ? 'bg-slate-100 text-slate-500 border-slate-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200',
                        )}
                      >
                        {m.active === false ? 'Inactive' : 'Active'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-400 text-xs">
                      {!m.ghost ? '–' : ''}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {st.n}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">{st.open}</td>
                    <td className="px-3 py-3 text-right tabular-nums font-medium text-emerald-700">
                      {st.won}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">{st.conv}</td>
                    <td
                      className={cn(
                        'px-3 py-3 text-right tabular-nums font-semibold',
                        st.over ? 'text-red-600' : 'text-slate-400',
                      )}
                    >
                      {st.over}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{st.fresh}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {isAdmin && (
            <h2 className="font-display text-lg font-bold text-slate-900 tracking-tight">
              Account Control
            </h2>
          )}
          <p className="text-sm text-slate-600">
            <b className="text-slate-900 tabular-nums">{activeCount}</b> active team members
          </p>
          {!isAdmin && (
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
              <Lock className="w-3.5 h-3.5" />
              Only the super admin can add or change team members.
            </p>
          )}
        </div>
        {isAdmin && (
          <Button onClick={() => setAddFocusTick((n) => n + 1)}>
            <Plus className="w-4 h-4" />
            Add Roles
          </Button>
        )}
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
          {/* Left-side section: preserved existing Team table & lead stats */}
          <div className="min-w-0">{teamTableCard}</div>

          {/* Right-side section: Add Roles & integrated account control */}
          <div className="min-w-0">
            <AccountControlPanel
              focusTrigger={addFocusTick}
              onNotify={onNotify ?? (() => {})}
            />
          </div>
        </div>
      ) : (
        teamTableCard
      )}
    </div>
  );
}
