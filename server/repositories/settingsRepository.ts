import { prisma } from '../lib/prisma.ts';
import { DEFAULT_CONFIG } from '../../prisma/seed.ts';
import { DEFAULT_BUSINESS_TIMEZONE } from '../lib/businessRules.ts';

export interface SettingsDTO {
  followUpGapDays: number;
  timezone: string;
  owners: string[];
  sources: string[];
  products: string[];
  campaigns: string[];
  cleaningRules: string[];
}

export const DEFAULT_CLEANING_RULES = ['p:', 'f:', 'tel:', 'mob:', 'ph:'];

function parseList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw) return [...fallback];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [...fallback];
  } catch {
    return [...fallback];
  }
}

export const settingsRepository = {
  async get(): Promise<SettingsDTO> {
    const row = await prisma.appSettings.findUnique({ where: { id: 'default' } });
    if (!row) {
      return {
        followUpGapDays: DEFAULT_CONFIG.followUpGapDays,
        timezone: DEFAULT_BUSINESS_TIMEZONE,
        owners: [...DEFAULT_CONFIG.owners],
        sources: [...DEFAULT_CONFIG.sources],
        products: [...DEFAULT_CONFIG.products],
        campaigns: [...DEFAULT_CONFIG.campaigns],
        cleaningRules: [...DEFAULT_CLEANING_RULES],
      };
    }
    return {
      followUpGapDays: row.followUpGapDays,
      timezone: row.timezone || DEFAULT_BUSINESS_TIMEZONE,
      owners: parseList(row.ownersJson, DEFAULT_CONFIG.owners),
      sources: parseList(row.sourcesJson, DEFAULT_CONFIG.sources),
      products: parseList(row.productsJson, DEFAULT_CONFIG.products),
      campaigns: parseList(row.campaignsJson, DEFAULT_CONFIG.campaigns),
      cleaningRules: parseList(row.cleaningRulesJson, DEFAULT_CLEANING_RULES),
    };
  },

  async save(data: SettingsDTO): Promise<SettingsDTO> {
    const tz = data.timezone || DEFAULT_BUSINESS_TIMEZONE;
    const cleaningRules = Array.isArray(data.cleaningRules) && data.cleaningRules.length > 0
      ? data.cleaningRules
      : DEFAULT_CLEANING_RULES;
    const row = await prisma.appSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        followUpGapDays: data.followUpGapDays,
        timezone: tz,
        ownersJson: JSON.stringify(data.owners),
        sourcesJson: JSON.stringify(data.sources),
        productsJson: JSON.stringify(data.products),
        campaignsJson: JSON.stringify(data.campaigns),
        cleaningRulesJson: JSON.stringify(cleaningRules),
      },
      update: {
        followUpGapDays: data.followUpGapDays,
        timezone: tz,
        ownersJson: JSON.stringify(data.owners),
        sourcesJson: JSON.stringify(data.sources),
        productsJson: JSON.stringify(data.products),
        campaignsJson: JSON.stringify(data.campaigns),
        cleaningRulesJson: JSON.stringify(cleaningRules),
      },
    });

    for (const cName of data.campaigns) {
      if (cName.trim()) {
        await prisma.campaign.upsert({
          where: { name: cName.trim() },
          update: { active: true },
          create: { name: cName.trim(), active: true, status: 'active' },
        });
      }
    }

    return {
      followUpGapDays: row.followUpGapDays,
      timezone: row.timezone || DEFAULT_BUSINESS_TIMEZONE,
      owners: parseList(row.ownersJson, DEFAULT_CONFIG.owners),
      sources: parseList(row.sourcesJson, DEFAULT_CONFIG.sources),
      products: parseList(row.productsJson, DEFAULT_CONFIG.products),
      campaigns: parseList(row.campaignsJson, DEFAULT_CONFIG.campaigns),
      cleaningRules: parseList(row.cleaningRulesJson, DEFAULT_CLEANING_RULES),
    };
  },

  async listCampaigns() {
    return prisma.campaign.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { leads: true } },
      },
    });
  },
};
