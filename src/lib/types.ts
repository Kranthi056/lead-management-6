export interface LeadNote {
  id?: string;
  activityCode?: string;
  at: string;
  by: string;
  actorRole?: string;
  ch: string;
  activityType?: string;
  oldValue?: string;
  newValue?: string;
  sourceSheetName?: string;
  productName?: string;
  campaignName?: string;
  st?: string;
  outcome?: string;
  nextActionDate?: string;
  updatedByName?: string;
  updatedAt?: string;
  followUpId?: string | null;
  text: string;
}

export interface LeadSheetReference {
  id: string;
  leadId: string;
  sheetId?: string | null;
  batchId?: string | null;
  sheetCode?: string;
  sheetName: string;
  productId?: string | null;
  productName?: string;
  sheetRefId: string;
  source: string;
  importedById?: string | null;
  importedAt: string;
}

export interface Product {
  id: string;
  productCode: string;
  name: string;
  description: string;
  active: boolean;
  sheetCount: number;
  leadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface UploadedSheetOption {
  id: string;
  sheetCode: string;
  name: string;
  productId: string | null;
  productName: string;
  originalFilename: string;
  createdByName: string;
  creatorRole: string;
  status: string;
  importStatus: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  linkedLeadsCount: number;
  uploadedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  workEmail: string;
  institute: string;
  institutionId?: string | null;
  designation: string;
  city: string;
  state: string;
  source: string;
  campaign: string;
  campaignId?: string | null;
  product: string;
  productId?: string | null;
  owner: string;
  assignedToIds?: string[];
  allocationDate?: string;
  allocatedByName?: string;
  sourceSheetId?: string | null;
  sourceSheetCode?: string;
  sourceSheetName?: string;
  status: string;
  enquiryDate: string;
  enquiry?: string;
  customFields?: Record<string, string>;
  version?: number;
  nextFollowUp: string;
  value: string;
  lastContact: string;
  approvalStatus?: 'pending_review' | 'approved' | 'rejected' | string;
  reviewedById?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string;
  isArchived?: boolean;
  archivedAt?: string | null;
  archivedReason?: string;
  wonAt?: string | null;
  wonByUserId?: string | null;
  wonByName?: string;
  createdAt: string;
  updatedAt: string;
  notes: LeadNote[];
  sheetReferences?: LeadSheetReference[];
}

export interface Institution {
  id: string;
  institutionCode: string;
  name: string;
  type: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  state: string;
  district: string;
  city: string;
  status: 'active' | 'inactive' | string;
  leadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignRecord {
  id: string;
  campaignCode: string | null;
  name: string;
  type: string;
  source: string;
  description: string;
  startDate: string;
  endDate: string;
  status: 'draft' | 'active' | 'paused' | 'completed' | 'archived' | string;
  active: boolean;
  leadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  products: string;
  active: boolean;
  phone: string;
  email: string;
  joined: string;
  updatedAt?: string;
  ghost?: boolean;
}

export interface AppSettings {
  followUpGapDays: number;
  timezone?: string;
  owners: string[];
  sources: string[];
  products: string[];
  campaigns: string[];
  cleaningRules?: string[];
}

export type RoleMode = 'Super admin' | 'Executive';
export type LeadOutcome = 'Running' | 'Converted' | 'Closed';

export interface DateFilters {
  range: string;
  from: string;
  to: string;
  source: string;
  product: string;
  campaign: string;
  owner: string;
}

export interface LeadFilters extends DateFilters {
  q: string;
  status: string;
  special: string;
  sheetId?: string;
  enquiry?: string;
}

export interface ReportDoc {
  title: string;
  filename: string;
  html: string;
}
