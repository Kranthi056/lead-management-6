import { Router } from 'express';
import { z } from 'zod';
import { EMPLOYEE_ROLES, getClientIp, resolveAppBaseUrl } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { userService } from '../services/userService.ts';
import { auditService } from '../services/auditService.ts';
import { emailService } from '../services/emailService.ts';

export const usersRouter = Router();

// Strictly Super Admin ONLY for all user management and audit log endpoints
usersRouter.use('/users', requireAuth, requireRole('super_admin'));
usersRouter.use('/audit-logs', requireAuth, requireRole('super_admin'));

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Please enter a valid email address'),
  phone: z.string().trim().max(40).optional().default(''),
  role: z.enum(EMPLOYEE_ROLES, {
    message: 'Choose Director, SEO Manager, Marketing Manager, or Executive.',
  }),
  status: z.enum(['pending_invitation', 'inactive', 'deactivated']).optional().default('pending_invitation'),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120).optional(),
  phone: z.string().trim().max(40).optional(),
});

const roleSchema = z.object({
  role: z.enum(EMPLOYEE_ROLES, {
    message: 'Choose Director, SEO Manager, Marketing Manager, or Executive.',
  }),
});

const statusSchema = z.object({
  status: z.enum(['active', 'inactive', 'deactivated']),
});

usersRouter.get('/users', async (_req, res) => {
  try {
    const users = await userService.listUsers();
    res.json({ users, smtpConfigured: emailService.isConfigured() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

usersRouter.get('/users/:id', async (req, res) => {
  try {
    const user = await userService.getUser(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

usersRouter.post('/users', async (req: AuthenticatedRequest, res) => {
  try {
    // Explicit defense-in-depth check against creating another Super Admin
    if (req.body?.role === 'super_admin') {
      return res.status(400).json({
        error: 'Creating additional Super Admin accounts is not permitted through employee onboarding.',
      });
    }
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user details.' });
    }
    const result = await userService.createEmployeeUser({
      ...parsed.data,
      actor: req.authUser!,
      appBaseUrl: resolveAppBaseUrl(req),
      ipAddress: getClientIp(req),
    });
    res.status(201).json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.patch('/users/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user details.' });
    }
    const user = await userService.updateUser({
      userId: req.params.id,
      ...parsed.data,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ user });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.patch('/users/:id/role', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.body?.role === 'super_admin') {
      return res.status(400).json({ error: 'Cannot promote users to Super Admin here.' });
    }
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid role.' });
    }
    const user = await userService.changeRole({
      userId: req.params.id,
      role: parsed.data.role,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ user });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.patch('/users/:id/status', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid account status.' });
    }
    const user = await userService.setStatus({
      userId: req.params.id,
      status: parsed.data.status,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ user });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.post('/users/:id/resend-invitation', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await userService.resendInvitation({
      userId: req.params.id,
      actor: req.authUser!,
      appBaseUrl: resolveAppBaseUrl(req),
      ipAddress: getClientIp(req),
    });
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.post('/users/:id/reset-password', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await userService.adminInitiatePasswordReset({
      userId: req.params.id,
      actor: req.authUser!,
      appBaseUrl: resolveAppBaseUrl(req),
      ipAddress: getClientIp(req),
    });
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

usersRouter.get('/audit-logs', async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    const filters = {
      module: typeof req.query.module === 'string' && req.query.module ? req.query.module : undefined,
      recordId: typeof req.query.recordId === 'string' && req.query.recordId ? req.query.recordId : undefined,
      event: typeof req.query.event === 'string' && req.query.event ? req.query.event : undefined,
    };
    const logs = await auditService.list(limit, filters);
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
