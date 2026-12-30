import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { followUpService } from '../services/followUpService.ts';

export const followUpsRouter = Router();

followUpsRouter.use(requireAuth);
// SEO Manager has no access to operational follow-ups
followUpsRouter.use(requireRole('super_admin', 'executive', 'director', 'marketing_manager'));

const createFollowUpSchema = z.object({
  leadId: z.string().min(1, 'Lead is required'),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Follow-up date must be YYYY-MM-DD'),
  followUpTime: z.string().max(20).optional().default(''),
  method: z.string().max(40).optional().default('Call'),
  remarks: z.string().max(1000).optional().default(''),
  outcome: z.string().max(200).optional().default(''),
  status: z.enum(['scheduled', 'completed']).optional().default('scheduled'),
});

const updateFollowUpSchema = z.object({
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  followUpTime: z.string().max(20).optional(),
  method: z.string().max(40).optional(),
  remarks: z.string().max(1000).optional(),
  outcome: z.string().max(200).optional(),
  status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
  scheduleNextDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
  scheduleNextTime: z.string().max(20).optional(),
  scheduleNextMethod: z.string().max(40).optional(),
  scheduleNextRemarks: z.string().max(1000).optional(),
  updateLeadStatus: z.string().max(60).optional(),
});

followUpsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await followUpService.list(req.authUser!, {
      leadId: typeof req.query.leadId === 'string' ? req.query.leadId : undefined,
      bucket: typeof req.query.bucket === 'string' ? req.query.bucket : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      owner: typeof req.query.owner === 'string' ? req.query.owner : undefined,
      product: typeof req.query.product === 'string' ? req.query.product : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

followUpsRouter.post(
  '/',
  requireRole('super_admin', 'executive', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = createFollowUpSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid follow-up data' });
      }
      const followUp = await followUpService.create(req.authUser!, parsed.data, getClientIp(req));
      res.status(201).json({ followUp });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, ...(e.code ? { code: e.code } : {}) });
    }
  },
);

followUpsRouter.patch(
  '/:id',
  requireRole('super_admin', 'executive', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = updateFollowUpSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid follow-up update' });
      }
      const result = await followUpService.update(
        req.authUser!,
        req.params.id,
        {
          ...parsed.data,
          scheduleNextDate: parsed.data.scheduleNextDate || undefined,
        },
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, ...(e.code ? { code: e.code } : {}) });
    }
  },
);
