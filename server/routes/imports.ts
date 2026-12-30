import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { importBatchService } from '../services/importBatchService.ts';
import { allocationService } from '../services/allocationService.ts';

export const importsRouter = Router();

// Strictly Super Admin & Marketing Manager ONLY.
// SEO Manager is intentionally excluded from the Phase 2B/2C/2D upload-processing & allocation workflow.
importsRouter.use(requireAuth, requireRole('super_admin', 'marketing_manager'));

const uploadSchema = z.object({
  productId: z.string().min(1, 'Product selection is required.'),
  sheetName: z.string().trim().min(2, 'Sheet Name is required.').max(160),
  description: z.string().trim().max(500).optional(),
  templateId: z.string().trim().optional(),
  templateVersionId: z.string().trim().optional(),
  filename: z.string().trim().min(1, 'Original filename is required.').max(240),
  mimeType: z.string().trim().max(120).optional(),
  base64Content: z.string().min(1, 'File content is required.'),
});

const mappingSchema = z.object({
  headerRowIndex: z.number().int().min(0).max(50).optional(),
  mapping: z.record(z.string(), z.number().int().min(0).max(200).nullable().optional()),
});

const confirmSchema = z.object({
  existingAction: z.enum(['merge_empty', 'skip_existing']).default('merge_empty'),
  includePossibleDuplicates: z.boolean().default(false),
  idempotencyKey: z.string().trim().max(160).optional(),
});

const allocateSchema = z.object({
  mode: z.enum(['single', 'round_robin', 'custom_counts', 'manual']),
  leadIds: z.array(z.string().min(1)).default([]),
  employeeIds: z.array(z.string().min(1)).optional(),
  customCounts: z
    .array(
      z.object({
        employeeId: z.string().min(1),
        count: z.number().int().min(0).max(10000),
      }),
    )
    .optional(),
  manualAssignments: z
    .array(
      z.object({
        leadId: z.string().min(1),
        employeeId: z.string().min(1),
      }),
    )
    .optional(),
  allowReassign: z.boolean().optional().default(false),
  note: z.string().trim().max(400).optional(),
});

importsRouter.get('/employees', async (_req, res) => {
  try {
    const employees = await allocationService.getEligibleEmployees();
    res.json({ employees });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

importsRouter.get('/batches', async (req: AuthenticatedRequest, res) => {
  try {
    const batches = await importBatchService.listBatches(req.authUser!);
    res.json({ batches });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

importsRouter.post('/batches/upload', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid upload payload.' });
    }
    const batch = await importBatchService.uploadAndProcess({
      ...parsed.data,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ batch });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

importsRouter.get('/batches/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const batch = await importBatchService.getBatchDetail(req.params.id, req.authUser!);
    res.json({ batch });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

importsRouter.patch('/batches/:id/mapping', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = mappingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mapping update.' });
    }
    const batch = await importBatchService.updateMappingAndReprocess({
      batchId: req.params.id,
      headerRowIndex: parsed.data.headerRowIndex,
      mapping: parsed.data.mapping,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ batch });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

importsRouter.post('/batches/:id/confirm', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = confirmSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid confirmation request.' });
    }
    const batch = await importBatchService.confirmImport({
      batchId: req.params.id,
      existingAction: parsed.data.existingAction,
      includePossibleDuplicates: parsed.data.includePossibleDuplicates,
      idempotencyKey: parsed.data.idempotencyKey,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ batch });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

importsRouter.post('/batches/:id/allocate', async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = allocateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid allocation request.' });
    }
    const batch = await importBatchService.allocateLeads({
      batchId: req.params.id,
      ...parsed.data,
      actor: req.authUser!,
      ipAddress: getClientIp(req),
    });
    res.json({ batch });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string; alreadyAssignedLeads?: unknown };
    res.status(e.status || 500).json({
      error: e.message,
      ...(e.code ? { code: e.code } : {}),
      ...(e.alreadyAssignedLeads ? { alreadyAssignedLeads: e.alreadyAssignedLeads } : {}),
    });
  }
});

importsRouter.get('/batches/:id/file', async (req: AuthenticatedRequest, res) => {
  try {
    const file = await importBatchService.getOriginalFileForDownload(req.params.id, req.authUser!);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file.path);
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});
