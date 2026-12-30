import type { NextFunction, Request, Response } from 'express';
import {
  clearSessionCookie,
  extractSessionToken,
  getClientIp,
  type ServerUserRole,
} from '../lib/security.ts';
import { authService, type PublicUserDTO } from '../services/authService.ts';
import { auditService } from '../services/auditService.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: PublicUserDTO;
  sessionId?: string;
}

export function verifyCsrf(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const hasCustomHeader = Boolean(req.headers['x-requested-with']);
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through
    }
    if (!hasCustomHeader) {
      return res.status(403).json({ error: 'Invalid request origin.' });
    }
  }
  return next();
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const rawToken = extractSessionToken(req);
    if (!rawToken) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const result = await authService.getSessionUser(rawToken);
    if (!result) {
      clearSessionCookie(req, res);
      return res.status(401).json({ error: 'Your session has expired or been revoked. Please sign in again.' });
    }
    req.authUser = result.user;
    req.sessionId = result.sessionId;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: ServerUserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(user.role as ServerUserRole)) {
      await auditService.log({
        event: 'unauthorized_access_attempt',
        actorUserId: user.id,
        actorEmail: user.email,
        details: {
          role: user.role,
          requiredRoles: allowedRoles,
          path: req.originalUrl,
          method: req.method,
        },
        ipAddress: getClientIp(req),
      });
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}
