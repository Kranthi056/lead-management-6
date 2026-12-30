import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';
import {
  canTransitionSheetStatus,
  csvCell,
  eventForTransition,
  isValidSheetStatus,
  LIFECYCLE_STATUS_KEYS,
  resolveEffectiveSheetStatus,
  type EffectiveSheetLifecycleStatus,
  type SheetStatus,
} from '../lib/sheetRules.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface SheetSummaryDTO {
  id: string;
  sheetCode: string;
  name: string;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  sheetType: string;
  assignedToId: string | null;
  assignedToName: string;
  assignedToRole: string;
  assignedByName: string;
  assignedAt: string | null;
  assignmentNote: string;
  templateName: string;
  templateVersion: string;
  productId: string | null;
  productName: string;
  originalFilename: string;
  importStatus: string;
  effectiveStatus: EffectiveSheetLifecycleStatus;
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
  createdAt: string;
  updatedAt: string;
}

export interface SheetImportBatchSummaryDTO {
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

export interface SheetLinkedLeadDTO {
  refId: string;
  leadId: string;
  leadToken: string;
  name: string;
  institute: string;
  status: string;
  owner: string;
  source: string;
  campaign: string;
  enquiry: string;
  isArchived: boolean;
  sheetRefId: string;
  importedAt: string;
}

export interface SheetHistoryEventDTO {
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

export interface SheetDetailDTO extends SheetSummaryDTO {
  newLeadsCount: number;
  existingMatchedCount: number;
  duplicateRowsCount: number;
  assignedLeadsCount: number;
  unassignedLeadsCount: number;
  linkedLeads: SheetLinkedLeadDTO[];
  importBatches: SheetImportBatchSummaryDTO[];
  history: SheetHistoryEventDTO[];
}

export interface SheetOverviewFilters {
  productId?: string;
  sheetId?: string;
  campaign?: string;
  source?: string;
  status?: string;
  enquiry?: string;
}

export interface SheetOverviewDTO {
  total: number;
  draft: number;
  submitted: number;
  underReview: number;
  correctionRequested: number;
  approved: number;
  archived: number;
  byStatus: Record<SheetStatus, number>;
  byLifecycleStatus: Record<EffectiveSheetLifecycleStatus, number>;
  // Distinct metrics so row counts and unique central-lead counts are never double-counted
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
  recentSheets: SheetSummaryDTO[];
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

export interface SheetListFilters {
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

const SORTABLE_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'name',
  'sheetCode',
  'totalRows',
  'status',
]);

function toSummaryDTO(row: {
  id: string;
  sheetCode: string;
  name: string;
  createdById: string | null;
  createdByName: string;
  creatorRole: string;
  sheetType?: string;
  assignedToId?: string | null;
  assignedToName?: string;
  assignedToRole?: string;
  assignedByName?: string;
  assignedAt?: Date | null;
  assignmentNote?: string;
  templateName: string;
  templateVersion: string;
  productId: string | null;
  productRef?: { id: string; name: string } | null;
  originalFilename: string;
  importStatus: string;
  uploadedAt: Date | null;
  status: string;
  previousStatus: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  submittedRows: number;
  correctedRows: number;
  description: string;
  archivedAt: Date | null;
  archivedReason: string;
  createdAt: Date;
  updatedAt: Date;
  _count?: { sheetReferences: number };
}): SheetSummaryDTO {
  return {
    id: row.id,
    sheetCode: row.sheetCode,
    name: row.name,
    createdById: row.createdById,
    createdByName: row.createdByName,
    creatorRole: row.creatorRole,
    sheetType: row.sheetType || 'upload',
    assignedToId: row.assignedToId ?? null,
    assignedToName: row.assignedToName || '',
    assignedToRole: row.assignedToRole || '',
    assignedByName: row.assignedByName || '',
    assignedAt: row.assignedAt ? row.assignedAt.toISOString() : null,
    assignmentNote: row.assignmentNote || '',
    templateName: row.templateName,
    templateVersion: row.templateVersion,
    productId: row.productId ?? null,
    productName: row.productRef?.name || '',
    originalFilename: row.originalFilename || '',
    importStatus: row.importStatus || '',
    effectiveStatus: resolveEffectiveSheetStatus(row.status, row.importStatus),
    uploadedAt: row.uploadedAt ? row.uploadedAt.toISOString() : null,
    status: row.status,
    previousStatus: row.previousStatus,
    totalRows: row.totalRows,
    validRows: row.validRows,
    invalidRows: row.invalidRows,
    submittedRows: row.submittedRows,
    correctedRows: row.correctedRows,
    linkedLeadsCount: row._count?.sheetReferences ?? 0,
    description: row.description,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    archivedReason: row.archivedReason || '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function scopeWhereForUser(actor?: PublicUserDTO): Prisma.SheetWhereInput | null {
  if (!actor || actor.role === 'super_admin' || actor.role === 'director') return null;
  if (actor.role === 'marketing_manager') {
    return {
      OR: [
        { createdById: actor.id },
        { assignedToId: actor.id },
        { creatorRole: { in: ['marketing_manager', 'super_admin', 'executive'] } },
      ],
    };
  }
  return { id: '__forbidden__' };
}

function canUserViewSheet(
  sheet: { createdById: string | null; creatorRole: string; assignedToId?: string | null },
  actor?: PublicUserDTO,
): boolean {
  if (!actor || actor.role === 'super_admin' || actor.role === 'director') return true;
  if (actor.role === 'marketing_manager') {
    return (
      sheet.createdById === actor.id ||
      sheet.assignedToId === actor.id ||
      sheet.creatorRole === 'marketing_manager' ||
      sheet.creatorRole === 'super_admin' ||
      sheet.creatorRole === 'executive'
    );
  }
  return false;
}

function parseDateBound(raw: string | undefined, endOfDay: boolean): Date | undefined {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const iso = endOfDay ? `${raw}T23:59:59.999Z` : `${raw}T00:00:00.000Z`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? undefined : d;
}

function buildWhere(filters: SheetListFilters, actor?: PublicUserDTO): Prisma.SheetWhereInput {
  const where: Prisma.SheetWhereInput = {};
  const andConditions: Prisma.SheetWhereInput[] = [];

  const scope = scopeWhereForUser(actor);
  if (scope) andConditions.push(scope);

  if (filters.q?.trim()) {
    const q = filters.q.trim();
    andConditions.push({
      OR: [
        { sheetCode: { contains: q } },
        { name: { contains: q } },
        { createdByName: { contains: q } },
        { originalFilename: { contains: q } },
      ],
    });
  }

  if (filters.sheetId?.trim()) {
    where.id = filters.sheetId.trim();
  }

  if (filters.createdBy?.trim()) {
    const creator = filters.createdBy.trim();
    andConditions.push({
      OR: [{ createdByName: creator }, { createdById: creator }],
    });
  }

  if (filters.role?.trim()) {
    where.creatorRole = filters.role.trim();
  }

  if (filters.template?.trim()) {
    where.templateName =
      filters.template.trim() === '__none' ? '' : filters.template.trim();
  }

  if (filters.productId?.trim()) {
    where.productId = filters.productId.trim() === '__none' ? null : filters.productId.trim();
  }

  if (filters.status?.trim()) {
    const s = filters.status.trim();
    if (s === 'submitted_group') {
      where.status = { in: ['submitted', 'awaiting_review'] };
    } else if (isValidSheetStatus(s)) {
      where.status = s;
    }
  }

  const createdFrom = parseDateBound(filters.createdFrom, false);
  const createdTo = parseDateBound(filters.createdTo, true);
  if (createdFrom || createdTo) {
    where.createdAt = {
      ...(createdFrom ? { gte: createdFrom } : {}),
      ...(createdTo ? { lte: createdTo } : {}),
    };
  }

  const updatedFrom = parseDateBound(filters.updatedFrom, false);
  const updatedTo = parseDateBound(filters.updatedTo, true);
  if (updatedFrom || updatedTo) {
    where.updatedAt = {
      ...(updatedFrom ? { gte: updatedFrom } : {}),
      ...(updatedTo ? { lte: updatedTo } : {}),
    };
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  return where;
}

export const sheetService = {
  async getOverview(
    filters?: SheetOverviewFilters,
    actor?: PublicUserDTO,
  ): Promise<SheetOverviewDTO> {
    const scope = scopeWhereForUser(actor);
    const sheetWhere: Prisma.SheetWhereInput = {};
    const andConds: Prisma.SheetWhereInput[] = [];
    if (scope) andConds.push(scope);
    if (filters?.productId?.trim()) {
      sheetWhere.productId = filters.productId.trim();
    }
    if (filters?.sheetId?.trim()) {
      sheetWhere.id = filters.sheetId.trim();
    }
    if (andConds.length > 0) sheetWhere.AND = andConds;

    const [allScopedSheets, filteredSheets, productRows] = await Promise.all([
      prisma.sheet.findMany({
        where: scope || undefined,
        orderBy: [{ uploadedAt: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          sheetCode: true,
          name: true,
          productId: true,
          createdByName: true,
          creatorRole: true,
          templateName: true,
        },
      }),
      prisma.sheet.findMany({
        where: sheetWhere,
        orderBy: [{ uploadedAt: 'desc' }, { updatedAt: 'desc' }],
        include: {
          productRef: { select: { id: true, name: true } },
          _count: { select: { sheetReferences: true } },
          importBatches: {
            select: {
              newCount: true,
              existingCount: true,
              possibleDupCount: true,
              inFileDupCount: true,
            },
          },
          sheetReferences: {
            include: {
              lead: {
                select: {
                  id: true,
                  source: true,
                  campaign: true,
                  status: true,
                  enquiry: true,
                  owner: true,
                  isArchived: true,
                  allocations: {
                    where: {
                      status: 'active',
                      OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
                    },
                    select: { id: true, assignedToId: true },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.product.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    const byStatus: Record<SheetStatus, number> = {
      draft: 0,
      submitted: 0,
      awaiting_review: 0,
      correction_requested: 0,
      under_review: 0,
      approved: 0,
      archived: 0,
    };

    const byLifecycleStatus: Record<EffectiveSheetLifecycleStatus, number> = {
      draft: 0,
      processing: 0,
      awaiting_confirmation: 0,
      confirmed: 0,
      allocation_pending: 0,
      allocation_completed: 0,
      under_review: 0,
      correction_requested: 0,
      approved: 0,
      archived: 0,
      failed: 0,
    };

    let totalRowCount = 0;
    let newLeadCount = 0;
    let existingMatchedCount = 0;
    let duplicateRowCount = 0;

    // Deduplicate central leads strictly by Lead.id across matched sheets so totals never double-count
    const uniqueLeadsMap = new Map<
      string,
      {
        id: string;
        source: string;
        campaign: string;
        status: string;
        enquiry: string;
        owner: string;
        hasExecAlloc: boolean;
      }
    >();
    const allCampaigns = new Set<string>();
    const allSources = new Set<string>();
    const allStatuses = new Set<string>();
    const allEnquiries = new Set<string>();

    const filterCampaign = filters?.campaign?.trim().toLowerCase() || '';
    const filterSource = filters?.source?.trim().toLowerCase() || '';
    const filterStatus = filters?.status?.trim().toLowerCase() || '';
    const filterEnquiry = filters?.enquiry?.trim().toLowerCase() || '';

    for (const s of filteredSheets) {
      if (isValidSheetStatus(s.status)) {
        byStatus[s.status] += 1;
      }
      const eff = resolveEffectiveSheetStatus(s.status, s.importStatus);
      byLifecycleStatus[eff] += 1;
      totalRowCount += s.totalRows || 0;
      for (const b of s.importBatches || []) {
        newLeadCount += b.newCount || 0;
        existingMatchedCount += b.existingCount || 0;
        duplicateRowCount += (b.inFileDupCount || 0) + (b.possibleDupCount || 0);
      }

      for (const sr of s.sheetReferences || []) {
        const l = sr.lead;
        if (l.isArchived) continue;
        if (l.campaign) allCampaigns.add(l.campaign);
        if (l.source) allSources.add(l.source);
        if (l.status) allStatuses.add(l.status);
        if (l.enquiry) allEnquiries.add(l.enquiry);

        if (filterCampaign && (l.campaign || '').toLowerCase() !== filterCampaign) continue;
        if (filterSource && (l.source || '').toLowerCase() !== filterSource) continue;
        if (filterStatus && (l.status || '').toLowerCase() !== filterStatus) continue;
        if (filterEnquiry && !(l.enquiry || '').toLowerCase().includes(filterEnquiry)) continue;

        if (!uniqueLeadsMap.has(l.id)) {
          uniqueLeadsMap.set(l.id, {
            id: l.id,
            source: l.source,
            campaign: l.campaign,
            status: l.status,
            enquiry: l.enquiry,
            owner: l.owner,
            hasExecAlloc: (l.allocations || []).length > 0,
          });
        }
      }
    }

    let assignedLeadCount = 0;
    let unassignedLeadCount = 0;
    const sourceCounts = new Map<string, number>();
    const campaignCounts = new Map<string, number>();
    const statusCounts = new Map<string, number>();

    for (const l of uniqueLeadsMap.values()) {
      if (l.hasExecAlloc || (l.owner && l.owner.trim())) assignedLeadCount++;
      else unassignedLeadCount++;

      const src = l.source?.trim() || 'Unspecified';
      sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
      const cmp = l.campaign?.trim() || 'Unspecified';
      campaignCounts.set(cmp, (campaignCounts.get(cmp) || 0) + 1);
      const st = l.status?.trim() || 'Unspecified';
      statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
    }

    const toSortedList = (m: Map<string, number>) =>
      [...m.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12);

    const creators = [...new Set(allScopedSheets.map((r) => r.createdByName).filter(Boolean))].sort();
    const roles = [...new Set(allScopedSheets.map((r) => r.creatorRole).filter(Boolean))].sort();
    const templates = [...new Set(allScopedSheets.map((r) => r.templateName).filter(Boolean))].sort();

    return {
      total: filteredSheets.length,
      draft: byStatus.draft,
      submitted: byStatus.submitted + byStatus.awaiting_review,
      underReview: byStatus.under_review,
      correctionRequested: byStatus.correction_requested,
      approved: byStatus.approved,
      archived: byStatus.archived,
      byStatus,
      byLifecycleStatus,
      totalRowCount,
      uniqueLeadCount: uniqueLeadsMap.size,
      newLeadCount,
      existingMatchedCount,
      duplicateRowCount,
      assignedLeadCount,
      unassignedLeadCount,
      leadsBySource: toSortedList(sourceCounts),
      leadsByCampaign: toSortedList(campaignCounts),
      leadsByStatus: toSortedList(statusCounts),
      recentSheets: filteredSheets.slice(0, 6).map(toSummaryDTO),
      filterOptions: {
        creators,
        roles,
        templates,
        products: productRows,
        sheets: allScopedSheets.map((s) => ({
          id: s.id,
          sheetCode: s.sheetCode,
          name: s.name,
          productId: s.productId,
        })),
        campaigns: [...allCampaigns].sort(),
        sources: [...allSources].sort(),
        statuses: [...allStatuses].sort(),
        enquiries: [...allEnquiries].sort().slice(0, 100),
      },
    };
  },

  async listSheets(
    filters: SheetListFilters,
    actor?: PublicUserDTO,
  ): Promise<{
    sheets: SheetSummaryDTO[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const pageSize = Math.min(Math.max(Number(filters.pageSize) || 20, 1), 100);
    const page = Math.max(Number(filters.page) || 1, 1);
    const sortBy = SORTABLE_FIELDS.has(filters.sortBy || '') ? filters.sortBy! : 'updatedAt';
    const sortDir: 'asc' | 'desc' = filters.sortDir === 'asc' ? 'asc' : 'desc';
    const where = buildWhere(filters, actor);

    const lifecycleFilter =
      filters.lifecycleStatus &&
      (LIFECYCLE_STATUS_KEYS as readonly string[]).includes(filters.lifecycleStatus)
        ? filters.lifecycleStatus
        : '';

    if (lifecycleFilter) {
      const allRows = await prisma.sheet.findMany({
        where,
        orderBy: { [sortBy]: sortDir },
        include: {
          productRef: { select: { id: true, name: true } },
          _count: { select: { sheetReferences: true } },
        },
      });
      const matched = allRows
        .map(toSummaryDTO)
        .filter((s) => s.effectiveStatus === lifecycleFilter);
      const start = (page - 1) * pageSize;
      return {
        sheets: matched.slice(start, start + pageSize),
        total: matched.length,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(matched.length / pageSize)),
      };
    }

    const [total, rows] = await Promise.all([
      prisma.sheet.count({ where }),
      prisma.sheet.findMany({
        where,
        orderBy: { [sortBy]: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          productRef: { select: { id: true, name: true } },
          _count: { select: { sheetReferences: true } },
        },
      }),
    ]);

    return {
      sheets: rows.map(toSummaryDTO),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  },

  async getSheetDetail(id: string, actor?: PublicUserDTO): Promise<SheetDetailDTO | null> {
    const row = await prisma.sheet.findUnique({
      where: { id },
      include: {
        productRef: { select: { id: true, name: true } },
        _count: { select: { sheetReferences: true } },
        importBatches: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            batchCode: true,
            status: true,
            originalFilename: true,
            templateName: true,
            templateVersion: true,
            uploadedByName: true,
            confirmedByName: true,
            confirmedAt: true,
            totalRows: true,
            validRows: true,
            invalidRows: true,
            newCount: true,
            existingCount: true,
            possibleDupCount: true,
            inFileDupCount: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        sheetReferences: {
          orderBy: { importedAt: 'desc' },
          include: {
            lead: {
              select: {
                id: true,
                token: true,
                name: true,
                institute: true,
                status: true,
                owner: true,
                source: true,
                campaign: true,
                enquiry: true,
                isArchived: true,
                allocations: {
                  where: {
                    status: 'active',
                    OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
                  },
                  select: { id: true, assignedToId: true },
                },
              },
            },
          },
        },
        history: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!row) return null;
    if (!canUserViewSheet(row, actor)) {
      throw Object.assign(new Error('You do not have permission to view this sheet.'), { status: 403 });
    }

    let newLeadsCount = 0;
    let existingMatchedCount = 0;
    let duplicateRowsCount = 0;
    for (const b of row.importBatches || []) {
      newLeadsCount += b.newCount || 0;
      existingMatchedCount += b.existingCount || 0;
      duplicateRowsCount += (b.inFileDupCount || 0) + (b.possibleDupCount || 0);
    }

    const seenLeadIds = new Set<string>();
    let assignedLeadsCount = 0;
    let unassignedLeadsCount = 0;
    for (const sr of row.sheetReferences) {
      if (sr.lead.isArchived) continue;
      if (seenLeadIds.has(sr.lead.id)) continue;
      seenLeadIds.add(sr.lead.id);
      const hasExecAlloc = (sr.lead.allocations || []).length > 0;
      if (hasExecAlloc || (sr.lead.owner && sr.lead.owner.trim())) assignedLeadsCount++;
      else unassignedLeadsCount++;
    }

    return {
      ...toSummaryDTO(row),
      newLeadsCount,
      existingMatchedCount,
      duplicateRowsCount,
      assignedLeadsCount,
      unassignedLeadsCount,
      linkedLeads: row.sheetReferences.map((sr) => ({
        refId: sr.id,
        leadId: sr.lead.id,
        leadToken: sr.lead.token || '',
        name: sr.lead.name,
        institute: sr.lead.institute,
        status: sr.lead.status,
        owner: sr.lead.owner,
        source: sr.source || sr.lead.source || '',
        campaign: sr.lead.campaign || '',
        enquiry: sr.lead.enquiry || '',
        isArchived: sr.lead.isArchived,
        sheetRefId: sr.sheetRefId,
        importedAt: sr.importedAt.toISOString(),
      })),
      importBatches: (row.importBatches || []).map((b) => ({
        id: b.id,
        batchCode: b.batchCode,
        status: b.status,
        originalFilename: b.originalFilename,
        templateName: b.templateName || '',
        templateVersion: b.templateVersion || '',
        uploadedByName: b.uploadedByName,
        confirmedByName: b.confirmedByName,
        confirmedAt: b.confirmedAt ? b.confirmedAt.toISOString() : null,
        totalRows: b.totalRows,
        validRows: b.validRows,
        invalidRows: b.invalidRows,
        newCount: b.newCount,
        existingCount: b.existingCount,
        possibleDupCount: b.possibleDupCount,
        inFileDupCount: b.inFileDupCount,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
      history: row.history.map((h) => ({
        id: h.id,
        sheetId: h.sheetId,
        event: h.event,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actorUserId: h.actorUserId,
        actorName: h.actorName,
        actorEmail: h.actorEmail,
        actorRole: h.actorRole,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  },

  async transitionStatus(
    id: string,
    toStatus: SheetStatus,
    note: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetDetailDTO> {
    const existing = await prisma.sheet.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }
    if (!canTransitionSheetStatus(existing.status, toStatus)) {
      throw Object.assign(
        new Error(`Invalid status transition from "${existing.status}" to "${toStatus}".`),
        { status: 409 },
      );
    }

    const eventType = eventForTransition(existing.status, toStatus);
    const trimmedNote = note.trim();

    await prisma.$transaction([
      prisma.sheet.update({
        where: { id },
        data: {
          status: toStatus,
          previousStatus: existing.status,
          ...(toStatus === 'archived'
            ? {
                archivedAt: new Date(),
                archivedById: actor.id,
                archivedReason: trimmedNote,
              }
            : {}),
        },
      }),
      prisma.sheetHistoryEvent.create({
        data: {
          sheetId: id,
          event: eventType,
          fromStatus: existing.status,
          toStatus,
          actorUserId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
          actorRole: actor.role,
          note: trimmedNote,
        },
      }),
    ]);

    await auditService.log({
      event: 'sheet_or_template_changed',
      module: 'sheets',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { sheetCode: existing.sheetCode, status: existing.status },
      newValue: { sheetCode: existing.sheetCode, status: toStatus, historyEvent: eventType },
      reason: trimmedNote,
      ipAddress,
    });

    const detail = await this.getSheetDetail(id);
    return detail!;
  },

  async archiveSheet(
    id: string,
    reason: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<SheetDetailDTO> {
    return this.transitionStatus(id, 'archived', reason, actor, ipAddress);
  },

  async buildDownloadCsv(
    id: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ filename: string; csv: string }> {
    const detail = await this.getSheetDetail(id, actor);
    if (!detail) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }

    const header = [
      'Sheet ID',
      'Sheet Name',
      'Sheet Status',
      'Template',
      'Template Version',
      'Central Lead ID',
      'Lead Token',
      'Lead Name',
      'Institute',
      'Lead Status',
      'Owner',
      'Sheet Row Ref',
      'Source',
      'Imported At',
    ];

    const lines: string[] = [header.map(csvCell).join(',')];

    if (detail.linkedLeads.length === 0) {
      lines.push(
        [
          detail.sheetCode,
          detail.name,
          detail.status,
          detail.templateName,
          detail.templateVersion,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(csvCell)
          .join(','),
      );
    } else {
      for (const l of detail.linkedLeads) {
        lines.push(
          [
            detail.sheetCode,
            detail.name,
            detail.status,
            detail.templateName,
            detail.templateVersion,
            l.leadId,
            l.leadToken,
            l.name,
            l.institute,
            l.status,
            l.owner,
            l.sheetRefId,
            l.source,
            l.importedAt,
          ]
            .map(csvCell)
            .join(','),
        );
      }
    }

    await auditService.log({
      event: 'export_generated',
      module: 'exports',
      recordId: detail.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        exportType: 'sheet',
        sheetCode: detail.sheetCode,
        linkedLeadRows: detail.linkedLeads.length,
        format: 'csv',
      },
      ipAddress,
    });

    const safeCode = detail.sheetCode.replace(/[^A-Za-z0-9_-]/g, '');
    return {
      filename: `${safeCode || 'sheet'}_export.csv`,
      csv: lines.join('\r\n'),
    };
  },
};
