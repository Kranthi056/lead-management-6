import { prisma } from '../lib/prisma.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';
import { normalizeFieldKey } from './templateService.ts';

export const COLUMN_DATA_TYPES = [
  'text',
  'tel',
  'email',
  'number',
  'date',
  'select',
  'textarea',
] as const;

export type ColumnDataType = (typeof COLUMN_DATA_TYPES)[number];

export interface LeadColumnConfigDTO {
  id: string;
  fieldKey: string;
  displayName: string;
  dataType: string;
  isCore: boolean;
  isActive: boolean;
  showInAllLeads: boolean;
  isArchived: boolean;
  sourceStatus: string;
  detectedFromSheetId: string | null;
  detectedFromSheetName: string;
  detectedHeader: string;
  defaultOrder: number;
  options: string[];
  createdAt: string;
  updatedAt: string;
}

export const CORE_LEAD_COLUMNS: Array<{
  fieldKey: string;
  displayName: string;
  dataType: ColumnDataType;
  defaultOrder: number;
  showInAllLeads: boolean;
}> = [
  { fieldKey: 'token', displayName: 'Token / Outcome', dataType: 'text', defaultOrder: 10, showInAllLeads: true },
  { fieldKey: 'name', displayName: 'Name / Institute', dataType: 'text', defaultOrder: 20, showInAllLeads: true },
  { fieldKey: 'phone', displayName: 'Phone / Email', dataType: 'tel', defaultOrder: 30, showInAllLeads: true },
  { fieldKey: 'email', displayName: 'Email', dataType: 'email', defaultOrder: 35, showInAllLeads: false },
  { fieldKey: 'workEmail', displayName: 'Work Email', dataType: 'email', defaultOrder: 36, showInAllLeads: false },
  { fieldKey: 'institute', displayName: 'Institution', dataType: 'text', defaultOrder: 38, showInAllLeads: false },
  { fieldKey: 'designation', displayName: 'Designation', dataType: 'text', defaultOrder: 39, showInAllLeads: false },
  { fieldKey: 'city', displayName: 'City', dataType: 'text', defaultOrder: 40, showInAllLeads: false },
  { fieldKey: 'state', displayName: 'State', dataType: 'text', defaultOrder: 41, showInAllLeads: false },
  { fieldKey: 'source', displayName: 'Source / Product', dataType: 'select', defaultOrder: 50, showInAllLeads: true },
  { fieldKey: 'product', displayName: 'Product', dataType: 'select', defaultOrder: 52, showInAllLeads: false },
  { fieldKey: 'campaign', displayName: 'Campaign', dataType: 'text', defaultOrder: 55, showInAllLeads: true },
  { fieldKey: 'enquiry', displayName: 'Enquiry Details', dataType: 'textarea', defaultOrder: 58, showInAllLeads: true },
  { fieldKey: 'owner', displayName: 'Owner', dataType: 'select', defaultOrder: 60, showInAllLeads: true },
  { fieldKey: 'status', displayName: 'Status', dataType: 'select', defaultOrder: 70, showInAllLeads: true },
  { fieldKey: 'nextFollowUp', displayName: 'Next Follow-up', dataType: 'date', defaultOrder: 80, showInAllLeads: true },
  { fieldKey: 'enquiryDate', displayName: 'Enquiry Date', dataType: 'date', defaultOrder: 90, showInAllLeads: true },
  { fieldKey: 'value', displayName: 'Expected Value', dataType: 'number', defaultOrder: 95, showInAllLeads: false },
  { fieldKey: 'autoFU', displayName: 'Auto Follow-up', dataType: 'date', defaultOrder: 100, showInAllLeads: true },
  { fieldKey: 'sourceSheetName', displayName: 'Source Sheet', dataType: 'text', defaultOrder: 53, showInAllLeads: false },
  { fieldKey: 'allocationDate', displayName: 'Allocation Date', dataType: 'date', defaultOrder: 65, showInAllLeads: false },
  { fieldKey: 'updatedAt', displayName: 'Last Updated', dataType: 'date', defaultOrder: 115, showInAllLeads: false },
  { fieldKey: 'latestNote', displayName: 'Latest Note', dataType: 'textarea', defaultOrder: 110, showInAllLeads: true },
];

// Canonical equivalent aliases to prevent duplicate detected column definitions
const KNOWN_EQUIVALENT_KEYS = new Map<string, string>([
  ['full_name', 'name'],
  ['lead_name', 'name'],
  ['contact_name', 'name'],
  ['contact_person', 'name'],
  ['phone_number', 'phone'],
  ['mobile', 'phone'],
  ['mobile_number', 'phone'],
  ['whatsapp', 'phone'],
  ['contact_number', 'phone'],
  ['email_address', 'email'],
  ['mail', 'email'],
  ['official_email', 'workEmail'],
  ['work_email', 'workEmail'],
  ['institution', 'institute'],
  ['institution_name', 'institute'],
  ['college', 'institute'],
  ['college_name', 'institute'],
  ['organization', 'institute'],
  ['organisation', 'institute'],
  ['job_title', 'designation'],
  ['role', 'designation'],
  ['lead_source', 'source'],
  ['channel', 'source'],
  ['campaign_name', 'campaign'],
  ['ad_name', 'campaign'],
  ['enquiry_date', 'enquiryDate'],
  ['inquiry_date', 'enquiryDate'],
  ['enquiry_details', 'enquiry'],
  ['inquiry', 'enquiry'],
  ['requirement', 'enquiry'],
  ['query', 'enquiry'],
  ['notes', 'latestNote'],
  ['remarks', 'latestNote'],
  ['expected_value', 'value'],
  ['deal_value', 'value'],
]);

function safeParseOptions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function toDTO(row: {
  id: string;
  fieldKey: string;
  displayName: string;
  dataType: string;
  isCore: boolean;
  isActive: boolean;
  showInAllLeads: boolean;
  isArchived: boolean;
  sourceStatus: string;
  detectedFromSheetId: string | null;
  detectedFromSheetName: string;
  detectedHeader: string;
  defaultOrder: number;
  optionsJson: string;
  createdAt: Date;
  updatedAt: Date;
}): LeadColumnConfigDTO {
  return {
    id: row.id,
    fieldKey: row.fieldKey,
    displayName: row.displayName,
    dataType: row.dataType,
    isCore: row.isCore,
    isActive: row.isActive,
    showInAllLeads: row.showInAllLeads,
    isArchived: row.isArchived,
    sourceStatus: row.sourceStatus,
    detectedFromSheetId: row.detectedFromSheetId,
    detectedFromSheetName: row.detectedFromSheetName,
    detectedHeader: row.detectedHeader,
    defaultOrder: row.defaultOrder,
    options: safeParseOptions(row.optionsJson),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const columnConfigService = {
  async ensureCoreColumns(): Promise<void> {
    for (const col of CORE_LEAD_COLUMNS) {
      const existing = await prisma.leadColumnConfig.findUnique({
        where: { fieldKey: col.fieldKey },
      });
      if (!existing) {
        await prisma.leadColumnConfig.create({
          data: {
            fieldKey: col.fieldKey,
            displayName: col.displayName,
            dataType: col.dataType,
            isCore: true,
            isActive: true,
            showInAllLeads: col.showInAllLeads,
            isArchived: false,
            sourceStatus: 'core',
            defaultOrder: col.defaultOrder,
          },
        });
      }
    }
  },

  async listColumns(options?: {
    includeArchived?: boolean;
    includePendingDetected?: boolean;
  }): Promise<LeadColumnConfigDTO[]> {
    const where: Record<string, unknown> = {};
    if (!options?.includeArchived) {
      where.isArchived = false;
    }
    if (!options?.includePendingDetected) {
      where.sourceStatus = { not: 'detected_pending' };
    }
    const rows = await prisma.leadColumnConfig.findMany({
      where,
      orderBy: [{ defaultOrder: 'asc' }, { displayName: 'asc' }],
    });
    return rows.map(toDTO);
  },

  async createColumn(
    input: {
      displayName: string;
      fieldKey?: string;
      dataType?: string;
      isActive?: boolean;
      showInAllLeads?: boolean;
      options?: string[];
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadColumnConfigDTO> {
    const displayName = String(input.displayName || '').trim();
    if (displayName.length < 2) {
      throw Object.assign(new Error('Column display name must be at least 2 characters.'), { status: 400 });
    }
    const fieldKey = normalizeFieldKey(input.fieldKey || displayName);
    if (!fieldKey) {
      throw Object.assign(new Error('Provide a valid internal field identifier (letters, numbers, underscore).'), {
        status: 400,
      });
    }

    const dup = await prisma.leadColumnConfig.findUnique({ where: { fieldKey } });
    if (dup) {
      throw Object.assign(
        new Error(`A column with internal identifier "${fieldKey}" already exists.`),
        { status: 409 },
      );
    }

    const dataType = (COLUMN_DATA_TYPES as readonly string[]).includes(String(input.dataType))
      ? String(input.dataType)
      : 'text';
    const maxOrder = await prisma.leadColumnConfig.aggregate({ _max: { defaultOrder: true } });

    const created = await prisma.leadColumnConfig.create({
      data: {
        fieldKey,
        displayName,
        dataType,
        isCore: false,
        isActive: input.isActive !== false,
        showInAllLeads: input.showInAllLeads !== false,
        isArchived: false,
        sourceStatus: 'manual',
        defaultOrder: (maxOrder._max.defaultOrder ?? 110) + 10,
        optionsJson: JSON.stringify(
          Array.isArray(input.options) ? input.options.map((x) => String(x).trim()).filter(Boolean) : [],
        ),
        createdById: actor.id,
      },
    });

    await auditService.log({
      event: 'column_created',
      module: 'settings',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        fieldKey: created.fieldKey,
        displayName: created.displayName,
        dataType: created.dataType,
        showInAllLeads: created.showInAllLeads,
      },
      ipAddress,
    });

    return toDTO(created);
  },

  async updateColumn(
    id: string,
    input: {
      displayName?: string;
      dataType?: string;
      isActive?: boolean;
      showInAllLeads?: boolean;
      isArchived?: boolean;
      sourceStatus?: string;
      options?: string[];
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadColumnConfigDTO> {
    const existing = await prisma.leadColumnConfig.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Column configuration not found.'), { status: 404 });

    const nextDisplayName =
      input.displayName !== undefined ? String(input.displayName).trim() : existing.displayName;
    if (nextDisplayName.length < 2) {
      throw Object.assign(new Error('Display name must be at least 2 characters.'), { status: 400 });
    }

    const nextDataType =
      input.dataType !== undefined && (COLUMN_DATA_TYPES as readonly string[]).includes(input.dataType)
        ? input.dataType
        : existing.dataType;

    // Never delete underlying lead values when archiving/hiding a column
    const updated = await prisma.leadColumnConfig.update({
      where: { id },
      data: {
        displayName: nextDisplayName,
        dataType: nextDataType,
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.showInAllLeads !== undefined ? { showInAllLeads: input.showInAllLeads } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        ...(input.sourceStatus !== undefined && ['detected_approved', 'manual', 'core'].includes(input.sourceStatus)
          ? { sourceStatus: input.sourceStatus }
          : {}),
        ...(Array.isArray(input.options)
          ? { optionsJson: JSON.stringify(input.options.map((x) => String(x).trim()).filter(Boolean)) }
          : {}),
      },
    });

    await auditService.log({
      event: 'column_updated',
      module: 'settings',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: {
        fieldKey: existing.fieldKey,
        displayName: existing.displayName,
        isActive: existing.isActive,
        showInAllLeads: existing.showInAllLeads,
        isArchived: existing.isArchived,
        sourceStatus: existing.sourceStatus,
      },
      newValue: {
        fieldKey: updated.fieldKey,
        displayName: updated.displayName,
        isActive: updated.isActive,
        showInAllLeads: updated.showInAllLeads,
        isArchived: updated.isArchived,
        sourceStatus: updated.sourceStatus,
      },
      ipAddress,
    });

    return toDTO(updated);
  },

  async archiveColumn(
    id: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadColumnConfigDTO> {
    const existing = await prisma.leadColumnConfig.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Column configuration not found.'), { status: 404 });
    if (existing.fieldKey === 'name') {
      throw Object.assign(new Error('The primary Name column cannot be archived.'), { status: 400 });
    }
    return this.updateColumn(
      id,
      { isActive: false, showInAllLeads: false, isArchived: true },
      actor,
      ipAddress,
    );
  },

  async detectAndRegisterUploadedFields(params: {
    headers: string[];
    sheetId: string;
    sheetName: string;
    actorId?: string | null;
  }): Promise<string[]> {
    const existing = await prisma.leadColumnConfig.findMany({
      select: { fieldKey: true, displayName: true },
    });
    const knownKeys = new Set(existing.map((c) => normalizeFieldKey(c.fieldKey)));
    const knownLabels = new Set(existing.map((c) => normalizeFieldKey(c.displayName)));
    const maxOrder = await prisma.leadColumnConfig.aggregate({ _max: { defaultOrder: true } });
    let nextOrder = (maxOrder._max.defaultOrder ?? 110) + 10;

    const newlyDetected: string[] = [];

    for (const rawHeader of params.headers) {
      const header = String(rawHeader || '').trim();
      if (!header) continue;
      const key = normalizeFieldKey(header);
      if (!key) continue;

      // Avoid duplicates against equivalent core fields or already registered/pending fields
      if (KNOWN_EQUIVALENT_KEYS.has(key) || knownKeys.has(key) || knownLabels.has(key)) {
        continue;
      }

      await prisma.leadColumnConfig.create({
        data: {
          fieldKey: key,
          displayName: header,
          dataType: /email/i.test(header)
            ? 'email'
            : /phone|mobile|whatsapp|contact\s*no/i.test(header)
              ? 'tel'
              : /date/i.test(header)
                ? 'date'
                : 'text',
          isCore: false,
          isActive: false,
          showInAllLeads: false,
          isArchived: false,
          sourceStatus: 'detected_pending',
          detectedFromSheetId: params.sheetId,
          detectedFromSheetName: params.sheetName,
          detectedHeader: header,
          defaultOrder: nextOrder,
          createdById: params.actorId || null,
        },
      });
      nextOrder += 10;
      knownKeys.add(key);
      knownLabels.add(key);
      newlyDetected.push(header);
    }

    return newlyDetected;
  },

  async getUserColumnOrder(userId: string): Promise<string[]> {
    const pref = await prisma.userColumnPreference.findUnique({ where: { userId } });
    if (!pref) return [];
    try {
      const parsed = JSON.parse(pref.orderJson);
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
      return [];
    }
  },

  async saveUserColumnOrder(userId: string, order: string[]): Promise<string[]> {
    const clean = [...new Set(order.map((x) => String(x || '').trim()).filter(Boolean))];
    await prisma.userColumnPreference.upsert({
      where: { userId },
      update: { orderJson: JSON.stringify(clean) },
      create: { userId, orderJson: JSON.stringify(clean) },
    });
    return clean;
  },
};
