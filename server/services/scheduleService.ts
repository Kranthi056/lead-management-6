import { prisma } from '../lib/prisma.ts';
import {
  isIsoDate,
  todayInTimezone,
  validateMeetLink,
  validateMeetingRecord,
} from '../lib/businessRules.ts';
import { canExecutiveAccessLead, executiveLeadWhere } from '../lib/leadScope.ts';
import { recordLeadActivity } from './activityService.ts';
import { settingsService } from './settingsService.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface MeetingDTO {
  id: string;
  meetingCode: string;
  title: string;
  leadId: string | null;
  leadToken: string;
  leadName: string;
  institutionId: string | null;
  institutionName: string;
  contactPerson: string;
  contactPhone: string;
  meetingType: string;
  meetingDate: string;
  startTime: string;
  endTime: string;
  mode: string;
  location: string;
  meetLink: string;
  ownerUserId: string | null;
  ownerName: string;
  participants: string[];
  agenda: string;
  remarks: string;
  status: string;
  outcome: string;
  outcomeOverrideReason: string;
  nextAction: string;
  nextFollowUpDate: string;
  productId: string | null;
  productName: string;
  rescheduledFromId: string | null;
  createdByUserId: string | null;
  createdByName: string;
  updatedByUserId: string | null;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface VisitDTO {
  id: string;
  visitCode: string;
  title: string;
  leadId: string | null;
  leadToken: string;
  leadName: string;
  institutionId: string | null;
  institutionName: string;
  contactPerson: string;
  contactNumber: string;
  area: string;
  city: string;
  fullAddress: string;
  visitReason: string;
  visitDate: string;
  startTime: string;
  endTime: string;
  ownerUserId: string | null;
  ownerName: string;
  peopleMet: string;
  remarks: string;
  status: string;
  outcome: string;
  outcomeOverrideReason: string;
  nextAction: string;
  nextFollowUpDate: string;
  supportingNotes: string;
  productId: string | null;
  productName: string;
  rescheduledFromId: string | null;
  createdByUserId: string | null;
  createdByName: string;
  updatedByUserId: string | null;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarEventDTO {
  id: string;
  sourceId: string;
  eventCode: string;
  type: 'followup' | 'meeting' | 'visit';
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  outcome: string;
  ownerName: string;
  leadId: string | null;
  leadToken: string;
  leadName: string;
  institutionName: string;
  productName: string;
  meetLink: string;
  location: string;
  remarks: string;
  isLegacyFallback?: boolean;
}

function parseParticipants(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((x) => String(x || '').trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function generateCode(kind: 'meeting' | 'visit'): Promise<string> {
  if (kind === 'meeting') {
    const count = await prisma.meeting.count();
    let seq = count + 1;
    while (seq < count + 500) {
      const code = `MTG-${String(seq).padStart(5, '0')}`;
      const exists = await prisma.meeting.findUnique({ where: { meetingCode: code }, select: { id: true } });
      if (!exists) return code;
      seq++;
    }
    return `MTG-${Date.now().toString(36).toUpperCase()}`;
  }
  const count = await prisma.visit.count();
  let seq = count + 1;
  while (seq < count + 500) {
    const code = `VST-${String(seq).padStart(5, '0')}`;
    const exists = await prisma.visit.findUnique({ where: { visitCode: code }, select: { id: true } });
    if (!exists) return code;
    seq++;
  }
  return `VST-${Date.now().toString(36).toUpperCase()}`;
}

function isExecutiveOwnerOrParticipant(
  user: PublicUserDTO,
  ownerUserId: string | null,
  ownerName: string,
  participantsJson?: string,
): boolean {
  if (ownerUserId && ownerUserId === user.id) return true;
  if (ownerName && ownerName.toLowerCase() === user.name.toLowerCase()) return true;
  if (participantsJson) {
    const list = parseParticipants(participantsJson);
    if (list.some((p) => p.toLowerCase() === user.name.toLowerCase() || p.toLowerCase() === user.email.toLowerCase())) {
      return true;
    }
  }
  return false;
}

const LEAD_SELECT = {
  id: true,
  token: true,
  name: true,
  institute: true,
  phone: true,
  owner: true,
  product: true,
  productId: true,
  institutionId: true,
  allocations: {
    where: { status: 'active' },
    select: { assignedToId: true, assignedToRole: true, status: true },
  },
};

function toMeetingDTO(m: any): MeetingDTO {
  return {
    id: m.id,
    meetingCode: m.meetingCode,
    title: m.title,
    leadId: m.leadId ?? null,
    leadToken: m.lead?.token || m.leadId || '',
    leadName: m.lead?.name || '',
    institutionId: m.institutionId ?? null,
    institutionName: m.institutionName || m.lead?.institute || '',
    contactPerson: m.contactPerson || m.lead?.name || '',
    contactPhone: m.contactPhone || m.lead?.phone || '',
    meetingType: m.meetingType || 'Discovery',
    meetingDate: m.meetingDate,
    startTime: m.startTime || '',
    endTime: m.endTime || '',
    mode: m.mode || 'Online',
    location: m.location || '',
    meetLink: m.meetLink || '',
    ownerUserId: m.ownerUserId ?? null,
    ownerName: m.ownerName || '',
    participants: parseParticipants(m.participantsJson),
    agenda: m.agenda || '',
    remarks: m.remarks || '',
    status: m.status,
    outcome: m.outcome || '',
    outcomeOverrideReason: m.outcomeOverrideReason || '',
    nextAction: m.nextAction || '',
    nextFollowUpDate: m.nextFollowUpDate || '',
    productId: m.productId ?? null,
    productName: m.productName || m.lead?.product || '',
    rescheduledFromId: m.rescheduledFromId ?? null,
    createdByUserId: m.createdByUserId ?? null,
    createdByName: m.createdByName || '',
    updatedByUserId: m.updatedByUserId ?? null,
    updatedByName: m.updatedByName || '',
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

function toVisitDTO(v: any): VisitDTO {
  return {
    id: v.id,
    visitCode: v.visitCode,
    title: v.title,
    leadId: v.leadId ?? null,
    leadToken: v.lead?.token || v.leadId || '',
    leadName: v.lead?.name || '',
    institutionId: v.institutionId ?? null,
    institutionName: v.institutionName || v.lead?.institute || '',
    contactPerson: v.contactPerson || v.lead?.name || '',
    contactNumber: v.contactNumber || v.lead?.phone || '',
    area: v.area || '',
    city: v.city || '',
    fullAddress: v.fullAddress || '',
    visitReason: v.visitReason || '',
    visitDate: v.visitDate,
    startTime: v.startTime || '',
    endTime: v.endTime || '',
    ownerUserId: v.ownerUserId ?? null,
    ownerName: v.ownerName || '',
    peopleMet: v.peopleMet || '',
    remarks: v.remarks || '',
    status: v.status,
    outcome: v.outcome || '',
    outcomeOverrideReason: v.outcomeOverrideReason || '',
    nextAction: v.nextAction || '',
    nextFollowUpDate: v.nextFollowUpDate || '',
    supportingNotes: v.supportingNotes || '',
    productId: v.productId ?? null,
    productName: v.productName || v.lead?.product || '',
    rescheduledFromId: v.rescheduledFromId ?? null,
    createdByUserId: v.createdByUserId ?? null,
    createdByName: v.createdByName || '',
    updatedByUserId: v.updatedByUserId ?? null,
    updatedByName: v.updatedByName || '',
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

function canManageAll(user: PublicUserDTO): boolean {
  return user.role === 'super_admin';
}

export const scheduleService = {
  async getOptions(user: PublicUserDTO) {
    const leadWhere = user.role === 'executive'
      ? { AND: [{ isArchived: false }, executiveLeadWhere(user)] }
      : { isArchived: false };

    const [leads, executives, products, institutions] = await Promise.all([
      prisma.lead.findMany({
        where: leadWhere,
        select: {
          id: true,
          token: true,
          name: true,
          institute: true,
          phone: true,
          owner: true,
          product: true,
          productId: true,
          status: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
      prisma.user.findMany({
        where: { role: 'executive', status: 'active' },
        select: { id: true, name: true, email: true },
        orderBy: { name: 'asc' },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      prisma.institution.findMany({
        where: { status: 'active' },
        select: { id: true, name: true, city: true },
        orderBy: { name: 'asc' },
        take: 300,
      }),
    ]);

    return { leads, executives, products, institutions };
  },

  // ---------------- MEETINGS ----------------
  async listMeetings(
    user: PublicUserDTO,
    filters?: {
      leadId?: string;
      status?: string;
      owner?: string;
      product?: string;
      from?: string;
      to?: string;
      missingOutcome?: boolean;
      q?: string;
    },
  ): Promise<MeetingDTO[]> {
    const where: Record<string, unknown> = {};
    if (filters?.leadId) where.leadId = filters.leadId;
    if (filters?.status && filters.status !== 'all') where.status = filters.status;
    if (filters?.owner && filters.owner !== 'all' && user.role !== 'executive') {
      where.ownerName = filters.owner;
    }
    if (filters?.product && filters.product !== 'all') {
      where.productName = filters.product;
    }
    if (filters?.from && isIsoDate(filters.from) && filters?.to && isIsoDate(filters.to)) {
      where.meetingDate = { gte: filters.from, lte: filters.to };
    } else if (filters?.from && isIsoDate(filters.from)) {
      where.meetingDate = { gte: filters.from };
    } else if (filters?.to && isIsoDate(filters.to)) {
      where.meetingDate = { lte: filters.to };
    }

    const rows = await prisma.meeting.findMany({
      where,
      include: { lead: { select: LEAD_SELECT } },
      orderBy: [{ meetingDate: 'desc' }, { startTime: 'asc' }, { createdAt: 'desc' }],
    });

    let list = rows;
    if (user.role === 'executive') {
      list = rows.filter(
        (m) =>
          isExecutiveOwnerOrParticipant(user, m.ownerUserId, m.ownerName, m.participantsJson) ||
          (m.lead && canExecutiveAccessLead(user, m.lead)),
      );
    }

    let dtos = list.map(toMeetingDTO);
    if (filters?.missingOutcome) {
      dtos = dtos.filter((m) => m.status === 'Completed' && !m.outcome);
    }
    const q = String(filters?.q || '').trim().toLowerCase();
    if (q) {
      dtos = dtos.filter((m) =>
        [m.meetingCode, m.title, m.leadToken, m.leadName, m.institutionName, m.contactPerson, m.ownerName, m.meetingType, m.remarks]
          .some((v) => String(v || '').toLowerCase().includes(q)),
      );
    }
    return dtos;
  },

  async getMeeting(user: PublicUserDTO, id: string): Promise<MeetingDTO> {
    const m = await prisma.meeting.findUnique({ where: { id }, include: { lead: { select: LEAD_SELECT } } });
    if (!m) throw Object.assign(new Error('Meeting not found'), { status: 404 });
    if (
      user.role === 'executive' &&
      !isExecutiveOwnerOrParticipant(user, m.ownerUserId, m.ownerName, m.participantsJson) &&
      !(m.lead && canExecutiveAccessLead(user, m.lead))
    ) {
      throw Object.assign(new Error('You do not have access to this meeting.'), { status: 403 });
    }
    return toMeetingDTO(m);
  },

  async createMeeting(user: PublicUserDTO, input: Record<string, any>, ipAddress = ''): Promise<MeetingDTO> {
    const status = String(input.status || 'Planned').trim();
    const outcome = String(input.outcome || '').trim();
    const outcomeOverrideReason = String(input.outcomeOverrideReason || '').trim();

    const check = validateMeetingRecord({
      status,
      outcome,
      outcomeOverrideReason,
      rescheduledFromId: input.rescheduledFromId,
      kind: 'meeting',
    });
    if (!check.valid) throw Object.assign(new Error(check.error), { status: 400 });

    const linkCheck = validateMeetLink(input.meetLink);
    if (!linkCheck.valid) throw Object.assign(new Error(linkCheck.error), { status: 400 });

    if (!isIsoDate(input.meetingDate)) {
      throw Object.assign(new Error('Meeting date must be YYYY-MM-DD.'), { status: 400 });
    }

    let lead: any = null;
    if (input.leadId) {
      lead = await prisma.lead.findUnique({
        where: { id: String(input.leadId) },
        select: {
          ...LEAD_SELECT,
          campaign: true,
          allocations: { where: { status: 'active' }, select: { assignedToId: true, assignedToRole: true, status: true } },
        },
      });
      if (!lead) throw Object.assign(new Error('Related lead not found.'), { status: 404 });
      if (user.role === 'executive' && !canExecutiveAccessLead(user, lead)) {
        throw Object.assign(new Error('You can only link meetings to leads assigned to you.'), { status: 403 });
      }
    }

    // Resolve owner: executives default to themselves unless SA assigns
    let ownerUserId: string | null = user.role === 'executive' ? user.id : null;
    let ownerName = user.role === 'executive' ? user.name : String(input.ownerName || user.name).trim();
    if (canManageAll(user) && input.ownerUserId) {
      const target = await prisma.user.findUnique({ where: { id: String(input.ownerUserId) } });
      if (target) {
        ownerUserId = target.id;
        ownerName = target.name;
      }
    } else if (canManageAll(user) && input.ownerName) {
      const target = await prisma.user.findFirst({ where: { name: String(input.ownerName).trim() } });
      if (target) {
        ownerUserId = target.id;
        ownerName = target.name;
      }
    }

    const meetingCode = await generateCode('meeting');
    const participants = Array.isArray(input.participants)
      ? input.participants.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    const created = await prisma.meeting.create({
      data: {
        meetingCode,
        title: String(input.title || '').trim(),
        leadId: lead?.id || null,
        institutionId: input.institutionId || lead?.institutionId || null,
        institutionName: String(input.institutionName || lead?.institute || '').trim(),
        contactPerson: String(input.contactPerson || lead?.name || '').trim(),
        contactPhone: String(input.contactPhone || lead?.phone || '').trim(),
        meetingType: String(input.meetingType || 'Discovery').trim(),
        meetingDate: String(input.meetingDate),
        startTime: String(input.startTime || '').trim(),
        endTime: String(input.endTime || '').trim(),
        mode: String(input.mode || 'Online').trim(),
        location: String(input.location || '').trim(),
        meetLink: linkCheck.url,
        ownerUserId,
        ownerName,
        participantsJson: JSON.stringify(participants),
        agenda: String(input.agenda || '').trim(),
        remarks: String(input.remarks || '').trim(),
        status,
        outcome,
        outcomeOverrideReason,
        nextAction: String(input.nextAction || '').trim(),
        nextFollowUpDate: isIsoDate(input.nextFollowUpDate) ? String(input.nextFollowUpDate) : '',
        productId: input.productId || lead?.productId || null,
        productName: String(input.productName || lead?.product || '').trim(),
        rescheduledFromId: input.rescheduledFromId || null,
        createdByUserId: user.id,
        createdByName: user.name,
        updatedByUserId: user.id,
        updatedByName: user.name,
      },
      include: { lead: { select: LEAD_SELECT } },
    });

    // Sync unified Activity timeline when linked to a lead (preventing duplicates with sourceEventKey)
    if (lead) {
      const tz = await settingsService.getTimezone();
      const today = todayInTimezone(tz);
      await recordLeadActivity(prisma, {
        leadId: lead.id,
        at: today,
        by: user.name,
        ownerUserId: user.id,
        actorRole: user.role,
        ch: 'Meeting',
        activityType: 'meeting_created',
        oldValue: '',
        newValue: `${created.meetingDate}${created.startTime ? ` ${created.startTime}` : ''} · ${status}${outcome ? ` · ${outcome}` : ''}`,
        productName: created.productName || lead.product || '',
        campaignName: lead.campaign || '',
        outcome,
        nextActionDate: created.nextFollowUpDate || created.meetingDate,
        sourceEventKey: `meeting:create:${created.id}`,
        text: `Meeting ${meetingCode} (${status}): ${created.title} on ${created.meetingDate}${created.startTime ? ` ${created.startTime}` : ''}${outcome ? ` — Outcome: ${outcome}` : ''}`,
      });
    }

    await auditService.log({
      event: 'meeting_created',
      module: 'meetings',
      recordId: created.id,
      actorUserId: user.id,
      actorEmail: user.email,
      newValue: {
        meetingCode,
        title: created.title,
        meetingDate: created.meetingDate,
        status: created.status,
        outcome: created.outcome,
        ownerName: created.ownerName,
        leadId: created.leadId,
      },
      ipAddress,
    });

    return toMeetingDTO(created);
  },

  async updateMeeting(user: PublicUserDTO, id: string, input: Record<string, any>, ipAddress = ''): Promise<MeetingDTO> {
    const existing = await prisma.meeting.findUnique({ where: { id }, include: { lead: { select: LEAD_SELECT } } });
    if (!existing) throw Object.assign(new Error('Meeting not found'), { status: 404 });

    if (
      user.role === 'executive' &&
      !isExecutiveOwnerOrParticipant(user, existing.ownerUserId, existing.ownerName, existing.participantsJson) &&
      !(existing.lead && canExecutiveAccessLead(user, existing.lead))
    ) {
      throw Object.assign(new Error('You do not have permission to edit this meeting.'), { status: 403 });
    }

    const nextStatus = input.status !== undefined ? String(input.status).trim() : existing.status;
    const nextOutcome = input.outcome !== undefined ? String(input.outcome).trim() : existing.outcome;
    const nextOverride =
      input.outcomeOverrideReason !== undefined
        ? String(input.outcomeOverrideReason).trim()
        : existing.outcomeOverrideReason;

    const check = validateMeetingRecord({
      status: nextStatus,
      outcome: nextOutcome,
      outcomeOverrideReason: nextOverride,
      rescheduledFromId: input.rescheduledFromId ?? existing.rescheduledFromId,
      kind: 'meeting',
    });
    if (!check.valid) throw Object.assign(new Error(check.error), { status: 400 });

    let nextMeetLink = existing.meetLink;
    if (input.meetLink !== undefined) {
      const linkCheck = validateMeetLink(input.meetLink);
      if (!linkCheck.valid) throw Object.assign(new Error(linkCheck.error), { status: 400 });
      nextMeetLink = linkCheck.url;
    }

    if (input.meetingDate !== undefined && !isIsoDate(input.meetingDate)) {
      throw Object.assign(new Error('Meeting date must be YYYY-MM-DD.'), { status: 400 });
    }

    // Only Super Admin can reassign meeting owner
    let ownerUserId = existing.ownerUserId;
    let ownerName = existing.ownerName;
    if (canManageAll(user) && (input.ownerUserId !== undefined || input.ownerName !== undefined)) {
      if (input.ownerUserId) {
        const target = await prisma.user.findUnique({ where: { id: String(input.ownerUserId) } });
        if (target) {
          ownerUserId = target.id;
          ownerName = target.name;
        }
      } else if (input.ownerName) {
        const target = await prisma.user.findFirst({ where: { name: String(input.ownerName).trim() } });
        ownerUserId = target?.id ?? null;
        ownerName = target?.name ?? String(input.ownerName).trim();
      }
    }

    const updated = await prisma.meeting.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: String(input.title).trim() } : {}),
        ...(input.institutionName !== undefined ? { institutionName: String(input.institutionName).trim() } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: String(input.contactPerson).trim() } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: String(input.contactPhone).trim() } : {}),
        ...(input.meetingType !== undefined ? { meetingType: String(input.meetingType).trim() } : {}),
        ...(input.meetingDate !== undefined ? { meetingDate: String(input.meetingDate) } : {}),
        ...(input.startTime !== undefined ? { startTime: String(input.startTime).trim() } : {}),
        ...(input.endTime !== undefined ? { endTime: String(input.endTime).trim() } : {}),
        ...(input.mode !== undefined ? { mode: String(input.mode).trim() } : {}),
        ...(input.location !== undefined ? { location: String(input.location).trim() } : {}),
        meetLink: nextMeetLink,
        ownerUserId,
        ownerName,
        ...(Array.isArray(input.participants)
          ? { participantsJson: JSON.stringify(input.participants.map((x: unknown) => String(x || '').trim()).filter(Boolean)) }
          : {}),
        ...(input.agenda !== undefined ? { agenda: String(input.agenda).trim() } : {}),
        ...(input.remarks !== undefined ? { remarks: String(input.remarks).trim() } : {}),
        status: nextStatus,
        outcome: nextOutcome,
        outcomeOverrideReason: nextOverride,
        ...(input.nextAction !== undefined ? { nextAction: String(input.nextAction).trim() } : {}),
        ...(input.nextFollowUpDate !== undefined
          ? { nextFollowUpDate: isIsoDate(input.nextFollowUpDate) ? String(input.nextFollowUpDate) : '' }
          : {}),
        ...(input.productId !== undefined ? { productId: input.productId || null } : {}),
        ...(input.productName !== undefined ? { productName: String(input.productName).trim() } : {}),
        updatedByUserId: user.id,
        updatedByName: user.name,
      },
      include: { lead: { select: LEAD_SELECT } },
    });

    if (updated.leadId) {
      const oldParts: string[] = [];
      const newParts: string[] = [];
      const labels: string[] = [];
      if (nextStatus !== existing.status) {
        labels.push('status');
        oldParts.push(`Status: ${existing.status}`);
        newParts.push(`Status: ${nextStatus}`);
      }
      if (nextOutcome !== existing.outcome) {
        labels.push('outcome');
        oldParts.push(`Outcome: ${existing.outcome || '—'}`);
        newParts.push(`Outcome: ${nextOutcome || '—'}`);
      }
      if (updated.meetingDate !== existing.meetingDate || updated.startTime !== existing.startTime) {
        labels.push('schedule');
        oldParts.push(`${existing.meetingDate}${existing.startTime ? ` ${existing.startTime}` : ''}`);
        newParts.push(`${updated.meetingDate}${updated.startTime ? ` ${updated.startTime}` : ''}`);
      }
      if (updated.ownerName !== existing.ownerName) {
        labels.push('owner');
        oldParts.push(existing.ownerName || '—');
        newParts.push(updated.ownerName || '—');
      }
      if (updated.remarks !== existing.remarks) {
        labels.push('remarks');
        oldParts.push(existing.remarks || '—');
        newParts.push(updated.remarks || '—');
      }
      if (labels.length > 0) {
        const tz = await settingsService.getTimezone();
        const today = todayInTimezone(tz);
        const actKey = `meeting:update:${updated.id}:${updated.updatedAt.getTime()}`;
        await recordLeadActivity(prisma, {
          leadId: updated.leadId,
          at: today,
          by: user.name,
          ownerUserId: user.id,
          actorRole: user.role,
          ch: 'Meeting',
          activityType: 'meeting_updated',
          oldValue: oldParts.join(' · '),
          newValue: newParts.join(' · '),
          productName: updated.productName || updated.lead?.product || '',
          outcome: updated.outcome,
          nextActionDate: updated.nextFollowUpDate || updated.meetingDate,
          sourceEventKey: actKey,
          text:
            nextStatus !== existing.status
              ? `Meeting ${updated.meetingCode} status changed ${existing.status} → ${nextStatus}${updated.outcome ? ` — Outcome: ${updated.outcome}` : ''}${updated.outcomeOverrideReason ? ` (Note: ${updated.outcomeOverrideReason})` : ''}`
              : `Meeting ${updated.meetingCode} updated (${labels.join(', ')})`,
        });
      }
    }

    await auditService.log({
      event: nextStatus !== existing.status ? 'meeting_status_changed' : 'meeting_updated',
      module: 'meetings',
      recordId: updated.id,
      actorUserId: user.id,
      actorEmail: user.email,
      previousValue: { status: existing.status, outcome: existing.outcome, meetingDate: existing.meetingDate, ownerName: existing.ownerName },
      newValue: { status: updated.status, outcome: updated.outcome, meetingDate: updated.meetingDate, ownerName: updated.ownerName },
      ipAddress,
    });

    return toMeetingDTO(updated);
  },

  // ---------------- VISITS ----------------
  async listVisits(
    user: PublicUserDTO,
    filters?: {
      leadId?: string;
      status?: string;
      owner?: string;
      product?: string;
      from?: string;
      to?: string;
      missingOutcome?: boolean;
      q?: string;
    },
  ): Promise<VisitDTO[]> {
    const where: Record<string, unknown> = {};
    if (filters?.leadId) where.leadId = filters.leadId;
    if (filters?.status && filters.status !== 'all') where.status = filters.status;
    if (filters?.owner && filters.owner !== 'all' && user.role !== 'executive') {
      where.ownerName = filters.owner;
    }
    if (filters?.product && filters.product !== 'all') {
      where.productName = filters.product;
    }
    if (filters?.from && isIsoDate(filters.from) && filters?.to && isIsoDate(filters.to)) {
      where.visitDate = { gte: filters.from, lte: filters.to };
    } else if (filters?.from && isIsoDate(filters.from)) {
      where.visitDate = { gte: filters.from };
    } else if (filters?.to && isIsoDate(filters.to)) {
      where.visitDate = { lte: filters.to };
    }

    const rows = await prisma.visit.findMany({
      where,
      include: { lead: { select: LEAD_SELECT } },
      orderBy: [{ visitDate: 'desc' }, { startTime: 'asc' }, { createdAt: 'desc' }],
    });

    let list = rows;
    if (user.role === 'executive') {
      list = rows.filter(
        (v) =>
          isExecutiveOwnerOrParticipant(user, v.ownerUserId, v.ownerName) ||
          (v.lead && canExecutiveAccessLead(user, v.lead)),
      );
    }

    let dtos = list.map(toVisitDTO);
    if (filters?.missingOutcome) {
      dtos = dtos.filter((v) => v.status === 'Completed' && !v.outcome);
    }
    const q = String(filters?.q || '').trim().toLowerCase();
    if (q) {
      dtos = dtos.filter((v) =>
        [v.visitCode, v.title, v.leadToken, v.leadName, v.institutionName, v.contactPerson, v.ownerName, v.area, v.city, v.remarks]
          .some((val) => String(val || '').toLowerCase().includes(q)),
      );
    }
    return dtos;
  },

  async createVisit(user: PublicUserDTO, input: Record<string, any>, ipAddress = ''): Promise<VisitDTO> {
    const status = String(input.status || 'Planned').trim();
    const outcome = String(input.outcome || '').trim();
    const outcomeOverrideReason = String(input.outcomeOverrideReason || '').trim();

    const check = validateMeetingRecord({
      status,
      outcome,
      outcomeOverrideReason,
      rescheduledFromId: input.rescheduledFromId,
      kind: 'visit',
    });
    if (!check.valid) throw Object.assign(new Error(check.error), { status: 400 });

    if (!isIsoDate(input.visitDate)) {
      throw Object.assign(new Error('Visit date must be YYYY-MM-DD.'), { status: 400 });
    }

    let lead: any = null;
    if (input.leadId) {
      lead = await prisma.lead.findUnique({
        where: { id: String(input.leadId) },
        select: {
          ...LEAD_SELECT,
          campaign: true,
          allocations: { where: { status: 'active' }, select: { assignedToId: true, assignedToRole: true, status: true } },
        },
      });
      if (!lead) throw Object.assign(new Error('Related lead not found.'), { status: 404 });
      if (user.role === 'executive' && !canExecutiveAccessLead(user, lead)) {
        throw Object.assign(new Error('You can only link visits to leads assigned to you.'), { status: 403 });
      }
    }

    let ownerUserId: string | null = user.role === 'executive' ? user.id : null;
    let ownerName = user.role === 'executive' ? user.name : String(input.ownerName || user.name).trim();
    if (canManageAll(user) && input.ownerUserId) {
      const target = await prisma.user.findUnique({ where: { id: String(input.ownerUserId) } });
      if (target) {
        ownerUserId = target.id;
        ownerName = target.name;
      }
    } else if (canManageAll(user) && input.ownerName) {
      const target = await prisma.user.findFirst({ where: { name: String(input.ownerName).trim() } });
      if (target) {
        ownerUserId = target.id;
        ownerName = target.name;
      }
    }

    const visitCode = await generateCode('visit');
    const created = await prisma.visit.create({
      data: {
        visitCode,
        title: String(input.title || '').trim(),
        leadId: lead?.id || null,
        institutionId: input.institutionId || lead?.institutionId || null,
        institutionName: String(input.institutionName || lead?.institute || '').trim(),
        contactPerson: String(input.contactPerson || lead?.name || '').trim(),
        contactNumber: String(input.contactNumber || lead?.phone || '').trim(),
        area: String(input.area || '').trim(),
        city: String(input.city || '').trim(),
        fullAddress: String(input.fullAddress || '').trim(),
        visitReason: String(input.visitReason || '').trim(),
        visitDate: String(input.visitDate),
        startTime: String(input.startTime || '').trim(),
        endTime: String(input.endTime || '').trim(),
        ownerUserId,
        ownerName,
        peopleMet: String(input.peopleMet || '').trim(),
        remarks: String(input.remarks || '').trim(),
        status,
        outcome,
        outcomeOverrideReason,
        nextAction: String(input.nextAction || '').trim(),
        nextFollowUpDate: isIsoDate(input.nextFollowUpDate) ? String(input.nextFollowUpDate) : '',
        supportingNotes: String(input.supportingNotes || '').trim(),
        productId: input.productId || lead?.productId || null,
        productName: String(input.productName || lead?.product || '').trim(),
        rescheduledFromId: input.rescheduledFromId || null,
        createdByUserId: user.id,
        createdByName: user.name,
        updatedByUserId: user.id,
        updatedByName: user.name,
      },
      include: { lead: { select: LEAD_SELECT } },
    });

    if (lead) {
      const tz = await settingsService.getTimezone();
      const today = todayInTimezone(tz);
      await recordLeadActivity(prisma, {
        leadId: lead.id,
        at: today,
        by: user.name,
        ownerUserId: user.id,
        actorRole: user.role,
        ch: 'Visit',
        activityType: 'visit_created',
        oldValue: '',
        newValue: `${created.visitDate}${created.city ? ` · ${created.city}` : ''} · ${status}${outcome ? ` · ${outcome}` : ''}`,
        productName: created.productName || lead.product || '',
        campaignName: lead.campaign || '',
        outcome,
        nextActionDate: created.nextFollowUpDate || created.visitDate,
        sourceEventKey: `visit:create:${created.id}`,
        text: `Visit ${visitCode} (${status}): ${created.title} on ${created.visitDate}${created.city ? ` in ${created.city}` : ''}${outcome ? ` — Outcome: ${outcome}` : ''}`,
      });
    }

    await auditService.log({
      event: 'visit_created',
      module: 'visits',
      recordId: created.id,
      actorUserId: user.id,
      actorEmail: user.email,
      newValue: {
        visitCode,
        title: created.title,
        visitDate: created.visitDate,
        status: created.status,
        outcome: created.outcome,
        ownerName: created.ownerName,
        leadId: created.leadId,
      },
      ipAddress,
    });

    return toVisitDTO(created);
  },

  async updateVisit(user: PublicUserDTO, id: string, input: Record<string, any>, ipAddress = ''): Promise<VisitDTO> {
    const existing = await prisma.visit.findUnique({ where: { id }, include: { lead: { select: LEAD_SELECT } } });
    if (!existing) throw Object.assign(new Error('Visit not found'), { status: 404 });

    if (
      user.role === 'executive' &&
      !isExecutiveOwnerOrParticipant(user, existing.ownerUserId, existing.ownerName) &&
      !(existing.lead && canExecutiveAccessLead(user, existing.lead))
    ) {
      throw Object.assign(new Error('You do not have permission to edit this visit.'), { status: 403 });
    }

    const nextStatus = input.status !== undefined ? String(input.status).trim() : existing.status;
    const nextOutcome = input.outcome !== undefined ? String(input.outcome).trim() : existing.outcome;
    const nextOverride =
      input.outcomeOverrideReason !== undefined
        ? String(input.outcomeOverrideReason).trim()
        : existing.outcomeOverrideReason;

    const check = validateMeetingRecord({
      status: nextStatus,
      outcome: nextOutcome,
      outcomeOverrideReason: nextOverride,
      rescheduledFromId: input.rescheduledFromId ?? existing.rescheduledFromId,
      kind: 'visit',
    });
    if (!check.valid) throw Object.assign(new Error(check.error), { status: 400 });

    if (input.visitDate !== undefined && !isIsoDate(input.visitDate)) {
      throw Object.assign(new Error('Visit date must be YYYY-MM-DD.'), { status: 400 });
    }

    let ownerUserId = existing.ownerUserId;
    let ownerName = existing.ownerName;
    if (canManageAll(user) && (input.ownerUserId !== undefined || input.ownerName !== undefined)) {
      if (input.ownerUserId) {
        const target = await prisma.user.findUnique({ where: { id: String(input.ownerUserId) } });
        if (target) {
          ownerUserId = target.id;
          ownerName = target.name;
        }
      } else if (input.ownerName) {
        const target = await prisma.user.findFirst({ where: { name: String(input.ownerName).trim() } });
        ownerUserId = target?.id ?? null;
        ownerName = target?.name ?? String(input.ownerName).trim();
      }
    }

    const updated = await prisma.visit.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: String(input.title).trim() } : {}),
        ...(input.institutionName !== undefined ? { institutionName: String(input.institutionName).trim() } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: String(input.contactPerson).trim() } : {}),
        ...(input.contactNumber !== undefined ? { contactNumber: String(input.contactNumber).trim() } : {}),
        ...(input.area !== undefined ? { area: String(input.area).trim() } : {}),
        ...(input.city !== undefined ? { city: String(input.city).trim() } : {}),
        ...(input.fullAddress !== undefined ? { fullAddress: String(input.fullAddress).trim() } : {}),
        ...(input.visitReason !== undefined ? { visitReason: String(input.visitReason).trim() } : {}),
        ...(input.visitDate !== undefined ? { visitDate: String(input.visitDate) } : {}),
        ...(input.startTime !== undefined ? { startTime: String(input.startTime).trim() } : {}),
        ...(input.endTime !== undefined ? { endTime: String(input.endTime).trim() } : {}),
        ownerUserId,
        ownerName,
        ...(input.peopleMet !== undefined ? { peopleMet: String(input.peopleMet).trim() } : {}),
        ...(input.remarks !== undefined ? { remarks: String(input.remarks).trim() } : {}),
        status: nextStatus,
        outcome: nextOutcome,
        outcomeOverrideReason: nextOverride,
        ...(input.nextAction !== undefined ? { nextAction: String(input.nextAction).trim() } : {}),
        ...(input.nextFollowUpDate !== undefined
          ? { nextFollowUpDate: isIsoDate(input.nextFollowUpDate) ? String(input.nextFollowUpDate) : '' }
          : {}),
        ...(input.supportingNotes !== undefined ? { supportingNotes: String(input.supportingNotes).trim() } : {}),
        ...(input.productId !== undefined ? { productId: input.productId || null } : {}),
        ...(input.productName !== undefined ? { productName: String(input.productName).trim() } : {}),
        updatedByUserId: user.id,
        updatedByName: user.name,
      },
      include: { lead: { select: LEAD_SELECT } },
    });

    if (updated.leadId) {
      const oldParts: string[] = [];
      const newParts: string[] = [];
      const labels: string[] = [];
      if (nextStatus !== existing.status) {
        labels.push('status');
        oldParts.push(`Status: ${existing.status}`);
        newParts.push(`Status: ${nextStatus}`);
      }
      if (nextOutcome !== existing.outcome) {
        labels.push('outcome');
        oldParts.push(`Outcome: ${existing.outcome || '—'}`);
        newParts.push(`Outcome: ${nextOutcome || '—'}`);
      }
      if (updated.visitDate !== existing.visitDate || updated.startTime !== existing.startTime) {
        labels.push('schedule');
        oldParts.push(`${existing.visitDate}${existing.startTime ? ` ${existing.startTime}` : ''}`);
        newParts.push(`${updated.visitDate}${updated.startTime ? ` ${updated.startTime}` : ''}`);
      }
      if (updated.ownerName !== existing.ownerName) {
        labels.push('owner');
        oldParts.push(existing.ownerName || '—');
        newParts.push(updated.ownerName || '—');
      }
      if (updated.remarks !== existing.remarks) {
        labels.push('remarks');
        oldParts.push(existing.remarks || '—');
        newParts.push(updated.remarks || '—');
      }
      if (labels.length > 0) {
        const tz = await settingsService.getTimezone();
        const today = todayInTimezone(tz);
        await recordLeadActivity(prisma, {
          leadId: updated.leadId,
          at: today,
          by: user.name,
          ownerUserId: user.id,
          actorRole: user.role,
          ch: 'Visit',
          activityType: 'visit_updated',
          oldValue: oldParts.join(' · '),
          newValue: newParts.join(' · '),
          productName: updated.productName || updated.lead?.product || '',
          outcome: updated.outcome,
          nextActionDate: updated.nextFollowUpDate || updated.visitDate,
          sourceEventKey: `visit:update:${updated.id}:${updated.updatedAt.getTime()}`,
          text:
            nextStatus !== existing.status
              ? `Visit ${updated.visitCode} status changed ${existing.status} → ${nextStatus}${updated.outcome ? ` — Outcome: ${updated.outcome}` : ''}`
              : `Visit ${updated.visitCode} updated (${labels.join(', ')})`,
        });
      }
    }

    await auditService.log({
      event: nextStatus !== existing.status ? 'visit_status_changed' : 'visit_updated',
      module: 'visits',
      recordId: updated.id,
      actorUserId: user.id,
      actorEmail: user.email,
      previousValue: { status: existing.status, outcome: existing.outcome, visitDate: existing.visitDate, ownerName: existing.ownerName },
      newValue: { status: updated.status, outcome: updated.outcome, visitDate: updated.visitDate, ownerName: updated.ownerName },
      ipAddress,
    });

    return toVisitDTO(updated);
  },

  async getEventHistory(kind: 'meeting' | 'visit', id: string) {
    const moduleName = kind === 'meeting' ? 'meetings' : 'visits';
    return auditService.list(100, { module: moduleName, recordId: id });
  },

  // ---------------- UNIFIED CALENDAR ----------------
  async getCalendarEvents(
    user: PublicUserDTO,
    filters?: {
      eventType?: string;
      from?: string;
      to?: string;
      owner?: string;
      product?: string;
      status?: string;
    },
  ): Promise<{ today: string; events: CalendarEventDTO[] }> {
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const wantedType = filters?.eventType || 'all';
    const events: CalendarEventDTO[] = [];

    if (wantedType === 'all' || wantedType === 'meeting') {
      const meetings = await this.listMeetings(user, {
        owner: filters?.owner,
        product: filters?.product,
        status: filters?.status,
        from: filters?.from,
        to: filters?.to,
      });
      for (const m of meetings) {
        events.push({
          id: `meeting:${m.id}`,
          sourceId: m.id,
          eventCode: m.meetingCode,
          type: 'meeting',
          title: m.title,
          date: m.meetingDate,
          startTime: m.startTime,
          endTime: m.endTime,
          status: m.status,
          outcome: m.outcome,
          ownerName: m.ownerName,
          leadId: m.leadId,
          leadToken: m.leadToken,
          leadName: m.leadName,
          institutionName: m.institutionName,
          productName: m.productName,
          meetLink: m.meetLink,
          location: m.location || m.mode,
          remarks: m.remarks,
        });
      }
    }

    if (wantedType === 'all' || wantedType === 'visit') {
      const visits = await this.listVisits(user, {
        owner: filters?.owner,
        product: filters?.product,
        status: filters?.status,
        from: filters?.from,
        to: filters?.to,
      });
      for (const v of visits) {
        events.push({
          id: `visit:${v.id}`,
          sourceId: v.id,
          eventCode: v.visitCode,
          type: 'visit',
          title: v.title,
          date: v.visitDate,
          startTime: v.startTime,
          endTime: v.endTime,
          status: v.status,
          outcome: v.outcome,
          ownerName: v.ownerName,
          leadId: v.leadId,
          leadToken: v.leadToken,
          leadName: v.leadName,
          institutionName: v.institutionName,
          productName: v.productName,
          meetLink: '',
          location: [v.area, v.city].filter(Boolean).join(', ') || v.fullAddress,
          remarks: v.remarks,
        });
      }
    }

    if (wantedType === 'all' || wantedType === 'followup') {
      const leadWhere: Record<string, unknown> = { isArchived: false };
      if (user.role === 'executive') leadWhere.AND = [executiveLeadWhere(user)];
      else if (filters?.owner && filters.owner !== 'all') leadWhere.owner = filters.owner;
      if (filters?.product && filters.product !== 'all') leadWhere.product = filters.product;

      const fuWhere: Record<string, unknown> = { lead: leadWhere };
      if (filters?.from && isIsoDate(filters.from) && filters?.to && isIsoDate(filters.to)) {
        fuWhere.followUpDate = { gte: filters.from, lte: filters.to };
      } else if (filters?.from && isIsoDate(filters.from)) {
        fuWhere.followUpDate = { gte: filters.from };
      } else if (filters?.to && isIsoDate(filters.to)) {
        fuWhere.followUpDate = { lte: filters.to };
      }

      const followUps = await prisma.followUp.findMany({
        where: fuWhere,
        include: { lead: { select: LEAD_SELECT } },
      });

      const coveredLeadDates = new Set<string>();
      for (const f of followUps) {
        if (filters?.status && filters.status !== 'all' && f.status.toLowerCase() !== filters.status.toLowerCase()) {
          continue;
        }
        coveredLeadDates.add(`${f.leadId}:${f.followUpDate}`);
        events.push({
          id: `followup:${f.id}`,
          sourceId: f.id,
          eventCode: f.followUpCode,
          type: 'followup',
          title: `Follow-up: ${f.lead.name} (${f.method})`,
          date: f.followUpDate,
          startTime: f.followUpTime,
          endTime: '',
          status: f.status === 'completed' ? 'Completed' : f.status === 'cancelled' ? 'Cancelled' : f.followUpDate < today ? 'Overdue' : f.followUpDate === today ? 'Due Today' : 'Planned',
          outcome: f.outcome,
          ownerName: f.executiveName || f.lead.owner,
          leadId: f.leadId,
          leadToken: f.lead.token || f.leadId,
          leadName: f.lead.name,
          institutionName: f.lead.institute,
          productName: f.lead.product,
          meetLink: '',
          location: f.method,
          remarks: f.remarks,
        });
      }

      // Include legacy Lead.nextFollowUp entries only if not already covered by a FollowUp record
      if (!filters?.status || filters.status === 'all') {
        const legacyLeads = await prisma.lead.findMany({
          where: {
            ...leadWhere,
            nextFollowUp: { not: '' },
            status: { notIn: ['Won', 'Not interested', 'Invalid'] },
          },
          select: LEAD_SELECT,
        });
        const legacyExtra = await prisma.lead.findMany({
          where: { id: { in: legacyLeads.map((l) => l.id) } },
          select: { id: true, nextFollowUp: true },
        });
        const nfuMap = new Map(legacyExtra.map((x) => [x.id, x.nextFollowUp]));
        for (const l of legacyLeads) {
          const d = (nfuMap.get(l.id) || '').slice(0, 10);
          if (!d || !isIsoDate(d)) continue;
          if (filters?.from && isIsoDate(filters.from) && d < filters.from) continue;
          if (filters?.to && isIsoDate(filters.to) && d > filters.to) continue;
          if (coveredLeadDates.has(`${l.id}:${d}`)) continue;
          events.push({
            id: `legacy-fu:${l.id}:${d}`,
            sourceId: l.id,
            eventCode: l.token || l.id,
            type: 'followup',
            title: `Follow-up: ${l.name}`,
            date: d,
            startTime: '',
            endTime: '',
            status: d < today ? 'Overdue' : d === today ? 'Due Today' : 'Planned',
            outcome: '',
            ownerName: l.owner,
            leadId: l.id,
            leadToken: l.token || l.id,
            leadName: l.name,
            institutionName: l.institute,
            productName: l.product,
            meetLink: '',
            location: 'Lead register follow-up',
            remarks: 'Scheduled from Lead record next follow-up date',
            isLegacyFallback: true,
          });
        }
      }
    }

    events.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });

    return { today, events };
  },

  // ---------------- SUPER ADMIN OVERSIGHT SUMMARY ----------------
  async getOversightSummary(user: PublicUserDTO) {
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const [meetings, visits] = await Promise.all([
      this.listMeetings(user),
      this.listVisits(user),
    ]);

    const openStatuses = new Set(['Planned', 'Confirmed', 'Rescheduled']);
    const execMap = new Map<string, {
      ownerName: string;
      meetingsUpcoming: number;
      meetingsCompleted: number;
      meetingsMissedOrCancelled: number;
      visitsUpcoming: number;
      visitsCompleted: number;
      visitsMissedOrCancelled: number;
      missingOutcomes: number;
    }>();

    const ensureExec = (name: string) => {
      const key = name || 'Unassigned';
      if (!execMap.has(key)) {
        execMap.set(key, {
          ownerName: key,
          meetingsUpcoming: 0,
          meetingsCompleted: 0,
          meetingsMissedOrCancelled: 0,
          visitsUpcoming: 0,
          visitsCompleted: 0,
          visitsMissedOrCancelled: 0,
          missingOutcomes: 0,
        });
      }
      return execMap.get(key)!;
    };

    for (const m of meetings) {
      const row = ensureExec(m.ownerName);
      if (openStatuses.has(m.status) && m.meetingDate >= today) row.meetingsUpcoming++;
      else if (m.status === 'Completed') {
        row.meetingsCompleted++;
        if (!m.outcome) row.missingOutcomes++;
      } else if (m.status === 'Missed' || m.status === 'Cancelled') row.meetingsMissedOrCancelled++;
    }

    for (const v of visits) {
      const row = ensureExec(v.ownerName);
      if (openStatuses.has(v.status) && v.visitDate >= today) row.visitsUpcoming++;
      else if (v.status === 'Completed') {
        row.visitsCompleted++;
        if (!v.outcome) row.missingOutcomes++;
      } else if (v.status === 'Missed' || v.status === 'Cancelled') row.visitsMissedOrCancelled++;
    }

    return {
      today,
      totals: {
        meetingsTotal: meetings.length,
        meetingsUpcoming: meetings.filter((m) => openStatuses.has(m.status) && m.meetingDate >= today).length,
        meetingsCompleted: meetings.filter((m) => m.status === 'Completed').length,
        meetingsCancelledRescheduledMissed: meetings.filter((m) => ['Cancelled', 'Rescheduled', 'Missed'].includes(m.status)).length,
        visitsTotal: visits.length,
        visitsUpcoming: visits.filter((v) => openStatuses.has(v.status) && v.visitDate >= today).length,
        visitsCompleted: visits.filter((v) => v.status === 'Completed').length,
        visitsCancelledRescheduledMissed: visits.filter((v) => ['Cancelled', 'Rescheduled', 'Missed'].includes(v.status)).length,
        missingOutcomes:
          meetings.filter((m) => m.status === 'Completed' && !m.outcome).length +
          visits.filter((v) => v.status === 'Completed' && !v.outcome).length,
      },
      byExecutive: Array.from(execMap.values()).sort((a, b) => a.ownerName.localeCompare(b.ownerName)),
    };
  },
};
