import { prisma } from '../lib/prisma.ts';
import { dateRangeForPeriod, todayInTimezone } from '../lib/businessRules.ts';
import { settingsService } from './settingsService.ts';

const QUALIFYING_CONTACT_CHANNELS = new Set(['Call', 'WhatsApp', 'Email', 'Meeting', 'Demo', 'Visit', 'Other']);
const LOST_STATUSES = new Set(['Not interested', 'Invalid']);

export interface PerformanceFilters {
  period?: string;
  from?: string;
  to?: string;
  executive?: string;
  product?: string;
  campaign?: string;
  sheetId?: string;
  status?: string;
}

export interface ExecutivePerformanceMetrics {
  ownerName: string;
  totalAssignedLeads: number;
  newLeads: number;
  contactedLeads: number;
  interestedLeads: number;
  notInterestedLeads: number;
  wonLeads: number;
  lostLeads: number;
  totalFollowUps: number;
  completedFollowUps: number;
  pendingFollowUps: number;
  overdueFollowUps: number;
  meetingsScheduled: number;
  meetingsCompleted: number;
  visitsScheduled: number;
  visitsCompleted: number;
  leadsConverted: number;
  conversionRate: number;
}

export const METRIC_DEFINITIONS: Array<{ key: string; label: string; formula: string; dateBasis: string }> = [
  { key: 'totalAssignedLeads', label: 'Total Assigned Leads', formula: 'Count of distinct non-archived central Leads assigned to the executive (never double-counted across multiple sheet references).', dateBasis: 'All currently assigned leads in filter scope' },
  { key: 'newLeads', label: 'New Leads', formula: 'Distinct assigned leads currently in status "New".', dateBasis: 'Current lead status' },
  { key: 'contactedLeads', label: 'Contacted Leads', formula: 'Distinct assigned leads with at least one logged outreach activity (Call/WhatsApp/Email/Meeting/Demo/Visit/Other) during the selected date range.', dateBasis: 'Activity date (at) within range' },
  { key: 'interestedLeads', label: 'Interested Leads', formula: 'Distinct assigned leads currently in status "Interested".', dateBasis: 'Current lead status' },
  { key: 'notInterestedLeads', label: 'Not Interested Leads', formula: 'Distinct assigned leads currently in status "Not interested".', dateBasis: 'Current lead status' },
  { key: 'wonLeads', label: 'Won Leads / Leads Converted', formula: 'Distinct assigned leads currently in status "Won" whose won date (or updated/enquiry date if legacy) falls within the selected range.', dateBasis: 'wonAt (fallback: enquiryDate) within range' },
  { key: 'lostLeads', label: 'Lost Leads', formula: 'Distinct assigned leads currently in closed lost statuses ("Not interested" or "Invalid").', dateBasis: 'Current lead status' },
  { key: 'totalFollowUps', label: 'Follow-ups (Total/Completed/Pending/Overdue)', formula: 'From central FollowUp records linked to distinct assigned leads. Overdue = status "scheduled" and followUpDate < today (today is never overdue).', dateBasis: 'followUpDate within selected range (Overdue evaluated against today)' },
  { key: 'meetings', label: 'Meetings Scheduled / Completed', formula: 'Central Meeting records owned by the executive (non-cancelled count = Scheduled; status "Completed" = Completed).', dateBasis: 'meetingDate within selected range' },
  { key: 'visits', label: 'Visits Scheduled / Completed', formula: 'Central Visit records owned by the executive (non-cancelled count = Scheduled; status "Completed" = Completed).', dateBasis: 'visitDate within selected range' },
  { key: 'conversionRate', label: 'Conversion Rate (%)', formula: '(Won Leads / Total Assigned Leads) × 100, using distinct Lead IDs (0.0% when denominator is 0).', dateBasis: 'Matches Won Leads & Total Assigned Leads' },
];

function computeMetricsForOwner(
  ownerName: string,
  leads: Array<{
    id: string;
    owner: string;
    status: string;
    enquiryDate: string;
    wonAt: Date | null;
    updatedAt: Date;
    activities: Array<{ at: string; ch: string }>;
    followUps: Array<{ id: string; status: string; followUpDate: string }>;
  }>,
  meetings: Array<{ ownerName: string; meetingDate: string; status: string }>,
  visits: Array<{ ownerName: string; visitDate: string; status: string }>,
  from: string,
  to: string,
  today: string,
): ExecutivePerformanceMetrics {
  const seenLeadIds = new Set<string>();
  const uniqueLeads = leads.filter((l) => {
    if (seenLeadIds.has(l.id)) return false;
    seenLeadIds.add(l.id);
    return true;
  });

  const totalAssignedLeads = uniqueLeads.length;
  const newLeads = uniqueLeads.filter((l) => l.status === 'New').length;
  const contactedLeads = uniqueLeads.filter((l) =>
    l.activities.some((a) => QUALIFYING_CONTACT_CHANNELS.has(a.ch || '') && a.at >= from && a.at <= to),
  ).length;
  const interestedLeads = uniqueLeads.filter((l) => l.status === 'Interested').length;
  const notInterestedLeads = uniqueLeads.filter((l) => l.status === 'Not interested').length;
  const lostLeads = uniqueLeads.filter((l) => LOST_STATUSES.has(l.status)).length;

  const wonLeads = uniqueLeads.filter((l) => {
    if (l.status !== 'Won') return false;
    const refDate = l.wonAt ? l.wonAt.toISOString().slice(0, 10) : (l.enquiryDate || l.updatedAt.toISOString().slice(0, 10));
    return refDate >= from && refDate <= to;
  }).length;

  let totalFollowUps = 0;
  let completedFollowUps = 0;
  let pendingFollowUps = 0;
  let overdueFollowUps = 0;
  for (const l of uniqueLeads) {
    for (const f of l.followUps) {
      if (f.followUpDate >= from && f.followUpDate <= to) {
        totalFollowUps++;
        if (f.status === 'completed') completedFollowUps++;
        else if (f.status === 'scheduled') {
          pendingFollowUps++;
          if (f.followUpDate < today) overdueFollowUps++;
        }
      } else if (f.status === 'scheduled' && f.followUpDate < today) {
        // Track still-open overdue follow-ups regardless of period? No, keep period strict and expose accurate overdue inside period
      }
    }
  }

  const ownerMeetings = meetings.filter(
    (m) => m.ownerName === ownerName && m.meetingDate >= from && m.meetingDate <= to,
  );
  const meetingsScheduled = ownerMeetings.filter((m) => m.status !== 'Cancelled').length;
  const meetingsCompleted = ownerMeetings.filter((m) => m.status === 'Completed').length;

  const ownerVisits = visits.filter(
    (v) => v.ownerName === ownerName && v.visitDate >= from && v.visitDate <= to,
  );
  const visitsScheduled = ownerVisits.filter((v) => v.status !== 'Cancelled').length;
  const visitsCompleted = ownerVisits.filter((v) => v.status === 'Completed').length;

  const conversionRate =
    totalAssignedLeads > 0 ? Math.round((wonLeads / totalAssignedLeads) * 1000) / 10 : 0;

  return {
    ownerName,
    totalAssignedLeads,
    newLeads,
    contactedLeads,
    interestedLeads,
    notInterestedLeads,
    wonLeads,
    lostLeads,
    totalFollowUps,
    completedFollowUps,
    pendingFollowUps,
    overdueFollowUps,
    meetingsScheduled,
    meetingsCompleted,
    visitsScheduled,
    visitsCompleted,
    leadsConverted: wonLeads,
    conversionRate,
  };
}

export const performanceService = {
  async compute(
    filters: PerformanceFilters,
    scopeOwnerName?: string,
  ) {
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const range = dateRangeForPeriod(filters.period || 'month', tz, filters.from, filters.to);

    const leadWhere: Record<string, unknown> = { isArchived: false };
    if (scopeOwnerName) {
      leadWhere.owner = scopeOwnerName;
    } else if (filters.executive && filters.executive !== 'all') {
      leadWhere.owner = filters.executive;
    }
    if (filters.product && filters.product !== 'all') leadWhere.product = filters.product;
    if (filters.campaign && filters.campaign !== 'all') leadWhere.campaign = filters.campaign;
    if (filters.status && filters.status !== 'all') leadWhere.status = filters.status;
    if (filters.sheetId && filters.sheetId !== 'all') {
      leadWhere.sheetReferences = {
        some: {
          OR: [{ sheetId: filters.sheetId }, { sheetName: filters.sheetId }],
        },
      };
    }

    const meetingWhere: Record<string, unknown> = {};
    const visitWhere: Record<string, unknown> = {};
    if (scopeOwnerName) {
      meetingWhere.ownerName = scopeOwnerName;
      visitWhere.ownerName = scopeOwnerName;
    } else if (filters.executive && filters.executive !== 'all') {
      meetingWhere.ownerName = filters.executive;
      visitWhere.ownerName = filters.executive;
    }
    if (filters.product && filters.product !== 'all') {
      meetingWhere.productName = filters.product;
      visitWhere.productName = filters.product;
    }

    const [leads, meetings, visits, activeExecutives] = await Promise.all([
      prisma.lead.findMany({
        where: leadWhere,
        select: {
          id: true,
          owner: true,
          status: true,
          enquiryDate: true,
          wonAt: true,
          updatedAt: true,
          activities: { select: { at: true, ch: true } },
          followUps: { select: { id: true, status: true, followUpDate: true } },
        },
      }),
      prisma.meeting.findMany({
        where: meetingWhere,
        select: { ownerName: true, meetingDate: true, status: true },
      }),
      prisma.visit.findMany({
        where: visitWhere,
        select: { ownerName: true, visitDate: true, status: true },
      }),
      scopeOwnerName
        ? Promise.resolve([{ name: scopeOwnerName }])
        : prisma.user.findMany({
            where: { role: 'executive', status: 'active' },
            select: { name: true },
            orderBy: { name: 'asc' },
          }),
    ]);

    const ownerSet = new Set<string>();
    if (scopeOwnerName) {
      ownerSet.add(scopeOwnerName);
    } else if (filters.executive && filters.executive !== 'all') {
      ownerSet.add(filters.executive);
    } else {
      for (const e of activeExecutives) ownerSet.add(e.name);
      for (const l of leads) if (l.owner) ownerSet.add(l.owner);
      for (const m of meetings) if (m.ownerName) ownerSet.add(m.ownerName);
      for (const v of visits) if (v.ownerName) ownerSet.add(v.ownerName);
    }

    const byExecutive = Array.from(ownerSet)
      .sort((a, b) => a.localeCompare(b))
      .map((ownerName) =>
        computeMetricsForOwner(
          ownerName,
          leads.filter((l) => l.owner === ownerName),
          meetings,
          visits,
          range.from,
          range.to,
          today,
        ),
      );

    // Overall totals computed strictly across DISTINCT leads (never double-counted)
    const totals = computeMetricsForOwner(
      scopeOwnerName || 'All Executives',
      leads,
      meetings.map((m) => ({ ...m, ownerName: scopeOwnerName || 'All Executives' })),
      visits.map((v) => ({ ...v, ownerName: scopeOwnerName || 'All Executives' })),
      range.from,
      range.to,
      today,
    );

    return {
      today,
      timezone: tz,
      range,
      totals,
      byExecutive,
      definitions: METRIC_DEFINITIONS,
    };
  },
};
