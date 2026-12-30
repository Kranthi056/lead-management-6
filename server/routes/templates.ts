import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { auditService } from '../services/auditService.ts';
import {
  TEMPLATE_DATA_TYPES,
  templateService,
  type TemplateFieldConfig,
} from '../services/templateService.ts';

export const templatesRouter = Router();

templatesRouter.use(requireAuth);

const fieldSchema = z.object({
  fieldName: z.string().trim().min(1, 'Field name is required').max(120),
  fieldKey: z.string().trim().max(120).optional().default(''),
  displayName: z.string().trim().max(120).optional().default(''),
  dataType: z.enum(TEMPLATE_DATA_TYPES).optional().default('text'),
  required: z.boolean().optional().default(false),
  validationRule: z.string().trim().max(60).optional().default('none'),
  columnOrder: z.number().int().min(0).max(500).optional().default(0),
  active: z.boolean().optional().default(true),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(2, 'Template name must be at least 2 characters.').max(140),
  description: z.string().trim().max(500).optional().default(''),
  productId: z.string().trim().nullable().optional(),
  changeSummary: z.string().trim().max(300).optional().default(''),
  fields: z.array(fieldSchema).min(1, 'Add at least one template field.'),
});

const updateTemplateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(500).optional(),
  productId: z.string().trim().nullable().optional(),
  changeSummary: z.string().trim().max(300).optional(),
  fields: z.array(fieldSchema).min(1).optional(),
});

const submitSchema = z.object({
  note: z.string().trim().max(400).optional().default(''),
});

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(500).optional().default(''),
});

const toggleActiveSchema = z.object({
  active: z.boolean(),
});

async function logForbiddenTemplateAction(req: AuthenticatedRequest, reason: string, recordId = '') {
  if (!req.authUser) return;
  await auditService.log({
    event: 'unauthorized_access_attempt',
    module: 'templates',
    recordId,
    actorUserId: req.authUser.id,
    actorEmail: req.authUser.email,
    reason,
    details: { role: req.authUser.role, path: req.originalUrl, method: req.method },
    ipAddress: getClientIp(req),
  });
}

// Approved active templates are readable by Super Admin and Marketing Manager for upload integration.
// SEO Manager is intentionally excluded from upload template workflows.
templatesRouter.get(
  '/approved',
  requireRole('super_admin', 'marketing_manager', 'executive'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const productId =
        typeof req.query.productId === 'string' && req.query.productId.trim()
          ? req.query.productId.trim()
          : undefined;
      const templates = await templateService.listTemplates({
        onlyApprovedActive: true,
        productId,
      });
      res.json({ templates });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

// Full template catalog & governance list — Super Admin only
templatesRouter.get('/', requireRole('super_admin'), async (req, res) => {
  try {
    const productId =
      typeof req.query.productId === 'string' && req.query.productId.trim()
        ? req.query.productId.trim()
        : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status.trim()
        ? req.query.status.trim()
        : undefined;
    const templates = await templateService.listTemplates({ productId, status });
    res.json({ templates });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Download CSV header template — approved templates downloadable by Marketing Manager too
templatesRouter.get(
  '/:id/download',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const existing = await templateService.getTemplate(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Template not found.' });
      if (user.role !== 'super_admin' && existing.status !== 'approved') {
        await logForbiddenTemplateAction(
          req,
          'Non-admin attempted to download unapproved template',
          req.params.id,
        );
        return res.status(403).json({ error: 'Only approved templates are available for download.' });
      }
      const versionId =
        typeof req.query.versionId === 'string' && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : undefined;
      const { filename, csv } = await templateService.buildDownloadCsv(req.params.id, versionId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(csv);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

templatesRouter.get('/:id', requireRole('super_admin'), async (req, res) => {
  try {
    const template = await templateService.getTemplate(req.params.id);
    if (!template) return res.status(404).json({ error: 'Template not found.' });
    res.json({ template });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

templatesRouter.post('/', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = createTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid template data.' });
    }
    const template = await templateService.createTemplate(
      {
        ...parsed.data,
        fields: parsed.data.fields as TemplateFieldConfig[],
      },
      req.authUser!,
      getClientIp(req),
    );
    res.status(201).json({ template });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

templatesRouter.patch('/:id', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = updateTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid template update payload.' });
    }
    const template = await templateService.updateTemplate(
      req.params.id,
      {
        ...parsed.data,
        fields: parsed.data.fields as TemplateFieldConfig[] | undefined,
      },
      req.authUser!,
      getClientIp(req),
    );
    res.json({ template });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

templatesRouter.post(
  '/:id/submit',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = submitSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid submit payload.' });
      }
      const template = await templateService.submitForApproval(
        req.params.id,
        req.authUser!,
        parsed.data.note,
        getClientIp(req),
      );
      res.json({ template });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

// Strictly Super Admin ONLY for template approval/rejection
templatesRouter.post('/:id/review', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.authUser!.role !== 'super_admin') {
      await logForbiddenTemplateAction(
        req,
        `Role ${req.authUser!.role} attempted template approval/rejection`,
        req.params.id,
      );
      return res.status(403).json({ error: 'Only Super Admin can approve or reject templates.' });
    }
    const parsed = reviewSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Invalid review payload.' });
    }
    const template = await templateService.reviewTemplate(
      req.params.id,
      parsed.data.decision,
      parsed.data.note,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ template });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

templatesRouter.post('/:id/toggle-active', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.authUser!.role !== 'super_admin') {
      await logForbiddenTemplateAction(
        req,
        `Role ${req.authUser!.role} attempted template activation toggle`,
        req.params.id,
      );
      return res
        .status(403)
        .json({ error: 'Only Super Admin can activate or deactivate templates.' });
    }
    const parsed = toggleActiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid active state payload.' });
    }
    const template = await templateService.setActiveState(
      req.params.id,
      parsed.data.active,
      req.authUser!,
      getClientIp(req),
    );
    res.json({ template });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});
