import { classifyFollowUp } from './businessRules';
import { CLOSED_STATUSES, PIPELINE_COLUMNS, QUALIFIED_STATUSES, STATUS_COLOR_HEX, STATUS_NAMES } from './config';
import type { Lead, LeadNote, TeamMember } from './types';
import {
  addDays,
  computeDupSet,
  dayDiff,
  firstContactDays,
  fmtD,
  isOpen,
  leadVal,
  median,
  outcome,
  phoneKey,
  today,
  ymd,
} from './utils';

export function isWebsiteEnquiry(l: Lead): boolean {
  const s = (l.source || '').toLowerCase();
  return s === 'website contact form' || s === 'demo request';
}

export function isSeoAttributedLead(l: Lead): boolean {
  if (isWebsiteEnquiry(l)) return true;
  const s = (l.source || '').toLowerCase();
  const c = (l.campaign || '').toLowerCase();
  if (/\b(seo|organic|search\s*engine)\b/.test(s)) return true;
  if (/\b(seo|organic|website|blog|accreditation series)\b/.test(c)) return true;
  return false;
}

export function computeOrgSummary(leads: Lead[]) {
  const t = today();
  const total = leads.length;
  const fresh = leads.filter((l) => l.status === 'New').length;
  const open = leads.filter(isOpen).length;
  const running = leads.filter((l) => outcome(l) === 'Running').length;
  const won = leads.filter((l) => l.status === 'Won').length;
  const closed = leads.filter((l) => outcome(l) === 'Closed').length;
  const qualified = leads.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length;
  const overdue = leads.filter((l) => classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'overdue').length;
  const dueToday = leads.filter((l) => classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'due_today').length;
  const upcoming7 = leads.filter(
    (l) =>
      classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'upcoming' &&
      l.nextFollowUp <= addDays(t, 7),
  ).length;
  const unassigned = leads.filter((l) => !l.owner).length;
  const noFollowUp = leads.filter(
    (l) => classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'none' && l.status !== 'New',
  ).length;
  const pipelineValue = leads.filter(isOpen).reduce((a, l) => a + leadVal(l), 0);
  const wonValue = leads.filter((l) => l.status === 'Won').reduce((a, l) => a + leadVal(l), 0);
  const rt = leads
    .map(firstContactDays)
    .filter((x): x is number => x != null);
  const medResp = median(rt);
  const convRate = total ? Math.round((won / total) * 100) : null;

  return {
    total,
    fresh,
    open,
    running,
    won,
    closed,
    qualified,
    overdue,
    dueToday,
    upcoming7,
    unassigned,
    noFollowUp,
    pipelineValue,
    wonValue,
    medResp,
    convRate,
  };
}

export interface CampaignMetricRow {
  name: string;
  leads: number;
  assigned: number;
  qualified: number;
  won: number;
  convRate: number | null;
  wonValue: number;
  isSeo: boolean;
}

export function computeCampaignStats(leads: Lead[]): CampaignMetricRow[] {
  const map = new Map<string, {
    name: string;
    leads: number;
    assigned: number;
    qualified: number;
    won: number;
    wonValue: number;
    seoHits: number;
  }>();

  for (const l of leads) {
    const raw = (l.campaign || '').trim();
    const key = raw || '(no campaign)';
    const e = map.get(key) ?? {
      name: key,
      leads: 0,
      assigned: 0,
      qualified: 0,
      won: 0,
      wonValue: 0,
      seoHits: 0,
    };
    e.leads++;
    if (l.owner) e.assigned++;
    if (QUALIFIED_STATUSES.includes(l.status)) e.qualified++;
    if (l.status === 'Won') {
      e.won++;
      e.wonValue += leadVal(l);
    }
    if (isSeoAttributedLead(l)) e.seoHits++;
    map.set(key, e);
  }

  return [...map.values()]
    .map((e) => ({
      name: e.name,
      leads: e.leads,
      assigned: e.assigned,
      qualified: e.qualified,
      won: e.won,
      convRate: e.leads ? Math.round((e.won / e.leads) * 100) : null,
      wonValue: e.wonValue,
      isSeo: e.seoHits > 0 && e.seoHits >= e.leads * 0.5,
    }))
    .sort((a, b) => b.leads - a.leads);
}

export interface OwnerWorkloadRow {
  name: string;
  total: number;
  open: number;
  onTrack: number;
  pendingToday: number;
  overdue: number;
  won: number;
  convRate: number | null;
  activities30d: number;
  wonValue: number;
}

export function computeOwnerWorkload(leads: Lead[], team: TeamMember[] = []): OwnerWorkloadRow[] {
  const t = today();
  const since30 = addDays(t, -29);
  const names = new Set<string>(team.filter((m) => m.active !== false).map((m) => m.name));
  for (const l of leads) names.add(l.owner || 'Unassigned');

  const actCount = new Map<string, number>();
  for (const l of leads) {
    for (const n of l.notes || []) {
      if (n.by && n.ch !== 'Enquiry' && (n.at || '').slice(0, 10) >= since30) {
        actCount.set(n.by, (actCount.get(n.by) || 0) + 1);
      }
    }
  }

  return [...names]
    .filter(Boolean)
    .map((name) => {
      const ls = leads.filter((l) => (l.owner || 'Unassigned') === name);
      const openLeads = ls.filter(isOpen);
      const overdue = openLeads.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'overdue').length;
      const pendingToday = openLeads.filter((l) => classifyFollowUp(l.nextFollowUp, true, t) === 'due_today').length;
      const won = ls.filter((l) => l.status === 'Won').length;
      return {
        name,
        total: ls.length,
        open: openLeads.length,
        onTrack: Math.max(0, openLeads.length - overdue),
        pendingToday,
        overdue,
        won,
        convRate: ls.length ? Math.round((won / ls.length) * 100) : null,
        activities30d: actCount.get(name) || 0,
        wonValue: ls.filter((l) => l.status === 'Won').reduce((a, l) => a + leadVal(l), 0),
      };
    })
    .filter((r) => r.total > 0 || team.some((m) => m.name === r.name && m.active !== false))
    .sort((a, b) => b.open - a.open || b.total - a.total);
}

export function computeDataQuality(leads: Lead[]) {
  const dupSet = computeDupSet(leads);
  const total = leads.length;
  const attributed = leads.filter((l) => l.source && l.campaign).length;
  const completeness = total ? Math.round((attributed / total) * 100) : null;
  return {
    completeness,
    checks: [
      {
        special: 'dupes',
        label: 'Possible duplicates',
        detail: 'Same phone or email',
        count: leads.filter((l) => dupSet.has(l.id)).length,
        critical: true,
      },
      {
        special: 'nophone',
        label: 'Missing phone number',
        detail: 'No contact number stored',
        count: leads.filter((l) => !phoneKey(l.phone)).length,
      },
      {
        special: 'badphone',
        label: 'Short phone numbers',
        detail: 'Fewer than 10 digits',
        count: leads.filter((l) => phoneKey(l.phone) && phoneKey(l.phone).length < 10).length,
      },
      {
        special: 'noemail',
        label: 'Missing email address',
        detail: 'Neither personal nor work email',
        count: leads.filter((l) => !l.email && !l.workEmail).length,
      },
      {
        special: 'nosrc',
        label: 'Missing source or campaign',
        detail: 'Incomplete attribution data',
        count: leads.filter((l) => !l.source || !l.campaign).length,
      },
      {
        special: 'nofu',
        label: 'No follow-up date set',
        detail: 'Open leads excluding New',
        count: leads.filter(
          (l) => classifyFollowUp(l.nextFollowUp, isOpen(l), today()) === 'none' && l.status !== 'New',
        ).length,
      },
    ],
    missingOwner: leads.filter((l) => !l.owner).length,
    missingSource: leads.filter((l) => !l.source).length,
    missingStatus: leads.filter((l) => !l.status).length,
  };
}

export interface ActivityFeedItem {
  id: string;
  leadId: string;
  leadName: string;
  leadToken: string;
  note: LeadNote;
}

export function computeRecentActivities(leads: Lead[], limit = 12): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const l of leads) {
    for (let i = 0; i < (l.notes || []).length; i++) {
      const note = l.notes[i];
      items.push({
        id: note.id || `${l.id}-${i}`,
        leadId: l.id,
        leadName: l.name || '(no name)',
        leadToken: l.token,
        note,
      });
    }
  }
  return items
    .sort((a, b) => {
      const ad = a.note.at || '';
      const bd = b.note.at || '';
      return ad < bd ? 1 : ad > bd ? -1 : 0;
    })
    .slice(0, limit);
}

export function computeWeeklyTrend(leads: Lead[], weeks = 12) {
  const map = new Map<string, { key: string; label: string; leads: number; won: number; seo: number; other: number }>();
  for (const l of leads) {
    if (!l.enquiryDate) continue;
    const [y, m, d] = l.enquiryDate.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    const key = ymd(dt);
    const e = map.get(key) ?? {
      key,
      label: fmtD(key).slice(0, 6),
      leads: 0,
      won: 0,
      seo: 0,
      other: 0,
    };
    e.leads++;
    if (l.status === 'Won') e.won++;
    if (isSeoAttributedLead(l)) e.seo++;
    else e.other++;
    map.set(key, e);
  }
  return [...map.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).slice(-weeks);
}

export function computeMonthlyTrend(leads: Lead[], months = 6) {
  const t = today();
  const [cy, cm] = t.split('-').map(Number);
  const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const buckets = Array.from({ length: months }, (_, i) => {
    const d = new Date(cy, cm - 1 - (months - 1 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return {
      key,
      label: `${labels[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      leads: 0,
      won: 0,
      seo: 0,
    };
  });
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const l of leads) {
    const mk = (l.enquiryDate || '').slice(0, 7);
    const b = byKey.get(mk);
    if (!b) continue;
    b.leads++;
    if (l.status === 'Won') b.won++;
    if (isSeoAttributedLead(l)) b.seo++;
  }
  return buckets;
}

export function computeStageDistribution(leads: Lead[]) {
  return PIPELINE_COLUMNS.map(([col, statuses]) => {
    const ls = leads.filter((l) => statuses.includes(l.status));
    return {
      col,
      count: ls.length,
      value: ls.reduce((a, l) => a + leadVal(l), 0),
      isWon: col === 'Won',
      isClosed: statuses.every((s) => CLOSED_STATUSES.includes(s)),
    };
  });
}

export function computeStatusDistribution(leads: Lead[]) {
  return STATUS_NAMES.map((s) => ({
    name: s,
    value: leads.filter((l) => l.status === s).length,
    color: STATUS_COLOR_HEX[s] || '#64748b',
  })).filter((r) => r.value > 0);
}

export function computeSeoStats(leads: Lead[]) {
  const t = today();
  const websiteLeads = leads.filter(isWebsiteEnquiry);
  const seoLeads = leads.filter(isSeoAttributedLead);
  const nonSeoLeads = leads.filter((l) => !isSeoAttributedLead(l));

  const seoAssigned = seoLeads.filter((l) => Boolean(l.owner)).length;
  const seoQualified = seoLeads.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length;
  const seoWon = seoLeads.filter((l) => l.status === 'Won').length;
  const seoUnqualified = seoLeads.filter((l) => l.status === 'Not interested' || l.status === 'Invalid').length;
  const seoPending = seoLeads.filter((l) => isOpen(l) && !QUALIFIED_STATUSES.includes(l.status)).length;
  const seoOverdue = seoLeads.filter((l) => classifyFollowUp(l.nextFollowUp, isOpen(l), t) === 'overdue').length;
  const seoConvRate = seoLeads.length ? Math.round((seoWon / seoLeads.length) * 100) : null;

  const nonSeoWon = nonSeoLeads.filter((l) => l.status === 'Won').length;
  const nonSeoConvRate = nonSeoLeads.length ? Math.round((nonSeoWon / nonSeoLeads.length) * 100) : null;

  const formSubmissions = leads.filter((l) => l.source === 'Website contact form').length;
  const demoRequests = leads.filter((l) => l.source === 'Demo request').length;

  const seoShare = leads.length ? Math.round((seoLeads.length / leads.length) * 100) : null;

  // SEO campaign tracking strictly from CRM records
  const seoCampaigns = computeCampaignStats(seoLeads).filter((c) => c.name !== '(no campaign)');

  // Last 30 days vs previous 30 days organic comparison
  const d30 = addDays(t, -29);
  const d60 = addDays(t, -59);
  const last30 = seoLeads.filter((l) => (l.enquiryDate || '').slice(0, 10) >= d30).length;
  const prev30 = seoLeads.filter((l) => {
    const d = (l.enquiryDate || '').slice(0, 10);
    return d >= d60 && d < d30;
  }).length;
  const openSeo = seoLeads.filter(isOpen);
  const avgDaysOpen = openSeo.length
    ? Math.round(
        openSeo.reduce((acc, l) => acc + (l.enquiryDate ? Math.max(0, dayDiff(l.enquiryDate, t)) : 0), 0) /
          openSeo.length,
      )
    : null;

  return {
    websiteLeads,
    seoLeads,
    nonSeoLeads,
    formSubmissions,
    demoRequests,
    seoAssigned,
    seoQualified,
    seoWon,
    seoUnqualified,
    seoPending,
    seoOverdue,
    seoConvRate,
    nonSeoWon,
    nonSeoConvRate,
    seoShare,
    seoCampaigns,
    last30,
    prev30,
    avgDaysOpen,
    comparison: [
      { name: 'SEO / Website', Leads: seoLeads.length, Qualified: seoQualified, Won: seoWon, convRate: seoConvRate },
      { name: 'Other Channels', Leads: nonSeoLeads.length, Qualified: nonSeoLeads.filter((l) => QUALIFIED_STATUSES.includes(l.status)).length, Won: nonSeoWon, convRate: nonSeoConvRate },
    ],
  };
}
