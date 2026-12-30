import { settingsRepository, type SettingsDTO } from '../repositories/settingsRepository.ts';
import { DEFAULT_BUSINESS_TIMEZONE } from '../lib/businessRules.ts';
import { auditService } from './auditService.ts';
import { productService } from './productService.ts';
import type { PublicUserDTO } from './authService.ts';

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const settingsService = {
  async getSettings(): Promise<SettingsDTO> {
    return settingsRepository.get();
  },

  async getTimezone(): Promise<string> {
    const s = await settingsRepository.get();
    return s.timezone || DEFAULT_BUSINESS_TIMEZONE;
  },

  async updateSettings(
    input: Partial<SettingsDTO>,
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<SettingsDTO> {
    const current = await settingsRepository.get();
    const gap =
      input.followUpGapDays !== undefined
        ? Math.round(Number(input.followUpGapDays))
        : current.followUpGapDays;
    if (!Number.isFinite(gap) || gap < 0 || gap > 365) {
      throw new Error('Enter a number of days from 0 to 365.');
    }

    let timezone = current.timezone || DEFAULT_BUSINESS_TIMEZONE;
    if (input.timezone !== undefined) {
      const candidate = String(input.timezone || '').trim();
      if (!candidate || !isValidTimeZone(candidate)) {
        throw new Error('Invalid IANA timezone identifier.');
      }
      timezone = candidate;
    }

    const cleanList = (arr: unknown, fallback: string[]) =>
      Array.isArray(arr)
        ? [...new Set(arr.map((x) => String(x || '').trim()).filter(Boolean))]
        : fallback;

    const cleanPrefixes = (arr: unknown, fallback: string[]) => {
      if (!Array.isArray(arr)) return fallback;
      const valid = arr
        .map((x) => String(x || '').trim().toLowerCase())
        .filter((x) => /^[a-z0-9_]{1,12}:$/.test(x));
      return [...new Set(valid)];
    };

    const nextProducts = cleanList(input.products, current.products);

    const saved = await settingsRepository.save({
      followUpGapDays: gap,
      timezone,
      owners: cleanList(input.owners, current.owners),
      sources: cleanList(input.sources, current.sources),
      products: nextProducts,
      campaigns: cleanList(input.campaigns, current.campaigns),
      cleaningRules: cleanPrefixes(input.cleaningRules, current.cleaningRules),
    });

    await productService.syncFromSettingsList(nextProducts, actor?.id || null);

    if (actor) {
      await auditService.log({
        event: 'settings_updated',
        module: 'settings',
        recordId: 'default',
        actorUserId: actor.id,
        actorEmail: actor.email,
        previousValue: {
          followUpGapDays: current.followUpGapDays,
          timezone: current.timezone,
          sourceCount: current.sources.length,
          productCount: current.products.length,
          campaignCount: current.campaigns.length,
          cleaningRuleCount: current.cleaningRules.length,
        },
        newValue: {
          followUpGapDays: saved.followUpGapDays,
          timezone: saved.timezone,
          sourceCount: saved.sources.length,
          productCount: saved.products.length,
          campaignCount: saved.campaigns.length,
          cleaningRuleCount: saved.cleaningRules.length,
        },
        ipAddress,
      });
    }

    return saved;
  },

  async listCampaigns() {
    return settingsRepository.listCampaigns();
  },
};
