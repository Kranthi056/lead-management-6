export interface LeadColumnConfig {
  id: string;
  fieldKey: string;
  displayName: string;
  dataType: string;
  isCore: boolean;
  isActive: boolean;
  showInAllLeads: boolean;
  isArchived: boolean;
  sourceStatus: 'core' | 'manual' | 'detected_pending' | 'detected_approved' | string;
  detectedFromSheetId: string | null;
  detectedFromSheetName: string;
  detectedHeader: string;
  defaultOrder: number;
  options: string[];
  createdAt: string;
  updatedAt: string;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const columnsApi = {
  async list(options?: {
    includeArchived?: boolean;
    includePendingDetected?: boolean;
  }): Promise<LeadColumnConfig[]> {
    const p = new URLSearchParams();
    if (options?.includeArchived) p.set('includeArchived', 'true');
    if (options?.includePendingDetected) p.set('includePendingDetected', 'true');
    const qs = p.toString();
    const res = await req<{ columns: LeadColumnConfig[] }>(`/api/columns${qs ? `?${qs}` : ''}`);
    return res.columns;
  },

  async create(payload: {
    displayName: string;
    fieldKey?: string;
    dataType?: string;
    isActive?: boolean;
    showInAllLeads?: boolean;
    options?: string[];
  }): Promise<LeadColumnConfig> {
    const res = await req<{ column: LeadColumnConfig }>('/api/columns', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.column;
  },

  async update(
    id: string,
    payload: {
      displayName?: string;
      dataType?: string;
      isActive?: boolean;
      showInAllLeads?: boolean;
      isArchived?: boolean;
      sourceStatus?: 'core' | 'manual' | 'detected_approved';
      options?: string[];
    },
  ): Promise<LeadColumnConfig> {
    const res = await req<{ column: LeadColumnConfig }>(`/api/columns/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.column;
  },

  async archive(id: string): Promise<LeadColumnConfig> {
    const res = await req<{ column: LeadColumnConfig }>(
      `/api/columns/${encodeURIComponent(id)}/archive`,
      { method: 'POST' },
    );
    return res.column;
  },

  async getPreferences(): Promise<string[]> {
    const res = await req<{ order: string[] }>('/api/columns/preferences');
    return res.order;
  },

  async savePreferences(order: string[]): Promise<string[]> {
    const res = await req<{ order: string[] }>('/api/columns/preferences', {
      method: 'PUT',
      body: JSON.stringify({ order }),
    });
    return res.order;
  },
};
