import { prisma } from '../lib/prisma.ts';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  normalizeEmail,
  RESET_EXPIRY_MINUTES,
  SESSION_HOURS,
  SESSION_REMEMBER_DAYS,
  validatePasswordStrength,
  verifyPassword,
} from '../lib/security.ts';
import { auditService } from './auditService.ts';
import { emailService } from './emailService.ts';

export interface PublicUserDTO {
  id: string;
  userCode: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toPublicUser(u: {
  id: string;
  userCode: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  emailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PublicUserDTO {
  return {
    id: u.id,
    userCode: u.userCode,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerified,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

export async function generateNextUserCode(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]): Promise<string> {
  const count = await tx.user.count();
  let candidate = count + 1;
  while (true) {
    const code = `USR-${String(candidate).padStart(4, '0')}`;
    const existing = await tx.user.findUnique({ where: { userCode: code }, select: { id: true } });
    if (!existing) return code;
    candidate++;
  }
}

export const authService = {
  async needsInitialSetup(): Promise<boolean> {
    const [lock, adminCount] = await Promise.all([
      prisma.systemLock.findUnique({ where: { key: 'super_admin_bootstrapped' } }),
      prisma.user.count({ where: { role: 'super_admin' } }),
    ]);
    return !lock && adminCount === 0;
  },

  async registerInitialSuperAdmin(params: {
    name: string;
    email: string;
    password: string;
    ipAddress: string;
  }): Promise<PublicUserDTO> {
    const name = params.name.trim();
    const email = normalizeEmail(params.email);
    const pwErr = validatePasswordStrength(params.password);
    if (pwErr) throw Object.assign(new Error(pwErr), { status: 400 });

    const passwordHash = await hashPassword(params.password);

    try {
      const user = await prisma.$transaction(async (tx) => {
        const existingAdmins = await tx.user.count({ where: { role: 'super_admin' } });
        const lock = await tx.systemLock.findUnique({ where: { key: 'super_admin_bootstrapped' } });
        if (existingAdmins > 0 || lock) {
          throw Object.assign(
            new Error('Initial Super Admin setup has already been completed. Public registration is permanently disabled.'),
            { status: 403, code: 'SETUP_DISABLED' },
          );
        }

        // Atomic primary-key lock prevents concurrent dual-registration races
        await tx.systemLock.create({ data: { key: 'super_admin_bootstrapped' } });

        const existingEmail = await tx.user.findUnique({ where: { email } });
        if (existingEmail) {
          throw Object.assign(new Error('An account with this email already exists.'), { status: 409 });
        }

        const userCode = await generateNextUserCode(tx);
        return tx.user.create({
          data: {
            userCode,
            name,
            email,
            role: 'super_admin',
            passwordHash,
            status: 'active',
            emailVerified: true,
          },
        });
      });

      await auditService.log({
        event: 'super_admin_registered',
        actorUserId: user.id,
        targetUserId: user.id,
        actorEmail: user.email,
        targetEmail: user.email,
        details: { role: 'super_admin', userCode: user.userCode },
        ipAddress: params.ipAddress,
      });

      return toPublicUser(user);
    } catch (err) {
      const e = err as { code?: string; status?: number };
      if (e.code === 'P2002' || e.code === 'SETUP_DISABLED' || e.status === 403) {
        await auditService.log({
          event: 'setup_blocked_already_exists',
          targetEmail: email,
          ipAddress: params.ipAddress,
          details: { reason: 'Super Admin already exists or concurrent registration blocked' },
        });
        throw Object.assign(
          new Error('Initial Super Admin setup has already been completed. Public registration is permanently disabled.'),
          { status: 403 },
        );
      }
      throw err;
    }
  },

  async login(params: {
    email: string;
    password: string;
    rememberMe: boolean;
    ipAddress: string;
    userAgent: string;
  }): Promise<{ user: PublicUserDTO; rawToken: string; maxAgeSeconds: number }> {
    const email = normalizeEmail(params.email);
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      await verifyPassword(params.password, null);
      await auditService.log({
        event: 'login_failed',
        targetEmail: email,
        details: { reason: 'invalid_credentials' },
        ipAddress: params.ipAddress,
      });
      throw Object.assign(new Error('Invalid email address or password.'), { status: 401 });
    }

    const passwordValid = await verifyPassword(params.password, user.passwordHash);

    if (user.status === 'pending_invitation' || !user.emailVerified) {
      await auditService.log({
        event: 'login_blocked_unverified',
        targetUserId: user.id,
        targetEmail: user.email,
        ipAddress: params.ipAddress,
      });
      throw Object.assign(
        new Error('This account has not been activated yet. Please use your email invitation link.'),
        { status: 403 },
      );
    }

    if (user.status === 'inactive' || user.status === 'deactivated') {
      await auditService.log({
        event: 'login_blocked_inactive',
        targetUserId: user.id,
        targetEmail: user.email,
        details: { status: user.status },
        ipAddress: params.ipAddress,
      });
      throw Object.assign(
        new Error('This account is inactive or deactivated. Please contact your Super Admin.'),
        { status: 403 },
      );
    }

    if (!passwordValid) {
      await auditService.log({
        event: 'login_failed',
        targetUserId: user.id,
        targetEmail: user.email,
        details: { reason: 'invalid_credentials' },
        ipAddress: params.ipAddress,
      });
      throw Object.assign(new Error('Invalid email address or password.'), { status: 401 });
    }

    const maxAgeSeconds = params.rememberMe
      ? SESSION_REMEMBER_DAYS * 24 * 60 * 60
      : SESSION_HOURS * 60 * 60;
    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

    const updatedUser = await prisma.$transaction(async (tx) => {
      await tx.session.create({
        data: {
          tokenHash,
          userId: user.id,
          rememberMe: params.rememberMe,
          expiresAt,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent.slice(0, 250),
        },
      });
      return tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
    });

    await auditService.log({
      event: 'login_success',
      actorUserId: user.id,
      targetUserId: user.id,
      actorEmail: user.email,
      targetEmail: user.email,
      details: { role: user.role, rememberMe: params.rememberMe },
      ipAddress: params.ipAddress,
    });

    return {
      user: toPublicUser(updatedUser),
      rawToken,
      maxAgeSeconds,
    };
  },

  async getSessionUser(rawToken: string | null): Promise<{ sessionId: string; user: PublicUserDTO } | null> {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!session) return null;

    if (session.expiresAt.getTime() <= Date.now()) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }

    // Immediate revocation check if user was deactivated or unverified
    if (session.user.status !== 'active' || !session.user.emailVerified) {
      await prisma.session.deleteMany({ where: { userId: session.user.id } }).catch(() => {});
      return null;
    }

    // Update lastSeen lazily (throttle to every 5 min)
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      prisma.session
        .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
        .catch(() => {});
    }

    return {
      sessionId: session.id,
      user: toPublicUser(session.user),
    };
  },

  async logout(rawToken: string | null, ipAddress: string) {
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!session) return;
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    await auditService.log({
      event: 'logout',
      actorUserId: session.userId,
      targetUserId: session.userId,
      actorEmail: session.user.email,
      targetEmail: session.user.email,
      ipAddress,
    });
  },

  async verifyInvitationToken(rawToken: string) {
    const tokenHash = hashToken(rawToken);
    const invite = await prisma.invitationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!invite) {
      return { valid: false as const, reason: 'Invalid invitation link.' };
    }
    if (invite.usedAt) {
      return { valid: false as const, reason: 'This invitation link has already been used.' };
    }
    if (invite.revokedAt) {
      return { valid: false as const, reason: 'This invitation link was replaced or revoked. Please use the latest email.' };
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      return { valid: false as const, reason: 'This invitation link has expired. Ask your Super Admin to resend it.' };
    }
    if (invite.user.status === 'deactivated') {
      return { valid: false as const, reason: 'This account has been deactivated.' };
    }
    return {
      valid: true as const,
      user: {
        name: invite.user.name,
        email: invite.user.email,
        role: invite.user.role,
      },
      expiresAt: invite.expiresAt.toISOString(),
    };
  },

  async acceptInvitation(params: {
    rawToken: string;
    password: string;
    ipAddress: string;
  }): Promise<PublicUserDTO> {
    const pwErr = validatePasswordStrength(params.password);
    if (pwErr) throw Object.assign(new Error(pwErr), { status: 400 });

    const tokenHash = hashToken(params.rawToken);
    const passwordHash = await hashPassword(params.password);

    const user = await prisma.$transaction(async (tx) => {
      const invite = await tx.invitationToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!invite || invite.usedAt || invite.revokedAt || invite.expiresAt.getTime() <= Date.now()) {
        throw Object.assign(
          new Error(
            !invite
              ? 'Invalid invitation link.'
              : invite.usedAt
                ? 'This invitation link has already been used.'
                : invite.revokedAt
                  ? 'This invitation link has been revoked. Please use the latest invitation.'
                  : 'This invitation link has expired. Please contact your Super Admin to resend it.',
          ),
          { status: 400 },
        );
      }

      if (invite.user.status === 'deactivated') {
        throw Object.assign(new Error('This account has been deactivated.'), { status: 403 });
      }

      const now = new Date();
      // Atomic single-use update guard
      const consumed = await tx.invitationToken.updateMany({
        where: { id: invite.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw Object.assign(new Error('This invitation link has already been used.'), { status: 400 });
      }

      // Revoke any other outstanding invitations for this user
      await tx.invitationToken.updateMany({
        where: { userId: invite.userId, usedAt: null, revokedAt: null, id: { not: invite.id } },
        data: { revokedAt: now },
      });

      return tx.user.update({
        where: { id: invite.userId },
        data: {
          passwordHash,
          status: 'active',
          emailVerified: true,
        },
      });
    }).catch(async (err) => {
      await auditService.log({
        event: 'invitation_invalid_or_expired',
        ipAddress: params.ipAddress,
        details: { reason: (err as Error).message },
      });
      throw err;
    });

    await auditService.log({
      event: 'invitation_accepted',
      actorUserId: user.id,
      targetUserId: user.id,
      actorEmail: user.email,
      targetEmail: user.email,
      details: { role: user.role },
      ipAddress: params.ipAddress,
    });

    return toPublicUser(user);
  },

  async requestPasswordReset(params: {
    email: string;
    appBaseUrl: string;
    ipAddress: string;
  }) {
    const email = normalizeEmail(params.email);
    const user = await prisma.user.findUnique({ where: { email } });

    // Always return identical public response to prevent user enumeration
    if (!user || user.status !== 'active' || !user.emailVerified) {
      await auditService.log({
        event: 'password_reset_requested',
        targetEmail: email,
        details: { matchedActiveAccount: false },
        ipAddress: params.ipAddress,
      });
      return;
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_EXPIRY_MINUTES * 60 * 1000);
    const resetUrl = `${params.appBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    const tokenRecord = await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.passwordResetToken.create({
        data: {
          tokenHash,
          userId: user.id,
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
      where: { id: tokenRecord.id },
      data: { deliveryStatus: delivery.status, deliveryNote: delivery.note },
    });

    await auditService.log({
      event: 'password_reset_requested',
      targetUserId: user.id,
      targetEmail: user.email,
      details: { matchedActiveAccount: true, deliveryStatus: delivery.status },
      ipAddress: params.ipAddress,
    });
  },

  async verifyResetToken(rawToken: string) {
    const tokenHash = hashToken(rawToken);
    const rec = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!rec) return { valid: false as const, reason: 'Invalid password reset link.' };
    if (rec.usedAt) return { valid: false as const, reason: 'This password reset link has already been used.' };
    if (rec.revokedAt) return { valid: false as const, reason: 'This password reset link has been invalidated.' };
    if (rec.expiresAt.getTime() <= Date.now()) {
      return { valid: false as const, reason: 'This password reset link has expired. Please request a new one.' };
    }
    if (rec.user.status !== 'active') {
      return { valid: false as const, reason: 'This account is not active.' };
    }
    return {
      valid: true as const,
      email: rec.user.email,
      expiresAt: rec.expiresAt.toISOString(),
    };
  },

  async completePasswordReset(params: {
    rawToken: string;
    password: string;
    ipAddress: string;
  }) {
    const pwErr = validatePasswordStrength(params.password);
    if (pwErr) throw Object.assign(new Error(pwErr), { status: 400 });

    const tokenHash = hashToken(params.rawToken);
    const passwordHash = await hashPassword(params.password);

    const user = await prisma.$transaction(async (tx) => {
      const rec = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });
      if (!rec || rec.usedAt || rec.revokedAt || rec.expiresAt.getTime() <= Date.now()) {
        throw Object.assign(new Error('Invalid or expired password reset link.'), { status: 400 });
      }
      if (rec.user.status !== 'active') {
        throw Object.assign(new Error('This account is not active.'), { status: 403 });
      }

      const now = new Date();
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: rec.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw Object.assign(new Error('This password reset link has already been used.'), { status: 400 });
      }

      await tx.passwordResetToken.updateMany({
        where: { userId: rec.userId, usedAt: null, revokedAt: null, id: { not: rec.id } },
        data: { revokedAt: now },
      });

      const updated = await tx.user.update({
        where: { id: rec.userId },
        data: { passwordHash },
      });

      // Invalidate all existing sessions for security
      await tx.session.deleteMany({ where: { userId: rec.userId } });

      return updated;
    }).catch(async (err) => {
      await auditService.log({
        event: 'password_reset_invalid_or_expired',
        ipAddress: params.ipAddress,
        details: { reason: (err as Error).message },
      });
      throw err;
    });

    await auditService.log({
      event: 'password_reset_completed',
      actorUserId: user.id,
      targetUserId: user.id,
      actorEmail: user.email,
      targetEmail: user.email,
      details: { sessionsRevoked: true },
      ipAddress: params.ipAddress,
    });

    return toPublicUser(user);
  },
};
