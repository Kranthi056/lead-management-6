import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { allocationService } from '../services/allocationService.ts';

export const allocationsRouter = Router();

allocationsRouter.use(requireAuth);

const allocateSheetSchema = z.object({
  batchId: z.string().trim().optional().nullable(),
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

const reassignSchema = z.object({
  leadId: z.string().min(1),
  sheetId: z.string().trim().optional().nullable(),
  targetUserId: z.string().min(1),
  note: z.string().trim().max(400).optional(),
});

// Active employees from User Management (Executive, Marketing Manager, SEO Manager ONLY)
allocationsRouter.get(
  '/employees',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : undefined;
      const employees = await allocationService.getEligibleEmployees(roleFilter);
      res.json({ employees });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);

// Super Admin & Marketing Manager Allocation Overview
allocationsRouter.get(
  '/overview',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const overview = await allocationService.getOverview(
        {
          search: typeof req.query.search === 'string' ? req.query.search : undefined,
          productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
          sheetId: typeof req.query.sheetId === 'string' ? req.query.sheetId : undefined,
          employeeId: typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined,
          role: typeof req.query.role === 'string' ? req.query.role : undefined,
          status: typeof req.query.status === 'string' ? req.query.status : undefined,
        },
        req.authUser!,
      );
      res.json(overview);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

// Strictly scoped to the authenticated user (Executive, Marketing Manager, SEO Manager)
allocationsRouter.get(
  '/my',
  requireRole('executive', 'marketing_manager', 'seo_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const data = await allocationService.getMyAllocations(req.authUser!);
      res.json(data);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

// Sheet allocation detail (Super Admin & Marketing Manager)
allocationsRouter.get(
  '/sheet/:sheetId',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const detail = await allocationService.getSheetAllocationDetail(req.params.sheetId, req.authUser!);
      res.json(detail);
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

// Allocate leads for a sheet (Super Admin & Marketing Manager)
allocationsRouter.post(
  '/sheet/:sheetId',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = allocateSheetSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid allocation request.' });
      }
      const result = await allocationService.allocateSheetLeads({
        sheetId: req.params.sheetId,
        ...parsed.data,
        actor: req.authUser!,
        ipAddress: getClientIp(req),
      });
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string; alreadyAssignedLeads?: unknown };
      res.status(e.status || 500).json({
        error: e.message,
        ...(e.code ? { code: e.code } : {}),
        ...(e.alreadyAssignedLeads ? { alreadyAssignedLeads: e.alreadyAssignedLeads } : {}),
      });
    }
  },
);

// Authorised single-lead reassignment (Super Admin & Marketing Manager)
allocationsRouter.post(
  '/reassign',
  requireRole('super_admin', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = reassignSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reassignment request.' });
      }
      const result = await allocationService.reassignSingleLead({
        ...parsed.data,
        actor: req.authUser!,
        ipAddress: getClientIp(req),
      });
      res.json(result);
    } catch (err) {
      const e = err as Error & { status?: number; code?: string; alreadyAssignedLeads?: unknown };
      res.status(e.status || 500).json({
        error: e.message,
        ...(e.code ? { code: e.code } : {}),
        ...(e.alreadyAssignedLeads ? { alreadyAssignedLeads: e.alreadyAssignedLeads } : {}),
      });
    }
  },
);
