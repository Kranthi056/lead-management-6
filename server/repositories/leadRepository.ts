import type { Activity, Lead, LeadAllocation, LeadSheetReference, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';
import { executiveLeadWhere } from '../lib/leadScope.ts';
import { institutionService } from '../services/institutionService.ts';

export function compareCentralLeadIdAsc(
  a: { token?: string | null; id: string },
  b: { token?: string | null; id: string },
): number {
  const ta = String(a.token || '').trim();
  const tb = String(b.token || '').trim();
  if (!ta && tb) return 1;
  if (ta && !tb) return -1;
  if (ta && tb && ta !== tb) {
    const ma = ta.match(/^(.*?)(\d+)$/);
    const mb = tb.match(/^(.*?)(\d+)$/);
    if (ma && mb && ma[1].toLowerCase() === mb[1].toLowerCase()) {
      const na = Number(ma[2]);
      const nb = Number(mb[2]);
      if (na !== nb) return na - nb;
    }
    const cmp = ta.localeCompare(tb, undefined, { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
  }
  return a.id.localeCompare(b.id);
}

export interface LeadWithActivities extends Lead {
  activities: Activity[];
  allocations?: Array<
    Pick<
      LeadAllocation,
      | 'id'
      | 'sheetId'
      | 'assignedToId'
      | 'assignedToName'
      | 'assignedToRole'
      | 'assignedByName'
      | 'assignedAt'
      | 'status'
    > & {
      sheet?: { id: string; sheetCode: string; name: string } | null;
    }
  >;
  sheetReferences: Array<
    LeadSheetReference & {
      sheetRef?: {
        id: string;
        sheetCode: string;
        name: string;
        productId: string | null;
        uploadedAt: Date | null;
        productRef?: { id: string; name: string } | null;
      } | null;
    }
  >;
}

export interface LeadSheetReferenceDTO {
  id: string;
  leadId: string;
  sheetId: string | null;
  batchId: string | null;
  sheetCode: string;
  sheetName: string;
  productId: string | null;
  productName: string;
  sheetRefId: string;
  source: string;
  importedById: string | null;
  importedAt: string;
}

export interface LeadDTO {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  workEmail: string;
  institute: string;
  institutionId: string | null;
  designation: string;
  city: string;
  state: string;
  source: string;
  campaign: string;
  campaignId: string | null;
  product: string;
  productId: string | null;
  owner: string;
  assignedToIds: string[];
  allocationDate: string;
  allocatedByName: string;
  sourceSheetId: string | null;
  sourceSheetCode: string;
  sourceSheetName: string;
  status: string;
  enquiryDate: string;
  enquiry: string;
  customFields: Record<string, string>;
  version: number;
  nextFollowUp: string;
  value: string;
  lastContact: string;
  approvalStatus: string;
  reviewedById: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  isArchived: boolean;
  archivedAt: string | null;
  archivedReason: string;
  wonAt: string | null;
  wonByUserId: string | null;
  wonByName: string;
  createdAt: string;
  updatedAt: string;
  notes: Array<{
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
  }>;
  sheetReferences: LeadSheetReferenceDTO[];
}

export function parseCustomFieldsJson(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function toLeadDTO(lead: LeadWithActivities): LeadDTO {
  const activeExecAllocs = (lead.allocations || [])
    .filter((a) => a.status === 'active' && (!a.assignedToRole || a.assignedToRole === 'executive'))
    .sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());
  const primaryExecAlloc = activeExecAllocs[0] || null;
  const primarySheetRef = (lead.sheetReferences || [])[0] || null;

  return {
    id: lead.id,
    token: lead.token ?? '',
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    workEmail: lead.workEmail,
    institute: lead.institute,
    institutionId: lead.institutionId ?? null,
    designation: lead.designation,
    city: lead.city,
    state: lead.state,
    source: lead.source,
    campaign: lead.campaign,
    campaignId: lead.campaignId ?? null,
    product: lead.product,
    productId: lead.productId ?? null,
    owner: lead.owner,
    assignedToIds: activeExecAllocs
      .map((a) => a.assignedToId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
    allocationDate: primaryExecAlloc?.assignedAt ? primaryExecAlloc.assignedAt.toISOString() : '',
    allocatedByName: primaryExecAlloc?.assignedByName || '',
    sourceSheetId: primaryExecAlloc?.sheetId || primarySheetRef?.sheetId || null,
    sourceSheetCode: primaryExecAlloc?.sheet?.sheetCode || primarySheetRef?.sheetRef?.sheetCode || '',
    sourceSheetName:
      primaryExecAlloc?.sheet?.name ||
      primarySheetRef?.sheetRef?.name ||
      primarySheetRef?.sheetName ||
      '',
    status: lead.status,
    enquiryDate: lead.enquiryDate,
    enquiry: lead.enquiry ?? '',
    customFields: parseCustomFieldsJson(lead.customFieldsJson),
    version: lead.version ?? 1,
    nextFollowUp: lead.nextFollowUp,
    value: lead.value,
    lastContact: lead.lastContact,
    approvalStatus: lead.approvalStatus || 'approved',
    reviewedById: lead.reviewedById ?? null,
    reviewedAt: lead.reviewedAt ? lead.reviewedAt.toISOString() : null,
    reviewNote: lead.reviewNote || '',
    isArchived: Boolean(lead.isArchived),
    archivedAt: lead.archivedAt ? lead.archivedAt.toISOString() : null,
    archivedReason: lead.archivedReason || '',
    wonAt: lead.wonAt ? lead.wonAt.toISOString() : null,
    wonByUserId: lead.wonByUserId ?? null,
    wonByName: lead.wonByName || '',
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    notes: lead.activities.map((a) => ({
      id: a.id,
      ...(a.activityCode ? { activityCode: a.activityCode } : {}),
      at: a.at,
      by: a.by,
      ...(a.actorRole ? { actorRole: a.actorRole } : {}),
      ch: a.ch,
      ...(a.activityType ? { activityType: a.activityType } : {}),
      ...(a.oldValue ? { oldValue: a.oldValue } : {}),
      ...(a.newValue ? { newValue: a.newValue } : {}),
      ...(a.sourceSheetName ? { sourceSheetName: a.sourceSheetName } : {}),
      ...(a.productName ? { productName: a.productName } : {}),
      ...(a.campaignName ? { campaignName: a.campaignName } : {}),
      ...(a.st ? { st: a.st } : {}),
      ...(a.outcome ? { outcome: a.outcome } : {}),
      ...(a.nextActionDate ? { nextActionDate: a.nextActionDate } : {}),
      ...(a.updatedByName ? { updatedByName: a.updatedByName } : {}),
      updatedAt: a.updatedAt ? a.updatedAt.toISOString() : undefined,
      followUpId: a.followUpId ?? null,
      text: a.text,
    })),
    sheetReferences: (lead.sheetReferences || []).map((sr) => ({
      id: sr.id,
      leadId: sr.leadId,
      sheetId: sr.sheetId ?? null,
      batchId: sr.batchId ?? null,
      sheetCode: sr.sheetRef?.sheetCode || '',
      sheetName: sr.sheetRef?.name || sr.sheetName,
      productId: sr.sheetRef?.productId ?? null,
      productName: sr.sheetRef?.productRef?.name || '',
      sheetRefId: sr.sheetRefId,
      source: sr.source,
      importedById: sr.importedById ?? null,
      importedAt: sr.importedAt.toISOString(),
    })),
  };
}

const LEAD_INCLUDE = {
  activities: {
    orderBy: [{ at: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  allocations: {
    where: { status: 'active' },
    orderBy: { assignedAt: 'desc' as const },
    select: {
      id: true,
      sheetId: true,
      assignedToId: true,
      assignedToName: true,
      assignedToRole: true,
      assignedByName: true,
      assignedAt: true,
      status: true,
      sheet: {
        select: {
          id: true,
          sheetCode: true,
          name: true,
        },
      },
    },
  },
  sheetReferences: {
    orderBy: { importedAt: 'desc' as const },
    include: {
      sheetRef: {
        select: {
          id: true,
          sheetCode: true,
          name: true,
          productId: true,
          uploadedAt: true,
          productRef: {
            select: { id: true, name: true },
          },
        },
      },
    },
  },
};

export const leadRepository = {
  async findAll(options?: {
    includeArchived?: boolean;
    ownerName?: string;
    executiveUser?: { id: string; name: string };
    approvalStatus?: string;
  }): Promise<LeadWithActivities[]> {
    const where: Prisma.LeadWhereInput = {};
    if (!options?.includeArchived) {
      where.isArchived = false;
    }
    if (options?.executiveUser) {
      where.AND = [executiveLeadWhere(options.executiveUser)];
    } else if (options?.ownerName !== undefined) {
      where.owner = options.ownerName;
    }
    if (options?.approvalStatus) {
      where.approvalStatus = options.approvalStatus;
    }

    const rows = await prisma.lead.findMany({
      where,
      include: LEAD_INCLUDE,
      orderBy: [{ token: 'asc' }, { id: 'asc' }],
    });
    return rows.sort(compareCentralLeadIdAsc);
  },

  async findById(id: string): Promise<LeadWithActivities | null> {
    return prisma.lead.findUnique({
      where: { id },
      include: LEAD_INCLUDE,
    });
  },

  async findAllTokens(): Promise<Array<{ id: string; token: string | null; enquiryDate: string; createdAt: Date }>> {
    return prisma.lead.findMany({
      select: { id: true, token: true, enquiryDate: true, createdAt: true },
    });
  },

  async ensureCampaignId(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const c = await prisma.campaign.upsert({
      where: { name: trimmed },
      update: {},
      create: { name: trimmed, active: true, status: 'active' },
    });
    return c.id;
  },

  async findOwnerId(name: string): Promise<string | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const m = await prisma.teamMember.findUnique({ where: { name: trimmed } });
    return m?.id ?? null;
  },

  async create(data: {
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
    product: string;
    productId?: string | null;
    owner: string;
    status: string;
    enquiryDate: string;
    enquiry?: string;
    customFieldsJson?: string;
    nextFollowUp: string;
    value: string;
    lastContact: string;
    approvalStatus?: string;
    actorUserId?: string | null;
    notes?: Array<{ at: string; by: string; ch?: string; st?: string; text: string }>;
  }): Promise<LeadWithActivities> {
    const [ownerId, campaignId, institutionId] = await Promise.all([
      this.findOwnerId(data.owner),
      this.ensureCampaignId(data.campaign),
      data.institutionId !== undefined
        ? Promise.resolve(data.institutionId)
        : institutionService.findOrCreateByName(data.institute, {
            city: data.city,
            state: data.state,
            actorUserId: data.actorUserId || null,
          }),
    ]);

    return prisma.lead.create({
      data: {
        id: data.id,
        token: data.token,
        name: data.name,
        phone: data.phone,
        email: data.email,
        workEmail: data.workEmail,
        institute: data.institute,
        institutionId,
        designation: data.designation,
        city: data.city,
        state: data.state,
        source: data.source,
        campaign: data.campaign,
        product: data.product,
        productId: data.productId ?? null,
        owner: data.owner,
        status: data.status,
        enquiryDate: data.enquiryDate,
        enquiry: data.enquiry ?? '',
        customFieldsJson: data.customFieldsJson ?? '{}',
        version: 1,
        nextFollowUp: data.nextFollowUp,
        value: data.value,
        lastContact: data.lastContact,
        approvalStatus: data.approvalStatus || 'approved',
        ownerId,
        campaignId,
        activities: data.notes?.length
          ? {
              create: data.notes.map((n) => ({
                at: n.at,
                by: n.by || '',
                ch: n.ch || '',
                st: n.st ?? null,
                text: n.text,
              })),
            }
          : undefined,
      },
      include: LEAD_INCLUDE,
    });
  },

  async update(
    id: string,
    patch: Partial<{
      token: string | null;
      name: string;
      phone: string;
      email: string;
      workEmail: string;
      institute: string;
      institutionId: string | null;
      designation: string;
      city: string;
      state: string;
      source: string;
      campaign: string;
      product: string;
      productId: string | null;
      owner: string;
      status: string;
      enquiryDate: string;
      enquiry: string;
      customFieldsJson: string;
      nextFollowUp: string;
      value: string;
      lastContact: string;
      approvalStatus: string;
      reviewedById: string | null;
      reviewedAt: Date | null;
      reviewNote: string;
      isArchived: boolean;
      archivedAt: Date | null;
      archivedReason: string;
      wonAt: Date | null;
      wonByUserId: string | null;
      wonByName: string;
    }>,
    newActivities?: Array<{
      at: string;
      by: string;
      ch?: string;
      st?: string;
      outcome?: string;
      nextActionDate?: string;
      ownerUserId?: string | null;
      sourceEventKey?: string | null;
      text: string;
    }>,
    actorUserId?: string | null,
    expectedVersion?: number,
  ): Promise<LeadWithActivities> {
    const extra: { ownerId?: string | null; campaignId?: string | null; institutionId?: string | null } = {};
    if (patch.owner !== undefined) {
      extra.ownerId = await this.findOwnerId(patch.owner);
    }
    if (patch.campaign !== undefined) {
      extra.campaignId = await this.ensureCampaignId(patch.campaign);
    }
    if (patch.institute !== undefined && patch.institutionId === undefined) {
      extra.institutionId = await institutionService.findOrCreateByName(patch.institute, {
        city: patch.city,
        state: patch.state,
        actorUserId: actorUserId || null,
      });
    }

    if (expectedVersion !== undefined) {
      return prisma.$transaction(async (tx) => {
        const res = await tx.lead.updateMany({
          where: { id, version: expectedVersion },
          data: {
            ...patch,
            ...extra,
            version: { increment: 1 },
          },
        });
        if (res.count === 0) {
          const current = await tx.lead.findUnique({ where: { id }, include: LEAD_INCLUDE });
          throw Object.assign(
            new Error('This lead was updated by another user. Refresh or load the latest version before saving.'),
            {
              status: 409,
              code: 'VERSION_CONFLICT',
              currentLead: current ? toLeadDTO(current) : null,
            },
          );
        }
        if (newActivities?.length) {
          await tx.activity.createMany({
            data: newActivities.map((n) => ({
              leadId: id,
              at: n.at,
              by: n.by || '',
              ownerUserId: n.ownerUserId ?? actorUserId ?? null,
              ch: n.ch || '',
              st: n.st ?? null,
              outcome: n.outcome || '',
              nextActionDate: n.nextActionDate || '',
              sourceEventKey: n.sourceEventKey ?? null,
              text: n.text,
            })),
          });
        }
        const fresh = await tx.lead.findUnique({ where: { id }, include: LEAD_INCLUDE });
        return fresh!;
      });
    }

    return prisma.lead.update({
      where: { id },
      data: {
        ...patch,
        ...extra,
        version: { increment: 1 },
        activities: newActivities?.length
          ? {
              create: newActivities.map((n) => ({
                at: n.at,
                by: n.by || '',
                ownerUserId: n.ownerUserId ?? actorUserId ?? null,
                ch: n.ch || '',
                st: n.st ?? null,
                outcome: n.outcome || '',
                nextActionDate: n.nextActionDate || '',
                sourceEventKey: n.sourceEventKey ?? null,
                text: n.text,
              })),
            }
          : undefined,
      },
      include: LEAD_INCLUDE,
    });
  },

  async countDependentRecords(id: string): Promise<{ activities: number; sheetReferences: number }> {
    const [activities, sheetReferences] = await Promise.all([
      prisma.activity.count({ where: { leadId: id } }),
      prisma.leadSheetReference.count({ where: { leadId: id } }),
    ]);
    return { activities, sheetReferences };
  },

  async archive(id: string, reason: string, actorName: string, today: string): Promise<LeadWithActivities> {
    return prisma.lead.update({
      where: { id },
      data: {
        isArchived: true,
        archivedAt: new Date(),
        archivedReason: reason.trim(),
        activities: {
          create: {
            at: today,
            by: actorName || '',
            ch: 'System',
            text: `Lead archived${reason.trim() ? `: ${reason.trim()}` : ''}`,
          },
        },
      },
      include: LEAD_INCLUDE,
    });
  },

  async restore(id: string, actorName: string, today: string): Promise<LeadWithActivities> {
    return prisma.lead.update({
      where: { id },
      data: {
        isArchived: false,
        archivedAt: null,
        archivedReason: '',
        activities: {
          create: {
            at: today,
            by: actorName || '',
            ch: 'System',
            text: 'Lead restored from archive',
          },
        },
      },
      include: LEAD_INCLUDE,
    });
  },

  async linkSheetReference(input: {
    leadId: string;
    sheetId?: string | null;
    batchId?: string | null;
    sheetName: string;
    sheetRefId?: string;
    source?: string;
    importedById?: string | null;
  }): Promise<LeadSheetReference> {
    const sheetName = input.sheetName.trim();
    const sheetRefId = (input.sheetRefId || '').trim();
    return prisma.leadSheetReference.upsert({
      where: {
        leadId_sheetName_sheetRefId: {
          leadId: input.leadId,
          sheetName,
          sheetRefId,
        },
      },
      update: {
        source: (input.source || '').trim(),
        ...(input.sheetId ? { sheetId: input.sheetId } : {}),
        ...(input.batchId ? { batchId: input.batchId } : {}),
      },
      create: {
        leadId: input.leadId,
        sheetId: input.sheetId || null,
        batchId: input.batchId || null,
        sheetName,
        sheetRefId,
        source: (input.source || '').trim(),
        importedById: input.importedById || null,
      },
    });
  },

  async resolveDuplicateTransaction(input: {
    primaryId: string;
    duplicateId: string;
    primaryPatch: Record<string, string>;
    noteText: string;
    actorName: string;
    today: string;
    reason: string;
  }): Promise<{ primary: LeadWithActivities; movedActivities: number; movedSheetRefs: number }> {
    return prisma.$transaction(async (tx) => {
      // Move all historical activities to the primary central Lead ID
      const movedActs = await tx.activity.updateMany({
        where: { leadId: input.duplicateId },
        data: { leadId: input.primaryId },
      });

      // Move sheet references while preserving unique constraint
      const dupRefs = await tx.leadSheetReference.findMany({
        where: { leadId: input.duplicateId },
      });
      const existingRefs = await tx.leadSheetReference.findMany({
        where: { leadId: input.primaryId },
      });
      const existingKeys = new Set(existingRefs.map((r) => `${r.sheetName}::${r.sheetRefId}`));
      let movedSheetRefs = 0;

      for (const sr of dupRefs) {
        const key = `${sr.sheetName}::${sr.sheetRefId}`;
        if (existingKeys.has(key)) {
          await tx.leadSheetReference.delete({ where: { id: sr.id } });
        } else {
          await tx.leadSheetReference.update({
            where: { id: sr.id },
            data: { leadId: input.primaryId },
          });
          movedSheetRefs++;
        }
      }

      // Archive the duplicate referencing the primary Lead ID (never silently drop)
      await tx.lead.update({
        where: { id: input.duplicateId },
        data: {
          isArchived: true,
          archivedAt: new Date(),
          archivedReason: `Merged into ${input.primaryId}${input.reason ? `: ${input.reason}` : ''}`,
        },
      });

      // Update primary with merged fields + audit trail activity
      const primary = await tx.lead.update({
        where: { id: input.primaryId },
        data: {
          ...input.primaryPatch,
          activities: {
            create: {
              at: input.today,
              by: input.actorName || '',
              ch: 'System',
              text: input.noteText,
            },
          },
        },
        include: LEAD_INCLUDE,
      });

      return { primary, movedActivities: movedActs.count, movedSheetRefs };
    });
  },

  async delete(id: string): Promise<void> {
    await prisma.lead.delete({ where: { id } });
  },

  async renameOwner(oldName: string, newName: string, newOwnerId: string): Promise<number> {
    const res = await prisma.lead.updateMany({
      where: { owner: oldName },
      data: { owner: newName, ownerId: newOwnerId },
    });
    return res.count;
  },
};
