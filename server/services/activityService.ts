import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';
import { todayInTimezone } from '../lib/businessRules.ts';

export type LeadActivityType =
  | 'lead_created'
  | 'lead_imported'
  | 'lead_assigned'
  | 'lead_reassigned'
  | 'lead_status_changed'
  | 'lead_won'
  | 'lead_archived'
  | 'lead_restored'
  | 'contact_updated'
  | 'email_updated'
  | 'institution_updated'
  | 'enquiry_type_updated'
  | 'product_updated'
  | 'campaign_updated'
  | 'lead_info_updated'
  | 'followup_created'
  | 'followup_updated'
  | 'followup_completed'
  | 'meeting_created'
  | 'meeting_updated'
  | 'visit_created'
  | 'visit_updated'
  | 'remarks_added';

export interface RecordActivityInput {
  leadId: string;
  at?: string;
  by: string;
  ownerUserId?: string | null;
  actorRole?: string;
  ch: string;
  activityType: LeadActivityType | string;
  text: string;
  oldValue?: string;
  newValue?: string;
  sourceSheetId?: string | null;
  sourceSheetName?: string;
  productName?: string;
  campaignName?: string;
  st?: string | null;
  outcome?: string;
  nextActionDate?: string;
  followUpId?: string | null;
  sourceEventKey?: string | null;
}

export function generateActivityCode(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rnd = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ACT-${ts}${rnd}`;
}

export function formatActivityValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

/**
 * Creates a single structured Lead Activity row (idempotent when sourceEventKey is given).
 * Always separate from AuthAuditLog (security/admin logs).
 */
export async function recordLeadActivity(
  tx: Prisma.TransactionClient | typeof prisma,
  input: RecordActivityInput,
) {
  const data: Prisma.ActivityUncheckedCreateInput = {
    activityCode: generateActivityCode(),
    leadId: input.leadId,
    at: (input.at || todayInTimezone()).slice(0, 10),
    by: input.by || 'System',
    ownerUserId: input.ownerUserId ?? null,
    actorRole: input.actorRole || '',
    ch: input.ch || 'System',
    activityType: input.activityType || '',
    oldValue: formatActivityValue(input.oldValue),
    newValue: formatActivityValue(input.newValue),
    sourceSheetId: input.sourceSheetId ?? null,
    sourceSheetName: input.sourceSheetName || '',
    productName: input.productName || '',
    campaignName: input.campaignName || '',
    st: input.st ?? null,
    outcome: input.outcome || '',
    nextActionDate: input.nextActionDate || '',
    followUpId: input.followUpId ?? null,
    sourceEventKey: input.sourceEventKey ?? null,
    text: input.text,
  };

  if (input.sourceEventKey) {
    return tx.activity.upsert({
      where: { sourceEventKey: input.sourceEventKey },
      update: {
        updatedByUserId: input.ownerUserId ?? null,
        updatedByName: input.by || '',
        outcome: input.outcome || '',
        nextActionDate: input.nextActionDate || '',
        oldValue: formatActivityValue(input.oldValue),
        newValue: formatActivityValue(input.newValue),
        text: input.text,
      },
      create: data,
    });
  }

  return tx.activity.create({ data });
}

export interface LeadFieldChange {
  field: string;
  label: string;
  activityType: LeadActivityType;
  oldValue: string;
  newValue: string;
  channel: string;
  text: string;
  st?: string | null;
}

const TRACKED_FIELD_META: Record<string, { label: string; activityType: LeadActivityType }> = {
  name: { label: 'Lead Name', activityType: 'lead_info_updated' },
  phone: { label: 'Phone / Contact', activityType: 'contact_updated' },
  email: { label: 'Email', activityType: 'email_updated' },
  workEmail: { label: 'Work Email', activityType: 'email_updated' },
  institute: { label: 'Institution', activityType: 'institution_updated' },
  designation: { label: 'Designation', activityType: 'lead_info_updated' },
  city: { label: 'City', activityType: 'lead_info_updated' },
  state: { label: 'State', activityType: 'lead_info_updated' },
  source: { label: 'Lead Source', activityType: 'lead_info_updated' },
  enquiry: { label: 'Enquiry Type', activityType: 'enquiry_type_updated' },
  product: { label: 'Product', activityType: 'product_updated' },
  campaign: { label: 'Campaign', activityType: 'campaign_updated' },
  value: { label: 'Pipeline Value', activityType: 'lead_info_updated' },
  nextFollowUp: { label: 'Next Follow-up Date', activityType: 'followup_updated' },
  status: { label: 'Lead Status', activityType: 'lead_status_changed' },
  owner: { label: 'Assigned Owner', activityType: 'lead_assigned' },
};

/**
 * Compares before/after lead records and returns structured activity entries
 * for every genuinely changed field (no duplicate/no-op entries).
 */
export function diffLeadFields(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
  options?: {
    customFieldsBefore?: Record<string, string>;
    customFieldsPatch?: Record<string, string>;
    sourceSheetName?: string;
  },
): LeadFieldChange[] {
  const changes: LeadFieldChange[] = [];
  const sheetSuffix = options?.sourceSheetName ? ` (Sheet: ${options.sourceSheetName})` : '';

  for (const [field, meta] of Object.entries(TRACKED_FIELD_META)) {
    if (!(field in patch) || patch[field] === undefined) continue;
    const oldVal = formatActivityValue(before[field]);
    const newVal = formatActivityValue(patch[field]);
    if (oldVal === newVal) continue;

    if (field === 'status') {
      const isWon = newVal === 'Won';
      changes.push({
        field,
        label: meta.label,
        activityType: isWon ? 'lead_won' : 'lead_status_changed',
        oldValue: oldVal || '—',
        newValue: newVal || '—',
        channel: 'System',
        st: newVal,
        text: isWon
          ? `Lead marked Won (previously "${oldVal || '—'}")${sheetSuffix}`
          : `Status changed from "${oldVal || '—'}" to "${newVal || '—'}"${sheetSuffix}`,
      });
    } else if (field === 'owner') {
      const isReassign = Boolean(oldVal && newVal && oldVal !== newVal);
      changes.push({
        field,
        label: meta.label,
        activityType: isReassign ? 'lead_reassigned' : 'lead_assigned',
        oldValue: oldVal || 'Unassigned',
        newValue: newVal || 'Unassigned',
        channel: 'System',
        text: isReassign
          ? `Reassigned from ${oldVal} to ${newVal}${sheetSuffix}`
          : newVal
            ? `Assigned to ${newVal}${sheetSuffix}`
            : `Unassigned (previously ${oldVal})${sheetSuffix}`,
      });
    } else {
      changes.push({
        field,
        label: meta.label,
        activityType: meta.activityType,
        oldValue: oldVal || '—',
        newValue: newVal || '—',
        channel: 'System',
        text: `${meta.label} updated from "${oldVal || '—'}" to "${newVal || '—'}"${sheetSuffix}`,
      });
    }
  }

  if (options?.customFieldsPatch && options?.customFieldsBefore) {
    for (const [k, rawNew] of Object.entries(options.customFieldsPatch)) {
      const oldVal = formatActivityValue(options.customFieldsBefore[k]);
      const newVal = formatActivityValue(rawNew);
      if (oldVal === newVal) continue;
      changes.push({
        field: `custom:${k}`,
        label: k,
        activityType: 'lead_info_updated',
        oldValue: oldVal || '—',
        newValue: newVal || '—',
        channel: 'System',
        text: `Field "${k}" updated from "${oldVal || '—'}" to "${newVal || '—'}"${sheetSuffix}`,
      });
    }
  }

  return changes;
}
