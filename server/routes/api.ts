import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.ts';
import { getClientIp } from '../lib/security.ts';
import { leadService } from '../services/leadService.ts';
import { teamService } from '../services/teamService.ts';
import { settingsService } from '../services/settingsService.ts';
import { institutionService } from '../services/institutionService.ts';
import { campaignService } from '../services/campaignService.ts';
import { productService } from '../services/productService.ts';
import { auditService } from '../services/auditService.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { canExecutiveAccessLead, executiveLeadWhere } from '../lib/leadScope.ts';

export const apiRouter = Router();

const leadCreateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  phone: z.string().optional(),
  email: z.string().optional(),
  workEmail: z.string().optional(),
  institute: z.string().optional(),
  designation: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  source: z.string().optional(),
  campaign: z.string().optional(),
  product: z.string().optional(),
  owner: z.string().optional(),
  status: z.string().optional(),
  enquiryDate: z.string().optional(),
  enquiry: z.string().optional(),
  customFields: z.record(z.string(), z.string()).optional(),
  nextFollowUp: z.string().optional(),
  value: z.string().optional(),
  note: z.string().optional(),
  actor: z.string().optional(),
  sheetName: z.string().optional(),
  sheetRefId: z.string().optional(),
});

const activitySchema = z.object({
  channel: z.string().default('Call'),
  status: z.string().default(''),
  nextFollowUp: z.string().default(''),
  outcome: z.string().optional().default(''),
  nextActionDate: z.string().optional().default(''),
  sourceEventKey: z.string().optional(),
  text: z.string().default(''),
  by: z.string().default(''),
});

const bulkSchema = z.object({
  ids: z.array(z.string()).min(1),
  field: z.enum(['owner', 'status']),
  value: z.string().min(1),
  actor: z.string().default(''),
});

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(500).optional().default(''),
});

const archiveSchema = z.object({
  reason: z.string().max(500).optional().default(''),
});

const resolveDuplicateSchema = z.object({
  duplicateId: z.string().min(1, 'Duplicate Lead ID is required'),
  reason: z.string().max(500).optional().default(''),
});

const sheetLinkSchema = z.object({
  sheetName: z.string().trim().min(1, 'Sheet name is required').max(120),
  sheetRefId: z.string().trim().max(120).optional().default(''),
  source: z.string().trim().max(120).optional().default(''),
});

const institutionSchema = z.object({
  name: z.string().trim().min(2, 'Institution name is required').max(200),
  type: z.string().trim().max(100).optional(),
  contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')).optional(),
  address: z.string().trim().max(300).optional(),
  state: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

const campaignSchema = z.object({
  name: z.string().trim().min(2, 'Campaign name is required').max(200),
  type: z.string().trim().max(100).optional(),
  source: z.string().trim().max(100).optional(),
  description: z.string().trim().max(500).optional(),
  startDate: z.string().trim().max(20).optional(),
  endDate: z.string().trim().max(20).optional(),
  status: z.enum(['draft', 'active', 'paused', 'completed', 'archived']).optional(),
});

const teamSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  role: z.string().optional(),
  products: z.string().optional(),
  active: z.boolean().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  joined: z.string().optional(),
});

async function logForbidden(req: AuthenticatedRequest, reason: string, recordId = '') {
  if (!req.authUser) return;
  await auditService.log({
    event: 'unauthorized_access_attempt',
    module: 'leads',
    recordId,
    actorUserId: req.authUser.id,
    actorEmail: req.authUser.email,
    reason,
    details: { role: req.authUser.role, path: req.originalUrl, method: req.method },
    ipAddress: getClientIp(req),
  });
}

apiRouter.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// Require an active authenticated session for all CRM endpoints below
apiRouter.use(requireAuth);

// ============================================================
// Leads (Strict 5-Role Server-Side RBAC)
// - super_admin: full administrative access
// - director: strictly READ-ONLY reporting access
// - seo_manager: read + upload/create to review queue only
// - marketing_manager: read, review/approve, import, institutions, campaigns, owner allocation
// - executive: strictly personal/assigned leads only
// ============================================================

apiRouter.get('/leads', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const includeArchived =
      req.query.includeArchived === 'true' && (user.role === 'super_admin' || user.role === 'director');
    const approvalStatus =
      typeof req.query.approvalStatus === 'string' && req.query.approvalStatus
        ? req.query.approvalStatus
        : undefined;

    // Executives can ONLY view leads allocated to their User ID or owned by their name
    const leads = await leadService.listLeads({
      includeArchived,
      executiveUser: user.role === 'executive' ? { id: user.id, name: user.name } : undefined,
      approvalStatus,
    });
    res.json({ leads });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get(
  '/leads/duplicates',
  requireRole('super_admin', 'marketing_manager', 'director'),
  async (_req, res) => {
    try {
      const duplicates = await leadService.findDuplicates();
      res.json({ duplicates });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

apiRouter.get('/leads/sheet-options', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const leadWhere = user.role === 'executive'
      ? { AND: [{ isArchived: false }, executiveLeadWhere(user)] }
      : { isArchived: false };

    const refs = await prisma.leadSheetReference.findMany({
      where: { lead: leadWhere },
      select: {
        sheetId: true,
        sheetName: true,
        leadId: true,
        sheetRef: {
          select: {
            id: true,
            sheetCode: true,
            name: true,
            productId: true,
            status: true,
            productRef: { select: { id: true, name: true } },
          },
        },
      },
    });

    const map = new Map<string, {
      id: string;
      sheetCode: string;
      name: string;
      productId: string | null;
      productName: string;
      status: string;
      leadIds: Set<string>;
    }>();

    for (const r of refs) {
      const key = r.sheetId || `name:${r.sheetName}`;
      const existing = map.get(key) || {
        id: r.sheetId || r.sheetName,
        sheetCode: r.sheetRef?.sheetCode || '',
        name: r.sheetRef?.name || r.sheetName,
        productId: r.sheetRef?.productId ?? null,
        productName: r.sheetRef?.productRef?.name || '',
        status: r.sheetRef?.status || 'approved',
        leadIds: new Set<string>(),
      };
      existing.leadIds.add(r.leadId);
      map.set(key, existing);
    }

    const sheets = Array.from(map.values())
      .map((s) => ({
        id: s.id,
        sheetCode: s.sheetCode,
        name: s.name,
        productId: s.productId,
        productName: s.productName,
        status: s.status,
        linkedLeadsCount: s.leadIds.size,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    res.json({ sheets });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/leads/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const lead = await leadService.getLead(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (user.role === 'executive' && !canExecutiveAccessLead(user, lead)) {
      await logForbidden(req, 'Executive attempted to access another owner lead', lead.id);
      return res.status(403).json({ error: 'You can only view leads assigned to you.' });
    }
    res.json({ lead });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.get('/leads/:id/audit', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const lead = await leadService.getLead(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (user.role === 'executive' && !canExecutiveAccessLead(user, lead)) {
      await logForbidden(req, 'Executive attempted to view audit history of another owner lead', lead.id);
      return res.status(403).json({ error: 'You can only view audit history for leads assigned to you.' });
    }
    const history = await leadService.getLeadAuditHistory(lead.id);
    res.json({ history });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post(
  '/leads',
  requireRole('super_admin', 'marketing_manager', 'seo_manager', 'executive'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = leadCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lead data' });
      }
      const lead = await leadService.createLead(parsed.data, req.authUser!, getClientIp(req));
      res.status(201).json({ lead });
    } catch (err) {
      const e = err as Error & { status?: number; existingLeadId?: string; existingLeadToken?: string; matchReason?: string };
      res.status(e.status || 500).json({
        error: e.message,
        ...(e.existingLeadId
          ? {
              existingLeadId: e.existingLeadId,
              existingLeadToken: e.existingLeadToken,
              matchReason: e.matchReason,
            }
          : {}),
      });
    }
  },
);

apiRouter.post(
  '/leads/bulk',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = bulkSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid bulk update request' });
      }
      // Marketing Manager uses bulk update specifically for approved-lead allocation
      if (req.authUser!.role === 'marketing_manager' && parsed.data.field !== 'owner') {
        await logForbidden(req, 'Marketing Manager attempted bulk status change');
        return res.status(403).json({ error: 'Marketing Manager can only bulk-assign lead owners.' });
      }
      const result = await leadService.bulkUpdate(
        parsed.data.ids,
        parsed.data.field,
        parsed.data.value,
        parsed.data.actor,
        req.authUser!,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

apiRouter.post(
  '/leads/import',
  requireRole('super_admin', 'marketing_manager', 'seo_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { records, mode, sheetName } = req.body ?? {};
      if (!Array.isArray(records)) {
        return res.status(400).json({ error: 'Records array required' });
      }
      const result = await leadService.importLeads(
        records,
        mode === 'skip' ? 'skip' : 'merge',
        req.authUser!,
        typeof sheetName === 'string' ? sheetName : '',
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

apiRouter.post('/leads/assign-tokens', requireRole('super_admin'), async (_req, res) => {
  try {
    const numbered = await leadService.assignMissingTokens();
    res.json({ numbered });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.patch(
  '/leads/:id',
  requireRole('super_admin', 'marketing_manager', 'executive'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.role === 'executive') {
        const existing = await leadService.getLead(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Lead not found' });
        if (!canExecutiveAccessLead(user, existing)) {
          await logForbidden(req, 'Executive attempted to modify another owner lead', existing.id);
          return res.status(403).json({ error: 'You can only update leads assigned to you.' });
        }
      }

      const { actor, noteText, expectedVersion, ...fields } = req.body ?? {};
      const parsedVersion =
        expectedVersion !== undefined && Number.isFinite(Number(expectedVersion))
          ? Number(expectedVersion)
          : undefined;
      const lead = await leadService.updateLead(req.params.id, fields, String(actor || ''), {
        noteText: typeof noteText === 'string' ? noteText : undefined,
        actorUser: user,
        ipAddress: getClientIp(req),
        expectedVersion: parsedVersion,
      });
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string; currentLead?: unknown };
      res.status(e.status || 500).json({
        error: e.message,
        ...(e.code ? { code: e.code } : {}),
        ...(e.currentLead ? { currentLead: e.currentLead } : {}),
      });
    }
  },
);

apiRouter.post(
  '/leads/:id/review',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = reviewSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid review payload' });
      }
      const lead = await leadService.reviewLead(
        req.params.id,
        parsed.data.decision,
        parsed.data.note,
        req.authUser!,
        getClientIp(req),
      );
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

apiRouter.post(
  '/leads/:id/archive',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = archiveSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid archive payload' });
      const lead = await leadService.archiveLead(
        req.params.id,
        parsed.data.reason,
        req.authUser!,
        getClientIp(req),
      );
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

apiRouter.post(
  '/leads/:id/restore',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const lead = await leadService.restoreLead(req.params.id, req.authUser!, getClientIp(req));
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

apiRouter.post(
  '/leads/:id/resolve-duplicate',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = resolveDuplicateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid duplicate merge request' });
      }
      const result = await leadService.resolveDuplicate(
        req.params.id,
        parsed.data.duplicateId,
        parsed.data.reason,
        req.authUser!,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

apiRouter.post(
  '/leads/:id/sheets',
  requireRole('super_admin', 'marketing_manager', 'seo_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = sheetLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sheet reference' });
      }
      const lead = await leadService.linkSheetReference(
        req.params.id,
        parsed.data,
        req.authUser!,
        getClientIp(req),
      );
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

apiRouter.delete('/leads/:id', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const ok = await leadService.deleteLead(req.params.id, req.authUser!, getClientIp(req));
    if (!ok) return res.status(404).json({ error: 'Lead not found' });
    res.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

apiRouter.post(
  '/leads/:id/activities',
  requireRole('super_admin', 'marketing_manager', 'executive'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.role === 'executive') {
        const existing = await leadService.getLead(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Lead not found' });
        if (!canExecutiveAccessLead(user, existing)) {
          await logForbidden(req, 'Executive attempted to log activity on another owner lead', existing.id);
          return res.status(403).json({ error: 'You can only log activities on leads assigned to you.' });
        }
      }

      const parsed = activitySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid activity payload' });
      }
      const lead = await leadService.logActivity(req.params.id, parsed.data, user, getClientIp(req));
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      res.status(e.status || 500).json({ error: e.message, ...(e.code ? { code: e.code } : {}) });
    }
  },
);

apiRouter.post(
  '/leads/:id/merge',
  requireRole('super_admin', 'marketing_manager', 'executive'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.role === 'executive') {
        const existing = await leadService.getLead(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Lead not found' });
        if (!canExecutiveAccessLead(user, existing)) {
          await logForbidden(req, 'Executive attempted to merge into another owner lead', existing.id);
          return res.status(403).json({ error: 'You can only merge enquiries into leads assigned to you.' });
        }
      }
      const lead = await leadService.mergeRepeatEnquiry(req.params.id, req.body ?? {}, user, getClientIp(req));
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      res.json({ lead });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

// ============================================================
// Centralized Institutions (Phase 1D Foundation)
// ============================================================

apiRouter.get('/institutions', async (req, res) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const institutions = await institutionService.list(search);
    res.json({ institutions });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post(
  '/institutions',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = institutionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid institution details.' });
      }
      const institution = await institutionService.create(parsed.data, req.authUser!, getClientIp(req));
      res.status(201).json({ institution });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  },
);

apiRouter.patch(
  '/institutions/:id',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = institutionSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid institution details.' });
      }
      const institution = await institutionService.update(
        req.params.id,
        parsed.data,
        req.authUser!,
        getClientIp(req),
      );
      res.json({ institution });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  },
);

// ============================================================
// Centralized Campaigns (Phase 1D Foundation)
// ============================================================

apiRouter.get('/campaigns', async (_req, res) => {
  try {
    const campaigns = await campaignService.list();
    res.json({ campaigns });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post(
  '/campaigns',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = campaignSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign details.' });
      }
      const campaign = await campaignService.create(parsed.data, req.authUser!, getClientIp(req));
      res.status(201).json({ campaign });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  },
);

apiRouter.patch(
  '/campaigns/:id',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = campaignSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign details.' });
      }
      const campaign = await campaignService.update(
        req.params.id,
        parsed.data,
        req.authUser!,
        getClientIp(req),
      );
      res.json({ campaign });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 400).json({ error: e.message });
    }
  },
);

// ============================================================
// Phase 2B: Products & Role-Scoped Sheet Selector Options
// ============================================================

const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  description: z.string().trim().max(400).optional(),
  active: z.boolean().optional(),
});

apiRouter.get('/products', async (req: AuthenticatedRequest, res) => {
  try {
    const includeInactive = req.query.includeInactive === 'true' && req.authUser?.role === 'super_admin';
    const products = await productService.listProducts({ includeInactive });
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/products', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details.' });
    }
    const product = await productService.create(parsed.data, req.authUser!, getClientIp(req));
    res.status(201).json({ product });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

apiRouter.patch('/products/:id', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details.' });
    }
    const product = await productService.update(req.params.id, parsed.data, req.authUser!, getClientIp(req));
    res.json({ product });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

apiRouter.get(
  '/upload-sheets',
  requireRole('super_admin', 'marketing_manager', 'director'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const productId = typeof req.query.productId === 'string' && req.query.productId.trim()
        ? req.query.productId.trim()
        : undefined;

      const where: Record<string, unknown> = {
        NOT: { status: 'archived' },
      };
      if (productId) {
        where.productId = productId;
      }
      // Role-based visibility: Marketing Manager sees own sheets, sheets assigned to them, and super_admin/marketing_manager/executive sheets
      if (user.role === 'marketing_manager') {
        where.OR = [
          { createdById: user.id },
          { assignedToId: user.id },
          { creatorRole: { in: ['marketing_manager', 'super_admin', 'executive'] } },
        ];
      }

      const rows = await prisma.sheet.findMany({
        where,
        orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          productRef: { select: { id: true, name: true } },
          _count: { select: { sheetReferences: true } },
        },
      });

      const sheets = rows.map((r) => ({
        id: r.id,
        sheetCode: r.sheetCode,
        name: r.name,
        productId: r.productId ?? null,
        productName: r.productRef?.name || '',
        originalFilename: r.originalFilename || '',
        createdByName: r.createdByName,
        creatorRole: r.creatorRole,
        status: r.status,
        importStatus: r.importStatus || '',
        totalRows: r.totalRows,
        validRows: r.validRows,
        invalidRows: r.invalidRows,
        linkedLeadsCount: r._count?.sheetReferences ?? 0,
        uploadedAt: r.uploadedAt ? r.uploadedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }));

      // Latest uploaded sheet determined strictly from server upload/created timestamp (independent of browser state)
      const latestSheet =
        sheets.find((s) => s.linkedLeadsCount > 0 && s.uploadedAt) ||
        sheets.find((s) => s.uploadedAt) ||
        sheets[0] ||
        null;

      res.json({ sheets, latestSheet });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

// ============================================================
// Export Audit Event Hook
// ============================================================

apiRouter.post('/audit/export', async (req: AuthenticatedRequest, res) => {
  try {
    const { exportType, format, recordCount } = req.body ?? {};
    await auditService.log({
      event: 'export_generated',
      module: 'exports',
      recordId: String(exportType || 'leads'),
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      newValue: {
        exportType: String(exportType || 'leads'),
        format: String(format || 'csv'),
        recordCount: Number(recordCount || 0),
      },
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ============================================================
// Team & Settings
// ============================================================

apiRouter.get('/team', async (_req, res) => {
  try {
    const team = await teamService.listMembers();
    res.json({ team });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.post('/team', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = teamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid member data' });
    }
    const result = await teamService.saveMember(parsed.data, req.authUser!, getClientIp(req));
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.patch('/team/:id', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = teamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid member data' });
    }
    const result = await teamService.saveMember(
      { ...parsed.data, id: req.params.id },
      req.authUser!,
      getClientIp(req),
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.post('/team/:id/handover', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const { to, actor } = req.body ?? {};
    const moved = await teamService.handoverOpenLeads(
      req.params.id,
      String(to || ''),
      String(actor || ''),
      req.authUser!,
      getClientIp(req),
    );
    res.json({ moved });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

apiRouter.get('/settings', async (_req, res) => {
  try {
    const settings = await settingsService.getSettings();
    res.json({ settings });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

apiRouter.put('/settings', requireRole('super_admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const settings = await settingsService.updateSettings(req.body ?? {}, req.authUser!, getClientIp(req));
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});
