import * as XLSX from 'xlsx';
import { prisma } from '../lib/prisma.ts';
import { csvCell } from '../lib/sheetRules.ts';
import { todayInTimezone } from '../lib/businessRules.ts';
import { diffLeadFields, recordLeadActivity } from './activityService.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';
import { columnConfigService } from './columnConfigService.ts';
import { leadService } from './leadService.ts';
import { normalizeFieldKey, templateService, type TemplateFieldConfig } from './templateService.ts';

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

export interface ManualSheetRowDTO {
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

export interface ManualSheetSummaryDTO {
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

export interface ManualSheetDetailDTO extends ManualSheetSummaryDTO {
  columns: ManualSheetColumnDef[];
  columnOrder: string[];
  hiddenColumns: string[];
  savedFilters: Record<string, string>;
  rows: ManualSheetRowDTO[];
}

export interface WorkspaceStateDTO {
  lastManualSheetId: string | null;
  lastManualRowIndex: number;
  lastManualFilters: Record<string, string>;
  lastManualColumnOrder: string[];
  updatedAt: string | null;
}

const CORE_LEAD_FIELD_KEYS = new Set([
  'name',
  'phone',
  'email',
  'workEmail',
  'institute',
  'designation',
  'city',
  'state',
  'source',
  'campaign',
  'product',
  'owner',
  'status',
  'enquiryDate',
  'enquiry',
  'nextFollowUp',
  'value',
]);

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function generateNextManualSheetCode(): Promise<string> {
  const rows = await prisma.sheet.findMany({
    where: { sheetCode: { startsWith: 'MSH-' } },
    select: { sheetCode: true },
  });
  let max = 0;
  for (const r of rows) {
    const m = r.sheetCode.match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `MSH-${String(max + 1).padStart(4, '0')}`;
}

function mapKeyToCanonicalLeadField(fieldKey: string): string {
  const k = normalizeFieldKey(fieldKey);
  if (['name', 'full_name', 'lead_name', 'contact_person', 'contact_name'].includes(k)) return 'name';
  if (['phone', 'mobile', 'phone_number', 'mobile_number', 'contact_number', 'whatsapp'].includes(k)) return 'phone';
  if (['email', 'email_address', 'mail'].includes(k)) return 'email';
  if (['work_email', 'workemail', 'official_email'].includes(k)) return 'workEmail';
  if (['institute', 'institution', 'institution_name', 'college', 'college_name', 'organization', 'organisation'].includes(k)) return 'institute';
  if (['designation', 'job_title', 'role'].includes(k)) return 'designation';
  if (['city', 'district', 'location'].includes(k)) return 'city';
  if (['state', 'region'].includes(k)) return 'state';
  if (['source', 'lead_source', 'channel'].includes(k)) return 'source';
  if (['campaign', 'campaign_name', 'ad_name'].includes(k)) return 'campaign';
  if (['product', 'program', 'programme', 'application'].includes(k)) return 'product';
  if (['status', 'stage'].includes(k)) return 'status';
  if (['enquiry_date', 'enquirydate', 'inquiry_date', 'date'].includes(k)) return 'enquiryDate';
  if (['enquiry', 'enquiry_details', 'inquiry', 'requirement', 'query', 'remarks', 'notes'].includes(k)) return 'enquiry';
  if (['next_follow_up', 'nextfollowup', 'follow_up_date'].includes(k)) return 'nextFollowUp';
  if (['value', 'expected_value', 'deal_value'].includes(k)) return 'value';
  return fieldKey;
}

function getRowValue(values: Record<string, string>, canonicalKey: string): string {
  if (values[canonicalKey] !== undefined && String(values[canonicalKey]).trim() !== '') {
    return String(values[canonicalKey]).trim();
  }
  for (const [k, v] of Object.entries(values)) {
    if (mapKeyToCanonicalLeadField(k) === canonicalKey && String(v ?? '').trim() !== '') {
      return String(v).trim();
    }
  }
  return '';
}

function validateRow(
  values: Record<string, string>,
  columns: ManualSheetColumnDef[],
  existingLeadId: string | null,
): { rowStatus: 'draft' | 'valid' | 'invalid' | 'linked'; error: string } {
  if (existingLeadId) {
    return { rowStatus: 'linked', error: '' };
  }
  const hasAnyValue = Object.values(values).some((v) => String(v ?? '').trim() !== '');
  if (!hasAnyValue) {
    return { rowStatus: 'draft', error: '' };
  }

  const errors: string[] = [];
  for (const col of columns) {
    const val = String(values[col.fieldKey] ?? '').trim();
    if (col.required && !val) {
      errors.push(`${col.displayName} is required`);
      continue;
    }
    if (!val) continue;
    if ((col.dataType === 'email' || col.validationRule === 'email') && !/\S+@\S+\.\S+/.test(val)) {
      errors.push(`${col.displayName}: enter a valid email`);
    }
    if (col.dataType === 'tel' || col.validationRule === 'phone') {
      const digits = val.replace(/\D/g, '');
      if (digits.length < 8) {
        errors.push(`${col.displayName}: enter a valid phone number`);
      }
    }
    if ((col.dataType === 'number' || col.validationRule === 'number') && isNaN(Number(val))) {
      errors.push(`${col.displayName}: must be a number`);
    }
    if (col.validationRule === 'url' && !/^https?:\/\/\S+/i.test(val)) {
      errors.push(`${col.displayName}: must start with http:// or https://`);
    }
  }

  // Ensure central lead minimums (name + phone/email) when syncing later
  const nameVal = getRowValue(values, 'name');
  const phoneVal = getRowValue(values, 'phone');
  const emailVal = getRowValue(values, 'email') || getRowValue(values, 'workEmail');
  if (!nameVal) {
    errors.push('Name is required to link to Lead Register');
  }
  if (!phoneVal && !emailVal) {
    errors.push('Phone or Email is required');
  }

  if (errors.length > 0) {
    return { rowStatus: 'invalid', error: errors.slice(0, 2).join('; ') };
  }
  return { rowStatus: 'valid', error: '' };
}

async function resolveSheetColumns(sheet: {
  templateId: string | null;
  templateVersionId: string | null;
}): Promise<ManualSheetColumnDef[]> {
  const columns: ManualSheetColumnDef[] = [];
  const seenKeys = new Set<string>();

  // 1. If tied to a specific template version snapshot, use THAT EXACT frozen version!
  //    Publishing a new template version never mutates existing sheets.
  if (sheet.templateVersionId) {
    const version = await prisma.sheetTemplateVersion.findUnique({
      where: { id: sheet.templateVersionId },
    });
    if (version) {
      const tplFields = safeJsonParse<TemplateFieldConfig[]>(version.fieldsJson, []);
      const ordered = [...tplFields]
        .filter((f) => f.active !== false)
        .sort((a, b) => a.columnOrder - b.columnOrder);
      for (const f of ordered) {
        const key = f.fieldKey || normalizeFieldKey(f.fieldName);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        columns.push({
          fieldKey: key,
          displayName: f.displayName || f.fieldName,
          dataType: f.dataType || 'text',
          required: Boolean(f.required),
          validationRule: f.validationRule || 'none',
          isFixedTemplateField: true,
          isOptionalCustomField: false,
        });
      }
    }
  }

  // 2. Fallback default columns when no template was bound
  const globalCols = await columnConfigService.listColumns({
    includeArchived: false,
    includePendingDetected: false,
  });

  if (columns.length === 0) {
    const defaultCoreKeys = [
      'name',
      'phone',
      'email',
      'institute',
      'designation',
      'city',
      'state',
      'source',
      'campaign',
      'enquiry',
      'status',
      'nextFollowUp',
    ];
    for (const k of defaultCoreKeys) {
      const found = globalCols.find((c) => c.fieldKey === k);
      if (!found || seenKeys.has(found.fieldKey)) continue;
      seenKeys.add(found.fieldKey);
      columns.push({
        fieldKey: found.fieldKey,
        displayName: found.displayName.split(' / ')[0],
        dataType: found.dataType,
        required: found.fieldKey === 'name',
        validationRule: found.fieldKey === 'email' ? 'email' : found.fieldKey === 'phone' ? 'phone' : 'none',
        isFixedTemplateField: found.fieldKey === 'name',
        isOptionalCustomField: found.fieldKey !== 'name',
        options: found.options,
      });
    }
  }

  // 3. Append active optional custom fields configured by Super Admin in Settings
  for (const c of globalCols) {
    if (!c.isActive || c.isArchived || c.sourceStatus === 'detected_pending') continue;
    if (c.isCore || seenKeys.has(c.fieldKey)) continue;
    seenKeys.add(c.fieldKey);
    columns.push({
      fieldKey: c.fieldKey,
      displayName: c.displayName,
      dataType: c.dataType,
      required: false,
      validationRule: c.dataType === 'email' ? 'email' : c.dataType === 'tel' ? 'phone' : 'none',
      isFixedTemplateField: false,
      isOptionalCustomField: true,
      options: c.options,
    });
  }

  return columns;
}

function toSummaryDTO(
  row: {
    id: string;
    sheetCode: string;
    name: string;
    sheetType: string;
    isDefault: boolean;
    productId: string | null;
    productRef?: { id: string; name: string } | null;
    templateId: string | null;
    templateVersionId: string | null;
    templateName: string;
    templateVersion: string;
    status: string;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    version: number;
    lastActiveRow: number;
    createdById: string | null;
    createdByName: string;
    creatorRole: string;
    assignedToId?: string | null;
    assignedToName?: string;
    assignedToRole?: string;
    assignedById?: string | null;
    assignedByName?: string;
    assignedAt?: Date | null;
    assignmentNote?: string;
    description?: string;
    createdAt: Date;
    updatedAt: Date;
    _count?: { sheetReferences: number };
  },
  actor?: Pick<PublicUserDTO, 'id' | 'role'>,
): ManualSheetSummaryDTO {
  let sheetOrigin: 'created_by_me' | 'assigned_by_admin' | 'team_sheet' = 'team_sheet';
  if (actor) {
    if (row.assignedToId && row.assignedToId === actor.id && row.createdById !== actor.id) {
      sheetOrigin = 'assigned_by_admin';
    } else if (row.createdById === actor.id) {
      sheetOrigin = 'created_by_me';
    } else if (row.creatorRole === 'super_admin' && row.assignedToId) {
      sheetOrigin = 'assigned_by_admin';
    }
  } else if (row.creatorRole === 'super_admin' && row.assignedToId) {
    sheetOrigin = 'assigned_by_admin';
  }

  return {
    id: row.id,
    sheetCode: row.sheetCode,
    name: row.name,
    sheetType: row.sheetType,
    isDefault: Boolean(row.isDefault),
    productId: row.productId,
    productName: row.productRef?.name || '',
    templateId: row.templateId,
    templateVersionId: row.templateVersionId,
    templateName: row.templateName || '',
    templateVersion: row.templateVersion || '',
    status: row.status,
    totalRows: row.totalRows,
    validRows: row.validRows,
    invalidRows: row.invalidRows,
    linkedLeadsCount: row._count?.sheetReferences ?? 0,
    version: row.version ?? 1,
    lastActiveRow: row.lastActiveRow ?? 0,
    createdById: row.createdById,
    createdByName: row.createdByName,
    creatorRole: row.creatorRole,
    assignedToId: row.assignedToId ?? null,
    assignedToName: row.assignedToName || '',
    assignedToRole: row.assignedToRole || '',
    assignedById: row.assignedById ?? null,
    assignedByName: row.assignedByName || '',
    assignedAt: row.assignedAt ? row.assignedAt.toISOString() : null,
    assignmentNote: row.assignmentNote || '',
    description: row.description || '',
    sheetOrigin,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertSheetReadAccess(
  sheet: { sheetType: string; createdById: string | null; assignedToId?: string | null; creatorRole?: string },
  actor: PublicUserDTO,
) {
  if (sheet.sheetType !== 'manual') {
    throw Object.assign(new Error('Manual sheet not found.'), { status: 404 });
  }
  const isCreator = sheet.createdById === actor.id;
  const isAssignee = Boolean(sheet.assignedToId && sheet.assignedToId === actor.id);
  if (actor.role === 'executive') {
    if (!isCreator && !isAssignee) {
      throw Object.assign(new Error('You do not have permission to access another user\'s private sheet.'), {
        status: 403,
      });
    }
    return;
  }
  if (actor.role === 'seo_manager') {
    if (!isAssignee && !isCreator) {
      throw Object.assign(new Error('You do not have permission to access this manual sheet.'), {
        status: 403,
      });
    }
    return;
  }
  if (actor.role === 'super_admin' || actor.role === 'director' || actor.role === 'marketing_manager') {
    return;
  }
  throw Object.assign(new Error('You do not have permission to view manual sheets.'), { status: 403 });
}

function assertSheetWriteAccess(
  sheet: { sheetType: string; createdById: string | null; assignedToId?: string | null; status: string },
  actor: PublicUserDTO,
) {
  if (sheet.sheetType !== 'manual') {
    throw Object.assign(new Error('Manual sheet not found.'), { status: 404 });
  }
  if (actor.role === 'director') {
    throw Object.assign(new Error('You have read-only access and cannot modify manual sheets.'), { status: 403 });
  }
  const isCreator = sheet.createdById === actor.id;
  const isAssignee = Boolean(sheet.assignedToId && sheet.assignedToId === actor.id);
  if (actor.role === 'executive' && !isCreator && !isAssignee) {
    throw Object.assign(new Error('You can only edit your own or assigned manual sheets.'), { status: 403 });
  }
  if (actor.role === 'marketing_manager' && !isCreator && !isAssignee) {
    throw Object.assign(new Error('You can only edit your own or assigned manual sheets.'), { status: 403 });
  }
  if (actor.role === 'seo_manager' && !isAssignee) {
    throw Object.assign(new Error('You can only edit manual sheets assigned to you.'), { status: 403 });
  }
  if (sheet.status === 'archived') {
    throw Object.assign(new Error('Archived sheets cannot be modified.'), { status: 409 });
  }
}

export const manualSheetService = {
  async ensureDefaultSheet(actor: PublicUserDTO): Promise<ManualSheetSummaryDTO> {
    const existing = await prisma.sheet.findFirst({
      where: {
        sheetType: 'manual',
        createdById: actor.id,
        isDefault: true,
        status: { not: 'archived' },
      },
      include: {
        productRef: { select: { id: true, name: true } },
        _count: { select: { sheetReferences: true } },
      },
    });
    if (existing) {
      return toSummaryDTO(existing);
    }

    // Bind an approved active template if one exists
    const approvedTemplates = await templateService.listTemplates({ onlyApprovedActive: true });
    const defaultTpl = approvedTemplates[0] || null;
    const defaultVer = defaultTpl?.activeVersion || null;
    const firstProduct = await prisma.product.findFirst({
      where: { active: true },
      orderBy: { productCode: 'asc' },
    });

    const sheetCode = await generateNextManualSheetCode();
    const created = await prisma.sheet.create({
      data: {
        sheetCode,
        name: `${actor.name} – Default Manual Sheet`,
        sheetType: 'manual',
        isDefault: true,
        createdById: actor.id,
        createdByName: actor.name,
        creatorRole: actor.role,
        productId: defaultTpl?.productId || firstProduct?.id || null,
        templateId: defaultTpl?.id || null,
        templateVersionId: defaultVer?.id || null,
        templateName: defaultTpl?.name || 'Standard Lead Entry',
        templateVersion: defaultVer?.versionLabel || 'Default',
        status: 'draft',
        description: 'Private default manual-entry sheet for daily lead capture.',
        history: {
          create: {
            event: 'sheet_created',
            fromStatus: '',
            toStatus: 'draft',
            actorUserId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            actorRole: actor.role,
            note: 'Default private manual-entry sheet provisioned automatically.',
          },
        },
      },
      include: {
        productRef: { select: { id: true, name: true } },
        _count: { select: { sheetReferences: true } },
      },
    });

    await auditService.log({
      event: 'manual_sheet_created',
      module: 'sheets',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        sheetCode: created.sheetCode,
        name: created.name,
        isDefault: true,
        templateName: created.templateName,
        templateVersion: created.templateVersion,
      },
    });

    return toSummaryDTO(created);
  },

  async getWorkspaceState(userId: string): Promise<WorkspaceStateDTO> {
    const state = await prisma.userWorkspaceState.findUnique({ where: { userId } });
    if (!state) {
      return {
        lastManualSheetId: null,
        lastManualRowIndex: 0,
        lastManualFilters: {},
        lastManualColumnOrder: [],
        updatedAt: null,
      };
    }
    return {
      lastManualSheetId: state.lastManualSheetId,
      lastManualRowIndex: state.lastManualRowIndex,
      lastManualFilters: safeJsonParse<Record<string, string>>(state.lastManualFiltersJson, {}),
      lastManualColumnOrder: safeJsonParse<string[]>(state.lastManualColumnOrderJson, []),
      updatedAt: state.updatedAt.toISOString(),
    };
  },

  async updateWorkspaceState(
    actor: PublicUserDTO,
    input: {
      lastManualSheetId?: string | null;
      lastManualRowIndex?: number;
      lastManualFilters?: Record<string, string>;
      lastManualColumnOrder?: string[];
    },
  ): Promise<WorkspaceStateDTO> {
    if (input.lastManualSheetId) {
      const sheet = await prisma.sheet.findUnique({ where: { id: input.lastManualSheetId } });
      if (
        !sheet ||
        sheet.sheetType !== 'manual' ||
        (actor.role !== 'super_admin' && sheet.createdById !== actor.id && sheet.assignedToId !== actor.id)
      ) {
        throw Object.assign(new Error('Cannot set workspace state to another user\'s sheet.'), { status: 403 });
      }
    }

    const existing = await prisma.userWorkspaceState.findUnique({ where: { userId: actor.id } });
    const updated = await prisma.userWorkspaceState.upsert({
      where: { userId: actor.id },
      update: {
        ...(input.lastManualSheetId !== undefined ? { lastManualSheetId: input.lastManualSheetId } : {}),
        ...(input.lastManualRowIndex !== undefined
          ? { lastManualRowIndex: Math.max(0, Math.floor(input.lastManualRowIndex)) }
          : {}),
        ...(input.lastManualFilters !== undefined
          ? { lastManualFiltersJson: JSON.stringify(input.lastManualFilters) }
          : {}),
        ...(input.lastManualColumnOrder !== undefined
          ? { lastManualColumnOrderJson: JSON.stringify(input.lastManualColumnOrder) }
          : {}),
      },
      create: {
        userId: actor.id,
        lastManualSheetId: input.lastManualSheetId ?? existing?.lastManualSheetId ?? null,
        lastManualRowIndex: Math.max(0, Math.floor(input.lastManualRowIndex ?? 0)),
        lastManualFiltersJson: JSON.stringify(input.lastManualFilters ?? {}),
        lastManualColumnOrderJson: JSON.stringify(input.lastManualColumnOrder ?? []),
      },
    });

    return {
      lastManualSheetId: updated.lastManualSheetId,
      lastManualRowIndex: updated.lastManualRowIndex,
      lastManualFilters: safeJsonParse<Record<string, string>>(updated.lastManualFiltersJson, {}),
      lastManualColumnOrder: safeJsonParse<string[]>(updated.lastManualColumnOrderJson, []),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async listMySheets(actor: PublicUserDTO): Promise<{
    sheets: ManualSheetSummaryDTO[];
    workspaceState: WorkspaceStateDTO;
  }> {
    // Do NOT auto-create a new sheet when opening Manual Entry.
    const where =
      actor.role === 'executive'
        ? {
            sheetType: 'manual',
            OR: [{ createdById: actor.id }, { assignedToId: actor.id }],
          }
        : actor.role === 'marketing_manager'
          ? {
              sheetType: 'manual',
              OR: [
                { createdById: actor.id },
                { assignedToId: actor.id },
                { creatorRole: 'executive' },
              ],
            }
          : actor.role === 'seo_manager'
            ? { sheetType: 'manual', assignedToId: actor.id }
            : { sheetType: 'manual' };

    const [rows, workspaceState] = await Promise.all([
      prisma.sheet.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          productRef: { select: { id: true, name: true } },
          _count: { select: { sheetReferences: true } },
        },
      }),
      this.getWorkspaceState(actor.id),
    ]);

    return {
      sheets: rows.map((r) => toSummaryDTO(r, actor)),
      workspaceState,
    };
  },

  async createAdminManualSheet(
    input: {
      name: string;
      productId: string;
      templateId?: string | null;
      description?: string;
      assignmentRole?: 'executive' | 'marketing_manager' | 'seo_manager' | '';
      assignedToId?: string | null;
      assignmentDate?: string;
      status?: string;
      note?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ManualSheetDetailDTO> {
    if (actor.role !== 'super_admin') {
      throw Object.assign(new Error('Only Super Admin can create and assign manual sheets.'), { status: 403 });
    }
    const name = String(input.name || '').trim();
    if (name.length < 2) {
      throw Object.assign(new Error('Sheet Name must be at least 2 characters.'), { status: 400 });
    }
    const product = await prisma.product.findUnique({ where: { id: input.productId } });
    if (!product || !product.active) {
      throw Object.assign(new Error('Select a valid active product.'), { status: 400 });
    }

    let templateId: string | null = null;
    let templateVersionId: string | null = null;
    let templateName = 'Standard Lead Entry';
    let templateVersion = 'Default';
    if (input.templateId && input.templateId.trim()) {
      const { template, version } = await templateService.getApprovedVersionForUpload(input.templateId.trim());
      templateId = template.id;
      templateVersionId = version.id;
      templateName = template.name;
      templateVersion = version.versionLabel;
    }

    let assignee: { id: string; name: string; role: string; email: string } | null = null;
    if (input.assignedToId && input.assignedToId.trim()) {
      const target = await prisma.user.findUnique({
        where: { id: input.assignedToId.trim() },
        select: { id: true, name: true, role: true, email: true, status: true, emailVerified: true },
      });
      if (!target || target.status !== 'active' || !target.emailVerified) {
        throw Object.assign(new Error('Selected employee must be an active, activated account from Account Control.'), { status: 400 });
      }
      if (!['executive', 'marketing_manager', 'seo_manager'].includes(target.role)) {
        throw Object.assign(new Error('Manual sheets can only be assigned to Executive, Marketing Manager, or SEO Manager accounts.'), { status: 400 });
      }
      if (input.assignmentRole && target.role !== input.assignmentRole) {
        throw Object.assign(new Error('Selected employee does not match the chosen Assignment Role.'), { status: 400 });
      }
      assignee = { id: target.id, name: target.name, role: target.role, email: target.email };
    }

    const allowedStatuses = new Set(['draft', 'submitted', 'awaiting_review', 'approved']);
    const sheetStatus = input.status && allowedStatuses.has(input.status) ? input.status : 'draft';
    const assignedDateObj =
      assignee && input.assignmentDate && /^\d{4}-\d{2}-\d{2}/.test(input.assignmentDate)
        ? new Date(`${input.assignmentDate.slice(0, 10)}T09:00:00.000Z`)
        : assignee
          ? new Date()
          : null;
    const note = String(input.note || '').trim();
    const sheetCode = await generateNextManualSheetCode();

    const created = await prisma.sheet.create({
      data: {
        sheetCode,
        name,
        sheetType: 'manual',
        isDefault: false,
        createdById: actor.id,
        createdByName: actor.name,
        creatorRole: actor.role,
        productId: product.id,
        templateId,
        templateVersionId,
        templateName,
        templateVersion,
        status: sheetStatus,
        description: String(input.description || '').trim(),
        assignedToId: assignee?.id ?? null,
        assignedToName: assignee?.name ?? '',
        assignedToRole: assignee?.role ?? '',
        assignedById: assignee ? actor.id : null,
        assignedByName: assignee ? actor.name : '',
        assignedAt: assignedDateObj,
        assignmentNote: assignee ? note : '',
        history: {
          create: {
            event: 'sheet_created',
            fromStatus: '',
            toStatus: sheetStatus,
            actorUserId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            actorRole: actor.role,
            note: assignee
              ? `Manual sheet created by Super Admin for ${product.name} (${templateName} ${templateVersion}) and assigned to ${assignee.name} (${assignee.role}).${note ? ` Note: ${note}` : ''}`
              : `Manual sheet created by Super Admin for ${product.name} (${templateName} ${templateVersion}).`,
          },
        },
        ...(assignee
          ? {
              assignments: {
                create: {
                  assignedToId: assignee.id,
                  assignedToName: assignee.name,
                  assignedToRole: assignee.role,
                  assignedById: actor.id,
                  assignedByName: actor.name,
                  assignedByRole: actor.role,
                  previousAssigneeName: '',
                  note,
                  assignedAt: assignedDateObj || new Date(),
                },
              },
            }
          : {}),
      },
    });

    await auditService.log({
      event: assignee ? 'manual_sheet_created_and_assigned' : 'manual_sheet_created',
      module: 'sheets',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        sheetCode: created.sheetCode,
        name: created.name,
        productName: product.name,
        templateName,
        templateVersion,
        status: sheetStatus,
        assignedToId: assignee?.id ?? null,
        assignedToName: assignee?.name ?? '',
        assignedToRole: assignee?.role ?? '',
      },
      ipAddress,
    });

    return (await this.getSheetDetail(created.id, actor))!;
  },

  async assignManualSheet(
    sheetId: string,
    input: {
      assignedToId: string;
      assignmentDate?: string;
      note?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ManualSheetDetailDTO> {
    if (actor.role !== 'super_admin') {
      throw Object.assign(new Error('Only Super Admin can assign manual sheets.'), { status: 403 });
    }
    const existing = await prisma.sheet.findUnique({ where: { id: sheetId } });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });

    const target = await prisma.user.findUnique({
      where: { id: input.assignedToId },
      select: { id: true, name: true, role: true, email: true, status: true, emailVerified: true },
    });
    if (!target || target.status !== 'active' || !target.emailVerified) {
      throw Object.assign(new Error('Selected employee must be an active, activated account from Account Control.'), { status: 400 });
    }
    if (!['executive', 'marketing_manager', 'seo_manager'].includes(target.role)) {
      throw Object.assign(new Error('Manual sheets can only be assigned to Executive, Marketing Manager, or SEO Manager accounts.'), { status: 400 });
    }

    const assignedAt =
      input.assignmentDate && /^\d{4}-\d{2}-\d{2}/.test(input.assignmentDate)
        ? new Date(`${input.assignmentDate.slice(0, 10)}T09:00:00.000Z`)
        : new Date();
    const note = String(input.note || '').trim();
    const previousAssigneeName = existing.assignedToName || '';

    await prisma.$transaction([
      prisma.sheet.update({
        where: { id: sheetId },
        data: {
          assignedToId: target.id,
          assignedToName: target.name,
          assignedToRole: target.role,
          assignedById: actor.id,
          assignedByName: actor.name,
          assignedAt,
          assignmentNote: note,
          version: { increment: 1 },
        },
      }),
      prisma.sheetAssignment.create({
        data: {
          sheetId,
          assignedToId: target.id,
          assignedToName: target.name,
          assignedToRole: target.role,
          assignedById: actor.id,
          assignedByName: actor.name,
          assignedByRole: actor.role,
          previousAssigneeName,
          note,
          assignedAt,
        },
      }),
      prisma.sheetHistoryEvent.create({
        data: {
          sheetId,
          event: 'status_changed',
          fromStatus: existing.status,
          toStatus: existing.status,
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: previousAssigneeName
            ? `Sheet reassigned from ${previousAssigneeName} to ${target.name} (${target.role}).${note ? ` Note: ${note}` : ''}`
            : `Sheet assigned to ${target.name} (${target.role}).${note ? ` Note: ${note}` : ''}`,
        },
      }),
    ]);

    await auditService.log({
      event: previousAssigneeName ? 'manual_sheet_reassigned' : 'manual_sheet_assigned',
      module: 'sheets',
      recordId: sheetId,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { assignedToName: previousAssigneeName, assignedToRole: existing.assignedToRole },
      newValue: { assignedToId: target.id, assignedToName: target.name, assignedToRole: target.role },
      ipAddress,
    });

    return (await this.getSheetDetail(sheetId, actor))!;
  },

  async getSheetAssignments(sheetId: string, actor: PublicUserDTO) {
    const existing = await prisma.sheet.findUnique({ where: { id: sheetId } });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    if (
      actor.role !== 'super_admin' &&
      actor.role !== 'director' &&
      actor.role !== 'marketing_manager' &&
      existing.createdById !== actor.id &&
      existing.assignedToId !== actor.id
    ) {
      throw Object.assign(new Error('Access denied.'), { status: 403 });
    }
    const rows = await prisma.sheetAssignment.findMany({
      where: { sheetId },
      orderBy: { assignedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      sheetId: r.sheetId,
      assignedToId: r.assignedToId,
      assignedToName: r.assignedToName,
      assignedToRole: r.assignedToRole,
      assignedById: r.assignedById,
      assignedByName: r.assignedByName,
      assignedByRole: r.assignedByRole,
      previousAssigneeName: r.previousAssigneeName,
      note: r.note,
      assignedAt: r.assignedAt.toISOString(),
    }));
  },

  async createSheet(
    input: {
      name: string;
      productId: string;
      templateId?: string | null;
      description?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ManualSheetDetailDTO> {
    if (actor.role === 'director' || actor.role === 'seo_manager') {
      throw Object.assign(new Error('You do not have permission to create manual sheets.'), { status: 403 });
    }
    const name = String(input.name || '').trim();
    if (name.length < 2) {
      throw Object.assign(new Error('Sheet Name must be at least 2 characters.'), { status: 400 });
    }

    const product = await prisma.product.findUnique({ where: { id: input.productId } });
    if (!product || !product.active) {
      throw Object.assign(new Error('Select a valid active product.'), { status: 400 });
    }

    let templateId: string | null = null;
    let templateVersionId: string | null = null;
    let templateName = 'Standard Lead Entry';
    let templateVersion = 'Default';

    if (input.templateId && input.templateId.trim()) {
      const { template, version } = await templateService.getApprovedVersionForUpload(input.templateId.trim());
      templateId = template.id;
      templateVersionId = version.id;
      templateName = template.name;
      templateVersion = version.versionLabel;
    }

    const sheetCode = await generateNextManualSheetCode();
    const created = await prisma.sheet.create({
      data: {
        sheetCode,
        name,
        sheetType: 'manual',
        isDefault: false,
        createdById: actor.id,
        createdByName: actor.name,
        creatorRole: actor.role,
        productId: product.id,
        templateId,
        templateVersionId,
        templateName,
        templateVersion,
        status: 'draft',
        description: String(input.description || '').trim(),
        history: {
          create: {
            event: 'sheet_created',
            fromStatus: '',
            toStatus: 'draft',
            actorUserId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            actorRole: actor.role,
            note: `Manual sheet created for ${product.name} using ${templateName} (${templateVersion}).`,
          },
        },
      },
      include: {
        productRef: { select: { id: true, name: true } },
        _count: { select: { sheetReferences: true } },
      },
    });

    await this.updateWorkspaceState(actor, { lastManualSheetId: created.id, lastManualRowIndex: 0 });

    await auditService.log({
      event: 'manual_sheet_created',
      module: 'sheets',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        sheetCode: created.sheetCode,
        name: created.name,
        productId: product.id,
        productName: product.name,
        templateId,
        templateName,
        templateVersion,
      },
      ipAddress,
    });

    return (await this.getSheetDetail(created.id, actor))!;
  },

  async getSheetDetail(id: string, actor: PublicUserDTO): Promise<ManualSheetDetailDTO | null> {
    const row = await prisma.sheet.findUnique({
      where: { id },
      include: {
        productRef: { select: { id: true, name: true } },
        _count: { select: { sheetReferences: true } },
        manualRows: {
          orderBy: { rowIndex: 'asc' },
          include: {
            leadRef: { select: { id: true, token: true, status: true } },
          },
        },
      },
    });
    if (!row) return null;
    assertSheetReadAccess(row, actor);

    const columns = await resolveSheetColumns(row);
    const columnOrder = safeJsonParse<string[]>(row.columnOrderJson, []);
    const hiddenColumns = safeJsonParse<string[]>(row.hiddenColumnsJson, []);
    const savedFilters = safeJsonParse<Record<string, string>>(row.savedFiltersJson, {});

    return {
      ...toSummaryDTO(row, actor),
      columns,
      columnOrder,
      hiddenColumns,
      savedFilters,
      rows: row.manualRows.map((mr) => ({
        id: mr.id,
        rowIndex: mr.rowIndex,
        values: safeJsonParse<Record<string, string>>(mr.valuesJson, {}),
        rowStatus: mr.rowStatus,
        validationError: mr.validationError,
        leadId: mr.leadId,
        leadToken: mr.leadRef?.token || '',
        leadStatus: mr.leadRef?.status || '',
        updatedAt: mr.updatedAt.toISOString(),
      })),
    };
  },

  async renameSheet(
    id: string,
    name: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ManualSheetDetailDTO> {
    const existing = await prisma.sheet.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    assertSheetWriteAccess(existing, actor);

    const trimmed = String(name || '').trim();
    if (trimmed.length < 2) {
      throw Object.assign(new Error('Sheet Name must be at least 2 characters.'), { status: 400 });
    }
    if (trimmed === existing.name) {
      return (await this.getSheetDetail(id, actor))!;
    }

    await prisma.$transaction([
      prisma.sheet.update({
        where: { id },
        data: { name: trimmed, version: { increment: 1 } },
      }),
      prisma.sheetHistoryEvent.create({
        data: {
          sheetId: id,
          event: 'draft_saved',
          fromStatus: existing.status,
          toStatus: existing.status,
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: `Sheet renamed from "${existing.name}" to "${trimmed}".`,
        },
      }),
    ]);

    await auditService.log({
      event: 'manual_sheet_renamed',
      module: 'sheets',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { name: existing.name },
      newValue: { name: trimmed },
      ipAddress,
    });

    return (await this.getSheetDetail(id, actor))!;
  },

  async autosaveSheet(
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
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ManualSheetDetailDTO> {
    const existing = await prisma.sheet.findUnique({
      where: { id },
      include: { manualRows: true },
    });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    assertSheetWriteAccess(existing, actor);

    // Protect against overwriting newer changes saved from another tab/device
    if (
      payload.expectedVersion !== undefined &&
      Number.isFinite(Number(payload.expectedVersion)) &&
      existing.version !== Number(payload.expectedVersion)
    ) {
      throw Object.assign(
        new Error('A newer version of this sheet was saved elsewhere. Reload to avoid overwriting newer edits.'),
        { status: 409, code: 'VERSION_CONFLICT', currentVersion: existing.version },
      );
    }

    const columns = await resolveSheetColumns(existing);
    const requiredKeys = new Set(columns.filter((c) => c.required || c.isFixedTemplateField).map((c) => c.fieldKey));
    const existingRowsById = new Map(existing.manualRows.map((r) => [r.id, r]));

    // Ensure fixed required template columns can NEVER be hidden
    const safeHidden = payload.hiddenColumns
      ? [...new Set(payload.hiddenColumns.filter((k) => !requiredKeys.has(k)))]
      : undefined;

    let addedRowsCount = 0;
    let updatedRowsCount = 0;
    let totalRows = existing.totalRows;
    let validRows = existing.validRows;
    let invalidRows = existing.invalidRows;
    const renamed = payload.name !== undefined && payload.name.trim() && payload.name.trim() !== existing.name;

    await prisma.$transaction(async (tx) => {
      if (Array.isArray(payload.rows)) {
        const keepIds = new Set<string>();
        totalRows = 0;
        validRows = 0;
        invalidRows = 0;

        const rowsPayload = payload.rows;
        for (let i = 0; i < rowsPayload.length; i++) {
          const item: { id?: string; rowIndex: number; values: Record<string, string> } = rowsPayload[i];
          const cleanValues: Record<string, string> = {};
          if (item.values && typeof item.values === 'object') {
            for (const [rawKey, rawVal] of Object.entries(item.values)) {
              const key = String(rawKey || '').trim();
              if (key) cleanValues[key] = String(rawVal ?? '').trim();
            }
          }
          const existingRow = item.id ? existingRowsById.get(item.id) : undefined;
          const validation = validateRow(cleanValues, columns, existingRow?.leadId || null);
          const serialized = JSON.stringify(cleanValues);

          const hasData = Object.values(cleanValues).some((v) => v !== '');
          if (hasData || existingRow?.leadId) {
            totalRows++;
            if (validation.rowStatus === 'valid' || validation.rowStatus === 'linked') validRows++;
            else if (validation.rowStatus === 'invalid') invalidRows++;
          }

          if (existingRow) {
            keepIds.add(existingRow.id);
            if (
              existingRow.valuesJson !== serialized ||
              existingRow.rowIndex !== i ||
              existingRow.rowStatus !== validation.rowStatus ||
              existingRow.validationError !== validation.error
            ) {
              await tx.manualSheetRow.update({
                where: { id: existingRow.id },
                data: {
                  rowIndex: i,
                  valuesJson: serialized,
                  rowStatus: validation.rowStatus,
                  validationError: validation.error,
                },
              });
              updatedRowsCount++;

              // Sync edits on linked central leads back to Lead + structured Lead Activity (no duplicates)
              if (existingRow.leadId && existingRow.valuesJson !== serialized) {
                const leadRow = await tx.lead.findUnique({ where: { id: existingRow.leadId } });
                if (leadRow && !(leadRow.status === 'Won' && actor.role === 'executive')) {
                  const prevValues = safeJsonParse<Record<string, string>>(existingRow.valuesJson, {});
                  const leadPatch: Record<string, unknown> = {};
                  const coreBefore: Record<string, unknown> = {
                    name: leadRow.name,
                    phone: leadRow.phone,
                    email: leadRow.email,
                    workEmail: leadRow.workEmail,
                    institute: leadRow.institute,
                    designation: leadRow.designation,
                    city: leadRow.city,
                    state: leadRow.state,
                    source: leadRow.source,
                    campaign: leadRow.campaign,
                    product: leadRow.product,
                    status: leadRow.status,
                    enquiryDate: leadRow.enquiryDate,
                    enquiry: leadRow.enquiry,
                    nextFollowUp: leadRow.nextFollowUp,
                    value: leadRow.value,
                  };
                  const coreKeys = Object.keys(coreBefore);
                  for (const ck of coreKeys) {
                    const oldRowVal = getRowValue(prevValues, ck);
                    const newRowVal = getRowValue(cleanValues, ck);
                    if (oldRowVal !== newRowVal && newRowVal !== String(coreBefore[ck] ?? '').trim()) {
                      if (ck === 'status' && newRowVal === 'Won' && leadRow.status !== 'Won') {
                        leadPatch.wonAt = new Date();
                        leadPatch.wonByUserId = actor.id;
                        leadPatch.wonByName = actor.name;
                      }
                      leadPatch[ck] = newRowVal;
                    }
                  }
                  if (Object.keys(leadPatch).length > 0) {
                    await tx.lead.update({
                      where: { id: leadRow.id },
                      data: { ...leadPatch, version: { increment: 1 } },
                    });
                    const changes = diffLeadFields(coreBefore, leadPatch, {
                      sourceSheetName: existing.name,
                    });
                    const today = todayInTimezone();
                    for (const chg of changes) {
                      await recordLeadActivity(tx, {
                        leadId: leadRow.id,
                        at: today,
                        by: actor.name,
                        ownerUserId: actor.id,
                        actorRole: actor.role,
                        ch: chg.channel,
                        activityType: chg.activityType,
                        oldValue: chg.oldValue,
                        newValue: chg.newValue,
                        sourceSheetId: existing.id,
                        sourceSheetName: existing.name,
                        productName: String(leadPatch.product ?? leadRow.product ?? ''),
                        campaignName: String(leadPatch.campaign ?? leadRow.campaign ?? ''),
                        st: chg.st ?? null,
                        text: chg.text,
                      });
                    }
                  }
                }
              }
            }
          } else {
            const created = await tx.manualSheetRow.create({
              data: {
                sheetId: id,
                rowIndex: i,
                valuesJson: serialized,
                rowStatus: validation.rowStatus,
                validationError: validation.error,
              },
            });
            keepIds.add(created.id);
            if (hasData) addedRowsCount++;
          }
        }

        // Only delete unlinked draft rows that the user intentionally removed
        for (const oldRow of existing.manualRows) {
          if (!keepIds.has(oldRow.id) && !oldRow.leadId) {
            await tx.manualSheetRow.delete({ where: { id: oldRow.id } });
          }
        }
      }

      const sheetData: Record<string, unknown> = {
        version: { increment: 1 },
        totalRows,
        validRows,
        invalidRows,
      };
      if (renamed && payload.name) sheetData.name = payload.name.trim();
      if (payload.lastActiveRow !== undefined) {
        sheetData.lastActiveRow = Math.max(0, Math.floor(payload.lastActiveRow));
      }
      if (payload.columnOrder !== undefined) {
        sheetData.columnOrderJson = JSON.stringify(payload.columnOrder);
      }
      if (safeHidden !== undefined) {
        sheetData.hiddenColumnsJson = JSON.stringify(safeHidden);
      }
      if (payload.savedFilters !== undefined) {
        sheetData.savedFiltersJson = JSON.stringify(payload.savedFilters);
      }

      await tx.sheet.update({ where: { id }, data: sheetData });
    });

    // Update authenticated executive's resume state on server
    await this.updateWorkspaceState(actor, {
      lastManualSheetId: id,
      ...(payload.lastActiveRow !== undefined ? { lastManualRowIndex: payload.lastActiveRow } : {}),
      ...(payload.savedFilters !== undefined ? { lastManualFilters: payload.savedFilters } : {}),
      ...(payload.columnOrder !== undefined ? { lastManualColumnOrder: payload.columnOrder } : {}),
    });

    if (renamed || addedRowsCount > 0 || updatedRowsCount > 0) {
      await auditService.log({
        event: renamed ? 'manual_sheet_renamed' : addedRowsCount > 0 ? 'manual_sheet_row_created' : 'manual_sheet_updated',
        module: 'sheets',
        recordId: id,
        actorUserId: actor.id,
        actorEmail: actor.email,
        newValue: {
          sheetCode: existing.sheetCode,
          ...(renamed ? { name: payload.name!.trim() } : {}),
          addedRows: addedRowsCount,
          updatedRows: updatedRowsCount,
          totalRows,
          validRows,
          invalidRows,
        },
        ipAddress,
      });
    }

    return (await this.getSheetDetail(id, actor))!;
  },

  async syncRowsToCentralLeads(
    id: string,
    rowIds: string[] | undefined,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<{
    created: number;
    linkedExisting: number;
    skippedInvalid: number;
    details: Array<{ rowIndex: number; leadId: string; leadToken: string; action: 'created' | 'linked_existing' | 'skipped'; reason?: string }>;
    sheet: ManualSheetDetailDTO;
  }> {
    const existing = await prisma.sheet.findUnique({
      where: { id },
      include: {
        productRef: { select: { id: true, name: true } },
        manualRows: { orderBy: { rowIndex: 'asc' } },
      },
    });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    assertSheetWriteAccess(existing, actor);

    const columns = await resolveSheetColumns(existing);
    const targetRows = existing.manualRows.filter(
      (r) => !r.leadId && (!rowIds?.length || rowIds.includes(r.id)),
    );

    let created = 0;
    let linkedExisting = 0;
    let skippedInvalid = 0;
    const details: Array<{
      rowIndex: number;
      leadId: string;
      leadToken: string;
      action: 'created' | 'linked_existing' | 'skipped';
      reason?: string;
    }> = [];

    for (const mr of targetRows) {
      const values = safeJsonParse<Record<string, string>>(mr.valuesJson, {});
      const hasAnyValue = Object.values(values).some((v) => String(v ?? '').trim() !== '');
      if (!hasAnyValue) continue;

      const check = validateRow(values, columns, null);
      if (check.rowStatus === 'invalid') {
        skippedInvalid++;
        details.push({
          rowIndex: mr.rowIndex + 1,
          leadId: '',
          leadToken: '',
          action: 'skipped',
          reason: check.error,
        });
        continue;
      }

      const name = getRowValue(values, 'name');
      const phone = getRowValue(values, 'phone');
      const email = getRowValue(values, 'email');
      const workEmail = getRowValue(values, 'workEmail');
      const source = getRowValue(values, 'source') || 'Manual Sheet Entry';
      const productName = getRowValue(values, 'product') || existing.productRef?.name || '';

      // Central duplicate check — never create duplicate leads!
      const dup = await leadService.findDuplicateFor(phone, email, workEmail);
      if (dup) {
        await prisma.$transaction([
          prisma.leadSheetReference.upsert({
            where: {
              leadId_sheetName_sheetRefId: {
                leadId: dup.id,
                sheetName: existing.name,
                sheetRefId: `Row ${mr.rowIndex + 1}`,
              },
            },
            update: { sheetId: existing.id, source },
            create: {
              leadId: dup.id,
              sheetId: existing.id,
              sheetName: existing.name,
              sheetRefId: `Row ${mr.rowIndex + 1}`,
              source,
              importedById: actor.id,
            },
          }),
          prisma.manualSheetRow.update({
            where: { id: mr.id },
            data: { leadId: dup.id, rowStatus: 'linked', validationError: '' },
          }),
        ]);
        linkedExisting++;
        details.push({
          rowIndex: mr.rowIndex + 1,
          leadId: dup.id,
          leadToken: dup.token,
          action: 'linked_existing',
          reason: `Matched existing central lead on ${dup.reason}`,
        });
        continue;
      }

      // Collect non-core custom field values
      const customFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(values)) {
        const canonical = mapKeyToCanonicalLeadField(k);
        if (!CORE_LEAD_FIELD_KEYS.has(canonical) && String(v ?? '').trim() !== '') {
          customFields[k] = String(v).trim();
        }
      }

      const newLead = await leadService.createLead(
        {
          name,
          phone,
          email,
          workEmail,
          institute: getRowValue(values, 'institute'),
          designation: getRowValue(values, 'designation'),
          city: getRowValue(values, 'city'),
          state: getRowValue(values, 'state'),
          source,
          campaign: getRowValue(values, 'campaign'),
          product: productName,
          owner: actor.name,
          status: getRowValue(values, 'status') || 'New',
          enquiryDate: getRowValue(values, 'enquiryDate'),
          enquiry: getRowValue(values, 'enquiry'),
          nextFollowUp: getRowValue(values, 'nextFollowUp'),
          value: getRowValue(values, 'value'),
          customFields,
          note: `Added from manual sheet "${existing.name}" (${existing.sheetCode}, Row ${mr.rowIndex + 1}).`,
          actor: actor.name,
          sheetName: existing.name,
          sheetRefId: `Row ${mr.rowIndex + 1}`,
        },
        actor,
        ipAddress,
      );

      // Attach sheetId FK on the LeadSheetReference and mark the row linked
      await prisma.$transaction([
        prisma.leadSheetReference.updateMany({
          where: {
            leadId: newLead.id,
            sheetName: existing.name,
            sheetRefId: `Row ${mr.rowIndex + 1}`,
          },
          data: { sheetId: existing.id },
        }),
        prisma.manualSheetRow.update({
          where: { id: mr.id },
          data: { leadId: newLead.id, rowStatus: 'linked', validationError: '' },
        }),
      ]);

      created++;
      details.push({
        rowIndex: mr.rowIndex + 1,
        leadId: newLead.id,
        leadToken: newLead.token,
        action: 'created',
      });
    }

    if (created > 0 || linkedExisting > 0) {
      await prisma.sheetHistoryEvent.create({
        data: {
          sheetId: existing.id,
          event: 'draft_saved',
          fromStatus: existing.status,
          toStatus: existing.status,
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: `Synced to central Lead Register: ${created} created, ${linkedExisting} linked to existing leads.`,
        },
      });
      await auditService.log({
        event: 'manual_sheet_leads_synced',
        module: 'sheets',
        recordId: existing.id,
        actorUserId: actor.id,
        actorEmail: actor.email,
        newValue: { sheetCode: existing.sheetCode, created, linkedExisting, skippedInvalid },
        ipAddress,
      });
    }

    const updatedSheet = (await this.getSheetDetail(id, actor))!;
    return { created, linkedExisting, skippedInvalid, details, sheet: updatedSheet };
  },

  async archiveSheet(id: string, actor: PublicUserDTO, ipAddress = ''): Promise<ManualSheetDetailDTO> {
    const existing = await prisma.sheet.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    assertSheetWriteAccess(existing, actor);
    if (existing.isDefault) {
      throw Object.assign(new Error('Your default manual-entry sheet cannot be archived.'), { status: 400 });
    }

    await prisma.$transaction([
      prisma.sheet.update({
        where: { id },
        data: {
          status: 'archived',
          previousStatus: existing.status,
          archivedAt: new Date(),
          archivedById: actor.id,
          archivedReason: 'Archived by owner',
        },
      }),
      prisma.sheetHistoryEvent.create({
        data: {
          sheetId: id,
          event: 'archived',
          fromStatus: existing.status,
          toStatus: 'archived',
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: 'Manual sheet archived.',
        },
      }),
    ]);

    await auditService.log({
      event: 'manual_sheet_archived',
      module: 'sheets',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { status: existing.status },
      newValue: { status: 'archived' },
      ipAddress,
    });

    return (await this.getSheetDetail(id, actor))!;
  },

  async exportSheet(
    id: string,
    format: 'csv' | 'xlsx',
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ filename: string; contentType: string; data: string | Buffer }> {
    const detail = await this.getSheetDetail(id, actor);
    if (!detail) throw Object.assign(new Error('Sheet not found.'), { status: 404 });

    const orderedCols = (() => {
      if (!detail.columnOrder.length) return detail.columns;
      const byKey = new Map(detail.columns.map((c) => [c.fieldKey, c]));
      const ordered: ManualSheetColumnDef[] = [];
      for (const k of detail.columnOrder) {
        const col = byKey.get(k);
        if (col) {
          ordered.push(col);
          byKey.delete(k);
        }
      }
      for (const col of byKey.values()) ordered.push(col);
      return ordered;
    })();

    const headers = ['Row', 'Row Status', 'Central Lead Token', ...orderedCols.map((c) => c.displayName)];
    const records = detail.rows.map((r) => [
      String(r.rowIndex + 1),
      r.rowStatus,
      r.leadToken || '',
      ...orderedCols.map((c) => String(r.values[c.fieldKey] ?? '')),
    ]);

    await auditService.log({
      event: 'export_generated',
      module: 'exports',
      recordId: detail.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        exportType: 'manual_sheet',
        sheetCode: detail.sheetCode,
        format,
        rowCount: detail.rows.length,
      },
      ipAddress,
    });

    const safeCode = detail.sheetCode.replace(/[^A-Za-z0-9_-]/g, '') || 'manual_sheet';
    if (format === 'xlsx') {
      const ws = XLSX.utils.aoa_to_sheet([headers, ...records]);
      ws['!cols'] = headers.map(() => ({ wch: 18 }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Manual Sheet');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return {
        filename: `${safeCode}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        data: buf,
      };
    }

    const lines = [headers.map(csvCell).join(','), ...records.map((row) => row.map(csvCell).join(','))];
    return {
      filename: `${safeCode}.csv`,
      contentType: 'text/csv; charset=utf-8',
      data: `\ufeff${lines.join('\r\n')}`,
    };
  },

  async createFieldRequest(
    input: {
      sheetId?: string | null;
      templateId?: string | null;
      fieldLabel: string;
      suggestedType?: string;
      reason?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ) {
    const label = String(input.fieldLabel || '').trim();
    if (label.length < 2) {
      throw Object.assign(new Error('Field name must be at least 2 characters.'), { status: 400 });
    }
    const key = normalizeFieldKey(label);
    const existingCols = await prisma.leadColumnConfig.findMany({
      where: { isArchived: false },
      select: { fieldKey: true, displayName: true },
    });
    const dup = existingCols.find(
      (c) => normalizeFieldKey(c.fieldKey) === key || normalizeFieldKey(c.displayName) === key,
    );
    if (dup) {
      throw Object.assign(
        new Error(`An equivalent field ("${dup.displayName}") already exists in the CRM. Enable it as an optional column instead.`),
        { status: 409 },
      );
    }

    const created = await prisma.fieldChangeRequest.create({
      data: {
        requestedById: actor.id,
        requestedByName: actor.name,
        requestedByRole: actor.role,
        sheetId: input.sheetId || null,
        templateId: input.templateId || null,
        fieldLabel: label,
        suggestedType: String(input.suggestedType || 'text').trim(),
        reason: String(input.reason || '').trim(),
        status: 'pending',
      },
    });

    await auditService.log({
      event: 'field_change_requested',
      module: 'sheets',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: { fieldLabel: label, suggestedType: created.suggestedType, sheetId: created.sheetId },
      reason: created.reason,
      ipAddress,
    });

    return created;
  },

  async listFieldRequests(actor: PublicUserDTO) {
    const where =
      actor.role === 'executive' ? { requestedById: actor.id } : undefined;
    return prisma.fieldChangeRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  },
};
