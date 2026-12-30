import type { Product, UploadedSheetOption } from '@/src/lib/types';

export const IMPORT_FIELD_DEFS = [
  { key: 'name', label: 'Full Name', required: false },
  { key: 'phone', label: 'Phone / Mobile', required: false },
  { key: 'email', label: 'Email', required: false },
  { key: 'workEmail', label: 'Work / Official Email', required: false },
  { key: 'institute', label: 'Institution / College Name', required: false },
  { key: 'designation', label: 'Designation / Role', required: false },
  { key: 'city', label: 'City / District', required: false },
  { key: 'state', label: 'State', required: false },
  { key: 'source', label: 'Lead Source', required: false },
  { key: 'campaign', label: 'Campaign / Ad Name', required: false },
  { key: 'product', label: 'Product (in file)', required: false },
  { key: 'enquiryDate', label: 'Enquiry Date', required: false },
  { key: 'value', label: 'Estimated Value', required: false },
  { key: 'notes', label: 'Remarks / Notes', required: false },
] as const;

export interface CleaningOperation {
  rowNumber: number;
  column: string;
  field: string;
  rawValue: string;
  cleanedValue: string;
  rule: string;
}

export interface RowConflict {
  field: string;
  existingValue: string;
  importedValue: string;
}

export interface PreviewRow {
  rowNumber: number;
  classification: 'new' | 'existing_match' | 'possible_duplicate' | 'in_file_duplicate' | 'invalid';
  valid: boolean;
  errors: string[];
  warnings: string[];
  matchedLeadId: string | null;
  matchedLeadToken: string | null;
  matchedLeadName: string | null;
  matchedLeadOwner: string | null;
  matchedSheets: string[];
  matchReason: string;
  conflicts: RowConflict[];
  duplicateOfRow: number | null;
  cleaned: boolean;
  data: {
    name: string;
    phone: string;
    rawPhone: string;
    email: string;
    workEmail: string;
    institute: string;
    designation: string;
    city: string;
    state: string;
    source: string;
    campaign: string;
    product: string;
    enquiryDate: string;
    value: string;
    notes: string;
  };
  extraFields: Record<string, string>;
}

export interface ImportBatchDTO {
  id: string;
  batchCode: string;
  sheetId: string;
  sheetCode: string;
  sheetName: string;
  productId: string;
  productName: string;
  templateId?: string | null;
  templateVersionId?: string | null;
  templateName?: string;
  templateVersion?: string;
  originalFilename: string;
  fileMimeType: string;
  fileSizeBytes: number;
  headerRowIndex: number;
  sheetTabName: string;
  status: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  confirmedById: string | null;
  confirmedByName: string;
  confirmedAt: string | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  newCount: number;
  existingCount: number;
  possibleDupCount: number;
  inFileDupCount: number;
  cleanedCellsCount: number;
  errorMessage: string;
  detectedColumns: Array<{
    index: number;
    header: string;
    sample: string;
    mappedTo: string | null;
    confidence: 'high' | 'medium' | 'unmapped';
  }>;
  columnMapping: Record<string, number | undefined>;
  unknownColumns: string[];
  cleaningConfig: string[];
  cleaningSummary: CleaningOperation[];
  warnings: string[];
  previewRows: PreviewRow[];
  confirmResult: {
    added?: number;
    matchedExisting?: number;
    updatedExisting?: number;
    skipped?: number;
    failed?: number;
    totalEligible?: number;
    existingAction?: string;
    includePossibleDuplicates?: boolean;
    errorDetails?: string[];
    confirmedAt?: string;
  };
  eligibleLeads: Array<{
    id: string;
    token: string;
    name: string;
    phone: string;
    email: string;
    institute: string;
    owner: string;
    status: string;
    approvalStatus: string;
    product: string;
  }>;
  allocations: Array<{
    id: string;
    leadId: string;
    leadToken: string;
    leadName: string;
    assignedToId?: string | null;
    assignedToName: string;
    assignedToRole?: string;
    assignedByName: string;
    assignedByRole: string;
    previousOwner: string;
    allocationMode: string;
    status: string;
    note: string;
    assignedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveEmployeeOption {
  id: string;
  userCode?: string;
  name: string;
  role: string;
  products?: string;
  email: string;
  phone?: string;
  status?: string;
  emailVerified?: boolean;
  active: boolean;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const importsApi = {
  async getProducts(includeInactive = false): Promise<Product[]> {
    const qs = includeInactive ? '?includeInactive=1' : '';
    const data = await req<{ products: Product[] }>(`/api/products${qs}`);
    return data.products;
  },

  async createProduct(payload: { name: string; description?: string }): Promise<Product> {
    const data = await req<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.product;
  },

  async updateProduct(
    id: string,
    payload: { name?: string; description?: string; active?: boolean },
  ): Promise<Product> {
    const data = await req<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data.product;
  },

  async getUploadSheets(productId?: string): Promise<{
    sheets: UploadedSheetOption[];
    latestSheet: UploadedSheetOption | null;
  }> {
    const qs = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    return req<{ sheets: UploadedSheetOption[]; latestSheet: UploadedSheetOption | null }>(
      `/api/upload-sheets${qs}`,
    );
  },

  async getActiveEmployees(): Promise<ActiveEmployeeOption[]> {
    const data = await req<{ employees: ActiveEmployeeOption[] }>('/api/imports/employees');
    return data.employees;
  },

  async listBatches(): Promise<ImportBatchDTO[]> {
    const data = await req<{ batches: ImportBatchDTO[] }>('/api/imports/batches');
    return data.batches;
  },

  async getBatch(id: string): Promise<ImportBatchDTO> {
    const data = await req<{ batch: ImportBatchDTO }>(`/api/imports/batches/${encodeURIComponent(id)}`);
    return data.batch;
  },

  async uploadBatch(payload: {
    productId: string;
    sheetName: string;
    description?: string;
    templateId?: string;
    templateVersionId?: string;
    filename: string;
    mimeType?: string;
    base64Content: string;
  }): Promise<ImportBatchDTO> {
    const data = await req<{ batch: ImportBatchDTO }>('/api/imports/batches/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.batch;
  },

  async updateMapping(
    id: string,
    payload: {
      headerRowIndex?: number;
      mapping: Record<string, number | null | undefined>;
    },
  ): Promise<ImportBatchDTO> {
    const data = await req<{ batch: ImportBatchDTO }>(
      `/api/imports/batches/${encodeURIComponent(id)}/mapping`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return data.batch;
  },

  async confirmBatch(
    id: string,
    payload: {
      existingAction: 'merge_empty' | 'skip_existing';
      includePossibleDuplicates: boolean;
      idempotencyKey?: string;
    },
  ): Promise<ImportBatchDTO> {
    const data = await req<{ batch: ImportBatchDTO }>(
      `/api/imports/batches/${encodeURIComponent(id)}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return data.batch;
  },

  async allocateBatch(
    id: string,
    payload: {
      mode: 'single' | 'round_robin' | 'custom_counts' | 'manual';
      leadIds: string[];
      employeeIds?: string[];
      customCounts?: Array<{ employeeId: string; count: number }>;
      manualAssignments?: Array<{ leadId: string; employeeId: string }>;
      allowReassign?: boolean;
      note?: string;
    },
  ): Promise<ImportBatchDTO> {
    const data = await req<{ batch: ImportBatchDTO }>(
      `/api/imports/batches/${encodeURIComponent(id)}/allocate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return data.batch;
  },

  async downloadOriginalFile(id: string, filename: string): Promise<void> {
    const res = await fetch(`/api/imports/batches/${encodeURIComponent(id)}/file`, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'original-upload';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
