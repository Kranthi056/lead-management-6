import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { SHEET_STATUSES } from '../lib/sheetRules.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { sheetService } from '../services/sheetService.ts';

export const sheetsRouter = Router();

// Super Admin has full access; Marketing Manager & Director get scoped read access.
// SEO Manager & Executive are intentionally excluded.
sheetsRouter.use(requireAuth, requireRole('super_admin', 'marketing_manager', 'director'));

const transitionSchema = z.object({
  status: z.enum(SHEET_STATUSES),
  note: z.string().trim().max(500).optional().default(''),
});

const archiveSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
});

sheetsRouter.get('/overview', async (req: AuthenticatedRequest, res) => {
  try {
    const overview = await sheetService.getOverview(
      {
        productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
        sheetId: typeof req.query.sheetId === 'string' ? req.query.sheetId : undefined,
        campaign: typeof req.query.campaign === 'string' ? req.query.campaign : undefined,
        source: typeof req.query.source === 'string' ? req.query.source : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        enquiry: typeof req.query.enquiry === 'string' ? req.query.enquiry : undefined,
      },
      req.authUser!,
    );
    res.json(overview);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

sheetsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const result = await sheetService.listSheets(
      {
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        createdBy: typeof req.query.createdBy === 'string' ? req.query.createdBy : undefined,
        role: typeof req.query.role === 'string' ? req.query.role : undefined,
        template: typeof req.query.template === 'string' ? req.query.template : undefined,
        productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
        sheetId: typeof req.query.sheetId === 'string' ? req.query.sheetId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        lifecycleStatus: typeof req.query.lifecycleStatus === 'string' ? req.query.lifecycleStatus : undefined,
        createdFrom: typeof req.query.createdFrom === 'string' ? req.query.createdFrom : undefined,
        createdTo: typeof req.query.createdTo === 'string' ? req.query.createdTo : undefined,
        updatedFrom: typeof req.query.updatedFrom === 'string' ? req.query.updatedFrom : undefined,
        updatedTo: typeof req.query.updatedTo === 'string' ? req.query.updatedTo : undefined,
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
        sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
        sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
      },
      req.authUser!,
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

sheetsRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const sheet = await sheetService.getSheetDetail(req.params.id, req.authUser!);
    if (!sheet) return res.status(404).json({ error: 'Sheet not found.' });
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

sheetsRouter.get('/:id/download', async (req: AuthenticatedRequest, res) => {
  try {
    const { filename, csv } = await sheetService.buildDownloadCsv(
      req.params.id,
      req.authUser!,
      getClientIp(req),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

sheetsRouter.post('/:id/status', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = transitionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status payload.' });
    }
    const sheet = await sheetService.transitionStatus(
      req.params.id,
      parsed.data.status,
      parsed.data.note,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

sheetsRouter.post('/:id/archive', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = archiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid archive payload.' });
    }
    const sheet = await sheetService.archiveSheet(
      req.params.id,
      parsed.data.reason,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});
