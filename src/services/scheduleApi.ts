export const SCHEDULE_STATUSES = [
  'Planned',
  'Confirmed',
  'Completed',
  'Cancelled',
  'Rescheduled',
  'Missed',
] as const;

export const SCHEDULE_OUTCOMES = [
  'Interested',
  'Not Interested',
  'Requires More Information',
  'Decision Pending',
  'Proposal / Quotation Requested',
  'Demo Required',
  'Follow-up Meeting Required',
  'Converted',
  'Not Attended',
] as const;

export interface MeetingRecord {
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

export interface VisitRecord {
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

export interface CalendarEvent {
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

export interface ScheduleOptions {
  leads: Array<{
    id: string;
    token: string | null;
    name: string;
    institute: string;
    phone: string;
    owner: string;
    product: string;
    productId: string | null;
    status: string;
  }>;
  executives: Array<{ id: string; name: string; email: string }>;
  products: Array<{ id: string; name: string }>;
  institutions: Array<{ id: string; name: string; city: string }>;
}

export interface ScheduleOversight {
  today: string;
  totals: {
    meetingsTotal: number;
    meetingsUpcoming: number;
    meetingsCompleted: number;
    meetingsCancelledRescheduledMissed: number;
    visitsTotal: number;
    visitsUpcoming: number;
    visitsCompleted: number;
    visitsCancelledRescheduledMissed: number;
    missingOutcomes: number;
  };
  byExecutive: Array<{
    ownerName: string;
    meetingsUpcoming: number;
    meetingsCompleted: number;
    meetingsMissedOrCancelled: number;
    visitsUpcoming: number;
    visitsCompleted: number;
    visitsMissedOrCancelled: number;
    missingOutcomes: number;
  }>;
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

export const scheduleApi = {
  options: () => req<ScheduleOptions>('/api/schedule/options'),
  oversight: () => req<ScheduleOversight>('/api/schedule/oversight'),
  calendar(params?: { eventType?: string; from?: string; to?: string; owner?: string; product?: string; status?: string }) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    return req<{ today: string; events: CalendarEvent[] }>(`/api/schedule/calendar${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  listMeetings(params?: { leadId?: string; status?: string; owner?: string; product?: string; from?: string; to?: string; missingOutcome?: boolean; q?: string }) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return req<{ meetings: MeetingRecord[] }>(`/api/schedule/meetings${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  createMeeting: (payload: Record<string, any>) =>
    req<{ meeting: MeetingRecord }>('/api/schedule/meetings', { method: 'POST', body: JSON.stringify(payload) }),
  updateMeeting: (id: string, payload: Record<string, any>) =>
    req<{ meeting: MeetingRecord }>(`/api/schedule/meetings/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  meetingHistory: (id: string) =>
    req<{ history: any[] }>(`/api/schedule/meetings/${encodeURIComponent(id)}/history`),
  listVisits(params?: { leadId?: string; status?: string; owner?: string; product?: string; from?: string; to?: string; missingOutcome?: boolean; q?: string }) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return req<{ visits: VisitRecord[] }>(`/api/schedule/visits${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  createVisit: (payload: Record<string, any>) =>
    req<{ visit: VisitRecord }>('/api/schedule/visits', { method: 'POST', body: JSON.stringify(payload) }),
  updateVisit: (id: string, payload: Record<string, any>) =>
    req<{ visit: VisitRecord }>(`/api/schedule/visits/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  visitHistory: (id: string) =>
    req<{ history: any[] }>(`/api/schedule/visits/${encodeURIComponent(id)}/history`),
};
