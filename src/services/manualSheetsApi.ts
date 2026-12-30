export interface ManualSheetColumnDef {
  fieldKey: string;
  displayName: string;
  dataType: string;
  required: boolean;
  validationRule: string;
  isFixedTemplateField: boolean;
  isOptionalCustomField: boolean;
  options?: string[];
}

export interface ManualSheetRow {
  id: string;
  rowIndex: number;
  values: Record<string, string>;
  rowStatus: 'draft' | 'valid' | 'invalid' | 'linked' | string;
  validationError: string;
  leadId: string | null;
  leadToken: string;
  leadStatus: string;
  updatedAt: string;
}

export interface ManualSheetSummary {
  id: string;
  sheetCode: string;
  name: string;
  sheetType: string;
  isDefault: boolean;
  productId: string | null;
  productName: string;
  templateId: string | null;
  templateVersionId: string | null;
  templateName: string;
  templateVersion: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  linkedLeadsCount: number;
  version: number;
  lastActiveRow: number;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  assignedToId: string | null;
  assignedToName: string;
  assignedToRole: string;
  assignedById: string | null;
  assignedByName: string;
  assignedAt: string | null;
  assignmentNote: string;
  description: string;
  sheetOrigin: 'created_by_me' | 'assigned_by_admin' | 'team_sheet';
  createdAt: string;
  updatedAt: string;
}

export interface SheetAssignmentRecord {
  id: string;
  sheetId: string;
  assignedToId: string;
  assignedToName: string;
  assignedToRole: string;
  assignedById: string | null;
  assignedByName: string;
  assignedByRole: string;
  previousAssigneeName: string;
  note: string;
  assignedAt: string;
}

export interface ManualSheetDetail extends ManualSheetSummary {
  columns: ManualSheetColumnDef[];
  columnOrder: string[];
  hiddenColumns: string[];
  savedFilters: Record<string, string>;
  rows: ManualSheetRow[];
}

export interface WorkspaceState {
  lastManualSheetId: string | null;
  lastManualRowIndex: number;
  lastManualFilters: Record<string, string>;
  lastManualColumnOrder: string[];
  updatedAt: string | null;
}

export interface FieldChangeRequestItem {
  id: string;
  requestedById: string | null;
  requestedByName: string;
  requestedByRole: string;
  sheetId: string | null;
  templateId: string | null;
  fieldLabel: string;
  suggestedType: string;
  reason: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncLeadsResult {
  created: number;
  linkedExisting: number;
  skippedInvalid: number;
  details: Array<{
    rowIndex: number;
    leadId: string;
    leadToken: string;
    action: 'created' | 'linked_existing' | 'skipped';
    reason?: string;
  }>;
  sheet: ManualSheetDetail;
}

export type ManualSheetsApiError = Error & {
  status?: number;
  code?: string;
  currentVersion?: number;
};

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
    const err = new Error(
      (data as { error?: string }).error || `Request failed (${res.status})`,
    ) as ManualSheetsApiError;
    err.status = res.status;
    if ((data as { code?: string }).code) err.code = (data as { code?: string }).code;
    if ((data as { currentVersion?: number }).currentVersion !== undefined) {
      err.currentVersion = (data as { currentVersion?: number }).currentVersion;
    }
    throw err;
  }
  return data as T;
}

export const manualSheetsApi = {
  async list(): Promise<{ sheets: ManualSheetSummary[]; workspaceState: WorkspaceState }> {
    return req('/api/manual-sheets');
  },

  async create(payload: {
    name: string;
    productId: string;
    templateId?: string | null;
    description?: string;
  }): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>('/api/manual-sheets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.sheet;
  },

  async adminCreate(payload: {
    name: string;
    productId: string;
    templateId?: string | null;
    description?: string;
    assignmentRole?: 'executive' | 'marketing_manager' | 'seo_manager' | '';
    assignedToId?: string | null;
    assignmentDate?: string;
    status?: 'draft' | 'submitted' | 'awaiting_review' | 'approved';
    note?: string;
  }): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>('/api/manual-sheets/admin-create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.sheet;
  },

  async assign(
    id: string,
    payload: { assignedToId: string; assignmentDate?: string; note?: string },
  ): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>(
      `/api/manual-sheets/${encodeURIComponent(id)}/assign`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.sheet;
  },

  async getAssignments(id: string): Promise<SheetAssignmentRecord[]> {
    const res = await req<{ assignments: SheetAssignmentRecord[] }>(
      `/api/manual-sheets/${encodeURIComponent(id)}/assignments`,
    );
    return res.assignments;
  },

  async get(id: string): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>(
      `/api/manual-sheets/${encodeURIComponent(id)}`,
    );
    return res.sheet;
  },

  async rename(id: string, name: string): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>(
      `/api/manual-sheets/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      },
    );
    return res.sheet;
  },

  async autosave(
    id: string,
    payload: {
      name?: string;
      rows?: Array<{ id?: string; rowIndex: number; values: Record<string, string> }>;
      lastActiveRow?: number;
      columnOrder?: string[];
      hiddenColumns?: string[];
      savedFilters?: Record<string, string>;
      expectedVersion?: number;
    },
  ): Promise<{ sheet: ManualSheetDetail; savedAt: string }> {
    return req(`/api/manual-sheets/${encodeURIComponent(id)}/autosave`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async syncLeads(id: string, rowIds?: string[]): Promise<SyncLeadsResult> {
    return req(`/api/manual-sheets/${encodeURIComponent(id)}/sync-leads`, {
      method: 'POST',
      body: JSON.stringify({ ...(rowIds ? { rowIds } : {}) }),
    });
  },

  async archive(id: string): Promise<ManualSheetDetail> {
    const res = await req<{ sheet: ManualSheetDetail }>(
      `/api/manual-sheets/${encodeURIComponent(id)}/archive`,
      { method: 'POST' },
    );
    return res.sheet;
  },

  async download(id: string, format: 'csv' | 'xlsx', fallbackCode = 'manual_sheet'): Promise<void> {
    const res = await fetch(
      `/api/manual-sheets/${encodeURIComponent(id)}/export?format=${format}`,
      {
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error || `Export failed (${res.status})`);
    }
    const disp = res.headers.get('Content-Disposition') || '';
    const m = disp.match(/filename="?([^"]+)"?/i);
    const filename = m ? m[1] : `${fallbackCode}.${format}`;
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

  async getWorkspaceState(): Promise<WorkspaceState> {
    const res = await req<{ workspaceState: WorkspaceState }>('/api/manual-sheets/workspace/state');
    return res.workspaceState;
  },

  async updateWorkspaceState(payload: {
    lastManualSheetId?: string | null;
    lastManualRowIndex?: number;
    lastManualFilters?: Record<string, string>;
    lastManualColumnOrder?: string[];
  }): Promise<WorkspaceState> {
    const res = await req<{ workspaceState: WorkspaceState }>('/api/manual-sheets/workspace/state', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.workspaceState;
  },

  async listFieldRequests(): Promise<FieldChangeRequestItem[]> {
    const res = await req<{ requests: FieldChangeRequestItem[] }>(
      '/api/manual-sheets/field-requests',
    );
    return res.requests;
  },

  async createFieldRequest(payload: {
    sheetId?: string | null;
    templateId?: string | null;
    fieldLabel: string;
    suggestedType?: 'text' | 'tel' | 'email' | 'number' | 'date' | 'select' | 'textarea';
    reason?: string;
  }): Promise<FieldChangeRequestItem> {
    const res = await req<{ request: FieldChangeRequestItem }>(
      '/api/manual-sheets/field-requests',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.request;
  },
};
