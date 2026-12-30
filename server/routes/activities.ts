import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.ts';
import { getClientIp } from '../lib/security.ts';
import { isIsoDate, todayInTimezone } from '../lib/businessRules.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { canExecutiveAccessLead, executiveLeadWhere } from '../lib/leadScope.ts';
import { settingsService } from '../services/settingsService.ts';
import { auditService } from '../services/auditService.ts';
import { followUpService } from '../services/followUpService.ts';

export const activitiesRouter = Router();

activitiesRouter.use(requireAuth);
activitiesRouter.use(requireRole('super_admin', 'executive', 'director', 'marketing_manager'));

const createActivitySchema = z.object({
  leadId: z.string().min(1, 'Lead is required'),
  channel: z.enum(['Call', 'WhatsApp', 'Email', 'Meeting', 'Demo', 'Visit', 'Other']).default('Call'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  outcome: z.string().max(200).optional().default(''),
  nextActionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional().default(''),
  status: z.string().max(60).optional().default(''),
  text: z.string().trim().min(1, 'Activity remarks are required').max(2000),
  sourceEventKey: z.string().max(200).optional(),
  scheduleFollowUp: z.boolean().optional().default(false),
});

const updateActivitySchema = z.object({
  text: z.string().trim().min(1, 'Remarks cannot be empty').max(2000).optional(),
  outcome: z.string().max(200).optional(),
  nextActionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')).optional(),
  channel: z.enum(['Call', 'WhatsApp', 'Email', 'Meeting', 'Demo', 'Visit', 'Other']).optional(),
});

activitiesRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const channel = typeof req.query.channel === 'string' && req.query.channel !== 'all' ? req.query.channel : undefined;
    const owner = typeof req.query.owner === 'string' && req.query.owner !== 'all' ? req.query.owner : undefined;
    const employee = typeof req.query.employee === 'string' && req.query.employee !== 'all' ? req.query.employee : undefined;
    const actorRoleFilter = typeof req.query.role === 'string' && req.query.role !== 'all' ? req.query.role : undefined;
    const product = typeof req.query.product === 'string' && req.query.product !== 'all' ? req.query.product : undefined;
    const campaign = typeof req.query.campaign === 'string' && req.query.campaign !== 'all' ? req.query.campaign : undefined;
    const sheetName = typeof req.query.sheetName === 'string' && req.query.sheetName !== 'all' ? req.query.sheetName : undefined;
    const activityType = typeof req.query.activityType === 'string' && req.query.activityType !== 'all' ? req.query.activityType : undefined;
    const leadStatus = typeof req.query.leadStatus === 'string' && req.query.leadStatus !== 'all' ? req.query.leadStatus : undefined;
    const leadId = typeof req.query.leadId === 'string' && req.query.leadId ? req.query.leadId : undefined;
    const from = typeof req.query.from === 'string' && isIsoDate(req.query.from) ? req.query.from : undefined;
    const to = typeof req.query.to === 'string' && isIsoDate(req.query.to) ? req.query.to : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const limit = Math.min(Math.max(Number(req.query.limit) || 400, 1), 1000);

    const leadWhere: Record<string, unknown> = { isArchived: false };
    if (user.role === 'executive') {
      leadWhere.AND = [executiveLeadWhere(user)];
    } else if (owner) {
      leadWhere.owner = owner;
    }
    if (product) leadWhere.product = product;
    if (campaign) leadWhere.campaign = campaign;
    if (leadStatus) leadWhere.status = leadStatus;

    const where: Record<string, unknown> = { lead: leadWhere };
    if (channel) where.ch = channel;
    if (employee) where.by = employee;
    if (actorRoleFilter) where.actorRole = actorRoleFilter;
    if (activityType) where.activityType = activityType;
    if (leadId) where.leadId = leadId;
    if (from && to) where.at = { gte: from, lte: to };
    else if (from) where.at = { gte: from };
    else if (to) where.at = { lte: to };

    const rows = await prisma.activity.findMany({
      where,
      include: {
        lead: {
          select: {
            id: true,
            token: true,
            name: true,
            institute: true,
            phone: true,
            product: true,
            campaign: true,
            status: true,
            owner: true,
            sheetReferences: {
              take: 1,
              orderBy: { importedAt: 'desc' },
              select: { sheetName: true, sheetRef: { select: { name: true } } },
            },
          },
        },
      },
      orderBy: [{ at: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });

    let activities = rows.map((a) => {
      const resolvedSheet =
        a.sourceSheetName ||
        a.lead.sheetReferences?.[0]?.sheetRef?.name ||
        a.lead.sheetReferences?.[0]?.sheetName ||
        '';
      return {
        id: a.id,
        activityCode: a.activityCode || `ACT-${a.id.slice(-6).toUpperCase()}`,
        leadId: a.leadId,
        leadToken: a.lead.token || a.lead.id,
        leadName: a.lead.name,
        leadInstitute: a.lead.institute,
        leadProduct: a.productName || a.lead.product || '',
        leadCampaign: a.campaignName || a.lead.campaign || '',
        leadStatus: a.lead.status,
        leadOwner: a.lead.owner,
        sourceSheetName: resolvedSheet,
        at: a.at,
        by: a.by,
        actorRole: a.actorRole || '',
        ownerUserId: a.ownerUserId,
        updatedByName: a.updatedByName,
        channel: a.ch || 'System',
        activityType: a.activityType || '',
        oldValue: a.oldValue || '',
        newValue: a.newValue || '',
        statusChangedTo: a.st || '',
        outcome: a.outcome || '',
        nextActionDate: a.nextActionDate || '',
        text: a.text,
        followUpId: a.followUpId,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      };
    });

    if (sheetName) {
      activities = activities.filter((a) => a.sourceSheetName === sheetName);
    }

    if (q) {
      activities = activities.filter((a) =>
        [
          a.activityCode,
          a.leadToken,
          a.leadName,
          a.leadInstitute,
          a.by,
          a.actorRole,
          a.channel,
          a.activityType,
          a.oldValue,
          a.newValue,
          a.sourceSheetName,
          a.leadProduct,
          a.leadCampaign,
          a.outcome,
          a.text,
        ].some((v) => String(v || '').toLowerCase().includes(q)),
      );
    }

    const byChannel: Record<string, number> = {};
    const employeesSet = new Set<string>();
    const rolesSet = new Set<string>();
    const productsSet = new Set<string>();
    const campaignsSet = new Set<string>();
    const sheetsSet = new Set<string>();
    const typesSet = new Set<string>();
    const statusesSet = new Set<string>();
    for (const a of activities) {
      byChannel[a.channel] = (byChannel[a.channel] || 0) + 1;
      if (a.by) employeesSet.add(a.by);
      if (a.actorRole) rolesSet.add(a.actorRole);
      if (a.leadProduct) productsSet.add(a.leadProduct);
      if (a.leadCampaign) campaignsSet.add(a.leadCampaign);
      if (a.sourceSheetName) sheetsSet.add(a.sourceSheetName);
      if (a.activityType) typesSet.add(a.activityType);
      if (a.leadStatus) statusesSet.add(a.leadStatus);
    }

    res.json({
      activities,
      summary: { total: activities.length, byChannel },
      filterOptions: {
        employees: [...employeesSet].sort(),
        roles: [...rolesSet].sort(),
        products: [...productsSet].sort(),
        campaigns: [...campaignsSet].sort(),
        sheets: [...sheetsSet].sort(),
        activityTypes: [...typesSet].sort(),
        statuses: [...statusesSet].sort(),
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

activitiesRouter.post(
  '/',
  requireRole('super_admin', 'executive', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const parsed = createActivitySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity data' });
      }
      const data = parsed.data;
      const lead = await prisma.lead.findUnique({
        where: { id: data.leadId },
        include: {
          allocations: { where: { status: 'active' }, select: { assignedToId: true, assignedToRole: true, status: true } },
        },
      });
      if (!lead) return res.status(404).json({ error: 'Lead not found' });
      if (user.role === 'executive' && !canExecutiveAccessLead(user, lead)) {
        return res.status(403).json({ error: 'You can only log activities for leads assigned to you.' });
      }
      if (lead.status === 'Won' && user.role === 'executive') {
        return res.status(403).json({ error: 'Won leads are locked against Executive editing.', code: 'WON_LOCKED' });
      }

      // Duplicate prevention via client-supplied sourceEventKey
      if (data.sourceEventKey) {
        const dup = await prisma.activity.findUnique({ where: { sourceEventKey: data.sourceEventKey } });
        if (dup) {
          return res.status(200).json({ duplicatePrevented: true, activityId: dup.id });
        }
      }

      const tz = await settingsService.getTimezone();
      const today = todayInTimezone(tz);
      const actDate = data.date || today;
      const count = await prisma.activity.count();
      const activityCode = `ACT-${String(count + 1).padStart(5, '0')}`;

      const created = await prisma.activity.create({
        data: {
          activityCode,
          leadId: lead.id,
          at: actDate,
          by: user.name,
          ownerUserId: user.id,
          actorRole: user.role,
          updatedByUserId: user.id,
          updatedByName: user.name,
          ch: data.channel,
          activityType: data.status === 'Won' && lead.status !== 'Won'
            ? 'lead_won'
            : data.status && data.status !== lead.status
              ? 'lead_status_changed'
              : 'remarks_added',
          oldValue: data.status && data.status !== lead.status ? lead.status : '',
          newValue: data.status && data.status !== lead.status ? data.status : (data.outcome || ''),
          productName: lead.product || '',
          campaignName: lead.campaign || '',
          ...(data.status && data.status !== lead.status ? { st: data.status } : {}),
          outcome: data.outcome || '',
          nextActionDate: data.nextActionDate || '',
          text: data.text,
          sourceEventKey: data.sourceEventKey || null,
        },
      });

      const leadPatch: Record<string, unknown> = {
        lastContact: lead.lastContact && lead.lastContact > actDate ? lead.lastContact : actDate,
      };
      if (data.status && data.status !== lead.status) {
        leadPatch.status = data.status;
        if (data.status === 'Won') {
          leadPatch.wonAt = new Date();
          leadPatch.wonByUserId = user.id;
          leadPatch.wonByName = user.name;
        }
      }
      await prisma.lead.update({ where: { id: lead.id }, data: leadPatch });

      if (data.scheduleFollowUp && data.nextActionDate && data.status !== 'Won' && data.status !== 'Not interested' && data.status !== 'Invalid') {
        await followUpService.create(
          user,
          {
            leadId: lead.id,
            followUpDate: data.nextActionDate,
            method: data.channel,
            remarks: `Follow-up scheduled from activity ${activityCode}`,
          },
          getClientIp(req),
        );
      }

      await auditService.log({
        event: 'activity_created',
        module: 'activities',
        recordId: created.id,
        actorUserId: user.id,
        actorEmail: user.email,
        newValue: {
          activityCode,
          leadId: lead.id,
          channel: data.channel,
          at: actDate,
          outcome: data.outcome || '',
        },
        ipAddress: getClientIp(req),
      });

      res.status(201).json({
        activity: {
          id: created.id,
          activityCode: created.activityCode,
          leadId: created.leadId,
          leadToken: lead.token || lead.id,
          leadName: lead.name,
          at: created.at,
          by: created.by,
          channel: created.ch,
          outcome: created.outcome,
          nextActionDate: created.nextActionDate,
          text: created.text,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status || 500).json({ error: e.message });
    }
  },
);

activitiesRouter.patch(
  '/:id',
  requireRole('super_admin', 'executive', 'marketing_manager'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const parsed = updateActivitySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update' });
      }
      const existing = await prisma.activity.findUnique({
        where: { id: req.params.id },
        include: {
          lead: {
            select: {
              id: true,
              owner: true,
              status: true,
              allocations: { where: { status: 'active' }, select: { assignedToId: true, assignedToRole: true, status: true } },
            },
          },
        },
      });
      if (!existing) return res.status(404).json({ error: 'Activity not found' });

      if (user.role === 'executive') {
        if (!canExecutiveAccessLead(user, existing.lead)) {
          return res.status(403).json({ error: 'You can only edit activities for leads assigned to you.' });
        }
        if (existing.lead.status === 'Won') {
          return res.status(403).json({ error: 'Won leads are locked against Executive editing.', code: 'WON_LOCKED' });
        }
      }

      const updated = await prisma.activity.update({
        where: { id: existing.id },
        data: {
          ...(parsed.data.text !== undefined ? { text: parsed.data.text } : {}),
          ...(parsed.data.outcome !== undefined ? { outcome: parsed.data.outcome } : {}),
          ...(parsed.data.nextActionDate !== undefined ? { nextActionDate: parsed.data.nextActionDate } : {}),
          ...(parsed.data.channel !== undefined ? { ch: parsed.data.channel } : {}),
          updatedByUserId: user.id,
          updatedByName: user.name,
        },
      });

      await auditService.log({
        event: 'activity_updated',
        module: 'activities',
        recordId: updated.id,
        actorUserId: user.id,
        actorEmail: user.email,
        previousValue: { text: existing.text, outcome: existing.outcome, channel: existing.ch },
        newValue: { text: updated.text, outcome: updated.outcome, channel: updated.ch },
        ipAddress: getClientIp(req),
      });

      res.json({ activity: updated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  },
);
