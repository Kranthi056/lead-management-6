import { Router } from 'express';
import { prisma } from '../lib/prisma.ts';
import { classifyFollowUp, todayInTimezone } from '../lib/businessRules.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { executiveLeadWhere } from '../lib/leadScope.ts';
import { settingsService } from '../services/settingsService.ts';

export const executiveRouter = Router();

executiveRouter.use(requireAuth, requireRole('executive'));

const CLOSED_STATUSES = new Set(['Won', 'Not interested', 'Invalid']);
const LOST_STATUSES = new Set(['Not interested', 'Invalid']);
const QUALIFIED_STATUSES = new Set(['Interested', 'Demo scheduled', 'Proposal sent', 'Won']);
const OUTBOUND_CHANNELS = new Set(['Call', 'WhatsApp', 'Email', 'Meeting', 'Demo', 'Visit']);
const OPEN_SCHEDULE_STATUSES = new Set(['Planned', 'Confirmed', 'Rescheduled']);

function parseDateDaysAgo(todayStr: string, days: number): string {
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - (days - 1));
  return dt.toISOString().slice(0, 10);
}

function sortBreakdown(map: Map<string, number>) {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

executiveRouter.get('/overview', async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const tz = await settingsService.getTimezone();
    const todayStr = todayInTimezone(tz);

    // Strictly scoped to the authenticated executive — ignores any owner query parameter.
    const range = typeof req.query.range === 'string' ? req.query.range.trim() : 'all';
    const from = typeof req.query.from === 'string' ? req.query.from.trim().slice(0, 10) : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim().slice(0, 10) : '';
    const product = typeof req.query.product === 'string' ? req.query.product.trim() : '';
    const source = typeof req.query.source === 'string' ? req.query.source.trim() : '';
    const campaign = typeof req.query.campaign === 'string' ? req.query.campaign.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const [allMyLeads, myAuditEvents, activeProducts, myFollowUps, myMeetings, myVisits] = await Promise.all([
      prisma.lead.findMany({
        where: {
          AND: [{ isArchived: false }, executiveLeadWhere(user)],
        },
        include: {
          activities: {
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.authAuditLog.findMany({
        where: {
          actorUserId: user.id,
          module: { in: ['leads', 'sheets', 'followups', 'meetings', 'visits', 'activities'] },
          event: {
            in: [
              'lead_created',
              'lead_assigned',
              'lead_status_changed',
              'lead_activity_logged',
              'lead_updated',
              'manual_sheet_created',
              'manual_sheet_updated',
              'followup_created',
              'followup_completed',
              'meeting_created',
              'meeting_status_changed',
              'visit_created',
              'visit_status_changed',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.product.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      prisma.followUp.findMany({
        where: { lead: { AND: [{ isArchived: false }, executiveLeadWhere(user)] } },
        select: { id: true, leadId: true, followUpDate: true, status: true },
      }),
      prisma.meeting.findMany({
        where: {
          OR: [
            { ownerUserId: user.id },
            { ownerName: user.name },
            { lead: executiveLeadWhere(user) },
          ],
        },
        select: { id: true, meetingDate: true, status: true, productName: true },
      }),
      prisma.visit.findMany({
        where: {
          OR: [
            { ownerUserId: user.id },
            { ownerName: user.name },
            { lead: executiveLeadWhere(user) },
          ],
        },
        select: { id: true, visitDate: true, status: true, productName: true },
      }),
    ]);

    // Derive filter options ONLY from this executive's own records + active product catalog
    const productSet = new Set(activeProducts.map((p) => p.name));
    const sourceSet = new Set<string>();
    const campaignSet = new Set<string>();
    const statusSet = new Set<string>();
    for (const l of allMyLeads) {
      if (l.product) productSet.add(l.product);
      if (l.source) sourceSet.add(l.source);
      if (l.campaign) campaignSet.add(l.campaign);
      if (l.status) statusSet.add(l.status);
    }

    const filteredLeads = allMyLeads.filter((l) => {
      if (range && range !== 'all') {
        const d = (l.enquiryDate || '').slice(0, 10);
        if (!d) return false;
        if (range === 'custom') {
          if (from && d < from) return false;
          if (to && d > to) return false;
        } else {
          const days = Number(range);
          if (Number.isFinite(days) && days > 0) {
            const minDate = parseDateDaysAgo(todayStr, days);
            if (d < minDate || d > todayStr) return false;
          }
        }
      }
      if (product && l.product !== product) return false;
      if (source && l.source !== source) return false;
      if (campaign && l.campaign !== campaign) return false;
      if (status && l.status !== status) return false;
      return true;
    });

    const isLeadOpen = (l: { status: string }) => !CLOSED_STATUSES.has(l.status);

    let newCount = 0;
    let contactedCount = 0;
    let interestedCount = 0;
    let wonCount = 0;
    let lostCount = 0;
    let followUpDueToday = 0;
    let followUpOverdue = 0;
    let followUpUpcoming = 0;
    let followUpNone = 0;
    let contactedEverCount = 0;
    let qualifiedCount = 0;

    const byStatusMap = new Map<string, number>();
    const byProductMap = new Map<string, number>();
    const bySourceMap = new Map<string, number>();
    const byCampaignMap = new Map<string, number>();

    const leadActivities: Array<{
      id: string;
      leadId: string | null;
      leadName: string;
      leadToken: string;
      channel: string;
      status: string | null;
      text: string;
      by: string;
      date: string;
      timestamp: string;
      kind: 'activity' | 'audit';
    }> = [];

    let followUpsCompleted = 0;

    for (const l of filteredLeads) {
      if (l.status === 'New') newCount++;
      if (l.status === 'Contacted') contactedCount++;
      if (l.status === 'Interested') interestedCount++;
      if (l.status === 'Won') wonCount++;
      if (LOST_STATUSES.has(l.status)) lostCount++;
      if (QUALIFIED_STATUSES.has(l.status)) qualifiedCount++;

      const hasOutbound = l.activities.some(
        (a) => OUTBOUND_CHANNELS.has(a.ch) && (a.by === user.name || !a.by),
      );
      if (l.status !== 'New' || hasOutbound) {
        contactedEverCount++;
      }

      const fuClass = classifyFollowUp(l.nextFollowUp, isLeadOpen(l), todayStr);
      if (fuClass === 'due_today') followUpDueToday++;
      else if (fuClass === 'overdue') followUpOverdue++;
      else if (fuClass === 'upcoming') followUpUpcoming++;
      else if (fuClass === 'none') followUpNone++;

      byStatusMap.set(l.status || 'Unspecified', (byStatusMap.get(l.status || 'Unspecified') || 0) + 1);
      byProductMap.set(l.product || 'Unspecified', (byProductMap.get(l.product || 'Unspecified') || 0) + 1);
      bySourceMap.set(l.source || 'Unspecified', (bySourceMap.get(l.source || 'Unspecified') || 0) + 1);
      byCampaignMap.set(l.campaign || 'Unspecified', (byCampaignMap.get(l.campaign || 'Unspecified') || 0) + 1);

      for (const a of l.activities) {
        const isMine = a.by === user.name || (!a.by && l.owner === user.name);
        if (isMine && OUTBOUND_CHANNELS.has(a.ch)) {
          followUpsCompleted++;
        }
        if (isMine) {
          leadActivities.push({
            id: a.id,
            leadId: l.id,
            leadName: l.name,
            leadToken: l.token || '',
            channel: a.ch || 'Update',
            status: a.st ?? null,
            text: a.text,
            by: a.by || user.name,
            date: a.at,
            timestamp: a.createdAt.toISOString(),
            kind: 'activity',
          });
        }
      }
    }

    // Merge real audit entries that don't duplicate lead activity rows
    const leadMap = new Map(allMyLeads.map((l) => [l.id, l]));
    for (const ev of myAuditEvents) {
      if (ev.event === 'lead_activity_logged') continue; // already shown via Activity table
      const lead = ev.module === 'leads' ? leadMap.get(ev.recordId) : undefined;
      let text = ev.event.replace(/_/g, ' ');
      let channel = ev.module === 'sheets' ? 'Sheet' : 'System';
      if (ev.event === 'lead_created') {
        text = lead ? `Created lead ${lead.name}` : 'Created new lead';
        channel = 'Created';
      } else if (ev.event === 'lead_assigned') {
        text = lead ? `Lead assigned: ${lead.name}` : 'Lead assigned';
        channel = 'Assigned';
      } else if (ev.event === 'lead_status_changed') {
        text = lead ? `Status updated on ${lead.name}` : 'Lead status updated';
        channel = 'Status';
      } else if (ev.event === 'lead_updated') {
        text = lead ? `Updated details for ${lead.name}` : 'Lead updated';
        channel = 'Updated';
      } else if (ev.event === 'manual_sheet_created') {
        text = 'Created manual sheet';
        channel = 'Sheet';
      } else if (ev.event === 'manual_sheet_updated') {
        text = 'Updated manual sheet';
        channel = 'Sheet';
      }

      leadActivities.push({
        id: `audit-${ev.id}`,
        leadId: lead?.id ?? null,
        leadName: lead?.name || '',
        leadToken: lead?.token || '',
        channel,
        status: lead?.status ?? null,
        text,
        by: user.name,
        date: ev.createdAt.toISOString().slice(0, 10),
        timestamp: ev.createdAt.toISOString(),
        kind: 'audit',
      });
    }

    leadActivities.sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));

    const toLeadRow = (l: (typeof filteredLeads)[number]) => ({
      id: l.id,
      token: l.token || '',
      name: l.name,
      institute: l.institute || '',
      phone: l.phone || '',
      product: l.product || '',
      source: l.source || '',
      campaign: l.campaign || '',
      status: l.status,
      nextFollowUp: l.nextFollowUp || '',
      enquiryDate: l.enquiryDate || '',
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
    });

    const recentlyAssigned = [...filteredLeads]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
      .slice(0, 6)
      .map(toLeadRow);

    const recentlyUpdated = [...filteredLeads]
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
      .slice(0, 6)
      .map(toLeadRow);

    // Reconcile follow-up counts from central FollowUp table (with legacy Lead.nextFollowUp fallback for leads without FollowUp records)
    const filteredLeadIds = new Set(filteredLeads.map((l) => l.id));
    const leadIdsWithFollowUp = new Set<string>();
    let realFuOverdue = 0;
    let realFuDueToday = 0;
    let realFuUpcoming = 0;
    let realFuCompleted = 0;
    for (const f of myFollowUps) {
      if (!filteredLeadIds.has(f.leadId)) continue;
      leadIdsWithFollowUp.add(f.leadId);
      if (f.status === 'completed') realFuCompleted++;
      else if (f.status === 'scheduled') {
        if (f.followUpDate < todayStr) realFuOverdue++;
        else if (f.followUpDate === todayStr) realFuDueToday++;
        else realFuUpcoming++;
      }
    }
    let realFuNone = 0;
    for (const l of filteredLeads) {
      if (leadIdsWithFollowUp.has(l.id)) continue;
      if (!isLeadOpen(l)) continue;
      const fuClass = classifyFollowUp(l.nextFollowUp, true, todayStr);
      if (fuClass === 'due_today') realFuDueToday++;
      else if (fuClass === 'overdue') realFuOverdue++;
      else if (fuClass === 'upcoming') realFuUpcoming++;
      else if (fuClass === 'none') realFuNone++;
    }

    const pendingFollowUps = realFuOverdue + realFuDueToday + realFuUpcoming;
    const upcomingMeetingsCount = myMeetings.filter(
      (m) =>
        OPEN_SCHEDULE_STATUSES.has(m.status) &&
        m.meetingDate >= todayStr &&
        (!product || m.productName === product),
    ).length;
    const upcomingVisitsCount = myVisits.filter(
      (v) =>
        OPEN_SCHEDULE_STATUSES.has(v.status) &&
        v.visitDate >= todayStr &&
        (!product || v.productName === product),
    ).length;

    res.json({
      today: todayStr,
      timezone: tz,
      executiveName: user.name,
      cards: {
        totalAssigned: filteredLeads.length,
        newLeads: newCount,
        contactedLeads: contactedCount,
        interestedLeads: interestedCount,
        wonLeads: wonCount,
        lostLeads: lostCount,
        pendingFollowUps,
        dueTodayFollowUps: realFuDueToday,
        overdueFollowUps: realFuOverdue,
        completedFollowUps: realFuCompleted,
        upcomingMeetings: upcomingMeetingsCount,
        upcomingVisits: upcomingVisitsCount,
      },
      followUpSummary: {
        dueToday: realFuDueToday,
        upcoming: realFuUpcoming,
        overdue: realFuOverdue,
        completed: realFuCompleted,
        noFollowUp: realFuNone,
      },
      breakdowns: {
        byStatus: sortBreakdown(byStatusMap),
        byProduct: sortBreakdown(byProductMap),
        bySource: sortBreakdown(bySourceMap),
        byCampaign: sortBreakdown(byCampaignMap),
      },
      recentlyAssigned,
      recentlyUpdated,
      recentActivities: leadActivities.slice(0, 15),
      personalPerformance: {
        leadsAssigned: filteredLeads.length,
        leadsContacted: contactedEverCount,
        leadsInterested: qualifiedCount,
        leadsWon: wonCount,
        followUpsCompleted: realFuCompleted || followUpsCompleted,
        pendingFollowUps,
      },
      filterOptions: {
        products: [...productSet].sort(),
        sources: [...sourceSet].sort(),
        campaigns: [...campaignSet].sort(),
        statuses: [...statusSet].sort(),
      },
      upcomingModules: {
        meetings: true,
        visits: true,
        calendar: true,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
