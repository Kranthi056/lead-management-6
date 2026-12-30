import type { AppSettings, CampaignRecord, Institution, Lead, TeamMember } from '../lib/types';

let onUnauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorizedHandler = fn;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && onUnauthorizedHandler) {
    onUnauthorizedHandler();
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
      currentLead?: Lead;
    };
    err.status = res.status;
    if (data.code) err.code = data.code;
    if (data.currentLead) err.currentLead = data.currentLead;
    throw err;
  }
  return data as T;
}

export interface LeadAuditEntry {
  id: string;
  event: string;
  actorEmail: string;
  previousValue: unknown;
  newValue: unknown;
  reason: string;
  details: unknown;
  createdAt: string;
}

export const api = {
  async getLeads(): Promise<Lead[]> {
    const res = await request<{ leads: Lead[] }>('/api/leads');
    return res.leads;
  },

  async createLead(payload: Partial<Lead> & { note?: string; actor?: string }): Promise<Lead> {
    const res = await request<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.lead;
  },

  async updateLead(
    id: string,
    payload: Partial<Lead> & { actor?: string; noteText?: string; expectedVersion?: number },
  ): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.lead;
  },

  async getLeadAudit(id: string): Promise<LeadAuditEntry[]> {
    const res = await request<{ history: LeadAuditEntry[] }>(
      `/api/leads/${encodeURIComponent(id)}/audit`,
    );
    return res.history;
  },

  async deleteLead(id: string): Promise<void> {
    await request(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async logActivity(
    id: string,
    payload: { channel: string; status: string; nextFollowUp: string; text: string; by: string },
  ): Promise<Lead> {
    const res = await request<{ lead: Lead }>(
      `/api/leads/${encodeURIComponent(id)}/activities`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.lead;
  },

  async mergeRepeat(
    id: string,
    payload: Partial<Lead> & { note?: string; by?: string },
  ): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(id)}/merge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.lead;
  },

  async bulkUpdate(
    ids: string[],
    field: 'owner' | 'status',
    value: string,
    actor: string,
  ): Promise<{ updated: number }> {
    return request<{ updated: number }>('/api/leads/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, field, value, actor }),
    });
  },

  async importLeads(
    records: Array<{
      name: string;
      phone: string;
      email: string;
      workEmail: string;
      institute: string;
      designation: string;
      city: string;
      state: string;
      source: string;
      campaign: string;
      product: string;
      owner: string;
      status: string;
      enquiryDate: string;
      notes: Array<{ at: string; by: string; ch: string; text: string }>;
    }>,
    mode: 'merge' | 'skip',
  ): Promise<{ added: number; merged: number; skipped: number; failed: number }> {
    return request('/api/leads/import', {
      method: 'POST',
      body: JSON.stringify({ records, mode }),
    });
  },

  async assignTokens(): Promise<{ numbered: number }> {
    return request('/api/leads/assign-tokens', { method: 'POST' });
  },

  async getTeam(): Promise<TeamMember[]> {
    const res = await request<{ team: TeamMember[] }>('/api/team');
    return res.team;
  },

  async saveMember(payload: Partial<TeamMember> & { id?: string }): Promise<{
    member: TeamMember;
    renamedLeads: number;
  }> {
    if (payload.id) {
      return request(`/api/team/${encodeURIComponent(payload.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    }
    return request('/api/team', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async handoverLeads(memberId: string, to: string, actor: string): Promise<{ moved: number }> {
    return request(`/api/team/${encodeURIComponent(memberId)}/handover`, {
      method: 'POST',
      body: JSON.stringify({ to, actor }),
    });
  },

  async getSettings(): Promise<AppSettings> {
    const res = await request<{ settings: AppSettings }>('/api/settings');
    return res.settings;
  },

  async updateSettings(settings: AppSettings): Promise<AppSettings> {
    const res = await request<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    return res.settings;
  },

  async reviewLead(
    id: string,
    decision: 'approved' | 'rejected',
    note = '',
  ): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    });
    return res.lead;
  },

  async archiveLead(id: string, reason = ''): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return res.lead;
  },

  async restoreLead(id: string): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    });
    return res.lead;
  },

  async resolveDuplicate(
    primaryId: string,
    duplicateId: string,
    reason = '',
  ): Promise<{ primary: Lead; movedActivities: number; movedSheetRefs: number }> {
    return request(`/api/leads/${encodeURIComponent(primaryId)}/resolve-duplicate`, {
      method: 'POST',
      body: JSON.stringify({ duplicateId, reason }),
    });
  },

  async linkSheetReference(
    leadId: string,
    payload: { sheetName: string; sheetRefId?: string; source?: string },
  ): Promise<Lead> {
    const res = await request<{ lead: Lead }>(`/api/leads/${encodeURIComponent(leadId)}/sheets`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.lead;
  },

  async getDuplicates(): Promise<Array<{ key: string; reason: 'phone' | 'email'; leads: Lead[] }>> {
    const res = await request<{ duplicates: Array<{ key: string; reason: 'phone' | 'email'; leads: Lead[] }> }>(
      '/api/leads/duplicates',
    );
    return res.duplicates;
  },

  async getInstitutions(q = ''): Promise<Institution[]> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    const res = await request<{ institutions: Institution[] }>(`/api/institutions${qs}`);
    return res.institutions;
  },

  async createInstitution(payload: Partial<Institution> & { name: string }): Promise<Institution> {
    const res = await request<{ institution: Institution }>('/api/institutions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.institution;
  },

  async updateInstitution(id: string, payload: Partial<Institution>): Promise<Institution> {
    const res = await request<{ institution: Institution }>(
      `/api/institutions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.institution;
  },

  async getCampaigns(): Promise<CampaignRecord[]> {
    const res = await request<{ campaigns: CampaignRecord[] }>('/api/campaigns');
    return res.campaigns;
  },

  async createCampaign(payload: Partial<CampaignRecord> & { name: string }): Promise<CampaignRecord> {
    const res = await request<{ campaign: CampaignRecord }>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.campaign;
  },

  async updateCampaign(id: string, payload: Partial<CampaignRecord>): Promise<CampaignRecord> {
    const res = await request<{ campaign: CampaignRecord }>(
      `/api/campaigns/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.campaign;
  },

  async logExport(exportType: string, format: string, recordCount: number): Promise<void> {
    await request('/api/audit/export', {
      method: 'POST',
      body: JSON.stringify({ exportType, format, recordCount }),
    }).catch(() => undefined);
  },
};
