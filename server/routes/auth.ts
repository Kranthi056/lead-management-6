import { Router } from 'express';
import { z } from 'zod';
import {
  checkRateLimit,
  clearRateLimit,
  clearSessionCookie,
  extractSessionToken,
  getClientIp,
  normalizeEmail,
  recordRateLimitHit,
  resolveAppBaseUrl,
  setSessionCookie,
} from '../lib/security.ts';
import { authService } from '../services/authService.ts';
import { emailService } from '../services/emailService.ts';
import { auditService } from '../services/auditService.ts';

export const authRouter = Router();

const setupSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(10, 'Password must be at least 10 characters long'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional().default(false),
});

const acceptInviteSchema = z.object({
  token: z.string().min(10, 'Invalid invitation token'),
  password: z.string().min(10, 'Password must be at least 10 characters long'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
});

const forgotSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

const resetSchema = z.object({
  token: z.string().min(10, 'Invalid reset token'),
  password: z.string().min(10, 'Password must be at least 10 characters long'),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
});

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const RESET_WINDOW_MS = 15 * 60 * 1000;

authRouter.get('/setup-status', async (_req, res) => {
  try {
    const needsSetup = await authService.needsInitialSetup();
    res.json({
      needsSetup,
      smtpConfigured: emailService.isConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

authRouter.post('/setup', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`setup:${ip}`, 10, LOGIN_WINDOW_MS);
  if (!rl.allowed) {
    return res.status(429).json({
      error: `Too many setup attempts. Please wait ${rl.retryAfterSec} seconds and try again.`,
    });
  }
  recordRateLimitHit(`setup:${ip}`, LOGIN_WINDOW_MS);

  try {
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    }
    const user = await authService.registerInitialSuperAdmin({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      ipAddress: ip,
    });
    res.status(201).json({
      user,
      message: 'Super Admin account created. Public registration is now permanently disabled. Please sign in.',
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

authRouter.post('/login', async (req, res) => {
  const ip = getClientIp(req);
  const rawEmail = normalizeEmail(String(req.body?.email || ''));
  const ipKey = `login:ip:${ip}`;
  const acctKey = `login:acct:${ip}:${rawEmail}`;

  const ipCheck = checkRateLimit(ipKey, 25, LOGIN_WINDOW_MS);
  const acctCheck = rawEmail ? checkRateLimit(acctKey, 5, LOGIN_WINDOW_MS) : { allowed: true, retryAfterSec: 0 };

  if (!ipCheck.allowed || !acctCheck.allowed) {
    const wait = Math.max(ipCheck.retryAfterSec, acctCheck.retryAfterSec);
    await auditService.log({
      event: 'login_rate_limited',
      targetEmail: rawEmail,
      ipAddress: ip,
      details: { retryAfterSec: wait },
    });
    return res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${Math.ceil(wait / 60)} minute(s) before trying again.`,
    });
  }

  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const result = await authService.login({
      email: parsed.data.email,
      password: parsed.data.password,
      rememberMe: parsed.data.rememberMe,
      ipAddress: ip,
      userAgent: String(req.headers['user-agent'] || ''),
    });

    clearRateLimit(acctKey);
    setSessionCookie(req, res, result.rawToken, result.maxAgeSeconds);
    res.json({ user: result.user });
  } catch (err) {
    recordRateLimitHit(ipKey, LOGIN_WINDOW_MS);
    if (rawEmail) recordRateLimitHit(acctKey, LOGIN_WINDOW_MS);
    const e = err as Error & { status?: number };
    res.status(e.status || 401).json({ error: e.message || 'Authentication failed.' });
  }
});

authRouter.post('/logout', async (req, res) => {
  try {
    const token = extractSessionToken(req);
    await authService.logout(token, getClientIp(req));
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch (err) {
    clearSessionCookie(req, res);
    res.status(500).json({ error: (err as Error).message });
  }
});

authRouter.get('/me', async (req, res) => {
  try {
    const token = extractSessionToken(req);
    const session = await authService.getSessionUser(token);
    if (!session) {
      if (token) clearSessionCookie(req, res);
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    res.json({
      user: session.user,
      smtpConfigured: emailService.isConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

authRouter.get('/invitations/verify', async (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) return res.status(400).json({ valid: false, reason: 'Missing invitation token.' });
  try {
    const result = await authService.verifyInvitationToken(token);
    if (!result.valid) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ valid: false, reason: (err as Error).message });
  }
});

authRouter.post('/invitations/accept', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`invite:${ip}`, 15, RESET_WINDOW_MS);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
  }
  recordRateLimitHit(`invite:${ip}`, RESET_WINDOW_MS);

  try {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activation data.' });
    }
    const user = await authService.acceptInvitation({
      rawToken: parsed.data.token,
      password: parsed.data.password,
      ipAddress: ip,
    });
    res.json({
      user,
      message: 'Your account is now activated. Please sign in with your new password.',
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

authRouter.post('/forgot-password', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`forgot:${ip}`, 5, RESET_WINDOW_MS);
  if (!rl.allowed) {
    return res.status(429).json({
      error: `Too many password reset requests. Please wait ${Math.ceil(rl.retryAfterSec / 60)} minute(s).`,
    });
  }
  recordRateLimitHit(`forgot:${ip}`, RESET_WINDOW_MS);

  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  try {
    await authService.requestPasswordReset({
      email: parsed.data.email,
      appBaseUrl: resolveAppBaseUrl(req),
      ipAddress: ip,
    });
  } catch (err) {
    console.error('Forgot password error:', (err as Error).message);
  }

  // Always return uniform non-enumerating response
  res.json({
    ok: true,
    message: 'If an active account matches that email address, a password reset link has been sent.',
  });
});

authRouter.get('/reset-password/verify', async (req, res) => {
  const token = String(req.query.token || '').trim();
  if (!token) return res.status(400).json({ valid: false, reason: 'Missing password reset token.' });
  try {
    const result = await authService.verifyResetToken(token);
    if (!result.valid) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ valid: false, reason: (err as Error).message });
  }
});

authRouter.post('/reset-password', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`reset:${ip}`, 15, RESET_WINDOW_MS);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Too many reset attempts. Please wait and try again.' });
  }
  recordRateLimitHit(`reset:${ip}`, RESET_WINDOW_MS);

  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password reset request.' });
    }
    await authService.completePasswordReset({
      rawToken: parsed.data.token,
      password: parsed.data.password,
      ipAddress: ip,
    });
    clearSessionCookie(req, res);
    res.json({
      ok: true,
      message: 'Your password has been updated and previous sessions were signed out. Please log in.',
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});
