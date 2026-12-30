import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { COLUMN_DATA_TYPES, columnConfigService } from '../services/columnConfigService.ts';

export const columnsRouter = Router();

columnsRouter.use(requireAuth);

const createColumnSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(100),
  fieldKey: z.string().trim().max(100).optional(),
  dataType: z.enum(COLUMN_DATA_TYPES).optional().default('text'),
  isActive: z.boolean().optional().default(true),
  showInAllLeads: z.boolean().optional().default(true),
  options: z.array(z.string().trim().max(100)).optional(),
});

const updateColumnSchema = z.object({
  displayName: z.string().trim().min(2).max(100).optional(),
  dataType: z.enum(COLUMN_DATA_TYPES).optional(),
  isActive: z.boolean().optional(),
  showInAllLeads: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  sourceStatus: z.enum(['core', 'manual', 'detected_approved']).optional(),
  options: z.array(z.string().trim().max(100)).optional(),
});

const preferencesSchema = z.object({
  order: z.array(z.string().trim().min(1).max(120)).max(200),
});

columnsRouter.get('/preferences', async (req: AuthenticatedRequest, res) => {
  try {
    const order = await columnConfigService.getUserColumnOrder(req.authUser!.id);
    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

columnsRouter.put('/preferences', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid column order payload.' });
    }
    const order = await columnConfigService.saveUserColumnOrder(req.authUser!.id, parsed.data.order);
    res.json({ order });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

columnsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const isAdmin = req.authUser!.role === 'super_admin';
    const includeArchived = isAdmin && req.query.includeArchived === 'true';
    const includePendingDetected = isAdmin && req.query.includePendingDetected === 'true';
    const columns = await columnConfigService.listColumns({
      includeArchived,
      includePendingDetected,
    });
    res.json({ columns });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

columnsRouter.post('/', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = createColumnSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid column payload.' });
    }
    const column = await columnConfigService.createColumn(
      parsed.data,
      req.authUser!,
      getClientIp(req),
    );
    res.status(201).json({ column });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

columnsRouter.patch('/:id', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = updateColumnSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid column update payload.' });
    }
    const column = await columnConfigService.updateColumn(
      req.params.id,
      parsed.data,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ column });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

columnsRouter.post(
  '/:id/archive',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const column = await columnConfigService.archiveColumn(
        req.params.id,
        req.authUser!,
        getClientIp(req),
      );
      res.json({ column });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);
