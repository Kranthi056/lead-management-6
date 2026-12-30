export interface EligibleEmployee {
  id: string;
  userCode: string;
  name: string;
  email: string;
  phone: string;
  role: 'executive' | 'marketing_manager' | 'seo_manager';
  status: string;
  emailVerified: boolean;
  active: boolean;
}

export interface AllocationRecord {
  id: string;
  leadId: string;
  leadToken: string;
  leadName: string;
  leadPhone: string;
  leadEmail: string;
  leadInstitute: string;
  leadStatus: string;
  leadProduct: string;
  leadCampaign: string;
  sheetId: string | null;
  sheetCode: string;
  sheetName: string;
  batchId: string | null;
  productId: string | null;
  productName: string;
  campaignId: string | null;
  assignedToId: string | null;
  assignedToName: string;
  assignedToRole: string;
  assignedById: string;
  assignedByName: string;
  assignedByRole: string;
  previousOwner: string;
  allocationMode: string;
  status: string;
  note: string;
  assignedAt: string;
}

export interface SheetEligibleLead {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  institute: string;
  product: string;
  campaign: string;
  source: string;
  owner: string;
  status: string;
  approvalStatus: string;
  executiveAllocation: {
    assignedToId: string | null;
    assignedToName: string;
    assignedAt: string;
    status: string;
  } | null;
  roleAllocations: Array<{
    id: string;
    assignedToId: string | null;
    assignedToName: string;
    assignedToRole: string;
    status: string;
    assignedAt: string;
  }>;
}

export interface SheetAllocationDetailResponse {
  sheet: {
    id: string;
    sheetCode: string;
    name: string;
    productId: string | null;
    productName: string;
    templateName: string;
    templateVersion: string;
    status: string;
    importStatus: string;
    totalRows: number;
    sheetReferenceRows: number;
    uniqueCentralLeads: number;
    assignedLeads: number;
    executiveAssignedLeads: number;
    unassignedLeads: number;
    reassignedCount: number;
    failedCount: number;
    allocationStatus: 'Assigned' | 'Partially Assigned' | 'Unassigned' | 'Allocation Failed';
    latestBatchId: string | null;
    latestBatchCode: string;
    latestBatchStatus: string;
  };
  leads: SheetEligibleLead[];
  history: AllocationRecord[];
}

export interface SheetAllocationSummary {
  sheetId: string;
  sheetCode: string;
  sheetName: string;
  productId: string | null;
  productName: string;
  templateName: string;
  templateVersion: string;
  sheetStatus: string;
  importStatus: string;
  totalRows: number;
  uniqueCentralLeads: number;
  assignedLeads: number;
  unassignedLeads: number;
  reassignedCount: number;
  failedCount: number;
  allocationStatus: 'Assigned' | 'Partially Assigned' | 'Unassigned' | 'Allocation Failed';
  latestBatchId: string | null;
  latestBatchCode: string;
  latestBatchStatus: string;
  employees: Array<{
    userId: string | null;
    name: string;
    role: string;
    activeLeadCount: number;
    latestAssignedAt: string;
  }>;
  latestAssignedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AllocationOverviewResponse {
  kpis: {
    totalSheets: number;
    totalUniqueLeads: number;
    totalActiveAllocations: number;
    totalUnassignedEntries: number;
    totalReassigned: number;
    totalFailed: number;
  };
  sheets: SheetAllocationSummary[];
  allocations: AllocationRecord[];
  unassignedLeads: Array<{
    leadId: string;
    leadToken: string;
    leadName: string;
    product: string;
    campaign: string;
    sheetId: string;
    sheetCode: string;
    sheetName: string;
  }>;
}

export interface MyAllocationsResponse {
  role: string;
  totalRecords: number;
  totalSheets: number;
  sheets: Array<{
    sheetId: string;
    sheetCode: string;
    sheetName: string;
    productName: string;
    templateName: string;
    templateVersion: string;
    sheetStatus: string;
    recordCount: number;
    latestAssignedAt: string;
    assignedByName: string;
  }>;
  records: AllocationRecord[];
}

export class AllocationConflictError extends Error {
  code: string;
  alreadyAssignedLeads: Array<{
    leadId: string;
    leadToken: string;
    leadName: string;
    role: string;
    currentOwner: string;
    newOwner: string;
  }>;
  constructor(
    message: string,
    code: string,
    alreadyAssignedLeads: Array<{
      leadId: string;
      leadToken: string;
      leadName: string;
      role: string;
      currentOwner: string;
      newOwner: string;
    }>,
  ) {
    super(message);
    this.name = 'AllocationConflictError';
    this.code = code;
    this.alreadyAssignedLeads = alreadyAssignedLeads;
  }
}

export function formatRoleBadge(role: string): string {
  switch (role) {
    case 'executive':
      return 'Executive';
    case 'marketing_manager':
      return 'Marketing Manager';
    case 'seo_manager':
      return 'SEO Manager';
    case 'super_admin':
      return 'Super Admin';
    case 'director':
      return 'Director';
    default:
      return role.replace(/_/g, ' ');
  }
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
    const errObj = data as {
      error?: string;
      code?: string;
      alreadyAssignedLeads?: AllocationConflictError['alreadyAssignedLeads'];
    };
    if (res.status === 409 && errObj.code === 'REASSIGN_REQUIRED') {
      throw new AllocationConflictError(
        errObj.error || 'Selected leads are already assigned.',
        errObj.code,
        errObj.alreadyAssignedLeads || [],
      );
    }
    throw new Error(errObj.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const allocationsApi = {
  async getEmployees(role?: string): Promise<EligibleEmployee[]> {
    const qs = role ? `?role=${encodeURIComponent(role)}` : '';
    const data = await req<{ employees: EligibleEmployee[] }>(`/api/allocations/employees${qs}`);
    return data.employees;
  },

  async getOverview(filters?: {
    search?: string;
    productId?: string;
    sheetId?: string;
    employeeId?: string;
    role?: string;
    status?: string;
  }): Promise<AllocationOverviewResponse> {
    const params = new URLSearchParams();
    if (filters?.search) params.set('search', filters.search);
    if (filters?.productId) params.set('productId', filters.productId);
    if (filters?.sheetId) params.set('sheetId', filters.sheetId);
    if (filters?.employeeId) params.set('employeeId', filters.employeeId);
    if (filters?.role) params.set('role', filters.role);
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<AllocationOverviewResponse>(`/api/allocations/overview${qs}`);
  },

  async getSheetDetail(sheetId: string): Promise<SheetAllocationDetailResponse> {
    return req<SheetAllocationDetailResponse>(`/api/allocations/sheet/${encodeURIComponent(sheetId)}`);
  },

  async allocateSheet(
    sheetId: string,
    payload: {
      batchId?: string | null;
      mode: 'single' | 'round_robin' | 'custom_counts' | 'manual';
      leadIds: string[];
      employeeIds?: string[];
      customCounts?: Array<{ employeeId: string; count: number }>;
      manualAssignments?: Array<{ leadId: string; employeeId: string }>;
      allowReassign?: boolean;
      note?: string;
    },
  ): Promise<{
    totalAllocated: number;
    newAssignments: number;
    reassignments: number;
    distribution: Record<string, number>;
    detail: SheetAllocationDetailResponse;
  }> {
    return req(`/api/allocations/sheet/${encodeURIComponent(sheetId)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reassignLead(payload: {
    leadId: string;
    sheetId?: string | null;
    targetUserId: string;
    note?: string;
  }): Promise<{ totalAllocated: number; newAssignments: number; reassignments: number }> {
    return req('/api/allocations/reassign', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMyAllocations(): Promise<MyAllocationsResponse> {
    return req<MyAllocationsResponse>('/api/allocations/my');
  },
};
