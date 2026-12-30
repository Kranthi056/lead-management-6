export interface FollowUpRecord {
  id: string;
  followUpCode: string;
  leadId: string;
  leadToken: string;
  leadName: string;
  leadInstitute: string;
  leadPhone: string;
  leadEmail: string;
  leadProduct: string;
  leadCampaign: string;
  leadSource: string;
  leadStatus: string;
  leadOwner: string;
  executiveUserId: string | null;
  executiveName: string;
  followUpDate: string;
  followUpTime: string;
  method: string;
  remarks: string;
  outcome: string;
  status: string;
  bucket: 'overdue' | 'due_today' | 'upcoming' | 'no_followup' | 'completed' | 'cancelled';
  nextFollowUpDate: string;
  nextFollowUpTime: string;
  completedAt: string | null;
  completedByUserId: string | null;
  completedByName: string;
  createdByUserId: string | null;
  createdByName: string;
  updatedByUserId: string | null;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoFollowUpLead {
  leadId: string;
  leadToken: string;
  leadName: string;
  leadInstitute: string;
  leadPhone: string;
  leadProduct: string;
  leadCampaign: string;
  leadStatus: string;
  leadOwner: string;
  lastContact: string;
}

export interface FollowUpListResponse {
  today: string;
  followUps: FollowUpRecord[];
  noFollowUpLeads: NoFollowUpLead[];
  counts: {
    overdue: number;
    dueToday: number;
    upcoming: number;
    noFollowUp: number;
    completed: number;
    cancelled: number;
    totalOpen: number;
  };
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-IAE-Requested-With': 'fetch', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export const followUpsApi = {
  list(params?: {
    leadId?: string;
    bucket?: string;
    status?: string;
    owner?: string;
    product?: string;
    from?: string;
    to?: string;
    q?: string;
  }): Promise<FollowUpListResponse> {
    const qs = new URLSearchParams();
    if (params?.leadId) qs.set('leadId', params.leadId);
    if (params?.bucket) qs.set('bucket', params.bucket);
    if (params?.status) qs.set('status', params.status);
    if (params?.owner) qs.set('owner', params.owner);
    if (params?.product) qs.set('product', params.product);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.q) qs.set('q', params.q);
    return req<FollowUpListResponse>(`/api/follow-ups${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  create(payload: {
    leadId: string;
    followUpDate: string;
    followUpTime?: string;
    method?: string;
    remarks?: string;
    outcome?: string;
    status?: 'scheduled' | 'completed';
  }): Promise<{ followUp: FollowUpRecord }> {
    return req('/api/follow-ups', { method: 'POST', body: JSON.stringify(payload) });
  },
  update(
    id: string,
    payload: {
      followUpDate?: string;
      followUpTime?: string;
      method?: string;
      remarks?: string;
      outcome?: string;
      status?: 'scheduled' | 'completed' | 'cancelled';
      scheduleNextDate?: string;
      scheduleNextTime?: string;
      scheduleNextMethod?: string;
      scheduleNextRemarks?: string;
      updateLeadStatus?: string;
    },
  ): Promise<{ followUp: FollowUpRecord; nextFollowUp: FollowUpRecord | null }> {
    return req(`/api/follow-ups/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },
};
