import { Router } from 'express';
import { z } from 'zod';
import { getClientIp } from '../lib/security.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { scheduleService } from '../services/scheduleService.ts';

export const scheduleRouter = Router();

scheduleRouter.use(requireAuth);
// SEO Manager strictly denied; Director & MM read-ready for future phases
scheduleRouter.use(requireRole('super_admin', 'executive', 'director', 'marketing_manager'));

const meetingBodySchema = z.object({
  title: z.string().trim().min(2, 'Meeting title is required').max(200),
  leadId: z.string().nullable().optional(),
  institutionId: z.string().nullable().optional(),
  institutionName: z.string().max(200).optional(),
  contactPerson: z.string().max(150).optional(),
  contactPhone: z.string().max(40).optional(),
  meetingType: z.string().max(80).optional(),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Meeting date must be YYYY-MM-DD'),
  startTime: z.string().max(20).optional(),
  endTime: z.string().max(20).optional(),
  mode: z.enum(['Online', 'In-person', 'Other']).optional(),
  location: z.string().max(250).optional(),
  meetLink: z.string().max(500).optional(),
  ownerUserId: z.string().nullable().optional(),
  ownerName: z.string().max(150).optional(),
  participants: z.array(z.string()).optional(),
  agenda: z.string().max(1000).optional(),
  remarks: z.string().max(2000).optional(),
  status: z.string().optional(),
  outcome: z.string().max(120).optional(),
  outcomeOverrideReason: z.string().max(500).optional(),
  nextAction: z.string().max(300).optional(),
  nextFollowUpDate: z.string().max(20).optional(),
  productId: z.string().nullable().optional(),
  productName: z.string().max(150).optional(),
  rescheduledFromId: z.string().nullable().optional(),
});

const visitBodySchema = z.object({
  title: z.string().trim().min(2, 'Visit title is required').max(200),
  leadId: z.string().nullable().optional(),
  institutionId: z.string().nullable().optional(),
  institutionName: z.string().max(200).optional(),
  contactPerson: z.string().max(150).optional(),
  contactNumber: z.string().max(40).optional(),
  area: z.string().max(150).optional(),
  city: z.string().max(120).optional(),
  fullAddress: z.string().max(500).optional(),
  visitReason: z.string().max(300).optional(),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Visit date must be YYYY-MM-DD'),
  startTime: z.string().max(20).optional(),
  endTime: z.string().max(20).optional(),
  ownerUserId: z.string().nullable().optional(),
  ownerName: z.string().max(150).optional(),
  peopleMet: z.string().max(500).optional(),
  remarks: z.string().max(2000).optional(),
  status: z.string().optional(),
  outcome: z.string().max(120).optional(),
  outcomeOverrideReason: z.string().max(500).optional(),
  nextAction: z.string().max(300).optional(),
  nextFollowUpDate: z.string().max(20).optional(),
  supportingNotes: z.string().max(1000).optional(),
  productId: z.string().nullable().optional(),
  productName: z.string().max(150).optional(),
  rescheduledFromId: z.string().nullable().optional(),
});

scheduleRouter.get('/options', async (req: AuthenticatedRequest, res) => {
  try {
    const data = await scheduleService.getOptions(req.authUser!);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

scheduleRouter.get('/oversight', requireRole('super_admin', 'director', 'marketing_manager'), async (req: AuthenticatedRequest, res) => {
  try {
    const data = await scheduleService.getOversightSummary(req.authUser!);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

scheduleRouter.get('/calendar', async (req: AuthenticatedRequest, res) => {
  try {
    const data = await scheduleService.getCalendarEvents(req.authUser!, {
      eventType: typeof req.query.eventType === 'string' ? req.query.eventType : 'all',
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      owner: typeof req.query.owner === 'string' ? req.query.owner : undefined,
      product: typeof req.query.product === 'string' ? req.query.product : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Meetings
scheduleRouter.get('/meetings', async (req: AuthenticatedRequest, res) => {
  try {
    const meetings = await scheduleService.listMeetings(req.authUser!, {
      leadId: typeof req.query.leadId === 'string' ? req.query.leadId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      owner: typeof req.query.owner === 'string' ? req.query.owner : undefined,
      product: typeof req.query.product === 'string' ? req.query.product : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      missingOutcome: req.query.missingOutcome === 'true',
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json({ meetings });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

scheduleRouter.get('/meetings/:id/history', async (req: AuthenticatedRequest, res) => {
  try {
    await scheduleService.getMeeting(req.authUser!, req.params.id);
    const history = await scheduleService.getEventHistory('meeting', req.params.id);
    res.json({ history });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

scheduleRouter.post('/meetings', requireRole('super_admin', 'executive', 'marketing_manager'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = meetingBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid meeting details' });
    const meeting = await scheduleService.createMeeting(req.authUser!, parsed.data, getClientIp(req));
    res.status(201).json({ meeting });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

scheduleRouter.patch('/meetings/:id', requireRole('super_admin', 'executive', 'marketing_manager'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = meetingBodySchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid meeting update' });
    const meeting = await scheduleService.updateMeeting(req.authUser!, req.params.id, parsed.data, getClientIp(req));
    res.json({ meeting });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Visits
scheduleRouter.get('/visits', async (req: AuthenticatedRequest, res) => {
  try {
    const visits = await scheduleService.listVisits(req.authUser!, {
      leadId: typeof req.query.leadId === 'string' ? req.query.leadId : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      owner: typeof req.query.owner === 'string' ? req.query.owner : undefined,
      product: typeof req.query.product === 'string' ? req.query.product : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      missingOutcome: req.query.missingOutcome === 'true',
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json({ visits });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

scheduleRouter.get('/visits/:id/history', async (req: AuthenticatedRequest, res) => {
  try {
    const visits = await scheduleService.listVisits(req.authUser!, {});
    if (!visits.some((v) => v.id === req.params.id)) {
      return res.status(403).json({ error: 'You do not have access to this visit.' });
    }
    const history = await scheduleService.getEventHistory('visit', req.params.id);
    res.json({ history });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 500).json({ error: e.message });
  }
});

scheduleRouter.post('/visits', requireRole('super_admin', 'executive', 'marketing_manager'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = visitBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid visit details' });
    const visit = await scheduleService.createVisit(req.authUser!, parsed.data, getClientIp(req));
    res.status(201).json({ visit });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});

scheduleRouter.patch('/visits/:id', requireRole('super_admin', 'executive', 'marketing_manager'), async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = visitBodySchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid visit update' });
    const visit = await scheduleService.updateVisit(req.authUser!, req.params.id, parsed.data, getClientIp(req));
    res.json({ visit });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status || 400).json({ error: e.message });
  }
});
