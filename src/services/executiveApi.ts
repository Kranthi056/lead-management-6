export interface ExecutiveOverviewResponse {
  today: string;
  timezone: string;
  executiveName: string;
  cards: {
    totalAssigned: number;
    newLeads: number;
    contactedLeads: number;
    interestedLeads: number;
    wonLeads: number;
    lostLeads: number;
    pendingFollowUps: number;
    dueTodayFollowUps: number;
    overdueFollowUps: number;
    upcomingMeetings: number | null;
    upcomingVisits: number | null;
  };
  followUpSummary: {
    dueToday: number;
    upcoming: number;
    overdue: number;
    noFollowUp: number;
  };
  breakdowns: {
    byStatus: Array<{ label: string; count: number }>;
    byProduct: Array<{ label: string; count: number }>;
    bySource: Array<{ label: string; count: number }>;
    byCampaign: Array<{ label: string; count: number }>;
  };
  recentlyAssigned: Array<{
    id: string;
    token: string;
    name: string;
    institute: string;
    phone: string;
    product: string;
    source: string;
    campaign: string;
    status: string;
    nextFollowUp: string;
    enquiryDate: string;
    createdAt: string;
    updatedAt: string;
  }>;
  recentlyUpdated: Array<{
    id: string;
    token: string;
    name: string;
    institute: string;
    phone: string;
    product: string;
    source: string;
    campaign: string;
    status: string;
    nextFollowUp: string;
    enquiryDate: string;
    createdAt: string;
    updatedAt: string;
  }>;
  recentActivities: Array<{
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
  }>;
  personalPerformance: {
    leadsAssigned: number;
    leadsContacted: number;
    leadsInterested: number;
    leadsWon: number;
    followUpsCompleted: number;
    pendingFollowUps: number;
  };
  filterOptions: {
    products: string[];
    sources: string[];
    campaigns: string[];
    statuses: string[];
  };
  upcomingModules: {
    meetings: boolean;
    visits: boolean;
    calendar: boolean;
  };
}

export const executiveApi = {
  async getOverview(params: {
    range?: string;
    from?: string;
    to?: string;
    product?: string;
    source?: string;
    campaign?: string;
    status?: string;
  }): Promise<ExecutiveOverviewResponse> {
    const qs = new URLSearchParams();
    if (params.range) qs.set('range', params.range);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.product) qs.set('product', params.product);
    if (params.source) qs.set('source', params.source);
    if (params.campaign) qs.set('campaign', params.campaign);
    if (params.status) qs.set('status', params.status);

    const res = await fetch(`/api/executive/overview${qs.toString() ? `?${qs.toString()}` : ''}`, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as ExecutiveOverviewResponse;
  },
};
