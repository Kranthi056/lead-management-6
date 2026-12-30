import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { auditService } from '../services/auditService.ts';
import { manualSheetService } from '../services/manualSheetService.ts';

export const manualSheetsRouter = Router();

manualSheetsRouter.use(requireAuth, requireRole('executive', 'super_admin', 'marketing_manager', 'director', 'seo_manager'));

const createSheetSchema = z.object({
  name: z.string().trim().min(2, 'Sheet Name must be at least 2 characters.').max(140),
  productId: z.string().trim().min(1, 'Product is required.'),
  templateId: z.string().trim().nullable().optional(),
  description: z.string().trim().max(400).optional().default(''),
});

const adminCreateSheetSchema = z.object({
  name: z.string().trim().min(2, 'Sheet Name must be at least 2 characters.').max(140),
  productId: z.string().trim().min(1, 'Product is required.'),
  templateId: z.string().trim().nullable().optional(),
  description: z.string().trim().max(400).optional().default(''),
  assignmentRole: z.enum(['executive', 'marketing_manager', 'seo_manager', '']).optional().default(''),
  assignedToId: z.string().trim().nullable().optional(),
  assignmentDate: z.string().trim().max(32).optional(),
  status: z.enum(['draft', 'submitted', 'awaiting_review', 'approved']).optional().default('draft'),
  note: z.string().trim().max(400).optional().default(''),
});

const assignSheetSchema = z.object({
  assignedToId: z.string().trim().min(1, 'Please select an active employee.'),
  assignmentDate: z.string().trim().max(32).optional(),
  note: z.string().trim().max(400).optional().default(''),
});

const renameSchema = z.object({
  name: z.string().trim().min(2, 'Sheet Name must be at least 2 characters.').max(140),
});

const autosaveSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  rows: z
    .array(
      z.object({
        id: z.string().optional(),
        rowIndex: z.number().int().min(0),
        values: z.record(z.string(), z.string()),
      }),
    )
    .max(2000)
    .optional(),
  lastActiveRow: z.number().int().min(0).optional(),
  columnOrder: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
  hiddenColumns: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
  savedFilters: z.record(z.string(), z.string()).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

const workspaceStateSchema = z.object({
  lastManualSheetId: z.string().nullable().optional(),
  lastManualRowIndex: z.number().int().min(0).optional(),
  lastManualFilters: z.record(z.string(), z.string()).optional(),
  lastManualColumnOrder: z.array(z.string()).max(200).optional(),
});

const syncLeadsSchema = z.object({
  rowIds: z.array(z.string()).optional(),
});

const fieldRequestSchema = z.object({
  sheetId: z.string().nullable().optional(),
  templateId: z.string().nullable().optional(),
  fieldLabel: z.string().trim().min(2, 'Field name is required.').max(100),
  suggestedType: z.enum(['text', 'tel', 'email', 'number', 'date', 'select', 'textarea']).optional().default('text'),
  reason: z.string().trim().max(400).optional().default(''),
});

async function logForbiddenManualSheet(req: AuthenticatedRequest, reason: string, recordId = '') {
  if (!req.authUser) return;
  await auditService.log({
    event: 'unauthorized_access_attempt',
    module: 'sheets',
    recordId,
    actorUserId: req.authUser.id,
    actorEmail: req.authUser.email,
    reason,
    details: { role: req.authUser.role, path: req.originalUrl, method: req.method },
    ipAddress: getClientIp(req),
  });
}

manualSheetsRouter.get('/field-requests', async (req: AuthenticatedRequest, res) => {
  try {
    const requests = await manualSheetService.listFieldRequests(req.authUser!);
    res.json({ requests });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

manualSheetsRouter.post('/field-requests', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = fieldRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid field request.' });
    }
    const request = await manualSheetService.createFieldRequest(
      parsed.data,
      req.authUser!,
      getClientIp(req),
    );
    res.status(201).json({ request });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.get('/workspace/state', async (req: AuthenticatedRequest, res) => {
  try {
    const workspaceState = await manualSheetService.getWorkspaceState(req.authUser!.id);
    res.json({ workspaceState });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

manualSheetsRouter.put('/workspace/state', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = workspaceStateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid workspace state payload.' });
    }
    const workspaceState = await manualSheetService.updateWorkspaceState(req.authUser!, parsed.data);
    res.json({ workspaceState });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const data = await manualSheetService.listMySheets(req.authUser!);
    res.json(data);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.post('/', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = createSheetSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sheet details.' });
    }
    const sheet = await manualSheetService.createSheet(parsed.data, req.authUser!, getClientIp(req));
    res.status(201).json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message);
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.post(
  '/admin-create',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = adminCreateSheetSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid manual sheet details.' });
      }
      const sheet = await manualSheetService.createAdminManualSheet(
        parsed.data,
        req.authUser!,
        getClientIp(req),
      );
      res.status(201).json({ sheet });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

manualSheetsRouter.get('/:id/assignments', async (req: AuthenticatedRequest, res) => {
  try {
    const assignments = await manualSheetService.getSheetAssignments(req.params.id, req.authUser!);
    res.json({ assignments });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.post(
  '/:id/assign',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = assignSheetSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assignment details.' });
      }
      const sheet = await manualSheetService.assignManualSheet(
        req.params.id,
        parsed.data,
        req.authUser!,
        getClientIp(req),
      );
      res.json({ sheet });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

manualSheetsRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const sheet = await manualSheetService.getSheetDetail(req.params.id, req.authUser!);
    if (!sheet) return res.status(404).json({ error: 'Manual sheet not found.' });
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.patch('/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = renameSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sheet name.' });
    }
    const sheet = await manualSheetService.renameSheet(
      req.params.id,
      parsed.data.name,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.put('/:id/autosave', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = autosaveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid autosave payload.' });
    }
    const sheet = await manualSheetService.autosaveSheet(
      req.params.id,
      parsed.data,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet, savedAt: new Date().toISOString() });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string; currentVersion?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({
      error: e.message,
      ...(e.code ? { code: e.code } : {}),
      ...(e.currentVersion !== undefined ? { currentVersion: e.currentVersion } : {}),
    });
  }
});

manualSheetsRouter.post('/:id/sync-leads', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = syncLeadsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid sync request.' });
    }
    const result = await manualSheetService.syncRowsToCentralLeads(
      req.params.id,
      parsed.data.rowIds,
      req.authUser!,
      getClientIp(req),
    );
    res.json(result);
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.post('/:id/archive', async (req: AuthenticatedRequest, res) => {
  try {
    const sheet = await manualSheetService.archiveSheet(
      req.params.id,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ sheet });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({ error: e.message });
  }
});

manualSheetsRouter.get('/:id/export', async (req: AuthenticatedRequest, res) => {
  try {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    const { filename, contentType, data } = await manualSheetService.exportSheet(
      req.params.id,
      format,
      req.authUser!,
      getClientIp(req),
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(data);
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 403) await logForbiddenManualSheet(req, e.message, req.params.id);
    res.status(e.status || 500).json({ error: e.message });
  }
});
