import * as React from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { cn, fmtD } from '@/src/lib/utils';
import { usersApi, type ManagedUser } from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';

export type EmployeeRole = Exclude<UserRole, 'super_admin'>;

const ADD_ROLE_OPTIONS: Array<{ value: EmployeeRole; label: string }> = [
  { value: 'executive', label: 'Executive' },
  { value: 'director', label: 'Director' },
  { value: 'seo_manager', label: 'SEO Manager' },
  { value: 'marketing_manager', label: 'Marketing Manager' },
];

const STATUS_META: Record<ManagedUser['status'], { label: string; className: string }> = {
  pending_invitation: {
    label: 'Pending Invitation',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  active: {
    label: 'Active',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  inactive: {
    label: 'Inactive',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  deactivated: {
    label: 'Deactivated',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
};

const INVITE_META: Record<ManagedUser['invitationStatus'], { label: string; className: string }> = {
  accepted: { label: 'Accepted', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  pending: { label: 'Sent / Pending', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  expired: { label: 'Expired', className: 'bg-red-50 text-red-700 border-red-200' },
  revoked: { label: 'Replaced', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  none: { label: '—', className: 'bg-slate-50 text-slate-500 border-slate-200' },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fmtDateTime(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${fmtD(iso)} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

interface AccountControlPanelProps {
  focusTrigger: number;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AccountControlPanel({ focusTrigger, onNotify }: AccountControlPanelProps) {
  const [users, setUsers] = React.useState<ManagedUser[]>([]);
  const [smtpConfigured, setSmtpConfigured] = React.useState(true);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');

  // Add Roles form state
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);
  const formCardRef = React.useRef<HTMLDivElement | null>(null);
  const [formName, setFormName] = React.useState('');
  const [formEmail, setFormEmail] = React.useState('');
  const [formPhone, setFormPhone] = React.useState('');
  const [formRole, setFormRole] = React.useState<EmployeeRole>('executive');
  const [formError, setFormError] = React.useState('');
  const [formSuccess, setFormSuccess] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  // Account list search & role filter
  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');

  // One-time link banner when SMTP email delivery is unconfigured/failed
  const [manualLink, setManualLink] = React.useState<{
    label: string;
    email: string;
    url: string;
    reason: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  // Manage account drawer
  const [selectedUser, setSelectedUser] = React.useState<ManagedUser | null>(null);
  const [editName, setEditName] = React.useState('');
  const [editPhone, setEditPhone] = React.useState('');
  const [editRole, setEditRole] = React.useState<EmployeeRole>('executive');
  const [actionBusy, setActionBusy] = React.useState(false);

  const loadAccounts = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await usersApi.list();
      setUsers(res.users);
      setSmtpConfigured(res.smtpConfigured);
      setSelectedUser((prev) =>
        prev ? res.users.find((u) => u.id === prev.id) || null : null,
      );
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load user accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  React.useEffect(() => {
    if (focusTrigger <= 0) return;
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setTimeout(() => nameInputRef.current?.focus(), 120);
  }, [focusTrigger]);

  React.useEffect(() => {
    if (!selectedUser) return;
    setEditName(selectedUser.name);
    setEditPhone(selectedUser.phone || '');
    if (selectedUser.role !== 'super_admin') {
      setEditRole(selectedUser.role as EmployeeRole);
    }
  }, [selectedUser]);

  const filteredUsers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (q) {
        const hay = `${u.userCode} ${u.name} ${u.email} ${u.phone || ''} ${ROLES[u.role]?.label || u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter]);

  const counts = React.useMemo(
    () => ({
      total: users.length,
      active: users.filter((u) => u.status === 'active').length,
      pending: users.filter((u) => u.status === 'pending_invitation').length,
    }),
    [users],
  );

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onNotify('One-time link copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Copy failed — please select and copy the link manually.', 'error');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const name = formName.trim();
    const email = formEmail.trim().toLowerCase();
    const phone = formPhone.trim();

    if (name.length < 2) {
      setFormError('Please enter a full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!ADD_ROLE_OPTIONS.some((r) => r.value === formRole)) {
      setFormError('Please select Executive, Director, SEO Manager, or Marketing Manager.');
      return;
    }

    setCreating(true);
    try {
      const res = await usersApi.create({
        name,
        email,
        phone,
        role: formRole,
        status: 'pending_invitation',
      });

      const roleLabel = ROLES[formRole].label;
      setFormName('');
      setFormEmail('');
      setFormPhone('');
      setFormRole('executive');

      if (res.delivery.status === 'sent') {
        const msg = `${roleLabel} account created for ${res.user.email}. Invitation email sent.`;
        setFormSuccess(msg);
        onNotify(msg);
      } else if (res.inviteUrl) {
        setManualLink({
          label: `One-time invitation link (${roleLabel})`,
          email: res.user.email,
          url: res.inviteUrl,
          reason: res.delivery.note,
        });
        const msg = `${roleLabel} account created for ${res.user.email}. Share the one-time invitation link below.`;
        setFormSuccess(msg);
        onNotify(msg);
      } else {
        const msg = `${roleLabel} account created for ${res.user.email}.`;
        setFormSuccess(msg);
        onNotify(msg);
      }

      await loadAccounts();
    } catch (err) {
      const msg = (err as Error).message || 'Could not create account.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!selectedUser) return;
    if (editName.trim().length < 2) {
      onNotify('Full name must be at least 2 characters.', 'error');
      return;
    }
    setActionBusy(true);
    try {
      await usersApi.update(selectedUser.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
      });
      onNotify('Account details updated.');
      await loadAccounts();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleChangeRole = async () => {
    if (!selectedUser || selectedUser.role === 'super_admin') return;
    setActionBusy(true);
    try {
      await usersApi.changeRole(selectedUser.id, editRole);
      onNotify(`Role updated to ${ROLES[editRole].label}. Enforced immediately.`);
      await loadAccounts();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetStatus = async (
    user: ManagedUser,
    status: 'active' | 'inactive' | 'deactivated',
  ) => {
    setActionBusy(true);
    try {
      await usersApi.setStatus(user.id, status);
      onNotify(
        status === 'deactivated'
          ? `${user.name} deactivated. Active sessions revoked.`
          : status === 'inactive'
            ? `${user.name} marked inactive. Active sessions revoked.`
            : `${user.name} reactivated.`,
      );
      await loadAccounts();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleResendInvite = async (user: ManagedUser) => {
    setActionBusy(true);
    try {
      const res = await usersApi.resendInvitation(user.id);
      if (res.delivery.status === 'sent') {
        onNotify(`New invitation sent to ${user.email}. Previous link invalidated.`);
      } else if (res.inviteUrl) {
        setManualLink({
          label: 'Replacement invitation link (previous link invalidated)',
          email: user.email,
          url: res.inviteUrl,
          reason: res.delivery.note,
        });
        onNotify('New invitation link generated and previous link invalidated.');
      }
      await loadAccounts();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleInitiateReset = async (user: ManagedUser) => {
    setActionBusy(true);
    try {
      const res = await usersApi.initiatePasswordReset(user.id);
      if (res.delivery.status === 'sent') {
        onNotify(`Password reset link sent to ${user.email}.`);
      } else if (res.resetUrl) {
        setManualLink({
          label: 'One-time password reset link',
          email: user.email,
          url: res.resetUrl,
          reason: res.delivery.note,
        });
        onNotify('Password reset link generated. Share securely with the user.');
      }
      await loadAccounts();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Add Roles – Account Creation Card */}
      <div ref={formCardRef}>
        <Card className="overflow-hidden border-blue-200/80">
          <CardHeader className="pb-3 bg-slate-50/70 border-b border-slate-100">
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[var(--color-brand)]" />
                  Add Roles
                </CardTitle>
                <CardDescription className="mt-0.5">
                  Create an employee account and issue a secure single-use invitation link.
                </CardDescription>
              </div>
              <span className="inline-flex rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1240e0] whitespace-nowrap">
                Super Admin
              </span>
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            <form onSubmit={handleCreateAccount} className="space-y-3" noValidate>
              <FieldLabel>
                <span>Full Name *</span>
                <Input
                  ref={nameInputRef}
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="e.g. Priya Nair"
                  required
                />
              </FieldLabel>

              <FieldLabel>
                <span>Email Address *</span>
                <Input
                  type="email"
                  value={formEmail}
                  onChange={(e) => {
                    setFormEmail(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="employee@organization.com"
                  required
                />
              </FieldLabel>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldLabel>
                  <span>Mobile Number (optional)</span>
                  <Input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                </FieldLabel>

                <FieldLabel>
                  <span>Select Role *</span>
                  <SelectNative
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value as EmployeeRole)}
                    aria-label="Select Role"
                  >
                    {ADD_ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
              </div>

              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}

              {formSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {formSuccess}
                </div>
              )}

              <Button type="submit" disabled={creating} className="w-full">
                <Mail className="w-4 h-4" />
                {creating ? 'Creating account…' : 'Add Roles & Send Invitation'}
              </Button>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Super Admin cannot be created here. After activation, employees sign in and are automatically directed to their assigned dashboard.
              </p>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* SMTP Notice */}
      {!smtpConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p>
            <strong>SMTP not configured.</strong> One-time invitation and password reset links appear below so you can share them securely until email delivery is set up.
          </p>
        </div>
      )}

      {/* One-time Link Reveal */}
      {manualLink && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{manualLink.label}</p>
              <p className="text-[11px] text-slate-600 truncate">{manualLink.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setManualLink(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              aria-label="Dismiss link"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={manualLink.url}
              className="bg-white font-mono text-[11px] text-slate-800"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyLink(manualLink.url)}
              className="shrink-0 bg-white"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="text-[10px] text-slate-500">{manualLink.reason}</p>
        </div>
      )}

      {/* Existing Accounts Card */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm">Employee Accounts ({counts.total})</CardTitle>
              <CardDescription className="text-[11px] tabular-nums">
                {counts.active} active · {counts.pending} pending invitation
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={loadAccounts}
              disabled={loading}
              aria-label="Refresh accounts"
              className="h-7 px-2"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search accounts…"
                className="pl-8 h-8 text-xs"
              />
            </div>
            <SelectNative
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter accounts by role"
              className="h-8 text-xs"
            >
              <option value="">All roles</option>
              <option value="super_admin">Super Admin</option>
              <option value="executive">Executive</option>
              <option value="director">Director</option>
              <option value="seo_manager">SEO Manager</option>
              <option value="marketing_manager">Marketing Manager</option>
            </SelectNative>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loadError && (
            <div className="m-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {loadError}
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading accounts…</p>
          ) : filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              {users.length === 0 ? 'No accounts created yet.' : 'No accounts match your filter.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {filteredUsers.map((u) => {
                const roleDef = ROLES[u.role];
                const st = STATUS_META[u.status] || STATUS_META.inactive;
                const inv = INVITE_META[u.invitationStatus] || INVITE_META.none;
                return (
                  <div
                    key={u.id}
                    className="p-3.5 hover:bg-slate-50/80 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{u.email}</div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedUser(u)}
                        className="h-7 px-2 text-xs shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Manage
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                          roleDef?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200',
                        )}
                      >
                        {roleDef?.label || u.role}
                      </span>
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                          st.className,
                        )}
                      >
                        {st.label}
                      </span>
                      {u.invitationStatus !== 'none' && u.invitationStatus !== 'accepted' && (
                        <span
                          className={cn(
                            'inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                            inv.className,
                          )}
                        >
                          Invite: {inv.label}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Manage Account Drawer */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedUser(null);
          }}
        >
          <div className="w-full max-w-[460px] bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col animate-fade-in">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-2 z-10">
              <div className="min-w-0">
                <div className="font-mono text-[11px] font-semibold text-slate-500">
                  {selectedUser.userCode}
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  {selectedUser.name}
                </h2>
                <p className="text-xs text-slate-500 truncate">{selectedUser.email}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedUser(null)}
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="p-6 space-y-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Account status</span>
                  <span
                    className={cn(
                      'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                      STATUS_META[selectedUser.status].className,
                    )}
                  >
                    {STATUS_META[selectedUser.status].label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Invitation status</span>
                  <span
                    className={cn(
                      'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium',
                      INVITE_META[selectedUser.invitationStatus].className,
                    )}
                  >
                    {INVITE_META[selectedUser.invitationStatus].label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Created</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    {fmtDateTime(selectedUser.createdAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Last login</span>
                  <span className="font-medium text-slate-800 tabular-nums">
                    {fmtDateTime(selectedUser.lastLoginAt)}
                  </span>
                </div>
              </div>

              {/* Edit Details */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Edit account details</h3>
                <FieldLabel>
                  <span>Full name</span>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                </FieldLabel>
                <FieldLabel>
                  <span>Mobile number</span>
                  <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                </FieldLabel>
                <div className="flex justify-end">
                  <Button size="sm" onClick={handleSaveDetails} disabled={actionBusy}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Save details
                  </Button>
                </div>
              </div>

              {/* Role Management */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--color-brand)]" />
                  Assigned role
                </h3>
                {selectedUser.role === 'super_admin' ? (
                  <p className="text-xs text-slate-600">
                    The primary <strong>Super Admin</strong> role cannot be modified here.
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <SelectNative
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as EmployeeRole)}
                      aria-label="Change assigned role"
                    >
                      {ADD_ROLE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </SelectNative>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleChangeRole}
                      disabled={actionBusy || editRole === selectedUser.role}
                      className="shrink-0"
                    >
                      Update role
                    </Button>
                  </div>
                )}
              </div>

              {/* Account Actions */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Account actions</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {!selectedUser.emailVerified && selectedUser.status !== 'deactivated' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleResendInvite(selectedUser)}
                      disabled={actionBusy}
                      className="justify-start"
                    >
                      <Mail className="w-4 h-4 text-blue-600" />
                      Resend invitation
                    </Button>
                  )}

                  {selectedUser.emailVerified && selectedUser.status === 'active' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleInitiateReset(selectedUser)}
                      disabled={actionBusy}
                      className="justify-start"
                    >
                      <KeyRound className="w-4 h-4 text-amber-600" />
                      Initiate password reset
                    </Button>
                  )}

                  {selectedUser.role !== 'super_admin' && selectedUser.status === 'active' && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleSetStatus(selectedUser, 'deactivated')}
                      disabled={actionBusy}
                      className="justify-start"
                    >
                      <UserX className="w-4 h-4" />
                      Deactivate account
                    </Button>
                  )}

                  {selectedUser.role !== 'super_admin' &&
                    selectedUser.status !== 'active' &&
                    selectedUser.emailVerified && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleSetStatus(selectedUser, 'active')}
                        disabled={actionBusy}
                        className="justify-start border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      >
                        <UserCheck className="w-4 h-4" />
                        Reactivate account
                      </Button>
                    )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
