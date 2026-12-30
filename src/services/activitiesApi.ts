export interface ActivityFeedItem {
  id: string;
  activityCode: string;
  leadId: string;
  leadToken: string;
  leadName: string;
  leadInstitute: string;
  leadProduct: string;
  leadCampaign?: string;
  leadStatus: string;
  leadOwner: string;
  at: string;
  by: string;
  actorRole?: string;
  ownerUserId: string | null;
  updatedByName: string;
  channel: string;
  activityType?: string;
  oldValue?: string;
  newValue?: string;
  sourceSheetId?: string | null;
  sourceSheetName?: string;
  productName?: string;
  campaignName?: string;
  statusChangedTo: string;
  outcome: string;
  nextActionDate: string;
  text: string;
  followUpId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityFeedFilterOptions {
  employees: string[];
  roles: string[];
  products: string[];
  campaigns: string[];
  sheets: string[];
  activityTypes: string[];
  statuses: string[];
}

export interface ActivityFeedResponse {
  activities: ActivityFeedItem[];
  summary: {
    total: number;
    byChannel: Record<string, number>;
  };
  filterOptions?: ActivityFeedFilterOptions;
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

export const activitiesApi = {
  list(params?: {
    channel?: string;
    owner?: string;
    employee?: string;
    role?: string;
    product?: string;
    campaign?: string;
    sheetName?: string;
    activityType?: string;
    leadStatus?: string;
    leadId?: string;
    from?: string;
    to?: string;
    q?: string;
  }): Promise<ActivityFeedResponse> {
    const qs = new URLSearchParams();
    if (params?.channel) qs.set('channel', params.channel);
    if (params?.owner) qs.set('owner', params.owner);
    if (params?.employee) qs.set('employee', params.employee);
    if (params?.role) qs.set('role', params.role);
    if (params?.product) qs.set('product', params.product);
    if (params?.campaign) qs.set('campaign', params.campaign);
    if (params?.sheetName) qs.set('sheetName', params.sheetName);
    if (params?.activityType) qs.set('activityType', params.activityType);
    if (params?.leadStatus) qs.set('leadStatus', params.leadStatus);
    if (params?.leadId) qs.set('leadId', params.leadId);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.q) qs.set('q', params.q);
    return req<ActivityFeedResponse>(`/api/activities${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  create(payload: {
    leadId: string;
    channel: string;
    date?: string;
    outcome?: string;
    nextActionDate?: string;
    status?: string;
    text: string;
    sourceEventKey?: string;
    scheduleFollowUp?: boolean;
  }) {
    return req('/api/activities', { method: 'POST', body: JSON.stringify(payload) });
  },
  update(id: string, payload: { text?: string; outcome?: string; nextActionDate?: string; channel?: string }) {
    return req(`/api/activities/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },
};
