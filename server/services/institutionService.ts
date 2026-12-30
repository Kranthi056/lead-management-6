import { prisma } from '../lib/prisma.ts';
import { normalizeNameKey } from '../lib/businessRules.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface InstitutionDTO {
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
  status: string;
  leadCount: number;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
}

function toInstitutionDTO(row: {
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
  status: string;
  createdById: string | null;
  updatedById: string | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { leads: number };
}): InstitutionDTO {
  return {
    id: row.id,
    institutionCode: row.institutionCode,
    name: row.name,
    type: row.type,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    address: row.address,
    state: row.state,
    district: row.district,
    city: row.city,
    status: row.status,
    leadCount: row._count?.leads ?? 0,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function nextInstitutionCode(): Promise<string> {
  const all = await prisma.institution.findMany({ select: { institutionCode: true } });
  let max = 0;
  for (const r of all) {
    const m = r.institutionCode.match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `INS-${String(max + 1).padStart(5, '0')}`;
}

export const institutionService = {
  async list(search?: string): Promise<InstitutionDTO[]> {
    const rows = await prisma.institution.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { leads: true } } },
    });
    const q = (search || '').trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) =>
          `${r.institutionCode} ${r.name} ${r.type} ${r.city} ${r.district} ${r.state}`
            .toLowerCase()
            .includes(q),
        )
      : rows;
    return filtered.map(toInstitutionDTO);
  },

  async findOrCreateByName(
    rawName: string,
    defaults?: { city?: string; state?: string; actorUserId?: string | null },
  ): Promise<string | null> {
    const trimmed = String(rawName || '').trim();
    if (!trimmed) return null;
    const nameKey = normalizeNameKey(trimmed);
    const existing = await prisma.institution.findUnique({ where: { nameKey } });
    if (existing) return existing.id;

    const institutionCode = await nextInstitutionCode();
    const created = await prisma.institution.create({
      data: {
        institutionCode,
        name: trimmed,
        nameKey,
        city: (defaults?.city || '').trim(),
        state: (defaults?.state || '').trim(),
        status: 'active',
        createdById: defaults?.actorUserId || null,
        updatedById: defaults?.actorUserId || null,
      },
    });
    return created.id;
  },

  async create(
    input: {
      name: string;
      type?: string;
      contactName?: string;
      phone?: string;
      email?: string;
      address?: string;
      state?: string;
      district?: string;
      city?: string;
      status?: 'active' | 'inactive';
    },
    actor: PublicUserDTO,
    ipAddress: string,
  ): Promise<InstitutionDTO> {
    const name = input.name.trim();
    const nameKey = normalizeNameKey(name);
    const existing = await prisma.institution.findUnique({ where: { nameKey } });
    if (existing) {
      throw Object.assign(new Error('An institution with this name already exists.'), { status: 409 });
    }

    const institutionCode = await nextInstitutionCode();
    const created = await prisma.institution.create({
      data: {
        institutionCode,
        name,
        nameKey,
        type: (input.type || '').trim(),
        contactName: (input.contactName || '').trim(),
        phone: (input.phone || '').trim(),
        email: (input.email || '').trim().toLowerCase(),
        address: (input.address || '').trim(),
        state: (input.state || '').trim(),
        district: (input.district || '').trim(),
        city: (input.city || '').trim(),
        status: input.status || 'active',
        createdById: actor.id,
        updatedById: actor.id,
      },
      include: { _count: { select: { leads: true } } },
    });

    await auditService.log({
      event: 'institution_created',
      module: 'institutions',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        institutionCode: created.institutionCode,
        name: created.name,
        type: created.type,
        state: created.state,
        city: created.city,
        status: created.status,
      },
      ipAddress,
    });

    return toInstitutionDTO(created);
  },

  async update(
    id: string,
    input: Partial<{
      name: string;
      type: string;
      contactName: string;
      phone: string;
      email: string;
      address: string;
      state: string;
      district: string;
      city: string;
      status: 'active' | 'inactive';
    }>,
    actor: PublicUserDTO,
    ipAddress: string,
  ): Promise<InstitutionDTO> {
    const existing = await prisma.institution.findUnique({ where: { id } });
    if (!existing) throw Object.assign(new Error('Institution not found.'), { status: 404 });

    const data: Record<string, string> = { updatedById: actor.id };
    if (input.name !== undefined) {
      const name = input.name.trim();
      const nameKey = normalizeNameKey(name);
      if (nameKey !== existing.nameKey) {
        const dup = await prisma.institution.findUnique({ where: { nameKey } });
        if (dup) {
          throw Object.assign(new Error('Another institution already uses this name.'), { status: 409 });
        }
        data.name = name;
        data.nameKey = nameKey;
      }
    }
    const textKeys = ['type', 'contactName', 'phone', 'email', 'address', 'state', 'district', 'city', 'status'] as const;
    for (const k of textKeys) {
      if (input[k] !== undefined) {
        data[k] = k === 'email' ? String(input[k] || '').trim().toLowerCase() : String(input[k] || '').trim();
      }
    }

    const updated = await prisma.institution.update({
      where: { id },
      data,
      include: { _count: { select: { leads: true } } },
    });

    await auditService.log({
      event: 'institution_updated',
      module: 'institutions',
      recordId: updated.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { name: existing.name, type: existing.type, status: existing.status, city: existing.city, state: existing.state },
      newValue: { name: updated.name, type: updated.type, status: updated.status, city: updated.city, state: updated.state },
      ipAddress,
    });

    return toInstitutionDTO(updated);
  },
};
