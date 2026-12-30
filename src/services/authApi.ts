import type { UserRole } from '../lib/roles';

export interface AuthUser {
  id: string;
  userCode: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: 'pending_invitation' | 'active' | 'inactive' | 'deactivated';
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedUser extends AuthUser {
  invitationStatus: 'accepted' | 'pending' | 'expired' | 'revoked' | 'none';
  invitationExpiresAt: string | null;
  invitationDeliveryStatus: string | null;
  invitationDeliveryNote: string | null;
}

export interface AuditLogItem {
  id: string;
  event: string;
  actorUserId: string | null;
  targetUserId: string | null;
  actorEmail: string;
  targetEmail: string;
  details: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface EmailDeliveryInfo {
  status: 'sent' | 'not_configured' | 'failed';
  note: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function authRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || data.reason || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const authApi = {
  getSetupStatus() {
    return authRequest<{ needsSetup: boolean; smtpConfigured: boolean }>('/api/auth/setup-status');
  },

  registerSuperAdmin(payload: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
  }) {
    return authRequest<{ user: AuthUser; message: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string; rememberMe: boolean }) {
    return authRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return authRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  me() {
    return authRequest<{ user: AuthUser; smtpConfigured: boolean }>('/api/auth/me');
  },

  verifyInvitation(token: string) {
    return authRequest<{
      valid: true;
      user: { name: string; email: string; role: UserRole };
      expiresAt: string;
    }>(`/api/auth/invitations/verify?token=${encodeURIComponent(token)}`);
  },

  acceptInvitation(payload: { token: string; password: string; confirmPassword: string }) {
    return authRequest<{ user: AuthUser; message: string }>('/api/auth/invitations/accept', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  forgotPassword(email: string) {
    return authRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  verifyResetToken(token: string) {
    return authRequest<{ valid: true; email: string; expiresAt: string }>(
      `/api/auth/reset-password/verify?token=${encodeURIComponent(token)}`,
    );
  },

  resetPassword(payload: { token: string; password: string; confirmPassword: string }) {
    return authRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const usersApi = {
  list() {
    return authRequest<{ users: ManagedUser[]; smtpConfigured: boolean }>('/api/users');
  },

  create(payload: {
    name: string;
    email: string;
    phone?: string;
    role: Exclude<UserRole, 'super_admin'>;
    status: 'pending_invitation' | 'inactive' | 'deactivated';
  }) {
    return authRequest<{
      user: ManagedUser;
      delivery: EmailDeliveryInfo;
      inviteUrl?: string;
      expiresAt: string;
    }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(id: string, payload: { name?: string; phone?: string }) {
    return authRequest<{ user: ManagedUser }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  changeRole(id: string, role: Exclude<UserRole, 'super_admin'>) {
    return authRequest<{ user: ManagedUser }>(`/api/users/${encodeURIComponent(id)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  setStatus(id: string, status: 'active' | 'inactive' | 'deactivated') {
    return authRequest<{ user: ManagedUser }>(`/api/users/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  resendInvitation(id: string) {
    return authRequest<{
      user: ManagedUser;
      delivery: EmailDeliveryInfo;
      inviteUrl?: string;
      expiresAt: string;
    }>(`/api/users/${encodeURIComponent(id)}/resend-invitation`, { method: 'POST' });
  },

  initiatePasswordReset(id: string) {
    return authRequest<{
      delivery: EmailDeliveryInfo;
      resetUrl?: string;
      expiresAt: string;
    }>(`/api/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST' });
  },

  listAuditLogs(limit = 100) {
    return authRequest<{ logs: AuditLogItem[] }>(`/api/audit-logs?limit=${limit}`);
  },
};
