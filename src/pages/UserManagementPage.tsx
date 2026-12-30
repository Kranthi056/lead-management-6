import * as React from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  History,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { cn, fmtD } from '@/src/lib/utils';
import {
  usersApi,
  type AuditLogItem,
  type ManagedUser,
} from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';

interface UserManagementPageProps {
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const EMPLOYEE_ROLE_OPTIONS: Array<{ value: Exclude<UserRole, 'super_admin'>; label: string }> = [
  { value: 'director', label: 'Director' },
  { value: 'seo_manager', label: 'SEO Manager' },
  { value: 'marketing_manager', label: 'Marketing Manager' },
  { value: 'executive', label: 'Executive' },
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

function fmtDateTime(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${fmtD(iso)} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function UserManagementPage({ onNotify }: UserManagementPageProps) {
  const [tab, setTab] = React.useState<'users' | 'audit'>('users');
  const [users, setUsers] = React.useState<ManagedUser[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLogItem[]>([]);
  const [smtpConfigured, setSmtpConfigured] = React.useState(true);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');

  const [query, setQuery] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [addOpen, setAddOpen] = React.useState(false);
  const [addName, setAddName] = React.useState('');
  const [addEmail, setAddEmail] = React.useState('');
  const [addPhone, setAddPhone] = React.useState('');
  const [addRole, setAddRole] = React.useState<Exclude<UserRole, 'super_admin'>>('executive');
  const [addStatus, setAddStatus] = React.useState<'pending_invitation' | 'inactive' | 'deactivated'>('pending_invitation');
  const [addBusy, setAddBusy] = React.useState(false);

  const [selectedUser, setSelectedUser] = React.useState<ManagedUser | null>(null);
  const [editName, setEditName] = React.useState('');
  const [editPhone, setEditPhone] = React.useState('');
  const [editRole, setEditRole] = React.useState<Exclude<UserRole, 'super_admin'>>('executive');
  const [actionBusy, setActionBusy] = React.useState(false);

  // One-time link banner shown ONLY to Super Admin when SMTP email is not configured yet
  const [manualLink, setManualLink] = React.useState<{
    label: string;
    email: string;
    url: string;
    reason: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [uRes, aRes] = await Promise.all([
        usersApi.list(),
        usersApi.listAuditLogs(150),
      ]);
      setUsers(uRes.users);
      setSmtpConfigured(uRes.smtpConfigured);
      setAuditLogs(aRes.logs);
      setSelectedUser((prev) =>
        prev ? uRes.users.find((u) => u.id === prev.id) || null : null,
      );
    } catch (err) {
      setLoadError((err as Error).message || 'Could not load user accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  React.useEffect(() => {
    if (!selectedUser) return;
    setEditName(selectedUser.name);
    setEditPhone(selectedUser.phone || '');
    if (selectedUser.role !== 'super_admin') {
      setEditRole(selectedUser.role as Exclude<UserRole, 'super_admin'>);
    }
  }, [selectedUser]);

  const filteredUsers = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.userCode} ${u.name} ${u.email} ${u.phone} ${ROLES[u.role]?.label || u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, query, roleFilter, statusFilter]);

  const counts = React.useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === 'active').length,
    pending: users.filter((u) => u.status === 'pending_invitation').length,
    disabled: users.filter((u) => u.status === 'inactive' || u.status === 'deactivated').length,
  }), [users]);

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

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim() || !addEmail.trim()) {
      onNotify('Full name and email address are required.', 'error');
      return;
    }
    setAddBusy(true);
    try {
      const res = await usersApi.create({
        name: addName.trim(),
        email: addEmail.trim().toLowerCase(),
        phone: addPhone.trim(),
        role: addRole,
        status: addStatus,
      });
      setAddOpen(false);
      setAddName('');
      setAddEmail('');
      setAddPhone('');
      setAddRole('executive');
      setAddStatus('pending_invitation');
      if (res.delivery.status === 'sent') {
        onNotify(`Invitation email sent to ${res.user.email}.`);
      } else if (res.inviteUrl) {
        setManualLink({
          label: 'One-time employee invitation link',
          email: res.user.email,
          url: res.inviteUrl,
          reason: res.delivery.note,
        });
        onNotify(`Account created for ${res.user.email}. Copy the invitation link below to share.`);
      }
      await fetchData();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setAddBusy(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!selectedUser) return;
    setActionBusy(true);
    try {
      await usersApi.update(selectedUser.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
      });
      onNotify('User details updated.');
      await fetchData();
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
      onNotify(`Role updated to ${ROLES[editRole].label}. Enforced immediately on backend.`);
      await fetchData();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSetStatus = async (user: ManagedUser, status: 'active' | 'inactive' | 'deactivated') => {
    setActionBusy(true);
    try {
      await usersApi.setStatus(user.id, status);
      onNotify(
        status === 'deactivated'
          ? `${user.name} deactivated. All active sessions revoked.`
          : status === 'inactive'
            ? `${user.name} marked inactive. Active sessions revoked.`
            : `${user.name} reactivated.`,
      );
      await fetchData();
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
        onNotify('New invitation generated and previous link invalidated.');
      }
      await fetchData();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdminReset = async (user: ManagedUser) => {
    setActionBusy(true);
    try {
      const res = await usersApi.initiatePasswordReset(user.id);
      if (res.delivery.status === 'sent') {
        onNotify(`Password reset link emailed to ${user.email}.`);
      } else if (res.resetUrl) {
        setManualLink({
          label: 'One-time password reset link',
          email: user.email,
          url: res.resetUrl,
          reason: res.delivery.note,
        });
        onNotify('Password reset link generated. Share securely via your approved channel.');
      }
      await fetchData();
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            User Management
            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1240e0]">
              Super Admin Only
            </span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Invite employees, manage roles and account statuses, resend single-use invitations, and inspect the authentication audit log.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <UserPlus className="w-4 h-4" />
            Add User
          </Button>
        </div>
      </div>

      {/* SMTP Configuration Notice */}
      {!smtpConfigured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>SMTP email delivery is not configured yet.</strong> Set{' '}
            <code className="font-mono bg-white/80 px-1 rounded border border-amber-200">SMTP_HOST</code>,{' '}
            <code className="font-mono bg-white/80 px-1 rounded border border-amber-200">SMTP_USER</code>,{' '}
            <code className="font-mono bg-white/80 px-1 rounded border border-amber-200">SMTP_PASS</code>, and{' '}
            <code className="font-mono bg-white/80 px-1 rounded border border-amber-200">SMTP_FROM</code>{' '}
            to send invitation and reset emails automatically. Until then, one-time invitation and admin-initiated reset links appear here for secure sharing.
          </div>
        </div>
      )}

      {/* One-time Link Reveal Box (Super Admin only when SMTP is unconfigured) */}
      {manualLink && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">
                {manualLink.label} — {manualLink.email}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">{manualLink.reason}</p>
            </div>
            <button
              type="button"
              onClick={() => setManualLink(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Dismiss link"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Input
              readOnly
              value={manualLink.url}
              className="bg-white font-mono text-xs text-slate-800"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button size="sm" variant="outline" onClick={() => copyLink(manualLink.url)} className="shrink-0 bg-white">
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Total accounts</span>
            <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {counts.total}
            </div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-blue-50 text-[#1240e0] flex items-center justify-center">
            <Users className="w-4.5 h-4.5" />
          </span>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Active &amp; verified</span>
            <div className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
              {counts.active}
            </div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <UserCheck className="w-4.5 h-4.5" />
          </span>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Pending invitation</span>
            <div className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-0.5">
              {counts.pending}
            </div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
            <Mail className="w-4.5 h-4.5" />
          </span>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500">Inactive / deactivated</span>
            <div className="font-display text-2xl font-bold text-slate-700 tabular-nums mt-0.5">
              {counts.disabled}
            </div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            <UserX className="w-4.5 h-4.5" />
          </span>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={cn(
            'px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5',
            tab === 'users'
              ? 'border-[var(--color-brand)] text-[var(--color-brand)]'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <Users className="w-4 h-4" />
          User Accounts ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={cn(
            'px-4 py-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5',
            tab === 'audit'
              ? 'border-[var(--color-brand)] text-[var(--color-brand)]'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          <History className="w-4 h-4" />
          Audit Log ({auditLogs.length})
        </button>
      </div>

      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {tab === 'users' ? (
        <div className="space-y-4">
          {/* Search & Filters */}
          <Card className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, email, user ID…"
                  className="pl-8.5"
                />
              </div>
              <SelectNative value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                <option value="">All roles</option>
                <option value="super_admin">Super Admin</option>
                <option value="director">Director</option>
                <option value="marketing_manager">Marketing Manager</option>
                <option value="seo_manager">SEO Manager</option>
                <option value="executive">Executive</option>
              </SelectNative>
              <SelectNative value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All account statuses</option>
                <option value="pending_invitation">Pending Invitation</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="deactivated">Deactivated</option>
              </SelectNative>
            </div>
          </Card>

          {/* Users Table */}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-4 py-3 whitespace-nowrap">User ID</th>
                    <th className="text-left px-3 py-3">Name &amp; Email</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Mobile</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Role</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Account Status</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Invitation</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Created</th>
                    <th className="text-left px-3 py-3 whitespace-nowrap">Last Login</th>
                    <th className="text-right px-4 py-3 whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        Loading user accounts…
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No users match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const roleDef = ROLES[u.role];
                      const st = STATUS_META[u.status] || STATUS_META.inactive;
                      const inv = INVITE_META[u.invitationStatus] || INVITE_META.none;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                            {u.userCode}
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">{u.name}</div>
                            <div className="text-xs text-slate-500">{u.email}</div>
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {u.phone || '—'}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                roleDef?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200',
                              )}
                            >
                              {roleDef?.label || u.role}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className={cn('inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold', st.className)}>
                              {st.label}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className={cn('inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium', inv.className)}>
                              {inv.label}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {fmtD(u.createdAt)}
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {fmtDateTime(u.lastLoginAt)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelectedUser(u)}
                                className="h-7 px-2 text-xs"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Manage
                              </Button>
                              {!u.emailVerified && u.status !== 'deactivated' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleResendInvite(u)}
                                  disabled={actionBusy}
                                  className="h-7 px-2 text-xs"
                                >
                                  <Mail className="w-3 h-3" />
                                  Resend
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Authentication &amp; User Audit Log</CardTitle>
            <CardDescription>
              Passwords, hashes, and raw invitation/reset tokens are never recorded in audit history.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/80 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="text-left px-4 py-2.5 whitespace-nowrap">Timestamp</th>
                    <th className="text-left px-3 py-2.5 whitespace-nowrap">Event</th>
                    <th className="text-left px-3 py-2.5">Actor</th>
                    <th className="text-left px-3 py-2.5">Target</th>
                    <th className="text-left px-3 py-2.5">Details</th>
                    <th className="text-left px-4 py-2.5 whitespace-nowrap">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No audit events yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-600">
                          {fmtDateTime(log.createdAt)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-mono text-[11px] font-semibold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                            {log.event}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{log.actorEmail || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-700">{log.targetEmail || '—'}</td>
                        <td className="px-3 py-2.5 text-slate-500 max-w-[280px] truncate font-mono text-[10px]">
                          {Object.keys(log.details).length ? JSON.stringify(log.details) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap font-mono">
                          {log.ipAddress || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Add User Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false);
          }}
        >
          <div className="w-full max-w-[460px] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-fade-in">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Add new user</h2>
                <p className="text-xs text-slate-500">
                  Creates an account and issues a single-use email invitation link.
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setAddOpen(false)} aria-label="Close">
                <X className="w-4 h-4" />
              </Button>
            </div>
            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <FieldLabel>
                <span>Full name *</span>
                <Input
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Priya Nair"
                  required
                />
              </FieldLabel>
              <FieldLabel>
                <span>Email address *</span>
                <Input
                  type="email"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="employee@organization.com"
                  required
                />
              </FieldLabel>
              <FieldLabel>
                <span>Mobile number (optional)</span>
                <Input
                  type="tel"
                  value={addPhone}
                  onChange={(e) => setAddPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </FieldLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldLabel>
                  <span>Role *</span>
                  <SelectNative
                    value={addRole}
                    onChange={(e) => setAddRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
                  >
                    {EMPLOYEE_ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel>
                  <span>Account status *</span>
                  <SelectNative
                    value={addStatus}
                    onChange={(e) =>
                      setAddStatus(e.target.value as 'pending_invitation' | 'inactive' | 'deactivated')
                    }
                  >
                    <option value="pending_invitation">Pending Invitation</option>
                    <option value="inactive">Inactive</option>
                    <option value="deactivated">Deactivated</option>
                  </SelectNative>
                </FieldLabel>
              </div>
              <p className="text-[11px] text-slate-500">
                Additional Super Admin accounts cannot be created here. No password is ever sent via email.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={addBusy}>
                  <Plus className="w-4 h-4" />
                  {addBusy ? 'Creating…' : 'Create & Send Invite'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage User Drawer */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedUser(null);
          }}
        >
          <div className="w-full max-w-[480px] bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col animate-fade-in">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-2 z-10">
              <div>
                <div className="font-mono text-[11px] font-semibold text-slate-500">
                  {selectedUser.userCode}
                </div>
                <h2 className="font-display text-lg font-bold text-slate-900">{selectedUser.name}</h2>
                <p className="text-xs text-slate-500">{selectedUser.email}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedUser(null)} aria-label="Close">
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="p-6 space-y-6">
              {/* Quick Status Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Account status</span>
                  <span className={cn('inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold', STATUS_META[selectedUser.status].className)}>
                    {STATUS_META[selectedUser.status].label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Invitation status</span>
                  <span className={cn('inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium', INVITE_META[selectedUser.invitationStatus].className)}>
                    {INVITE_META[selectedUser.invitationStatus].label}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Created</span>
                  <span className="font-medium text-slate-800 tabular-nums">{fmtDateTime(selectedUser.createdAt)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Last login</span>
                  <span className="font-medium text-slate-800 tabular-nums">{fmtDateTime(selectedUser.lastLoginAt)}</span>
                </div>
              </div>

              {/* Edit Details */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Edit user details</h3>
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
                    Primary <strong>Super Admin</strong> role cannot be modified or downgraded through User Management.
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <SelectNative
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
                    >
                      {EMPLOYEE_ROLE_OPTIONS.map((r) => (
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
                      onClick={() => handleAdminReset(selectedUser)}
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

                  {selectedUser.role !== 'super_admin' &&
                    selectedUser.status === 'deactivated' &&
                    !selectedUser.emailVerified && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleResendInvite(selectedUser)}
                        disabled={actionBusy}
                        className="justify-start"
                      >
                        <Mail className="w-4 h-4 text-blue-600" />
                        Re-invite account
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
