import { ShieldCheck } from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';

interface DemoBannerProps {
  role: UserRole;
  userEmail: string;
}

export function DemoBanner({ role, userEmail }: DemoBannerProps) {
  return (
    <div className="bg-[#0f172a] text-slate-200 border-b border-slate-800 shrink-0 z-40">
      <div className="px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 font-semibold whitespace-nowrap shrink-0">
            <ShieldCheck className="w-3 h-3" />
            Authenticated
          </span>
          <span className="text-slate-300 truncate hidden sm:inline">
            {userEmail} · Role enforced by server ({ROLES[role].label})
          </span>
        </div>
      </div>
    </div>
  );
}
