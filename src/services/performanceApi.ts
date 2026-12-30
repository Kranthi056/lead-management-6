export interface PerformanceMetrics {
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

export interface PerformanceResponse {
  today: string;
  timezone: string;
  range: { from: string; to: string; label: string };
  totals: PerformanceMetrics;
  byExecutive: PerformanceMetrics[];
  definitions: Array<{ key: string; label: string; formula: string; dateBasis: string }>;
}

async function req<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'X-IAE-Requested-With': 'fetch' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export const performanceApi = {
  me(params?: { period?: string; from?: string; to?: string; product?: string; campaign?: string; sheetId?: string; status?: string }) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    return req<PerformanceResponse>(`/api/performance/me${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  overview(params?: { period?: string; from?: string; to?: string; executive?: string; product?: string; campaign?: string; sheetId?: string; status?: string }) {
    const qs = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    return req<PerformanceResponse>(`/api/performance/overview${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
};
