import { prisma } from '../lib/prisma.ts';
import { todayInTimezone } from '../lib/businessRules.ts';
import { auditService } from './auditService.ts';
import { settingsService } from './settingsService.ts';
import type { PublicUserDTO } from './authService.ts';

export const ALLOCATABLE_ROLES = ['executive', 'marketing_manager', 'seo_manager'] as const;
export type AllocatableRole = (typeof ALLOCATABLE_ROLES)[number];

export interface EligibleEmployeeDTO {
  id: string;
  userCode: string;
  name: string;
  email: string;
  phone: string;
  role: AllocatableRole;
  status: string;
  emailVerified: boolean;
  active: boolean;
}

export interface LeadAllocationItemDTO {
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

export interface SheetEligibleLeadDTO {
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

export interface SheetAllocationSummaryDTO {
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

function compareCentralLeadIdAsc(a: { token?: string | null; id: string }, b: { token?: string | null; id: string }): number {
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

function deriveAllocationStatus(params: {
  uniqueCentralLeads: number;
  assignedLeads: number;
  importStatus: string;
  failedCount: number;
}): 'Assigned' | 'Partially Assigned' | 'Unassigned' | 'Allocation Failed' {
  if (params.importStatus === 'allocation_failed' || (params.failedCount > 0 && params.assignedLeads === 0)) {
    return 'Allocation Failed';
  }
  if (params.uniqueCentralLeads === 0 || params.assignedLeads === 0) {
    return 'Unassigned';
  }
  if (params.assignedLeads >= params.uniqueCentralLeads) {
    return 'Assigned';
  }
  return 'Partially Assigned';
}

function serializeAllocation(row: {
  id: string;
  leadId: string;
  sheetId: string | null;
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
  assignedAt: Date;
  lead: {
    token: string | null;
    name: string;
    phone: string;
    email: string;
    institute: string;
    status: string;
    product: string;
    campaign: string;
  };
  sheet: {
    sheetCode: string;
    name: string;
  } | null;
}): LeadAllocationItemDTO {
  return {
    id: row.id,
    leadId: row.leadId,
    leadToken: row.lead.token || '',
    leadName: row.lead.name,
    leadPhone: row.lead.phone,
    leadEmail: row.lead.email,
    leadInstitute: row.lead.institute,
    leadStatus: row.lead.status,
    leadProduct: row.lead.product,
    leadCampaign: row.lead.campaign,
    sheetId: row.sheetId,
    sheetCode: row.sheet?.sheetCode || '',
    sheetName: row.sheet?.name || '',
    batchId: row.batchId,
    productId: row.productId,
    productName: row.productName || row.lead.product || '',
    campaignId: row.campaignId,
    assignedToId: row.assignedToId,
    assignedToName: row.assignedToName,
    assignedToRole: row.assignedToRole || 'executive',
    assignedById: row.assignedById,
    assignedByName: row.assignedByName,
    assignedByRole: row.assignedByRole,
    previousOwner: row.previousOwner,
    allocationMode: row.allocationMode,
    status: row.status,
    note: row.note,
    assignedAt: row.assignedAt.toISOString(),
  };
}

export const allocationService = {
  /**
   * Loads active, email-verified employees directly from User Management (`prisma.user`).
   * Strictly includes Executive, Marketing Manager, and SEO Manager ONLY.
   * Excludes Super Admin, Director, deactivated/inactive accounts, and pending unactivated invitations.
   */
  async getEligibleEmployees(roleFilter?: string): Promise<EligibleEmployeeDTO[]> {
    const roles =
      roleFilter && (ALLOCATABLE_ROLES as readonly string[]).includes(roleFilter)
        ? [roleFilter]
        : [...ALLOCATABLE_ROLES];

    const users = await prisma.user.findMany({
      where: {
        status: 'active',
        emailVerified: true,
        role: { in: roles },
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        userCode: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        emailVerified: true,
      },
    });

    return users.map((u) => ({
      id: u.id,
      userCode: u.userCode,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role as AllocatableRole,
      status: u.status,
      emailVerified: u.emailVerified,
      active: u.status === 'active' && u.emailVerified,
    }));
  },

  /**
   * Loads full allocation context for a single sheet (for Sheet Management & Import Workflow).
   */
  async getSheetAllocationDetail(sheetId: string, actor: PublicUserDTO) {
    if (actor.role !== 'super_admin' && actor.role !== 'marketing_manager') {
      throw Object.assign(new Error('You do not have permission to manage sheet allocations.'), { status: 403 });
    }

    const sheet = await prisma.sheet.findUnique({
      where: { id: sheetId },
      include: {
        productRef: { select: { id: true, name: true } },
        importBatches: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, batchCode: true, status: true, totalRows: true },
        },
        sheetReferences: {
          include: {
            lead: {
              select: {
                id: true,
                token: true,
                name: true,
                phone: true,
                email: true,
                institute: true,
                product: true,
                campaign: true,
                source: true,
                owner: true,
                status: true,
                approvalStatus: true,
                isArchived: true,
              },
            },
          },
        },
        allocations: {
          include: {
            lead: {
              select: {
                token: true,
                name: true,
                phone: true,
                email: true,
                institute: true,
                status: true,
                product: true,
                campaign: true,
              },
            },
            sheet: { select: { sheetCode: true, name: true } },
          },
          orderBy: { assignedAt: 'desc' },
        },
      },
    });

    if (!sheet) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }

    // Deduplicate central leads linked to this sheet
    const uniqueLeadsMap = new Map<string, (typeof sheet.sheetReferences)[number]['lead']>();
    for (const ref of sheet.sheetReferences) {
      if (ref.lead.isArchived) continue;
      if (!uniqueLeadsMap.has(ref.lead.id)) {
        uniqueLeadsMap.set(ref.lead.id, ref.lead);
      }
    }

    const leadIds = [...uniqueLeadsMap.keys()];
    const activeAllocationsForLeads =
      leadIds.length > 0
        ? await prisma.leadAllocation.findMany({
            where: {
              leadId: { in: leadIds },
              status: 'active',
            },
            orderBy: { assignedAt: 'desc' },
          })
        : [];

    const activeByLead = new Map<string, typeof activeAllocationsForLeads>();
    for (const alloc of activeAllocationsForLeads) {
      const list = activeByLead.get(alloc.leadId) || [];
      list.push(alloc);
      activeByLead.set(alloc.leadId, list);
    }

    const leads: SheetEligibleLeadDTO[] = [...uniqueLeadsMap.values()]
      .sort(compareCentralLeadIdAsc)
      .map((l) => {
        const list = activeByLead.get(l.id) || [];
        const execAlloc = list.find((a) => (a.assignedToRole || 'executive') === 'executive') || null;
        return {
          id: l.id,
          token: l.token || '',
          name: l.name,
          phone: l.phone,
          email: l.email,
          institute: l.institute,
          product: l.product,
          campaign: l.campaign,
          source: l.source,
          owner: l.owner,
          status: l.status,
          approvalStatus: l.approvalStatus,
          executiveAllocation: execAlloc
            ? {
                assignedToId: execAlloc.assignedToId,
                assignedToName: execAlloc.assignedToName,
                assignedAt: execAlloc.assignedAt.toISOString(),
                status: execAlloc.status,
              }
            : l.owner
              ? {
                  assignedToId: null,
                  assignedToName: l.owner,
                  assignedAt: '',
                  status: 'active',
                }
              : null,
          roleAllocations: list.map((a) => ({
            id: a.id,
            assignedToId: a.assignedToId,
            assignedToName: a.assignedToName,
            assignedToRole: a.assignedToRole || 'executive',
            status: a.status,
            assignedAt: a.assignedAt.toISOString(),
          })),
        };
      });

    const executiveAssignedCount = leads.filter((l) => Boolean(l.executiveAllocation)).length;
    const assignedCount = executiveAssignedCount;
    const unassignedCount = Math.max(0, leads.length - executiveAssignedCount);
    const failedCount = sheet.allocations.filter((a) => a.status === 'failed').length;
    const reassignedCount = sheet.allocations.filter((a) => a.status === 'reassigned').length;
    const latestBatch = sheet.importBatches[0] || null;

    return {
      sheet: {
        id: sheet.id,
        sheetCode: sheet.sheetCode,
        name: sheet.name,
        productId: sheet.productId,
        productName: sheet.productRef?.name || '',
        templateName: sheet.templateName,
        templateVersion: sheet.templateVersion,
        status: sheet.status,
        importStatus: sheet.importStatus,
        totalRows: sheet.totalRows || latestBatch?.totalRows || sheet.sheetReferences.length,
        sheetReferenceRows: sheet.sheetReferences.length,
        uniqueCentralLeads: leads.length,
        assignedLeads: assignedCount,
        executiveAssignedLeads: executiveAssignedCount,
        unassignedLeads: unassignedCount,
        reassignedCount,
        failedCount,
        allocationStatus: deriveAllocationStatus({
          uniqueCentralLeads: leads.length,
          assignedLeads: assignedCount,
          importStatus: sheet.importStatus,
          failedCount,
        }),
        latestBatchId: latestBatch?.id || null,
        latestBatchCode: latestBatch?.batchCode || '',
        latestBatchStatus: latestBatch?.status || '',
      },
      leads,
      history: sheet.allocations.map(serializeAllocation),
    };
  },

  /**
   * Allocates or reassigns leads belonging to a sheet (and optionally linked to an import batch)
   * using active, email-verified accounts from User Management (`prisma.user`).
   *
   * - Executive allocations update `Lead.owner` (so leads appear in My Assigned Leads, dashboard,
   *   follow-ups, meetings, visits) and safely sync `Lead.ownerId` ONLY if a matching TeamMember exists
   *   (never writes a User.id into the TeamMember foreign key).
   * - Marketing Manager & SEO Manager allocations NEVER overwrite `Lead.owner` (preserving Executive
   *   ownership and ensuring MM/SEO records never leak into Executive's My Assigned Leads).
   * - Prevents silent duplicate assignment: if any target lead is already assigned for that role
   *   and `allowReassign !== true`, returns HTTP 409 (`REASSIGN_REQUIRED`).
   */
  async allocateSheetLeads(params: {
    sheetId: string;
    batchId?: string | null;
    mode: 'single' | 'round_robin' | 'custom_counts' | 'manual';
    leadIds: string[];
    employeeIds?: string[];
    customCounts?: Array<{ employeeId: string; count: number }>;
    manualAssignments?: Array<{ leadId: string; employeeId: string }>;
    allowReassign?: boolean;
    note?: string;
    actor: PublicUserDTO;
    ipAddress?: string;
  }) {
    if (params.actor.role !== 'super_admin' && params.actor.role !== 'marketing_manager') {
      throw Object.assign(new Error('You do not have permission to allocate leads.'), { status: 403 });
    }

    const sheet = await prisma.sheet.findUnique({
      where: { id: params.sheetId },
      include: {
        productRef: { select: { id: true, name: true } },
        importBatches: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, batchCode: true, status: true } },
      },
    });
    if (!sheet) {
      throw Object.assign(new Error('Sheet not found.'), { status: 404 });
    }

    const batchId = params.batchId || sheet.importBatches[0]?.id || null;

    // Fetch strictly active, email-verified allocatable users from User Management
    const activeUsers = await prisma.user.findMany({
      where: {
        status: 'active',
        emailVerified: true,
        role: { in: [...ALLOCATABLE_ROLES] },
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    const userById = new Map(activeUsers.map((u) => [u.id, u]));

    // Verify all target leads are linked to this sheet and not archived
    const refs = await prisma.leadSheetReference.findMany({
      where: { sheetId: sheet.id },
      include: {
        lead: {
          select: {
            id: true,
            token: true,
            name: true,
            owner: true,
            ownerId: true,
            productId: true,
            product: true,
            campaignId: true,
            isArchived: true,
          },
        },
      },
    });
    const eligibleById = new Map<string, (typeof refs)[number]['lead']>();
    for (const r of refs) {
      if (r.lead.isArchived) continue;
      if (!eligibleById.has(r.lead.id)) {
        eligibleById.set(r.lead.id, r.lead);
      }
    }

    type ActiveUser = (typeof activeUsers)[number];
    const plan: Array<{ leadId: string; user: ActiveUser }> = [];

    if (params.mode === 'manual') {
      for (const item of params.manualAssignments || []) {
        const lead = eligibleById.get(item.leadId);
        const usr = userById.get(item.employeeId);
        if (!lead) continue;
        if (!usr) {
          throw Object.assign(
            new Error('One or more selected employees are inactive, unverified, or not eligible for allocation.'),
            { status: 400 },
          );
        }
        plan.push({ leadId: lead.id, user: usr });
      }
    } else if (params.mode === 'single') {
      const empId = params.employeeIds?.[0];
      const usr = empId ? userById.get(empId) : undefined;
      if (!usr) {
        throw Object.assign(
          new Error('Select an active, verified employee from User Management to receive these leads.'),
          { status: 400 },
        );
      }
      for (const lid of params.leadIds) {
        if (eligibleById.has(lid)) plan.push({ leadId: lid, user: usr });
      }
    } else if (params.mode === 'round_robin') {
      const usrs = (params.employeeIds || [])
        .map((id) => userById.get(id))
        .filter((u): u is ActiveUser => Boolean(u));
      if (usrs.length === 0) {
        throw Object.assign(
          new Error('Select at least one active, verified employee for round-robin allocation.'),
          { status: 400 },
        );
      }
      const validIds = params.leadIds
        .filter((lid) => eligibleById.has(lid))
        .sort((a, b) => compareCentralLeadIdAsc(eligibleById.get(a)!, eligibleById.get(b)!));
      validIds.forEach((lid, idx) => {
        plan.push({ leadId: lid, user: usrs[idx % usrs.length] });
      });
    } else if (params.mode === 'custom_counts') {
      const validIds = params.leadIds
        .filter((lid) => eligibleById.has(lid))
        .sort((a, b) => compareCentralLeadIdAsc(eligibleById.get(a)!, eligibleById.get(b)!));
      let cursor = 0;
      for (const cc of params.customCounts || []) {
        const usr = userById.get(cc.employeeId);
        if (!usr) {
          throw Object.assign(
            new Error('One or more selected employees are inactive, unverified, or not eligible for allocation.'),
            { status: 400 },
          );
        }
        const n = Math.max(0, Math.floor(Number(cc.count) || 0));
        for (let k = 0; k < n && cursor < validIds.length; k++, cursor++) {
          plan.push({ leadId: validIds[cursor], user: usr });
        }
      }
    }

    if (plan.length === 0) {
      throw Object.assign(new Error('No valid leads or active employees were selected for allocation.'), { status: 400 });
    }

    // Deduplicate same lead within a single request (last write wins)
    const uniquePlanMap = new Map<string, { leadId: string; user: ActiveUser }>();
    for (const item of plan) {
      uniquePlanMap.set(`${item.leadId}::${item.user.role}`, item);
    }
    const finalPlan = [...uniquePlanMap.values()];

    // Check existing active allocations for duplicate/reassignment guard
    const plannedLeadIds = [...new Set(finalPlan.map((p) => p.leadId))];
    const existingActiveAllocs = await prisma.leadAllocation.findMany({
      where: {
        leadId: { in: plannedLeadIds },
        status: 'active',
      },
    });
    const activeExecByLead = new Map<string, (typeof existingActiveAllocs)[number]>();
    const activeRoleByLead = new Map<string, (typeof existingActiveAllocs)[number]>();
    for (const a of existingActiveAllocs) {
      const r = a.assignedToRole || 'executive';
      activeRoleByLead.set(`${a.leadId}::${r}`, a);
      if (r === 'executive') activeExecByLead.set(a.leadId, a);
    }

    const conflicts: Array<{
      leadId: string;
      leadToken: string;
      leadName: string;
      role: string;
      currentOwner: string;
      newOwner: string;
    }> = [];

    for (const item of finalPlan) {
      const lead = eligibleById.get(item.leadId)!;
      if (item.user.role === 'executive') {
        const existingExec = activeExecByLead.get(lead.id);
        const currentOwner = lead.owner || existingExec?.assignedToName || '';
        if (currentOwner) {
          conflicts.push({
            leadId: lead.id,
            leadToken: lead.token || '',
            leadName: lead.name,
            role: 'executive',
            currentOwner,
            newOwner: item.user.name,
          });
        }
      } else {
        const existingForRole = activeRoleByLead.get(`${lead.id}::${item.user.role}`);
        if (existingForRole) {
          conflicts.push({
            leadId: lead.id,
            leadToken: lead.token || '',
            leadName: lead.name,
            role: item.user.role,
            currentOwner: existingForRole.assignedToName,
            newOwner: item.user.name,
          });
        }
      }
    }

    if (conflicts.length > 0 && !params.allowReassign) {
      const err = Object.assign(
        new Error(
          `${conflicts.length} selected lead(s) are already assigned. Review the current owner(s) and confirm authorised reassignment to continue.`,
        ),
        {
          status: 409,
          code: 'REASSIGN_REQUIRED',
          alreadyAssignedLeads: conflicts,
        },
      );
      throw err;
    }

    // Build optional TeamMember lookup by email/name so Lead.ownerId FK is never violated
    const teamMembers = await prisma.teamMember.findMany({
      select: { id: true, name: true, email: true },
    });
    const teamByEmail = new Map<string, string>();
    const teamByName = new Map<string, string>();
    for (const tm of teamMembers) {
      if (tm.email) teamByEmail.set(tm.email.trim().toLowerCase(), tm.id);
      if (tm.name) teamByName.set(tm.name.trim().toLowerCase(), tm.id);
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const trimmedNote = (params.note || '').trim();
    const reassignedAuditEntries: Array<{
      leadId: string;
      leadToken: string;
      role: string;
      previousOwner: string;
      newOwner: string;
      newUserId: string;
      newUserEmail: string;
    }> = [];
    let newAssignmentCount = 0;

    try {
      await prisma.$transaction(async (tx) => {
        for (const item of finalPlan) {
          const existing = await tx.lead.findUnique({ where: { id: item.leadId } });
          if (!existing || existing.isArchived) continue;

          const role = item.user.role;
          const prevRoleAlloc = activeRoleByLead.get(`${existing.id}::${role}`);
          const previousOwner =
            role === 'executive'
              ? existing.owner || prevRoleAlloc?.assignedToName || ''
              : prevRoleAlloc?.assignedToName || '';

          if (previousOwner) {
            // Mark previous active allocation records for THIS role as reassigned (preserving history)
            await tx.leadAllocation.updateMany({
              where: {
                leadId: existing.id,
                status: 'active',
                ...(role === 'executive'
                  ? { OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }] }
                  : { assignedToRole: role }),
              },
              data: { status: 'reassigned' },
            });
            reassignedAuditEntries.push({
              leadId: existing.id,
              leadToken: existing.token || '',
              role,
              previousOwner,
              newOwner: item.user.name,
              newUserId: item.user.id,
              newUserEmail: item.user.email,
            });
          } else {
            newAssignmentCount += 1;
          }

          if (role === 'executive') {
            const matchedTeamId =
              teamByEmail.get(item.user.email.trim().toLowerCase()) ||
              teamByName.get(item.user.name.trim().toLowerCase()) ||
              null;

            await tx.lead.update({
              where: { id: existing.id },
              data: {
                owner: item.user.name,
                ownerId: matchedTeamId,
                activities: {
                  create: {
                    at: today,
                    by: params.actor.name,
                    ownerUserId: params.actor.id,
                    actorRole: params.actor.role,
                    ch: 'System',
                    activityType: previousOwner ? 'lead_reassigned' : 'lead_assigned',
                    oldValue: previousOwner || 'Unassigned',
                    newValue: item.user.name,
                    sourceSheetId: sheet.id,
                    sourceSheetName: sheet.name,
                    productName: sheet.productRef?.name || existing.product || '',
                    text: previousOwner
                      ? `Reassigned from ${previousOwner} to ${item.user.name} (Executive, Sheet: ${sheet.name})${trimmedNote ? ` — ${trimmedNote}` : ''}`
                      : `Assigned to ${item.user.name} (Executive, Sheet: ${sheet.name})${trimmedNote ? ` — ${trimmedNote}` : ''}`,
                  },
                },
              },
            });
          } else {
            const roleLabel = role === 'marketing_manager' ? 'Marketing Manager' : 'SEO Manager';
            await tx.activity.create({
              data: {
                leadId: existing.id,
                at: today,
                by: params.actor.name,
                ownerUserId: params.actor.id,
                actorRole: params.actor.role,
                ch: 'System',
                activityType: previousOwner ? 'lead_reassigned' : 'lead_assigned',
                oldValue: previousOwner || 'Unassigned',
                newValue: `${item.user.name} (${roleLabel})`,
                sourceSheetId: sheet.id,
                sourceSheetName: sheet.name,
                productName: sheet.productRef?.name || existing.product || '',
                text: previousOwner
                  ? `Reassigned ${roleLabel} access from ${previousOwner} to ${item.user.name} (Sheet: ${sheet.name})${trimmedNote ? ` — ${trimmedNote}` : ''}`
                  : `Allocated for ${roleLabel} review to ${item.user.name} (Sheet: ${sheet.name})${trimmedNote ? ` — ${trimmedNote}` : ''}`,
              },
            });
          }

          await tx.leadAllocation.create({
            data: {
              leadId: existing.id,
              sheetId: sheet.id,
              batchId: batchId,
              productId: sheet.productId || existing.productId || null,
              productName: sheet.productRef?.name || existing.product || '',
              campaignId: existing.campaignId || null,
              assignedToId: item.user.id,
              assignedToName: item.user.name,
              assignedToRole: role,
              assignedById: params.actor.id,
              assignedByName: params.actor.name,
              assignedByRole: params.actor.role,
              previousOwner,
              allocationMode: params.mode,
              status: 'active',
              note: trimmedNote,
            },
          });
        }

        if (batchId) {
          await tx.importBatch.update({
            where: { id: batchId },
            data: { status: 'allocation_completed', errorMessage: '' },
          });
        }
        await tx.sheet.update({
          where: { id: sheet.id },
          data: { importStatus: 'allocation_completed' },
        });
        await tx.sheetHistoryEvent.create({
          data: {
            sheetId: sheet.id,
            event: 'status_changed',
            fromStatus: sheet.status,
            toStatus: sheet.status,
            actorUserId: params.actor.id,
            actorName: params.actor.name,
            actorEmail: params.actor.email,
            actorRole: params.actor.role,
            note: `Allocated ${finalPlan.length} record(s) (${newAssignmentCount} new, ${reassignedAuditEntries.length} reassigned) using ${params.mode.replace(/_/g, ' ')} mode.`,
          },
        });
      });
    } catch (err) {
      if (batchId) {
        await prisma.importBatch
          .update({
            where: { id: batchId },
            data: { status: 'allocation_failed', errorMessage: (err as Error).message },
          })
          .catch(() => {});
      }
      await prisma.sheet
        .update({
          where: { id: sheet.id },
          data: { importStatus: 'allocation_failed' },
        })
        .catch(() => {});
      await auditService.log({
        event: 'lead_allocation_failed',
        module: 'imports',
        recordId: batchId || sheet.id,
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        reason: (err as Error).message,
        ipAddress: params.ipAddress || '',
      });
      throw Object.assign(new Error(`Lead allocation failed safely: ${(err as Error).message}`), { status: 500 });
    }

    const distribution: Record<string, number> = {};
    for (const p of finalPlan) {
      const label = `${p.user.name} (${p.user.role})`;
      distribution[label] = (distribution[label] || 0) + 1;
    }

    await auditService.log({
      event: reassignedAuditEntries.length > 0 && newAssignmentCount === 0 ? 'lead_reassigned' : 'lead_allocated',
      module: 'imports',
      recordId: batchId || sheet.id,
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      newValue: {
        sheetId: sheet.id,
        sheetCode: sheet.sheetCode,
        sheetName: sheet.name,
        mode: params.mode,
        totalAllocated: finalPlan.length,
        newAssignments: newAssignmentCount,
        reassignments: reassignedAuditEntries.length,
        distribution,
      },
      ipAddress: params.ipAddress || '',
    });

    // Write per-lead immutable audit entries for every reassignment
    for (const r of reassignedAuditEntries) {
      await auditService.log({
        event: 'lead_reassigned',
        module: 'leads',
        recordId: r.leadId,
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        targetUserId: r.newUserId,
        targetEmail: r.newUserEmail,
        previousValue: { owner: r.previousOwner, role: r.role },
        newValue: { owner: r.newOwner, role: r.role, leadToken: r.leadToken, sheetName: sheet.name },
        reason: trimmedNote || 'Authorised reassignment via Sheet Allocation',
        ipAddress: params.ipAddress || '',
      });
    }

    return {
      totalAllocated: finalPlan.length,
      newAssignments: newAssignmentCount,
      reassignments: reassignedAuditEntries.length,
      distribution,
      detail: await this.getSheetAllocationDetail(sheet.id, params.actor),
    };
  },

  /**
   * Explicit single-lead reassignment action (preserves all previous allocation records & activities).
   */
  async reassignSingleLead(params: {
    leadId: string;
    sheetId?: string | null;
    targetUserId: string;
    note?: string;
    actor: PublicUserDTO;
    ipAddress?: string;
  }) {
    if (params.actor.role !== 'super_admin' && params.actor.role !== 'marketing_manager') {
      throw Object.assign(new Error('You do not have permission to reassign leads.'), { status: 403 });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: params.leadId },
      include: {
        sheetReferences: { orderBy: { importedAt: 'desc' }, take: 1, select: { sheetId: true } },
      },
    });
    if (!lead || lead.isArchived) {
      throw Object.assign(new Error('Lead not found.'), { status: 404 });
    }

    const targetSheetId = params.sheetId || lead.sheetReferences[0]?.sheetId || null;
    if (!targetSheetId) {
      // Allow reassigning even a non-sheet lead directly
      const targetUser = await prisma.user.findUnique({ where: { id: params.targetUserId } });
      if (
        !targetUser ||
        targetUser.status !== 'active' ||
        !targetUser.emailVerified ||
        !(ALLOCATABLE_ROLES as readonly string[]).includes(targetUser.role)
      ) {
        throw Object.assign(new Error('Selected employee is inactive, unverified, or not eligible.'), { status: 400 });
      }

      const tz = await settingsService.getTimezone();
      const today = todayInTimezone(tz);
      const trimmedNote = (params.note || '').trim();
      const prevAlloc = await prisma.leadAllocation.findFirst({
        where: {
          leadId: lead.id,
          status: 'active',
          ...(targetUser.role === 'executive'
            ? { OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }] }
            : { assignedToRole: targetUser.role }),
        },
        orderBy: { assignedAt: 'desc' },
      });
      const previousOwner =
        targetUser.role === 'executive' ? lead.owner || prevAlloc?.assignedToName || '' : prevAlloc?.assignedToName || '';

      await prisma.$transaction(async (tx) => {
        await tx.leadAllocation.updateMany({
          where: {
            leadId: lead.id,
            status: 'active',
            ...(targetUser.role === 'executive'
              ? { OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }] }
              : { assignedToRole: targetUser.role }),
          },
          data: { status: 'reassigned' },
        });

        if (targetUser.role === 'executive') {
          const matchedTm = await tx.teamMember.findFirst({
            where: {
              OR: [{ email: targetUser.email }, { name: targetUser.name }],
            },
            select: { id: true },
          });
          await tx.lead.update({
            where: { id: lead.id },
            data: {
              owner: targetUser.name,
              ownerId: matchedTm?.id || null,
              activities: {
                create: {
                  at: today,
                  by: params.actor.name,
                  ownerUserId: params.actor.id,
                  ch: 'System',
                  text: `Reassigned from ${previousOwner || 'Unassigned'} to ${targetUser.name}${trimmedNote ? ` — ${trimmedNote}` : ''}`,
                },
              },
            },
          });
        }

        await tx.leadAllocation.create({
          data: {
            leadId: lead.id,
            sheetId: null,
            batchId: null,
            productId: lead.productId,
            productName: lead.product,
            campaignId: lead.campaignId,
            assignedToId: targetUser.id,
            assignedToName: targetUser.name,
            assignedToRole: targetUser.role,
            assignedById: params.actor.id,
            assignedByName: params.actor.name,
            assignedByRole: params.actor.role,
            previousOwner,
            allocationMode: 'manual',
            status: 'active',
            note: trimmedNote,
          },
        });
      });

      await auditService.log({
        event: 'lead_reassigned',
        module: 'leads',
        recordId: lead.id,
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        targetUserId: targetUser.id,
        targetEmail: targetUser.email,
        previousValue: { owner: previousOwner, role: targetUser.role },
        newValue: { owner: targetUser.name, role: targetUser.role, leadToken: lead.token || '' },
        reason: trimmedNote || 'Authorised reassignment',
        ipAddress: params.ipAddress || '',
      });

      return { totalAllocated: 1, newAssignments: previousOwner ? 0 : 1, reassignments: previousOwner ? 1 : 0 };
    }

    return this.allocateSheetLeads({
      sheetId: targetSheetId,
      mode: 'single',
      leadIds: [lead.id],
      employeeIds: [params.targetUserId],
      allowReassign: true,
      note: params.note,
      actor: params.actor,
      ipAddress: params.ipAddress,
    });
  },

  /**
   * Super Admin & Marketing Manager Allocation Overview across all uploaded sheets.
   */
  async getOverview(
    filters: {
      search?: string;
      productId?: string;
      sheetId?: string;
      employeeId?: string;
      role?: string;
      status?: string;
    },
    actor: PublicUserDTO,
  ) {
    if (actor.role !== 'super_admin' && actor.role !== 'marketing_manager') {
      throw Object.assign(new Error('You do not have permission to view allocation overview.'), { status: 403 });
    }

    const sheets = await prisma.sheet.findMany({
      where: {
        sheetType: 'upload',
        ...(filters.productId ? { productId: filters.productId } : {}),
        ...(filters.sheetId ? { id: filters.sheetId } : {}),
      },
      include: {
        productRef: { select: { id: true, name: true } },
        importBatches: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, batchCode: true, status: true, totalRows: true },
        },
        sheetReferences: {
          include: {
            lead: {
              select: {
                id: true,
                token: true,
                name: true,
                owner: true,
                product: true,
                campaign: true,
                isArchived: true,
              },
            },
          },
        },
        allocations: {
          include: {
            lead: {
              select: {
                token: true,
                name: true,
                phone: true,
                email: true,
                institute: true,
                status: true,
                product: true,
                campaign: true,
              },
            },
            sheet: { select: { sheetCode: true, name: true } },
          },
          orderBy: { assignedAt: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const sheetSummaries: SheetAllocationSummaryDTO[] = [];
    const allAllocations: LeadAllocationItemDTO[] = [];
    const unassignedLeads: Array<{
      leadId: string;
      leadToken: string;
      leadName: string;
      product: string;
      campaign: string;
      sheetId: string;
      sheetCode: string;
      sheetName: string;
    }> = [];

    const seenUnassigned = new Set<string>();
    const allReferencedLeadIds = [
      ...new Set(
        sheets.flatMap((s) =>
          s.sheetReferences.filter((r) => !r.lead.isArchived).map((r) => r.lead.id),
        ),
      ),
    ];
    // Load active executive allocations across ALL sheets so leads allocated via another sheet
    // or direct reassignment stay 100% consistent with Sheet Detail & Executive My Assigned Leads.
    const globalActiveExecAllocs =
      allReferencedLeadIds.length > 0
        ? await prisma.leadAllocation.findMany({
            where: {
              leadId: { in: allReferencedLeadIds },
              status: 'active',
              OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
            },
            orderBy: { assignedAt: 'desc' },
          })
        : [];
    const globalActiveExecByLead = new Map<string, (typeof globalActiveExecAllocs)[number]>();
    for (const a of globalActiveExecAllocs) {
      if (!globalActiveExecByLead.has(a.leadId)) {
        globalActiveExecByLead.set(a.leadId, a);
      }
    }

    for (const s of sheets) {
      const uniqueLeadsMap = new Map<string, (typeof s.sheetReferences)[number]['lead']>();
      for (const ref of s.sheetReferences) {
        if (ref.lead.isArchived) continue;
        if (!uniqueLeadsMap.has(ref.lead.id)) {
          uniqueLeadsMap.set(ref.lead.id, ref.lead);
        }
      }

      const activeByLead = new Map<string, Array<(typeof s.allocations)[number]>>();
      const empAgg = new Map<string, { userId: string | null; name: string; role: string; count: number; latest: Date }>();

      for (const a of s.allocations) {
        allAllocations.push(serializeAllocation(a));
        if (a.status === 'active') {
          const list = activeByLead.get(a.leadId) || [];
          list.push(a);
          activeByLead.set(a.leadId, list);
          const key = `${a.assignedToId || a.assignedToName}::${a.assignedToRole || 'executive'}`;
          const prev = empAgg.get(key);
          if (!prev) {
            empAgg.set(key, {
              userId: a.assignedToId,
              name: a.assignedToName,
              role: a.assignedToRole || 'executive',
              count: 1,
              latest: a.assignedAt,
            });
          } else {
            prev.count += 1;
            if (a.assignedAt > prev.latest) prev.latest = a.assignedAt;
          }
        }
      }

      let assignedCount = 0;
      for (const l of uniqueLeadsMap.values()) {
        const hasExecAlloc = globalActiveExecByLead.has(l.id) || Boolean(l.owner && l.owner.trim());
        if (hasExecAlloc) {
          assignedCount += 1;
        } else {
          const uk = `${s.id}::${l.id}`;
          if (!seenUnassigned.has(uk)) {
            seenUnassigned.add(uk);
            unassignedLeads.push({
              leadId: l.id,
              leadToken: l.token || '',
              leadName: l.name,
              product: l.product || s.productRef?.name || '',
              campaign: l.campaign || '',
              sheetId: s.id,
              sheetCode: s.sheetCode,
              sheetName: s.name,
            });
          }
        }
      }

      const uniqueCount = uniqueLeadsMap.size;
      const unassignedCount = Math.max(0, uniqueCount - assignedCount);
      const reassignedCount = s.allocations.filter((a) => a.status === 'reassigned').length;
      const failedCount = s.allocations.filter((a) => a.status === 'failed').length;
      const latestBatch = s.importBatches[0] || null;
      const latestAlloc = s.allocations[0] || null;

      sheetSummaries.push({
        sheetId: s.id,
        sheetCode: s.sheetCode,
        sheetName: s.name,
        productId: s.productId,
        productName: s.productRef?.name || '',
        templateName: s.templateName,
        templateVersion: s.templateVersion,
        sheetStatus: s.status,
        importStatus: s.importStatus,
        totalRows: s.totalRows || latestBatch?.totalRows || s.sheetReferences.length,
        uniqueCentralLeads: uniqueCount,
        assignedLeads: assignedCount,
        unassignedLeads: unassignedCount,
        reassignedCount,
        failedCount,
        allocationStatus: deriveAllocationStatus({
          uniqueCentralLeads: uniqueCount,
          assignedLeads: assignedCount,
          importStatus: s.importStatus,
          failedCount,
        }),
        latestBatchId: latestBatch?.id || null,
        latestBatchCode: latestBatch?.batchCode || '',
        latestBatchStatus: latestBatch?.status || '',
        employees: [...empAgg.values()]
          .sort((a, b) => b.count - a.count)
          .map((e) => ({
            userId: e.userId,
            name: e.name,
            role: e.role,
            activeLeadCount: e.count,
            latestAssignedAt: e.latest.toISOString(),
          })),
        latestAssignedAt: latestAlloc ? latestAlloc.assignedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      });
    }

    const q = (filters.search || '').trim().toLowerCase();
    const filteredAllocations = allAllocations.filter((a) => {
      if (filters.employeeId && a.assignedToId !== filters.employeeId) return false;
      if (filters.role && a.assignedToRole !== filters.role) return false;
      if (filters.status && a.status !== filters.status.toLowerCase()) return false;
      if (q) {
        const hay = `${a.leadToken} ${a.leadName} ${a.sheetName} ${a.sheetCode} ${a.productName} ${a.assignedToName} ${a.assignedToRole} ${a.previousOwner}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const filteredSheets = sheetSummaries.filter((s) => {
      if (filters.status) {
        const st = filters.status.toLowerCase();
        if (st === 'assigned' && s.allocationStatus !== 'Assigned') return false;
        if (st === 'partially_assigned' && s.allocationStatus !== 'Partially Assigned') return false;
        if (st === 'unassigned' && s.allocationStatus !== 'Unassigned') return false;
        if (st === 'failed' && s.allocationStatus !== 'Allocation Failed') return false;
        if (st === 'reassigned' && s.reassignedCount === 0) return false;
      }
      if (filters.employeeId && !s.employees.some((e) => e.userId === filters.employeeId)) return false;
      if (filters.role && !s.employees.some((e) => e.role === filters.role)) return false;
      if (q) {
        const empNames = s.employees.map((e) => `${e.name} ${e.role}`).join(' ');
        const hay = `${s.sheetName} ${s.sheetCode} ${s.productName} ${empNames} ${s.allocationStatus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    unassignedLeads.sort((a, b) =>
      compareCentralLeadIdAsc({ token: a.leadToken, id: a.leadId }, { token: b.leadToken, id: b.leadId }),
    );

    const kpis = {
      totalSheets: sheetSummaries.length,
      totalUniqueLeads: new Set(
        sheets.flatMap((s) => s.sheetReferences.filter((r) => !r.lead.isArchived).map((r) => r.lead.id)),
      ).size,
      totalActiveAllocations: allAllocations.filter((a) => a.status === 'active').length,
      totalUnassignedEntries: unassignedLeads.length,
      totalReassigned: allAllocations.filter((a) => a.status === 'reassigned').length,
      totalFailed:
        allAllocations.filter((a) => a.status === 'failed').length +
        sheetSummaries.filter((s) => s.importStatus === 'allocation_failed').length,
    };

    return {
      kpis,
      sheets: filteredSheets,
      allocations: filteredAllocations.slice(0, 300),
      unassignedLeads: unassignedLeads.slice(0, 300),
    };
  },

  /**
   * Returns strictly the logged-in user's own allocated sheets & records.
   * Used by Marketing Manager & SEO Manager authorised work areas (and Executive read check).
   */
  async getMyAllocations(actor: PublicUserDTO) {
    if (!actor.id) {
      throw Object.assign(new Error('Authentication required.'), { status: 401 });
    }

    const rows = await prisma.leadAllocation.findMany({
      where: {
        status: 'active',
        OR: [
          { assignedToId: actor.id },
          ...(actor.role === 'executive'
            ? [{ assignedToId: null, assignedToName: actor.name, assignedToRole: { in: ['executive', ''] } }]
            : []),
        ],
      },
      include: {
        lead: {
          select: {
            token: true,
            name: true,
            phone: true,
            email: true,
            institute: true,
            status: true,
            product: true,
            campaign: true,
            isArchived: true,
          },
        },
        sheet: {
          select: {
            id: true,
            sheetCode: true,
            name: true,
            templateName: true,
            templateVersion: true,
            status: true,
            productRef: { select: { name: true } },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    const visibleRows = rows.filter((r) => {
      if (r.lead.isArchived) return false;
      const role = r.assignedToRole || 'executive';
      if (actor.role === 'seo_manager' && role !== 'seo_manager') return false;
      if (actor.role === 'marketing_manager' && role !== 'marketing_manager') return false;
      if (actor.role === 'executive' && role !== 'executive') return false;
      return true;
    });

    const sheetMap = new Map<
      string,
      {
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
      }
    >();

    for (const r of visibleRows) {
      const sid = r.sheetId || 'direct';
      const existing = sheetMap.get(sid);
      if (!existing) {
        sheetMap.set(sid, {
          sheetId: r.sheetId || '',
          sheetCode: r.sheet?.sheetCode || '',
          sheetName: r.sheet?.name || 'Direct Allocation',
          productName: r.productName || r.sheet?.productRef?.name || r.lead.product || '',
          templateName: r.sheet?.templateName || '',
          templateVersion: r.sheet?.templateVersion || '',
          sheetStatus: r.sheet?.status || '',
          recordCount: 1,
          latestAssignedAt: r.assignedAt.toISOString(),
          assignedByName: r.assignedByName,
        });
      } else {
        existing.recordCount += 1;
      }
    }

    const items = visibleRows
      .sort((a, b) =>
        compareCentralLeadIdAsc(
          { token: a.lead.token, id: a.leadId },
          { token: b.lead.token, id: b.leadId },
        ),
      )
      .map(serializeAllocation);

    return {
      role: actor.role,
      totalRecords: items.length,
      totalSheets: sheetMap.size,
      sheets: [...sheetMap.values()],
      records: items,
    };
  },

  /**
   * Safe, idempotent, non-destructive audit and repair helper for existing LeadAllocation records.
   * - Never deletes allocation history, duplicates leads, or blindly reassigns leads.
   * - Deduplicates multiple concurrent active executive allocations for the same lead (newest stays active, older marked 'reassigned').
   * - Backfills missing `assignedToId` ONLY when `assignedToName` uniquely matches a single active user.
   * - Re-syncs stale `Lead.owner` to match the authoritative active executive LeadAllocation.
   * - Reports any record that cannot be safely matched for manual correction.
   */
  async auditAndRepairRelationships(options?: { apply?: boolean }) {
    const apply = options?.apply === true;
    const [activeUsers, activeAllocs, leadsWithOwner] = await Promise.all([
      prisma.user.findMany({
        where: { role: 'executive', status: 'active' },
        select: { id: true, name: true, email: true },
      }),
      prisma.leadAllocation.findMany({
        where: {
          status: 'active',
          OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
        },
        include: {
          lead: { select: { id: true, token: true, name: true, owner: true, ownerId: true, isArchived: true } },
        },
        orderBy: { assignedAt: 'desc' },
      }),
      prisma.lead.findMany({
        where: { isArchived: false, owner: { not: '' } },
        select: { id: true, token: true, name: true, owner: true },
      }),
    ]);

    const userById = new Map(activeUsers.map((u) => [u.id, u]));
    const usersByNormName = new Map<string, typeof activeUsers>();
    for (const u of activeUsers) {
      const k = u.name.trim().toLowerCase();
      const arr = usersByNormName.get(k) || [];
      arr.push(u);
      usersByNormName.set(k, arr);
    }

    const report = {
      applied: apply,
      dedupedActiveAllocations: [] as Array<{ leadId: string; allocationId: string; keptAllocationId: string }>,
      repairedAssignedToId: [] as Array<{ allocationId: string; leadId: string; assignedToId: string; name: string }>,
      syncedLeadOwner: [] as Array<{ leadId: string; fromOwner: string; toOwner: string }>,
      manualReview: [] as Array<{ leadId: string; leadToken: string; reason: string }>,
    };

    const allocsByLead = new Map<string, typeof activeAllocs>();
    for (const a of activeAllocs) {
      const list = allocsByLead.get(a.leadId) || [];
      list.push(a);
      allocsByLead.set(a.leadId, list);
    }

    for (const [leadId, list] of allocsByLead.entries()) {
      const [newest, ...older] = list; // already sorted newest-first
      for (const oldAlloc of older) {
        report.dedupedActiveAllocations.push({
          leadId,
          allocationId: oldAlloc.id,
          keptAllocationId: newest.id,
        });
        if (apply) {
          await prisma.leadAllocation.update({
            where: { id: oldAlloc.id },
            data: { status: 'reassigned' },
          });
        }
      }

      let resolvedUser = newest.assignedToId ? userById.get(newest.assignedToId) || null : null;
      if (!resolvedUser && !newest.assignedToId) {
        const matches = usersByNormName.get((newest.assignedToName || '').trim().toLowerCase()) || [];
        if (matches.length === 1) {
          resolvedUser = matches[0];
          report.repairedAssignedToId.push({
            allocationId: newest.id,
            leadId,
            assignedToId: resolvedUser.id,
            name: resolvedUser.name,
          });
          if (apply) {
            await prisma.leadAllocation.update({
              where: { id: newest.id },
              data: { assignedToId: resolvedUser.id, assignedToName: resolvedUser.name },
            });
          }
        } else {
          report.manualReview.push({
            leadId,
            leadToken: newest.lead.token || '',
            reason:
              matches.length > 1
                ? `Ambiguous executive name "${newest.assignedToName}" matches ${matches.length} active users.`
                : `Active allocation references unmatched executive "${newest.assignedToName}".`,
          });
          continue;
        }
      } else if (!resolvedUser) {
        report.manualReview.push({
          leadId,
          leadToken: newest.lead.token || '',
          reason: `Active allocation assignedToId "${newest.assignedToId}" does not match an active executive account.`,
        });
        continue;
      }

      if ((newest.lead.owner || '').trim() !== resolvedUser.name.trim()) {
        report.syncedLeadOwner.push({
          leadId,
          fromOwner: newest.lead.owner || '',
          toOwner: resolvedUser.name,
        });
        if (apply) {
          await prisma.lead.update({
            where: { id: leadId },
            data: { owner: resolvedUser.name },
          });
        }
      }
    }

    // Report leads with owner string set but NO active executive allocation and no exact active user match
    for (const l of leadsWithOwner) {
      if (allocsByLead.has(l.id)) continue;
      const matches = usersByNormName.get((l.owner || '').trim().toLowerCase()) || [];
      if (matches.length === 0) {
        report.manualReview.push({
          leadId: l.id,
          leadToken: l.token || '',
          reason: `Lead owner "${l.owner}" has no active executive allocation and matches no active executive account.`,
        });
      }
    }

    return report;
  },
};

