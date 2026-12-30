import type { EffectiveSheetLifecycleStatus, SheetStatus } from '../lib/sheetRules';

export interface SheetSummary {
  id: string;
  sheetCode: string;
  name: string;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  templateName: string;
  templateVersion: string;
  productId: string | null;
  productName: string;
  originalFilename: string;
  importStatus: string;
  effectiveStatus?: EffectiveSheetLifecycleStatus;
  uploadedAt: string | null;
  status: string;
  previousStatus: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  submittedRows: number;
  correctedRows: number;
  linkedLeadsCount: number;
  description: string;
  archivedAt: string | null;
  archivedReason: string;
  sheetType?: 'uploaded' | 'manual' | string;
  assignedToId?: string | null;
  assignedToName?: string;
  assignedToRole?: string;
  assignedByName?: string;
  assignedAt?: string | null;
  assignmentNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SheetImportBatchSummary {
  id: string;
  batchCode: string;
  status: string;
  originalFilename: string;
  templateName: string;
  templateVersion: string;
  uploadedByName: string;
  confirmedByName: string;
  confirmedAt: string | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  newCount: number;
  existingCount: number;
  possibleDupCount: number;
  inFileDupCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SheetLinkedLead {
  refId: string;
  leadId: string;
  leadToken: string;
  name: string;
  institute: string;
  status: string;
  owner: string;
  source: string;
  campaign?: string;
  enquiry?: string;
  isArchived: boolean;
  sheetRefId: string;
  importedAt: string;
}

export interface SheetHistoryEvent {
  id: string;
  sheetId: string;
  event: string;
  fromStatus: string;
  toStatus: string;
  actorUserId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  note: string;
  createdAt: string;
}

export interface SheetDetail extends SheetSummary {
  newLeadsCount?: number;
  existingMatchedCount?: number;
  duplicateRowsCount?: number;
  assignedLeadsCount?: number;
  unassignedLeadsCount?: number;
  linkedLeads: SheetLinkedLead[];
  importBatches?: SheetImportBatchSummary[];
  history: SheetHistoryEvent[];
}

export interface SheetOverviewFilters {
  productId?: string;
  sheetId?: string;
  campaign?: string;
  source?: string;
  status?: string;
  enquiry?: string;
}

export interface SheetOverview {
  total: number;
  draft: number;
  submitted: number;
  underReview: number;
  correctionRequested: number;
  approved: number;
  archived: number;
  byStatus: Record<SheetStatus, number>;
  byLifecycleStatus: Record<EffectiveSheetLifecycleStatus, number>;
  totalRowCount: number;
  uniqueLeadCount: number;
  newLeadCount: number;
  existingMatchedCount: number;
  duplicateRowCount: number;
  assignedLeadCount: number;
  unassignedLeadCount: number;
  leadsBySource: Array<{ label: string; count: number }>;
  leadsByCampaign: Array<{ label: string; count: number }>;
  leadsByStatus: Array<{ label: string; count: number }>;
  recentSheets: SheetSummary[];
  filterOptions: {
    creators: string[];
    roles: string[];
    templates: string[];
    products: Array<{ id: string; name: string }>;
    sheets: Array<{ id: string; sheetCode: string; name: string; productId: string | null }>;
    campaigns: string[];
    sources: string[];
    statuses: string[];
    enquiries: string[];
  };
}

export interface SheetListQuery {
  q?: string;
  createdBy?: string;
  role?: string;
  template?: string;
  productId?: string;
  sheetId?: string;
  status?: string;
  lifecycleStatus?: string;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface SheetListResponse {
  sheets: SheetSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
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
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const sheetsApi = {
  async getOverview(filters?: SheetOverviewFilters): Promise<SheetOverview> {
    const params = new URLSearchParams();
    if (filters) {
      for (const [k, v] of Object.entries(filters)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          params.set(k, String(v));
        }
      }
    }
    const qs = params.toString();
    return request<SheetOverview>(`/api/sheets/overview${qs ? `?${qs}` : ''}`);
  },

  async list(query: SheetListQuery): Promise<SheetListResponse> {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v));
      }
    }
    const qs = params.toString();
    return request<SheetListResponse>(`/api/sheets${qs ? `?${qs}` : ''}`);
  },

  async getDetail(id: string): Promise<SheetDetail> {
    const res = await request<{ sheet: SheetDetail }>(`/api/sheets/${encodeURIComponent(id)}`);
    return res.sheet;
  },

  async transitionStatus(id: string, status: SheetStatus, note = ''): Promise<SheetDetail> {
    const res = await request<{ sheet: SheetDetail }>(`/api/sheets/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, note }),
    });
    return res.sheet;
  },

  async archive(id: string, reason = ''): Promise<SheetDetail> {
    const res = await request<{ sheet: SheetDetail }>(`/api/sheets/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return res.sheet;
  },

  async downloadCsv(id: string, fallbackName = 'sheet_export.csv'): Promise<void> {
    const res = await fetch(`/api/sheets/${encodeURIComponent(id)}/download`, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Download failed (${res.status})`);
    }
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  },
};
