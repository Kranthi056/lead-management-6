import * as React from 'react';
import { ArrowRightLeft, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { TeamMember } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';
import { Checkbox } from '@/src/components/ui/checkbox';

interface TeamMemberDrawerProps {
  open: boolean;
  member: TeamMember | null;
  initialName?: string;
  openLeadCount: number;
  otherOwners: string[];
  role: UserRole;
  onClose: () => void;
  onSave: (payload: Partial<TeamMember> & { id?: string }) => Promise<void>;
  onHandover: (memberId: string, toName: string) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function TeamMemberDrawer({
  open,
  member,
  initialName,
  openLeadCount,
  otherOwners,
  role,
  onClose,
  onSave,
  onHandover,
  onNotify,
}: TeamMemberDrawerProps) {
  const isAdmin = ROLES[role].permissions.canManageTeam;
  const [name, setName] = React.useState('');
  const [memberRole, setMemberRole] = React.useState('Executive');
  const [phone, setPhone] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [products, setProducts] = React.useState('');
  const [joined, setJoined] = React.useState(today());
  const [active, setActive] = React.useState(true);
  const [moveTo, setMoveTo] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (member) {
      setName(member.name);
      setMemberRole(member.role || 'Executive');
      setPhone(member.phone || '');
      setEmail(member.email || '');
      setProducts(member.products || '');
      setJoined(member.joined || today());
      setActive(member.active !== false);
    } else {
      setName(initialName || '');
      setMemberRole('Executive');
      setPhone('');
      setEmail('');
      setProducts('');
      setJoined(today());
      setActive(true);
    }
    setMoveTo('');
  }, [open, member, initialName]);

  if (!open) return null;

  const handleSave = async () => {
    if (!name.trim()) {
      onNotify('Enter a name.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: member?.id,
        name: name.trim(),
        role: memberRole,
        phone: phone.trim(),
        email: email.trim(),
        products: products.trim(),
        joined,
        active,
      });
      onClose();
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async () => {
    if (!member?.id) return;
    if (!moveTo) {
      onNotify('Choose who takes over.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onHandover(member.id, moveTo);
      onClose();
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[540px] bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 animate-fade-in"
      >
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {member
                ? member.name
                : initialName
                  ? `Add ${initialName} to the team`
                  : 'Add executive'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Manage executive details, active status, and lead handovers.'
                : 'View-only mode. Switch to Super admin to edit team members.'}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="w-4.5 h-4.5" />
          </Button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FieldLabel>
              <span>Name *</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isAdmin}
              />
            </FieldLabel>
            <FieldLabel>
              <span>Role</span>
              <SelectNative
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value)}
                disabled={!isAdmin}
              >
                <option value="Executive">Executive</option>
                <option value="Team lead">Team lead</option>
                <option value="Manager">Manager</option>
              </SelectNative>
            </FieldLabel>
            <FieldLabel>
              <span>Phone</span>
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={!isAdmin}
              />
            </FieldLabel>
            <FieldLabel>
              <span>Email</span>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!isAdmin}
              />
            </FieldLabel>
            <FieldLabel>
              <span>Products / territory</span>
              <Input
                value={products}
                onChange={(e) => setProducts(e.target.value)}
                placeholder="e.g. NBA Workshop, South"
                disabled={!isAdmin}
              />
            </FieldLabel>
            <FieldLabel>
              <span>Joined on</span>
              <Input
                type="date"
                value={joined}
                onChange={(e) => setJoined(e.target.value)}
                disabled={!isAdmin}
              />
            </FieldLabel>
            <div className="sm:col-span-2 flex items-center gap-2.5 pt-1">
              <Checkbox
                id="member-active"
                checked={active}
                onCheckedChange={(v) => setActive(Boolean(v))}
                disabled={!isAdmin}
              />
              <label htmlFor="member-active" className="text-sm text-slate-800 cursor-pointer">
                Active (appears in owner dropdowns)
              </label>
            </div>
          </div>

          {member && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p>
                Account login linking and temporary one-time login codes from the original hosted
                edition are deferred to Phase 2 authentication implementation.
              </p>
            </div>
          )}

          {isAdmin && (
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Button onClick={handleSave} disabled={saving}>
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving…' : 'Save member'}
              </Button>
            </div>
          )}

          {member && isAdmin && openLeadCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Hand over {openLeadCount} open lead{openLeadCount === 1 ? '' : 's'}
                </h3>
              </div>
              <p className="text-xs text-slate-600">
                Use this when someone leaves or is on leave. All open leads assigned to {member.name} will be reassigned with a handover note.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <SelectNative
                  value={moveTo}
                  onChange={(e) => setMoveTo(e.target.value)}
                  className="w-auto min-w-[180px]"
                >
                  <option value="">Move to…</option>
                  {otherOwners.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </SelectNative>
                <Button variant="outline" onClick={handleMove} disabled={saving || !moveTo}>
                  Move leads
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
