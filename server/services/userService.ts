import { prisma } from '../lib/prisma.ts';
import {
  EMPLOYEE_ROLES,
  generateOpaqueToken,
  hashToken,
  INVITE_EXPIRY_HOURS,
  normalizeEmail,
  RESET_EXPIRY_MINUTES,
  type AccountStatus,
} from '../lib/security.ts';
import { auditService } from './auditService.ts';
import { generateNextUserCode, toPublicUser, type PublicUserDTO } from './authService.ts';
import { emailService } from './emailService.ts';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  director: 'Director',
  marketing_manager: 'Marketing Manager',
  seo_manager: 'SEO Manager',
  executive: 'Executive',
};

export interface AdminUserListItem extends PublicUserDTO {
  invitationStatus: 'accepted' | 'pending' | 'expired' | 'revoked' | 'none';
  invitationExpiresAt: string | null;
  invitationDeliveryStatus: string | null;
  invitationDeliveryNote: string | null;
}

function deriveInvitationStatus(
  user: { emailVerified: boolean; status: string },
  latestInvite?: {
    usedAt: Date | null;
    revokedAt: Date | null;
    expiresAt: Date;
    deliveryStatus: string;
    deliveryNote: string;
  } | null,
): Pick<
  AdminUserListItem,
  'invitationStatus' | 'invitationExpiresAt' | 'invitationDeliveryStatus' | 'invitationDeliveryNote'
> {
  if (user.emailVerified && (!latestInvite || latestInvite.usedAt)) {
    return {
      invitationStatus: 'accepted',
      invitationExpiresAt: null,
      invitationDeliveryStatus: latestInvite?.deliveryStatus || null,
      invitationDeliveryNote: latestInvite?.deliveryNote || null,
    };
  }
  if (!latestInvite) {
    return {
      invitationStatus: 'none',
      invitationExpiresAt: null,
      invitationDeliveryStatus: null,
      invitationDeliveryNote: null,
    };
  }
  if (latestInvite.usedAt) {
    return {
      invitationStatus: 'accepted',
      invitationExpiresAt: null,
      invitationDeliveryStatus: latestInvite.deliveryStatus,
      invitationDeliveryNote: latestInvite.deliveryNote,
    };
  }
  if (latestInvite.revokedAt) {
    return {
      invitationStatus: 'revoked',
      invitationExpiresAt: latestInvite.expiresAt.toISOString(),
      invitationDeliveryStatus: latestInvite.deliveryStatus,
      invitationDeliveryNote: latestInvite.deliveryNote,
    };
  }
  if (latestInvite.expiresAt.getTime() <= Date.now()) {
    return {
      invitationStatus: 'expired',
      invitationExpiresAt: latestInvite.expiresAt.toISOString(),
      invitationDeliveryStatus: latestInvite.deliveryStatus,
      invitationDeliveryNote: latestInvite.deliveryNote,
    };
  }
  return {
    invitationStatus: 'pending',
    invitationExpiresAt: latestInvite.expiresAt.toISOString(),
    invitationDeliveryStatus: latestInvite.deliveryStatus,
    invitationDeliveryNote: latestInvite.deliveryNote,
  };
}

export const userService = {
  async listUsers(): Promise<AdminUserListItem[]> {
    const users = await prisma.user.findMany({
      orderBy: [{ createdAt: 'desc' }],
      include: {
        invitationTokens: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    return users.map((u) => ({
      ...toPublicUser(u),
      ...deriveInvitationStatus(u, u.invitationTokens[0] ?? null),
    }));
  },

  async getUser(id: string): Promise<AdminUserListItem | null> {
    const u = await prisma.user.findUnique({
      where: { id },
      include: {
        invitationTokens: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!u) return null;
    return {
      ...toPublicUser(u),
      ...deriveInvitationStatus(u, u.invitationTokens[0] ?? null),
    };
  },

  async createEmployeeUser(params: {
    name: string;
    email: string;
    phone?: string;
    role: string;
    status?: string;
    actor: PublicUserDTO;
    appBaseUrl: string;
    ipAddress: string;
  }) {
    const email = normalizeEmail(params.email);
    const name = params.name.trim();
    const phone = String(params.phone || '').trim();

    if (!(EMPLOYEE_ROLES as readonly string[]).includes(params.role)) {
      throw Object.assign(
        new Error('Only Director, SEO Manager, Marketing Manager, or Executive roles can be created via user onboarding.'),
        { status: 400 },
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw Object.assign(new Error('An account with this email address already exists.'), { status: 409 });
    }

    const initialStatus: AccountStatus =
      params.status === 'inactive' || params.status === 'deactivated'
        ? params.status
        : 'pending_invitation';

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);
    const inviteUrl = `${params.appBaseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

    const { user, inviteRecord } = await prisma.$transaction(async (tx) => {
      const userCode = await generateNextUserCode(tx);
      const created = await tx.user.create({
        data: {
          userCode,
          name,
          email,
          phone,
          role: params.role,
          status: initialStatus,
          emailVerified: false,
        },
      });
      const inv = await tx.invitationToken.create({
        data: {
          tokenHash,
          userId: created.id,
          createdById: params.actor.id,
          expiresAt,
          deliveryStatus: 'pending',
        },
      });
      return { user: created, inviteRecord: inv };
    });

    const delivery = await emailService.sendInvitationEmail({
      to: user.email,
      name: user.name,
      roleLabel: ROLE_LABELS[user.role] || user.role,
      inviteUrl,
      expiryHours: INVITE_EXPIRY_HOURS,
    });

    await prisma.invitationToken.update({
      where: { id: inviteRecord.id },
      data: { deliveryStatus: delivery.status, deliveryNote: delivery.note },
    });

    await auditService.log({
      event: 'user_invited',
      actorUserId: params.actor.id,
      targetUserId: user.id,
      actorEmail: params.actor.email,
      targetEmail: user.email,
      details: { role: user.role, status: user.status, deliveryStatus: delivery.status },
      ipAddress: params.ipAddress,
    });

    return {
      user: await this.getUser(user.id),
      delivery,
      inviteUrl: delivery.status !== 'sent' ? inviteUrl : undefined,
      expiresAt: expiresAt.toISOString(),
    };
  },

  async resendInvitation(params: {
    userId: string;
    actor: PublicUserDTO;
    appBaseUrl: string;
    ipAddress: string;
  }) {
    const user = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!user) throw Object.assign(new Error('User not found.'), { status: 404 });
    if (user.emailVerified && user.status === 'active') {
      throw Object.assign(new Error('This account is already activated.'), { status: 400 });
    }
    if (user.status === 'deactivated') {
      throw Object.assign(new Error('Reactivate the account before resending an invitation.'), { status: 400 });
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);
    const inviteUrl = `${params.appBaseUrl}/activate?token=${encodeURIComponent(rawToken)}`;

    const inviteRecord = await prisma.$transaction(async (tx) => {
      // Invalidate ALL prior unused invitation tokens for this user
      await tx.invitationToken.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (user.status !== 'pending_invitation') {
        await tx.user.update({
          where: { id: user.id },
          data: { status: 'pending_invitation' },
        });
      }
      return tx.invitationToken.create({
        data: {
          tokenHash,
          userId: user.id,
          createdById: params.actor.id,
          expiresAt,
          deliveryStatus: 'pending',
        },
      });
    });

    const delivery = await emailService.sendInvitationEmail({
      to: user.email,
      name: user.name,
      roleLabel: ROLE_LABELS[user.role] || user.role,
      inviteUrl,
      expiryHours: INVITE_EXPIRY_HOURS,
    });

    await prisma.invitationToken.update({
      where: { id: inviteRecord.id },
      data: { deliveryStatus: delivery.status, deliveryNote: delivery.note },
    });

    await auditService.log({
      event: 'invitation_resent',
      actorUserId: params.actor.id,
      targetUserId: user.id,
      actorEmail: params.actor.email,
      targetEmail: user.email,
      details: { deliveryStatus: delivery.status, previousTokensRevoked: true },
      ipAddress: params.ipAddress,
    });

    return {
      user: await this.getUser(user.id),
      delivery,
      inviteUrl: delivery.status !== 'sent' ? inviteUrl : undefined,
      expiresAt: expiresAt.toISOString(),
    };
  },

  async updateUser(params: {
    userId: string;
    name?: string;
    phone?: string;
    actor: PublicUserDTO;
    ipAddress: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!existing) throw Object.assign(new Error('User not found.'), { status: 404 });

    const data: { name?: string; phone?: string } = {};
    if (typeof params.name === 'string' && params.name.trim()) data.name = params.name.trim();
    if (typeof params.phone === 'string') data.phone = params.phone.trim();

    const updated = await prisma.user.update({ where: { id: existing.id }, data });

    await auditService.log({
      event: 'user_updated',
      actorUserId: params.actor.id,
      targetUserId: existing.id,
      actorEmail: params.actor.email,
      targetEmail: existing.email,
      details: { changedFields: Object.keys(data) },
      ipAddress: params.ipAddress,
    });

    return this.getUser(updated.id);
  },

  async changeRole(params: {
    userId: string;
    role: string;
    actor: PublicUserDTO;
    ipAddress: string;
  }) {
    if (!(EMPLOYEE_ROLES as readonly string[]).includes(params.role)) {
      throw Object.assign(new Error('Cannot assign the Super Admin role through user management.'), { status: 400 });
    }
    const existing = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!existing) throw Object.assign(new Error('User not found.'), { status: 404 });
    if (existing.role === 'super_admin') {
      throw Object.assign(new Error('The Super Admin role cannot be changed here.'), { status: 400 });
    }

    const oldRole = existing.role;
    if (oldRole === params.role) {
      return this.getUser(existing.id);
    }

    await prisma.user.update({ where: { id: existing.id }, data: { role: params.role } });

    await auditService.log({
      event: 'user_role_changed',
      actorUserId: params.actor.id,
      targetUserId: existing.id,
      actorEmail: params.actor.email,
      targetEmail: existing.email,
      details: { fromRole: oldRole, toRole: params.role },
      ipAddress: params.ipAddress,
    });

    return this.getUser(existing.id);
  },

  async setStatus(params: {
    userId: string;
    status: 'active' | 'inactive' | 'deactivated';
    actor: PublicUserDTO;
    ipAddress: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!existing) throw Object.assign(new Error('User not found.'), { status: 404 });

    if (existing.role === 'super_admin' && params.status !== 'active') {
      throw Object.assign(new Error('The Super Admin account cannot be deactivated.'), { status: 400 });
    }
    if (params.status === 'active' && !existing.emailVerified) {
      throw Object.assign(
        new Error('Cannot activate an unverified user. Resend their invitation so they can set a password.'),
        { status: 400 },
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: existing.id }, data: { status: params.status } });
      if (params.status !== 'active') {
        // Immediately revoke all sessions so deactivated users lose access instantly
        await tx.session.deleteMany({ where: { userId: existing.id } });
      }
    });

    const event =
      params.status === 'deactivated'
        ? 'user_deactivated'
        : params.status === 'inactive'
          ? 'user_inactivated'
          : 'user_reactivated';

    await auditService.log({
      event,
      actorUserId: params.actor.id,
      targetUserId: existing.id,
      actorEmail: params.actor.email,
      targetEmail: existing.email,
      details: { fromStatus: existing.status, toStatus: params.status },
      ipAddress: params.ipAddress,
    });

    return this.getUser(existing.id);
  },

  async adminInitiatePasswordReset(params: {
    userId: string;
    actor: PublicUserDTO;
    appBaseUrl: string;
    ipAddress: string;
  }) {
    const user = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!user) throw Object.assign(new Error('User not found.'), { status: 404 });
    if (!user.emailVerified) {
      throw Object.assign(new Error('User has not completed initial activation yet. Resend invitation instead.'), { status: 400 });
    }
    if (user.status !== 'active') {
      throw Object.assign(new Error('Reactivate this user before sending a password reset link.'), { status: 400 });
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_EXPIRY_MINUTES * 60 * 1000);
    const resetUrl = `${params.appBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const tokenRec = await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.passwordResetToken.create({
        data: {
          tokenHash,
          userId: user.id,
          requestedById: params.actor.id,
          expiresAt,
          deliveryStatus: 'pending',
        },
      });
    });

    const delivery = await emailService.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      expiryMinutes: RESET_EXPIRY_MINUTES,
    });

    await prisma.passwordResetToken.update({
      where: { id: tokenRec.id },
      data: { deliveryStatus: delivery.status, deliveryNote: delivery.note },
    });

    await auditService.log({
      event: 'password_reset_admin_initiated',
      actorUserId: params.actor.id,
      targetUserId: user.id,
      actorEmail: params.actor.email,
      targetEmail: user.email,
      details: { deliveryStatus: delivery.status },
      ipAddress: params.ipAddress,
    });

    return {
      delivery,
      resetUrl: delivery.status !== 'sent' ? resetUrl : undefined,
      expiresAt: expiresAt.toISOString(),
    };
  },
};
