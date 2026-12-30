import { prisma } from '../lib/prisma.ts';
import { csvCell } from '../lib/sheetRules.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export const TEMPLATE_DATA_TYPES = [
  'text',
  'tel',
  'email',
  'number',
  'date',
  'select',
  'textarea',
] as const;

export type TemplateDataType = (typeof TEMPLATE_DATA_TYPES)[number];

export const TEMPLATE_VALIDATION_RULES = [
  'none',
  'non_empty',
  'email',
  'phone',
  'number',
  'date',
  'url',
] as const;

export type TemplateValidationRule = (typeof TEMPLATE_VALIDATION_RULES)[number];

export interface TemplateFieldConfig {
  fieldName: string;
  fieldKey: string;
  displayName: string;
  dataType: TemplateDataType;
  required: boolean;
  validationRule: TemplateValidationRule | string;
  columnOrder: number;
  active: boolean;
}

export interface TemplateVersionDTO {
  id: string;
  templateId: string;
  versionNumber: number;
  versionLabel: string;
  changeSummary: string;
  status: string;
  fields: TemplateFieldConfig[];
  previousVersionId: string | null;
  createdById: string | null;
  createdByName: string;
  reviewedById: string | null;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNote: string;
  publishedAt: string | null;
  sheetsUsingCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SheetTemplateDTO {
  id: string;
  templateCode: string;
  name: string;
  description: string;
  productId: string | null;
  productName: string;
  status: string;
  activeVersionId: string | null;
  latestVersionNumber: number;
  activeVersion: TemplateVersionDTO | null;
  latestVersion: TemplateVersionDTO | null;
  versions: TemplateVersionDTO[];
  sheetsUsingCount: number;
  createdById: string | null;
  createdByName: string;
  createdByRole: string;
  reviewedById: string | null;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNote: string;
  createdAt: string;
  updatedAt: string;
}

export function normalizeFieldKey(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned;
}

function safeParseFields(raw: string): TemplateFieldConfig[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function validateAndNormalizeFields(rawFields: unknown): TemplateFieldConfig[] {
  if (!Array.isArray(rawFields) || rawFields.length === 0) {
    throw Object.assign(new Error('Add at least one template field.'), { status: 400 });
  }

  const seenKeys = new Set<string>();
  const normalized: TemplateFieldConfig[] = [];

  for (let i = 0; i < rawFields.length; i++) {
    const item = rawFields[i] as Partial<TemplateFieldConfig>;
    const fieldName = String(item?.fieldName || item?.displayName || '').trim();
    const displayName = String(item?.displayName || fieldName).trim();
    const rawKey = String(item?.fieldKey || fieldName).trim();
    const fieldKey = normalizeFieldKey(rawKey);

    if (!fieldName) {
      throw Object.assign(new Error(`Field #${i + 1}: Field name is required.`), { status: 400 });
    }
    if (!fieldKey) {
      throw Object.assign(
        new Error(`Field "${fieldName}": Provide a valid internal field identifier (letters, numbers, underscores).`),
        { status: 400 },
      );
    }
    if (seenKeys.has(fieldKey)) {
      throw Object.assign(
        new Error(`Duplicate internal field identifier "${fieldKey}" is not allowed.`),
        { status: 400 },
      );
    }
    seenKeys.add(fieldKey);

    const dataType = (TEMPLATE_DATA_TYPES as readonly string[]).includes(String(item?.dataType))
      ? (item!.dataType as TemplateDataType)
      : 'text';

    const validationRule = String(item?.validationRule || 'none').trim() || 'none';
    const columnOrder = Number.isFinite(Number(item?.columnOrder))
      ? Number(item?.columnOrder)
      : i + 1;

    normalized.push({
      fieldName,
      fieldKey,
      displayName: displayName || fieldName,
      dataType,
      required: Boolean(item?.required),
      validationRule,
      columnOrder,
      active: item?.active !== false,
    });
  }

  return normalized.sort((a, b) => a.columnOrder - b.columnOrder).map((f, idx) => ({
    ...f,
    columnOrder: idx + 1,
  }));
}

function toVersionDTO(
  row: {
    id: string;
    templateId: string;
    versionNumber: number;
    versionLabel: string;
    changeSummary: string;
    status: string;
    fieldsJson: string;
    previousVersionId: string | null;
    createdById: string | null;
    createdByName: string;
    reviewedById: string | null;
    reviewedByName: string;
    reviewedAt: Date | null;
    reviewNote: string;
    publishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { sheets: number };
  },
): TemplateVersionDTO {
  return {
    id: row.id,
    templateId: row.templateId,
    versionNumber: row.versionNumber,
    versionLabel: row.versionLabel,
    changeSummary: row.changeSummary,
    status: row.status,
    fields: safeParseFields(row.fieldsJson),
    previousVersionId: row.previousVersionId,
    createdById: row.createdById,
    createdByName: row.createdByName,
    reviewedById: row.reviewedById,
    reviewedByName: row.reviewedByName,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    sheetsUsingCount: row._count?.sheets ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTemplateDTO(
  row: {
    id: string;
    templateCode: string;
    name: string;
    description: string;
    productId: string | null;
    productRef?: { id: string; name: string } | null;
    status: string;
    activeVersionId: string | null;
    latestVersionNumber: number;
    createdById: string | null;
    createdByName: string;
    createdByRole: string;
    reviewedById: string | null;
    reviewedByName: string;
    reviewedAt: Date | null;
    reviewNote: string;
    createdAt: Date;
    updatedAt: Date;
    _count?: { sheets: number };
    versions: Parameters<typeof toVersionDTO>[0][];
  },
): SheetTemplateDTO {
  const versions = [...row.versions]
    .sort((a, b) => b.versionNumber - a.versionNumber)
    .map(toVersionDTO);
  const activeVersion =
    (row.activeVersionId ? versions.find((v) => v.id === row.activeVersionId) : null) ||
    versions.find((v) => v.status === 'approved') ||
    null;
  const latestVersion = versions[0] || null;

  return {
    id: row.id,
    templateCode: row.templateCode,
    name: row.name,
    description: row.description,
    productId: row.productId,
    productName: row.productRef?.name || '',
    status: row.status,
    activeVersionId: row.activeVersionId,
    latestVersionNumber: row.latestVersionNumber,
    activeVersion,
    latestVersion,
    versions,
    sheetsUsingCount: row._count?.sheets ?? 0,
    createdById: row.createdById,
    createdByName: row.createdByName,
    createdByRole: row.createdByRole,
    reviewedById: row.reviewedById,
    reviewedByName: row.reviewedByName,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function generateNextTemplateCode(): Promise<string> {
  const rows = await prisma.sheetTemplate.findMany({ select: { templateCode: true } });
  let max = 0;
  for (const r of rows) {
    const m = r.templateCode.match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `TPL-${String(max + 1).padStart(4, '0')}`;
}

const TEMPLATE_INCLUDE = {
  productRef: { select: { id: true, name: true } },
  _count: { select: { sheets: true } },
  versions: {
    orderBy: { versionNumber: 'desc' as const },
    include: {
      _count: { select: { sheets: true } },
    },
  },
};

export const templateService = {
  async listTemplates(options?: {
    onlyApprovedActive?: boolean;
    productId?: string;
    status?: string;
  }): Promise<SheetTemplateDTO[]> {
    const where: Record<string, unknown> = {};
    if (options?.onlyApprovedActive) {
      where.status = 'approved';
      where.activeVersionId = { not: null };
    } else if (options?.status) {
      where.status = options.status;
    }

    if (options?.productId) {
      // Include templates tied to the selected product AND global templates (productId = null)
      where.OR = [{ productId: options.productId }, { productId: null }];
    }

    const rows = await prisma.sheetTemplate.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      include: TEMPLATE_INCLUDE,
    });
    return rows.map(toTemplateDTO);
  },

  async getTemplate(id: string): Promise<SheetTemplateDTO | null> {
    const row = await prisma.sheetTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });
    return row ? toTemplateDTO(row) : null;
  },

  async getApprovedVersionForUpload(templateId: string, templateVersionId?: string): Promise<{
    template: SheetTemplateDTO;
    version: TemplateVersionDTO;
  }> {
    const template = await this.getTemplate(templateId);
    if (!template) {
      throw Object.assign(new Error('Selected template was not found.'), { status: 404 });
    }
    if (template.status !== 'approved') {
      throw Object.assign(
        new Error('Only approved and active templates can be used for sheet uploads.'),
        { status: 400 },
      );
    }

    const version = templateVersionId
      ? template.versions.find((v) => v.id === templateVersionId)
      : template.activeVersion;

    if (!version || version.status !== 'approved') {
      throw Object.assign(
        new Error('Selected template version is not approved for upload.'),
        { status: 400 },
      );
    }

    return { template, version };
  },

  async createTemplate(
    input: {
      name: string;
      description?: string;
      productId?: string | null;
      fields: TemplateFieldConfig[];
      changeSummary?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetTemplateDTO> {
    const name = String(input.name || '').trim();
    if (name.length < 2) {
      throw Object.assign(new Error('Template name must be at least 2 characters.'), { status: 400 });
    }

    let productId: string | null = null;
    if (input.productId && input.productId.trim()) {
      const prod = await prisma.product.findUnique({ where: { id: input.productId.trim() } });
      if (!prod) throw Object.assign(new Error('Selected product does not exist.'), { status: 400 });
      productId = prod.id;
    }

    const fields = validateAndNormalizeFields(input.fields);
    const templateCode = await generateNextTemplateCode();

    const created = await prisma.sheetTemplate.create({
      data: {
        templateCode,
        name,
        description: String(input.description || '').trim(),
        productId,
        status: 'draft',
        latestVersionNumber: 1,
        createdById: actor.id,
        createdByName: actor.name,
        createdByRole: actor.role,
        versions: {
          create: {
            versionNumber: 1,
            versionLabel: 'Version 1',
            changeSummary: String(input.changeSummary || 'Initial draft version').trim(),
            status: 'draft',
            fieldsJson: JSON.stringify(fields),
            createdById: actor.id,
            createdByName: actor.name,
          },
        },
      },
      include: TEMPLATE_INCLUDE,
    });

    await auditService.log({
      event: 'template_created',
      module: 'templates',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        templateCode,
        name,
        productId,
        version: 'Version 1',
        fieldCount: fields.length,
        status: 'draft',
      },
      ipAddress,
    });

    return toTemplateDTO(created);
  },

  async updateTemplate(
    id: string,
    input: {
      name?: string;
      description?: string;
      productId?: string | null;
      fields?: TemplateFieldConfig[];
      changeSummary?: string;
    },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetTemplateDTO> {
    const existing = await prisma.sheetTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });
    if (!existing) throw Object.assign(new Error('Template not found.'), { status: 404 });

    const name = input.name !== undefined ? String(input.name).trim() : existing.name;
    if (name.length < 2) {
      throw Object.assign(new Error('Template name must be at least 2 characters.'), { status: 400 });
    }

    let productId = existing.productId;
    if (input.productId !== undefined) {
      if (input.productId && input.productId.trim()) {
        const prod = await prisma.product.findUnique({ where: { id: input.productId.trim() } });
        if (!prod) throw Object.assign(new Error('Selected product does not exist.'), { status: 400 });
        productId = prod.id;
      } else {
        productId = null;
      }
    }

    const fields = input.fields ? validateAndNormalizeFields(input.fields) : null;
    const latestVersion = [...existing.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];

    await prisma.$transaction(async (tx) => {
      // Never mutate an already-approved/published version!
      // Instead, branch a brand new draft version referencing the previous version.
      if (latestVersion && (latestVersion.status === 'draft' || latestVersion.status === 'rejected')) {
        await tx.sheetTemplate.update({
          where: { id },
          data: {
            name,
            description:
              input.description !== undefined ? String(input.description).trim() : existing.description,
            productId,
            status: existing.activeVersionId ? existing.status : 'draft',
          },
        });
        await tx.sheetTemplateVersion.update({
          where: { id: latestVersion.id },
          data: {
            status: 'draft',
            ...(fields ? { fieldsJson: JSON.stringify(fields) } : {}),
            ...(input.changeSummary !== undefined
              ? { changeSummary: String(input.changeSummary).trim() }
              : {}),
            reviewNote: '',
          },
        });
      } else if (fields) {
        const nextNum = existing.latestVersionNumber + 1;
        await tx.sheetTemplate.update({
          where: { id },
          data: {
            name,
            description:
              input.description !== undefined ? String(input.description).trim() : existing.description,
            productId,
            latestVersionNumber: nextNum,
            status: existing.activeVersionId ? existing.status : 'draft',
          },
        });
        await tx.sheetTemplateVersion.create({
          data: {
            templateId: id,
            versionNumber: nextNum,
            versionLabel: `Version ${nextNum}`,
            changeSummary: String(input.changeSummary || `Updated schema for Version ${nextNum}`).trim(),
            status: 'draft',
            fieldsJson: JSON.stringify(fields),
            previousVersionId: latestVersion?.id || null,
            createdById: actor.id,
            createdByName: actor.name,
          },
        });
      } else {
        await tx.sheetTemplate.update({
          where: { id },
          data: {
            name,
            description:
              input.description !== undefined ? String(input.description).trim() : existing.description,
            productId,
          },
        });
      }
    });

    await auditService.log({
      event: 'template_updated',
      module: 'templates',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { name: existing.name, latestVersionNumber: existing.latestVersionNumber },
      newValue: {
        name,
        productId,
        createdNewDraftVersion: Boolean(
          fields && latestVersion && latestVersion.status !== 'draft' && latestVersion.status !== 'rejected',
        ),
        fieldCount: fields?.length,
      },
      ipAddress,
    });

    return (await this.getTemplate(id))!;
  },

  async submitForApproval(
    id: string,
    actor: PublicUserDTO,
    note = '',
    ipAddress = '',
  ): Promise<SheetTemplateDTO> {
    const existing = await prisma.sheetTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });
    if (!existing) throw Object.assign(new Error('Template not found.'), { status: 404 });

    const latestVersion = [...existing.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];
    if (!latestVersion) {
      throw Object.assign(new Error('Template has no version to submit.'), { status: 400 });
    }
    if (latestVersion.status !== 'draft' && latestVersion.status !== 'rejected') {
      throw Object.assign(
        new Error(`Only draft or rejected versions can be submitted for approval (current: ${latestVersion.status}).`),
        { status: 409 },
      );
    }

    const fields = safeParseFields(latestVersion.fieldsJson);
    if (fields.length === 0) {
      throw Object.assign(new Error('Add at least one field before submitting for approval.'), { status: 400 });
    }

    await prisma.$transaction([
      prisma.sheetTemplateVersion.update({
        where: { id: latestVersion.id },
        data: {
          status: 'pending_approval',
          ...(note.trim() ? { changeSummary: note.trim() } : {}),
        },
      }),
      prisma.sheetTemplate.update({
        where: { id },
        data: {
          status: existing.activeVersionId ? existing.status : 'pending_approval',
        },
      }),
    ]);

    await auditService.log({
      event: 'template_submitted_for_approval',
      module: 'templates',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        templateCode: existing.templateCode,
        version: latestVersion.versionLabel,
        status: 'pending_approval',
      },
      reason: note.trim(),
      ipAddress,
    });

    return (await this.getTemplate(id))!;
  },

  async reviewTemplate(
    id: string,
    decision: 'approved' | 'rejected',
    note: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetTemplateDTO> {
    if (actor.role !== 'super_admin') {
      throw Object.assign(new Error('Only Super Admin can approve or reject templates.'), { status: 403 });
    }

    const trimmedNote = note.trim();
    if (decision === 'rejected' && trimmedNote.length < 3) {
      throw Object.assign(new Error('Provide a rejection reason (at least 3 characters).'), { status: 400 });
    }

    const existing = await prisma.sheetTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });
    if (!existing) throw Object.assign(new Error('Template not found.'), { status: 404 });

    const latestVersion = [...existing.versions].sort((a, b) => b.versionNumber - a.versionNumber)[0];
    if (!latestVersion) throw Object.assign(new Error('Template has no version to review.'), { status: 400 });
    if (latestVersion.status !== 'pending_approval' && latestVersion.status !== 'draft') {
      throw Object.assign(
        new Error(`Version "${latestVersion.versionLabel}" is already ${latestVersion.status}.`),
        { status: 409 },
      );
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.sheetTemplateVersion.update({
        where: { id: latestVersion.id },
        data: {
          status: decision,
          reviewedById: actor.id,
          reviewedByName: actor.name,
          reviewedAt: now,
          reviewNote: trimmedNote,
          ...(decision === 'approved' ? { publishedAt: now } : {}),
        },
      }),
      prisma.sheetTemplate.update({
        where: { id },
        data:
          decision === 'approved'
            ? {
                status: 'approved',
                activeVersionId: latestVersion.id,
                reviewedById: actor.id,
                reviewedByName: actor.name,
                reviewedAt: now,
                reviewNote: trimmedNote,
              }
            : {
                // If an earlier version is already published/approved, preserve it; otherwise mark rejected
                status: existing.activeVersionId ? existing.status : 'rejected',
                reviewedById: actor.id,
                reviewedByName: actor.name,
                reviewedAt: now,
                reviewNote: trimmedNote,
              },
      }),
    ]);

    await auditService.log({
      event: decision === 'approved' ? 'template_approved' : 'template_rejected',
      module: 'templates',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { status: latestVersion.status, version: latestVersion.versionLabel },
      newValue: { status: decision, version: latestVersion.versionLabel },
      reason: trimmedNote,
      ipAddress,
    });

    return (await this.getTemplate(id))!;
  },

  async setActiveState(
    id: string,
    active: boolean,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetTemplateDTO> {
    if (actor.role !== 'super_admin') {
      throw Object.assign(new Error('Only Super Admin can activate or deactivate templates.'), { status: 403 });
    }
    const existing = await prisma.sheetTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });
    if (!existing) throw Object.assign(new Error('Template not found.'), { status: 404 });

    if (active && !existing.activeVersionId) {
      throw Object.assign(
        new Error('Unapproved templates cannot be activated. Approve a version first.'),
        { status: 409 },
      );
    }

    const nextStatus = active ? 'approved' : 'inactive';
    await prisma.sheetTemplate.update({
      where: { id },
      data: { status: nextStatus },
    });

    await auditService.log({
      event: active ? 'template_activated' : 'template_deactivated',
      module: 'templates',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { status: existing.status },
      newValue: { status: nextStatus },
      ipAddress,
    });

    return (await this.getTemplate(id))!;
  },

  async buildDownloadCsv(
    id: string,
    versionId?: string,
  ): Promise<{ filename: string; csv: string }> {
    const template = await this.getTemplate(id);
    if (!template) throw Object.assign(new Error('Template not found.'), { status: 404 });
    const version =
      (versionId ? template.versions.find((v) => v.id === versionId) : null) ||
      template.activeVersion ||
      template.latestVersion;
    if (!version) throw Object.assign(new Error('Template version not found.'), { status: 404 });

    const activeFields = [...version.fields]
      .filter((f) => f.active !== false)
      .sort((a, b) => a.columnOrder - b.columnOrder);

    const headers = activeFields.map((f) => f.displayName || f.fieldName);
    const safeName = `${template.templateCode}_v${version.versionNumber}`.replace(/[^A-Za-z0-9_-]/g, '');
    return {
      filename: `${safeName}_template.csv`,
      csv: `${headers.map(csvCell).join(',')}\r\n`,
    };
  },
};
