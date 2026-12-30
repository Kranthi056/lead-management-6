import type { Prisma } from '@prisma/client';
import type { PublicUserDTO } from '../services/authService.ts';

/**
 * Active executive allocation filter used consistently across all scoping queries.
 */
export const ACTIVE_EXECUTIVE_ALLOCATION_WHERE: Prisma.LeadAllocationWhereInput = {
  status: 'active',
  OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
};

/**
 * Canonical Prisma where clause for leads visible to an Executive.
 * Precedence rule:
 * 1. If a lead has ANY active executive LeadAllocation, visibility belongs STRICTLY
 *    to the user matching `assignedToId === user.id`. This prevents stale `Lead.owner`
 *    strings (e.g., from legacy records or reassignment bugs) from leaking leads across Executives.
 * 2. Only when a lead has NO active executive LeadAllocation does it fall back to exact
 *    `Lead.owner === user.name` so unmigrated legacy records remain accessible.
 */
export function executiveLeadWhere(user: Pick<PublicUserDTO, 'id' | 'name'>): Prisma.LeadWhereInput {
  const orClauses: Prisma.LeadWhereInput[] = [
    {
      allocations: {
        some: {
          ...ACTIVE_EXECUTIVE_ALLOCATION_WHERE,
          assignedToId: user.id,
        },
      },
    },
  ];
  const trimmedName = (user.name || '').trim();
  if (trimmedName) {
    orClauses.push({
      AND: [
        { owner: trimmedName },
        {
          allocations: {
            none: ACTIVE_EXECUTIVE_ALLOCATION_WHERE,
          },
        },
      ],
    });
  }
  return { OR: orClauses };
}

/**
 * Canonical Prisma where clause for a role's visible leads (used by API routes,
 * Executive Desk, Follow-ups, Activities, Schedule).
 */
export function scopedLeadWhereForUser(
  user: Pick<PublicUserDTO, 'id' | 'name' | 'role'>,
): Prisma.LeadWhereInput {
  if (user.role === 'executive') {
    return executiveLeadWhere(user);
  }
  return {};
}

export interface LeadAccessCandidate {
  owner?: string | null;
  allocations?: Array<{
    assignedToId: string | null;
    assignedToRole?: string | null;
    status?: string | null;
  }>;
  assignedToIds?: string[];
}

/**
 * Runtime ownership check enforcing the exact same precedence rule as `executiveLeadWhere`:
 * - When active executive allocation(s) exist on the lead, access belongs strictly to `assignedToId === user.id`.
 * - Only fall back to exact trimmed case-insensitive `owner === user.name` when NO active executive
 *   allocation with a user ID exists on the lead.
 */
export function canExecutiveAccessLead(
  user: Pick<PublicUserDTO, 'id' | 'name'>,
  lead: LeadAccessCandidate,
): boolean {
  if (Array.isArray(lead.assignedToIds) && lead.assignedToIds.length > 0) {
    return lead.assignedToIds.includes(user.id);
  }
  if (Array.isArray(lead.allocations)) {
    const activeExecAllocs = lead.allocations.filter(
      (a) =>
        (a.status === 'active' || !a.status) &&
        (!a.assignedToRole || a.assignedToRole === 'executive'),
    );
    if (activeExecAllocs.length > 0) {
      return activeExecAllocs.some((a) => a.assignedToId === user.id);
    }
  }
  const ownerNorm = (lead.owner || '').trim().toLowerCase();
  const userNorm = (user.name || '').trim().toLowerCase();
  if (ownerNorm && userNorm && ownerNorm === userNorm) {
    return true;
  }
  return false;
}
