import { prisma } from '../lib/prisma.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface CampaignDTO {
  id: string;
  campaignCode: string | null;
  name: string;
  type: string;
  source: string;
  description: string;
  startDate: string;
  endDate: string;
  status: string;
  active: boolean;
  leadCount: number;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
}

function toCampaignDTO(row: {
  id: string;
  campaignCode: string | null;
  name: string;
  type: string;
  source: string;
  description: string;
  startDate: string;
  endDate: string;
  status: string;
  active: boolean;
  createdById: string | null;
  updatedById: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { leads: number };
}): CampaignDTO {
  return {
    id: row.id,
    campaignCode: row.campaignCode,
    name: row.name,
    type: row.type,
    source: row.source,
    description: row.description,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status,
    active: row.active,
    leadCount: row._count?.leads ?? 0,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function nextCampaignCode(): Promise<string> {
  const all = await prisma.campaign.findMany({ select: { campaignCode: true } });
  let max = 0;
  for (const r of all) {
    const m = (r.campaignCode || '').match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `CMP-${String(max + 1).padStart(5, '0')}`;
}

export const campaignService = {
  async list(): Promise<CampaignDTO[]> {
    const rows = await prisma.campaign.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { leads: true } } },
    });
    return rows.map(toCampaignDTO);
  },

  async create(
    input: {
      name: string;
      type?: string;
      source?: string;
      description?: string;
      startDate?: string;
      endDate?: string;
      status?: 'draft' | 'active' | 'paused' | 'completed' | 'archived';
    },
    actor: PublicUserDTO,
    ipAddress: string,
  ): Promise<CampaignDTO> {
    const name = input.name.trim();
    const existing = await prisma.campaign.findUnique({ where: { name } });
    if (existing) {
      throw Object.assign(new Error('A campaign with this name already exists.'), { status: 409 });
    }
    if (input.startDate && input.endDate && input.endDate < input.startDate) {
      throw Object.assign(new Error('Campaign end date cannot be earlier than start date.'), { status: 400 });
    }

    const campaignCode = await nextCampaignCode();
    const status = input.status || 'active';
    const created = await prisma.campaign.create({
      data: {
        campaignCode,
        name,
        type: (input.type || '').trim(),
        source: (input.source || '').trim(),
        description: (input.description || '').trim(),
        startDate: (input.startDate || '').slice(0, 10),
        endDate: (input.endDate || '').slice(0, 10),
        status,
        active: status === 'active',
        createdById: actor.id,
        updatedById: actor.id,
      },
      include: { _count: { select: { leads: true } } },
    });

    await auditService.log({
      event: 'campaign_created',
      module: 'campaigns',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        campaignCode: created.campaignCode,
        name: created.name,
        type: created.type,
        source: created.source,
        status: created.status,
      },
      ipAddress,
    });

    return toCampaignDTO(created);
  },

  async update(
    id: string,
    input: Partial<{
      name: string;
      type: string;
      source: string;
      description: string;
      startDate: string;
      endDate: string;
      status: 'draft' | 'active' | 'paused' | 'completed' | 'archived';
    }>,
    actor: PublicUserDTO,
    ipAddress: string,
  ): Promise<CampaignDTO> {
    const existing = await prisma.campaign.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Campaign not found.'), { status: 404 });

    const nextStart = input.startDate !== undefined ? input.startDate.slice(0, 10) : existing.startDate;
    const nextEnd = input.endDate !== undefined ? input.endDate.slice(0, 10) : existing.endDate;
    if (nextStart && nextEnd && nextEnd < nextStart) {
      throw Object.assign(new Error('Campaign end date cannot be earlier than start date.'), { status: 400 });
    }

    const data: Record<string, unknown> = { updatedById: actor.id };
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (name !== existing.name) {
        const dup = await prisma.campaign.findUnique({ where: { name } });
        if (dup) throw Object.assign(new Error('Another campaign already uses this name.'), { status: 409 });
        data.name = name;
      }
    }
    if (input.type !== undefined) data.type = input.type.trim();
    if (input.source !== undefined) data.source = input.source.trim();
    if (input.description !== undefined) data.description = input.description.trim();
    if (input.startDate !== undefined) data.startDate = nextStart;
    if (input.endDate !== undefined) data.endDate = nextEnd;
    if (input.status !== undefined) {
      data.status = input.status;
      data.active = input.status === 'active';
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data,
      include: { _count: { select: { leads: true } } },
    });

    await auditService.log({
      event: 'campaign_updated',
      module: 'campaigns',
      recordId: updated.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { name: existing.name, type: existing.type, source: existing.source, status: existing.status },
      newValue: { name: updated.name, type: updated.type, source: updated.source, status: updated.status },
      ipAddress,
    });

    return toCampaignDTO(updated);
  },
};
