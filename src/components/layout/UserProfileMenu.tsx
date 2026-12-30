import * as React from 'react';
import { ChevronDown, LogOut, ShieldCheck, User } from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { cn } from '@/src/lib/utils';

interface UserProfileMenuProps {
  authName: string;
  authEmail: string;
  currentUser: string;
  owners: string[];
  role: UserRole;
  onUserChange: (name: string) => void;
  onLogout: () => Promise<void>;
  onOpenUserManagement?: () => void;
}

export function UserProfileMenu({
  authName,
  authEmail,
  currentUser,
  owners,
  role,
  onUserChange,
  onLogout,
  onOpenUserManagement,
}: UserProfileMenuProps) {
  const [open, setOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onOut = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOut);
    return () => document.removeEventListener('mousedown', onOut);
  }, []);

  const roleDef = ROLES[role];
  const displayName = authName || currentUser || 'User';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
      >
        <span className="w-6 h-6 rounded-md bg-[var(--color-brand)] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
          {displayName ? displayName.slice(0, 1).toUpperCase() : <User className="w-3.5 h-3.5" />}
        </span>
        <div className="hidden sm:block text-left leading-tight">
          <div className="text-xs font-semibold text-slate-900 whitespace-nowrap max-w-[120px] truncate">
            {displayName}
          </div>
          <div className="text-[10px] text-slate-500 whitespace-nowrap">{roleDef.shortLabel}</div>
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[260px] bg-white border border-slate-200 rounded-xl shadow-popover z-50 p-3 space-y-3">
          <div className="pb-2.5 border-b border-slate-100">
            <div className="text-xs font-bold text-slate-900 truncate">{displayName}</div>
            <div className="text-[11px] text-slate-500 truncate">{authEmail}</div>
            <span
              className={cn(
                'mt-1.5 inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                roleDef.badgeClass,
              )}
            >
              {roleDef.label}
            </span>
          </div>

          <label className="block text-[11px] font-medium text-slate-600 space-y-1">
            <span>Lead owner profile (for logged notes)</span>
            <select
              value={currentUser}
              onChange={(e) => onUserChange(e.target.value)}
              className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
            >
              <option value="">Choose…</option>
              {owners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>

          {role === 'super_admin' && onOpenUserManagement && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenUserManagement();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[var(--color-brand)] cursor-pointer transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              User Management
            </button>
          )}

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={signingOut}
              onClick={async () => {
                setSigningOut(true);
                try {
                  setOpen(false);
                  await onLogout();
                } finally {
                  setSigningOut(false);
                }
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
