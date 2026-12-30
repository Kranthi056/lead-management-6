import { prisma } from '../lib/prisma.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

export interface ProductDTO {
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

export function normalizeProductKey(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function toProductDTO(row: {
  id: string;
  productCode: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count?: { sheets: number; leads: number };
}): ProductDTO {
  return {
    id: row.id,
    productCode: row.productCode,
    name: row.name,
    description: row.description,
    active: row.active,
    sheetCount: row._count?.sheets ?? 0,
    leadCount: row._count?.leads ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function generateNextProductCode(): Promise<string> {
  const rows = await prisma.product.findMany({ select: { productCode: true } });
  let max = 0;
  for (const r of rows) {
    const m = String(r.productCode || '').match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `PRD-${String(max + 1).padStart(4, '0')}`;
}

async function syncProductsBackToSettings() {
  const existingSettings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
  if (!existingSettings) return;
  const activeProducts = await prisma.product.findMany({
    where: { active: true },
    orderBy: { name: 'asc' },
    select: { name: true },
  });
  await prisma.appSettings.update({
    where: { id: 'default' },
    data: { productsJson: JSON.stringify(activeProducts.map((p) => p.name)) },
  });
}

export const productService = {
  async ensureProductsSynced(): Promise<void> {
    const settings = await prisma.appSettings.findUnique({ where: { id: 'default' } });
    let names: string[] = [];
    if (settings?.productsJson) {
      try {
        const parsed = JSON.parse(settings.productsJson);
        if (Array.isArray(parsed)) {
          names = parsed.map((x) => String(x || '').trim()).filter(Boolean);
        }
      } catch {
        names = [];
      }
    }

    // Also include distinct product names already present on Lead rows
    const leadProducts = await prisma.lead.findMany({
      distinct: ['product'],
      select: { product: true },
    });
    for (const lp of leadProducts) {
      const n = String(lp.product || '').trim();
      if (n) names.push(n);
    }

    const seenKeys = new Set<string>();
    const existing = await prisma.product.findMany({ select: { id: true, nameKey: true } });
    for (const e of existing) seenKeys.add(e.nameKey);

    for (const rawName of names) {
      const name = rawName.trim();
      const nameKey = normalizeProductKey(name);
      if (!nameKey || seenKeys.has(nameKey)) continue;
      seenKeys.add(nameKey);
      const productCode = await generateNextProductCode();
      await prisma.product.create({
        data: {
          productCode,
          name,
          nameKey,
          active: true,
        },
      });
    }

    // Backfill productId on existing leads that have a product string but null productId
    const allProducts = await prisma.product.findMany({ select: { id: true, name: true, nameKey: true } });
    const unlinkedLeads = await prisma.lead.findMany({
      where: { productId: null, NOT: { product: '' } },
      select: { id: true, product: true },
    });
    const byKey = new Map(allProducts.map((p) => [p.nameKey, p.id]));
    for (const l of unlinkedLeads) {
      const pid = byKey.get(normalizeProductKey(l.product));
      if (pid) {
        await prisma.lead.update({ where: { id: l.id }, data: { productId: pid } });
      }
    }
  },

  async syncFromSettingsList(productNames: string[], actorUserId?: string | null): Promise<void> {
    const clean = [...new Set(productNames.map((n) => n.trim()).filter(Boolean))];
    const desiredKeys = new Set(clean.map(normalizeProductKey));
    const existing = await prisma.product.findMany();
    const byKey = new Map(existing.map((p) => [p.nameKey, p]));

    for (const name of clean) {
      const nameKey = normalizeProductKey(name);
      const match = byKey.get(nameKey);
      if (!match) {
        const productCode = await generateNextProductCode();
        await prisma.product.create({
          data: {
            productCode,
            name,
            nameKey,
            active: true,
            createdById: actorUserId || null,
          },
        });
      } else if (!match.active || match.name !== name) {
        await prisma.product.update({
          where: { id: match.id },
          data: { name, active: true },
        });
      }
    }

    // Soft-deactivate products removed from Settings so Sheet/Lead relationships remain intact
    for (const row of existing) {
      if (row.active && !desiredKeys.has(row.nameKey)) {
        await prisma.product.update({
          where: { id: row.id },
          data: { active: false },
        });
      }
    }
  },

  async listProducts(options?: { includeInactive?: boolean }): Promise<ProductDTO[]> {
    const rows = await prisma.product.findMany({
      where: options?.includeInactive ? {} : { active: true },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      include: {
        _count: {
          select: { sheets: true, leads: true },
        },
      },
    });
    return rows.map(toProductDTO);
  },

  async getById(id: string): Promise<ProductDTO | null> {
    const row = await prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { sheets: true, leads: true } } },
    });
    return row ? toProductDTO(row) : null;
  },

  async findOrResolveByName(name: string): Promise<{ id: string; name: string } | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const key = normalizeProductKey(trimmed);
    const existing = await prisma.product.findUnique({
      where: { nameKey: key },
      select: { id: true, name: true },
    });
    return existing;
  },

  async create(
    input: { name: string; description?: string },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ProductDTO> {
    const name = input.name.trim();
    const nameKey = normalizeProductKey(name);
    if (!name || name.length < 2) {
      throw Object.assign(new Error('Product name must be at least 2 characters.'), { status: 400 });
    }
    const existing = await prisma.product.findUnique({ where: { nameKey } });
    if (existing) {
      throw Object.assign(
        new Error(`Product "${existing.name}" already exists (${existing.productCode}). Duplicate products are not allowed.`),
        { status: 409 },
      );
    }
    const productCode = await generateNextProductCode();
    const created = await prisma.product.create({
      data: {
        productCode,
        name,
        nameKey,
        description: (input.description || '').trim(),
        active: true,
        createdById: actor.id,
      },
      include: { _count: { select: { sheets: true, leads: true } } },
    });
    await syncProductsBackToSettings();
    await auditService.log({
      event: 'product_created',
      module: 'products',
      recordId: created.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: { productCode: created.productCode, name: created.name, active: true },
      ipAddress,
    });
    return toProductDTO(created);
  },

  async update(
    id: string,
    input: { name?: string; description?: string; active?: boolean },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<ProductDTO> {
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw Object.assign(new Error('Product not found.'), { status: 404 });
    }
    const patch: { name?: string; nameKey?: string; description?: string; active?: boolean } = {};
    if (input.name !== undefined) {
      const nextName = input.name.trim();
      const nextKey = normalizeProductKey(nextName);
      if (!nextName || nextName.length < 2) {
        throw Object.assign(new Error('Product name must be at least 2 characters.'), { status: 400 });
      }
      if (nextKey !== existing.nameKey) {
        const dup = await prisma.product.findUnique({ where: { nameKey: nextKey } });
        if (dup) {
          throw Object.assign(new Error(`Another product named "${dup.name}" already exists.`), { status: 409 });
        }
      }
      patch.name = nextName;
      patch.nameKey = nextKey;
    }
    if (input.description !== undefined) patch.description = input.description.trim();
    if (input.active !== undefined) patch.active = Boolean(input.active);

    const updated = await prisma.product.update({
      where: { id },
      data: patch,
      include: { _count: { select: { sheets: true, leads: true } } },
    });
    await syncProductsBackToSettings();
    await auditService.log({
      event: 'product_updated',
      module: 'products',
      recordId: updated.id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { name: existing.name, active: existing.active, description: existing.description },
      newValue: { name: updated.name, active: updated.active, description: updated.description },
      ipAddress,
    });
    return toProductDTO(updated);
  },
};
