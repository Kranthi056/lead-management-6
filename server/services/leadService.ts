import { DEFAULT_CONFIG } from '../../prisma/seed.ts';
import { prisma } from '../lib/prisma.ts';
import {
  leadRepository,
  parseCustomFieldsJson,
  toLeadDTO,
  type LeadDTO,
} from '../repositories/leadRepository.ts';
import { todayInTimezone } from '../lib/businessRules.ts';
import { settingsService } from './settingsService.ts';
import { productService } from './productService.ts';
import { auditService } from './auditService.ts';
import { diffLeadFields, recordLeadActivity } from './activityService.ts';
import type { PublicUserDTO } from './authService.ts';

const CLOSED_STATUSES = new Set(['Won', 'Not interested', 'Invalid']);

export const phoneKey = (p: string) => {
  let s = String(p || '').replace(/\D/g, '');
  if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return s;
};

export const fmtPhone = (p: string) => {
  const k = phoneKey(p);
  if (!k) return String(p || '').trim();
  return k.length === 10 ? `+91 ${k}` : `+${k}`;
};

const tokenNumber = (t: string | null | undefined) => {
  const m = String(t || '').match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
};

const formatToken = (n: number) => `${DEFAULT_CONFIG.tokenPrefix}${String(n).padStart(5, '0')}`;

function makeLeadId(phone: string, existingIds: Set<string>) {
  const k = phoneKey(phone);
  if (k && !existingIds.has(`L${k}`)) return `L${k}`;
  return `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

async function getHighToken(): Promise<number> {
  const rows = await leadRepository.findAllTokens();
  let max = 0;
  for (const r of rows) {
    max = Math.max(max, tokenNumber(r.token));
  }
  return max;
}

export interface DuplicateMatch {
  id: string;
  token: string;
  name: string;
  phone: string;
  email: string;
  isArchived: boolean;
  reason: 'phone' | 'email';
}

export const leadService = {
  async listLeads(options?: {
    includeArchived?: boolean;
    ownerName?: string;
    executiveUser?: { id: string; name: string };
    approvalStatus?: string;
  }): Promise<LeadDTO[]> {
    const rows = await leadRepository.findAll(options);
    return rows.map(toLeadDTO);
  },

  async getLead(id: string): Promise<LeadDTO | null> {
    const row = await leadRepository.findById(id);
    return row ? toLeadDTO(row) : null;
  },

  async findDuplicateFor(phone?: string, email?: string, workEmail?: string): Promise<DuplicateMatch | null> {
    const pk = phoneKey(phone || '');
    const em = (email || '').trim().toLowerCase();
    const we = (workEmail || '').trim().toLowerCase();
    if (pk.length < 8 && !em && !we) return null;

    const all = await leadRepository.findAll({ includeArchived: true });
    for (const l of all) {
      if (pk.length >= 8 && phoneKey(l.phone) === pk) {
        return {
          id: l.id,
          token: l.token || '',
          name: l.name,
          phone: l.phone,
          email: l.email,
          isArchived: l.isArchived,
          reason: 'phone',
        };
      }
      const le = (l.email || '').trim().toLowerCase();
      const lwe = (l.workEmail || '').trim().toLowerCase();
      if ((em && (le === em || lwe === em)) || (we && (le === we || lwe === we))) {
        return {
          id: l.id,
          token: l.token || '',
          name: l.name,
          phone: l.phone,
          email: l.email,
          isArchived: l.isArchived,
          reason: 'email',
        };
      }
    }
    return null;
  },

  async findDuplicates(): Promise<Array<{ key: string; reason: 'phone' | 'email'; leads: LeadDTO[] }>> {
    const all = await leadRepository.findAll({ includeArchived: false });
    const phoneGroups = new Map<string, typeof all>();
    const emailGroups = new Map<string, typeof all>();

    for (const l of all) {
      const pk = phoneKey(l.phone);
      if (pk.length >= 8) {
        const list = phoneGroups.get(pk) || [];
        list.push(l);
        phoneGroups.set(pk, list);
      }
      const emails = new Set(
        [l.email, l.workEmail]
          .map((e) => (e || '').trim().toLowerCase())
          .filter(Boolean),
      );
      for (const em of emails) {
        const list = emailGroups.get(em) || [];
        list.push(l);
        emailGroups.set(em, list);
      }
    }

    const result: Array<{ key: string; reason: 'phone' | 'email'; leads: LeadDTO[] }> = [];
    for (const [k, list] of phoneGroups.entries()) {
      if (list.length > 1) {
        result.push({ key: k, reason: 'phone', leads: list.map(toLeadDTO) });
      }
    }
    for (const [k, list] of emailGroups.entries()) {
      if (list.length > 1) {
        result.push({ key: k, reason: 'email', leads: list.map(toLeadDTO) });
      }
    }
    return result;
  },

  async createLead(
    input: {
      name: string;
      phone?: string;
      email?: string;
      workEmail?: string;
      institute?: string;
      designation?: string;
      city?: string;
      state?: string;
      source?: string;
      campaign?: string;
      product?: string;
      owner?: string;
      status?: string;
      enquiryDate?: string;
      enquiry?: string;
      customFields?: Record<string, string>;
      nextFollowUp?: string;
      value?: string;
      note?: string;
      actor?: string;
      sheetName?: string;
      sheetRefId?: string;
    },
    actorUser?: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO> {
    const dup = await this.findDuplicateFor(input.phone, input.email, input.workEmail);
    if (dup) {
      const err = Object.assign(
        new Error(
          `A central lead already exists with this ${dup.reason} (${dup.token || dup.id}: ${dup.name}${dup.isArchived ? ', archived' : ''}). Merge or link the sheet reference to the existing Lead ID.`,
        ),
        { status: 409, existingLeadId: dup.id, existingLeadToken: dup.token, matchReason: dup.reason },
      );
      throw err;
    }

    const existing = await leadRepository.findAllTokens();
    const existingIds = new Set(existing.map((e) => e.id));
    let maxTok = 0;
    for (const e of existing) maxTok = Math.max(maxTok, tokenNumber(e.token));

    const tz = await settingsService.getTimezone();
    const nowDay = todayInTimezone(tz);
    const phone = fmtPhone(input.phone || '');
    const id = makeLeadId(phone, existingIds);
    const token = formatToken(maxTok + 1);
    const status = input.status || 'New';

    // Allocation dependency: SEO uploads always enter review queue with no owner.
    const isSeoUpload = actorUser?.role === 'seo_manager';
    const isExecutiveCreate = actorUser?.role === 'executive';
    const approvalStatus = isSeoUpload ? 'pending_review' : 'approved';
    const owner = isSeoUpload
      ? ''
      : isExecutiveCreate
        ? actorUser!.name
        : (input.owner || '').trim();

    const productName = (input.product || '').trim();
    const resolvedProduct = productName ? await productService.findOrResolveByName(productName) : null;

    const created = await leadRepository.create({
      id,
      token,
      name: input.name.trim(),
      phone,
      email: (input.email || '').trim().toLowerCase(),
      workEmail: (input.workEmail || '').trim().toLowerCase(),
      institute: (input.institute || '').trim(),
      designation: (input.designation || '').trim(),
      city: (input.city || '').trim(),
      state: (input.state || '').trim(),
      source: (input.source || '').trim(),
      campaign: (input.campaign || '').trim(),
      product: resolvedProduct?.name || productName,
      productId: resolvedProduct?.id || null,
      owner,
      status,
      enquiryDate: (input.enquiryDate || nowDay).slice(0, 10),
      enquiry: String(input.enquiry || '').trim(),
      customFieldsJson: JSON.stringify(
        input.customFields && typeof input.customFields === 'object'
          ? Object.fromEntries(
              Object.entries(input.customFields).map(([k, v]) => [k, String(v ?? '').trim()]),
            )
          : {},
      ),
      nextFollowUp: CLOSED_STATUSES.has(status) ? '' : (input.nextFollowUp || '').slice(0, 10),
      value: String(input.value ?? '').trim(),
      lastContact: '',
      approvalStatus,
      actorUserId: actorUser?.id || null,
      notes: input.note?.trim()
        ? [{ at: nowDay, by: actorUser?.name || input.actor || owner || '', ch: 'Enquiry', text: input.note.trim() }]
        : [],
    });

    if (input.sheetName?.trim()) {
      await leadRepository.linkSheetReference({
        leadId: created.id,
        sheetName: input.sheetName.trim(),
        sheetRefId: input.sheetRefId || '',
        source: input.source || '',
        importedById: actorUser?.id || null,
      });
    }

    await recordLeadActivity(prisma, {
      leadId: created.id,
      at: nowDay,
      by: actorUser?.name || input.actor || owner || 'System',
      ownerUserId: actorUser?.id || null,
      actorRole: actorUser?.role || '',
      ch: input.sheetName?.trim() ? 'Imported' : 'System',
      activityType: 'lead_created',
      oldValue: '',
      newValue: `${created.name}${created.status ? ` · ${created.status}` : ''}`,
      sourceSheetName: input.sheetName?.trim() || '',
      productName: created.product || '',
      campaignName: created.campaign || '',
      st: created.status,
      sourceEventKey: `lead:create:${created.id}`,
      text: input.sheetName?.trim()
        ? `New lead created from "${input.sheetName.trim()}" (${created.token || created.id})`
        : `New lead created (${created.token || created.id})`,
    });

    await auditService.log({
      event: 'lead_created',
      module: 'leads',
      recordId: created.id,
      actorUserId: actorUser?.id || null,
      actorEmail: actorUser?.email || '',
      newValue: {
        id: created.id,
        token: created.token,
        name: created.name,
        source: created.source,
        campaign: created.campaign,
        owner: created.owner,
        status: created.status,
        approvalStatus: created.approvalStatus,
        institutionId: created.institutionId,
      },
      ipAddress,
    });

    const refreshed = input.sheetName?.trim() ? await leadRepository.findById(created.id) : created;
    return toLeadDTO(refreshed || created);
  },

  async updateLead(
    id: string,
    input: Partial<{
      name: string;
      phone: string;
      email: string;
      workEmail: string;
      institute: string;
      designation: string;
      city: string;
      state: string;
      source: string;
      campaign: string;
      product: string;
      owner: string;
      status: string;
      enquiryDate: string;
      enquiry: string;
      customFields: Record<string, string>;
      nextFollowUp: string;
      value: string;
    }>,
    actorName: string,
    options?: {
      noteText?: string;
      statusChanged?: boolean;
      actorUser?: PublicUserDTO;
      ipAddress?: string;
      expectedVersion?: number;
    },
  ): Promise<LeadDTO | null> {
    const old = await leadRepository.findById(id);
    if (!old) return null;

    if (old.isArchived && options?.actorUser?.role !== 'super_admin') {
      throw Object.assign(new Error('Archived leads cannot be modified.'), { status: 409 });
    }

    // Won Lead Restriction (Phase 3C): Lock Won leads against further Executive editing.
    // Super Admin and authorized Marketing Manager retain full edit capability.
    if (old.status === 'Won' && options?.actorUser?.role === 'executive') {
      await auditService.log({
        event: 'lead_won_edit_blocked',
        module: 'leads',
        recordId: old.id,
        actorUserId: options.actorUser.id,
        actorEmail: options.actorUser.email,
        reason: 'Executive attempted to edit a Won lead',
        details: { leadToken: old.token || old.id, attemptedFields: Object.keys(input) },
        ipAddress: options.ipAddress || '',
      });
      throw Object.assign(
        new Error('This lead is marked Won and locked against Executive editing. You can still view its details and history.'),
        { status: 403, code: 'WON_LOCKED' },
      );
    }

    if (options?.expectedVersion !== undefined && old.version !== options.expectedVersion) {
      throw Object.assign(
        new Error('This lead was updated by another user. Load the latest version before saving.'),
        {
          status: 409,
          code: 'VERSION_CONFLICT',
          currentLead: toLeadDTO(old),
        },
      );
    }

    const patch: Record<string, string> = {};
    const changedFieldsAudit: Array<{ field: string; previousValue: string; newValue: string }> = [];
    const fieldKeys: Array<keyof Omit<typeof input, 'customFields'>> = [
      'name', 'phone', 'email', 'workEmail', 'institute', 'designation',
      'city', 'state', 'source', 'campaign', 'product', 'owner', 'status',
      'enquiryDate', 'enquiry', 'nextFollowUp', 'value',
    ];

    for (const k of fieldKeys) {
      if (input[k] !== undefined) {
        let val = String(input[k] ?? '').trim();
        if (k === 'phone') val = fmtPhone(val);
        if (k === 'email' || k === 'workEmail') val = val.toLowerCase();
        const prevVal = String((old as unknown as Record<string, unknown>)[k] ?? '');
        if (prevVal !== val) {
          patch[k] = val;
          changedFieldsAudit.push({ field: k, previousValue: prevVal, newValue: val });
        }
      }
    }

    // Merge custom fields non-destructively (never wipe untouched keys)
    if (input.customFields && typeof input.customFields === 'object' && !Array.isArray(input.customFields)) {
      const existingCustom = parseCustomFieldsJson(old.customFieldsJson);
      const nextCustom: Record<string, string> = { ...existingCustom };
      let customChanged = false;
      for (const [rawKey, rawVal] of Object.entries(input.customFields)) {
        const key = String(rawKey || '').trim();
        if (!key) continue;
        const val = String(rawVal ?? '').trim();
        const prevVal = existingCustom[key] ?? '';
        if (prevVal !== val) {
          nextCustom[key] = val;
          customChanged = true;
          changedFieldsAudit.push({
            field: `custom:${key}`,
            previousValue: prevVal,
            newValue: val,
          });
        }
      }
      if (customChanged) {
        patch.customFieldsJson = JSON.stringify(nextCustom);
      }
    }

    let resolvedProductIdPatch: { productId?: string | null } = {};
    if (patch.product !== undefined) {
      const rp = patch.product ? await productService.findOrResolveByName(patch.product) : null;
      resolvedProductIdPatch = { productId: rp?.id || null };
      if (rp) patch.product = rp.name;
    }

    // Executives cannot reassign ownership away from themselves
    if (patch.owner !== undefined && options?.actorUser?.role === 'executive') {
      throw Object.assign(new Error('Executives cannot reassign lead ownership.'), { status: 403 });
    }

    // Allocation dependency: lead must be approved before owner assignment (unless Super Admin overrides)
    if (
      patch.owner !== undefined &&
      patch.owner !== '' &&
      old.approvalStatus !== 'approved' &&
      options?.actorUser?.role !== 'super_admin'
    ) {
      throw Object.assign(
        new Error('This lead must be approved before it can be assigned to an executive.'),
        { status: 409 },
      );
    }

    if (patch.status && CLOSED_STATUSES.has(patch.status)) {
      patch.nextFollowUp = '';
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const activities: Array<{ at: string; by: string; ch?: string; st?: string; text: string }> = [];
    if (options?.noteText?.trim()) {
      activities.push({
        at: today,
        by: options.actorUser?.name || actorName || '',
        ch: '',
        ...(patch.status ? { st: patch.status } : {}),
        text: options.noteText.trim(),
      });
    }

    let wonMetaPatch: { wonAt?: Date | null; wonByUserId?: string | null; wonByName?: string } = {};
    const transitionedToWon = patch.status === 'Won' && old.status !== 'Won';
    if (transitionedToWon) {
      wonMetaPatch = {
        wonAt: new Date(),
        wonByUserId: options?.actorUser?.id || null,
        wonByName: options?.actorUser?.name || actorName || '',
      };
    }

    if (Object.keys(patch).length === 0 && activities.length === 0) {
      return toLeadDTO(old);
    }

    let updated = await leadRepository.update(
      id,
      { ...patch, ...resolvedProductIdPatch, ...wonMetaPatch },
      [],
      options?.actorUser?.id || null,
      options?.expectedVersion,
    );

    // Keep LeadAllocation in sync when owner changes directly via Lead edit
    if (patch.owner !== undefined && patch.owner !== old.owner) {
      const nextOwnerName = patch.owner.trim();
      await prisma.leadAllocation.updateMany({
        where: {
          leadId: id,
          status: 'active',
          OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
        },
        data: { status: 'reassigned' },
      });
      if (nextOwnerName) {
        const matchedUsers = await prisma.user.findMany({
          where: { name: nextOwnerName, role: 'executive', status: 'active' },
          select: { id: true, name: true, role: true },
        });
        const matchedUser = matchedUsers.length === 1 ? matchedUsers[0] : null;
        if (matchedUser) {
          await prisma.leadAllocation.create({
            data: {
              leadId: id,
              sheetId: old.sheetReferences?.[0]?.sheetId || null,
              batchId: old.sheetReferences?.[0]?.batchId || null,
              productId: updated.productId || null,
              productName: updated.product || '',
              campaignId: updated.campaignId || null,
              assignedToId: matchedUser.id,
              assignedToName: matchedUser.name,
              assignedToRole: matchedUser.role,
              assignedById: options?.actorUser?.id || 'system',
              assignedByName: options?.actorUser?.name || actorName || 'System',
              assignedByRole: options?.actorUser?.role || 'super_admin',
              previousOwner: old.owner || '',
              allocationMode: 'manual',
              status: 'active',
              note: options?.noteText?.trim() || '',
            },
          });
        }
      }
      const refreshed = await leadRepository.findById(id);
      if (refreshed) updated = refreshed;
    }

    // Automatically record structured Lead Activity for every changed field (no duplicates)
    const actorLabel = options?.actorUser?.name || actorName || 'System';
    const actorRole = options?.actorUser?.role || '';
    const existingCustomBefore = parseCustomFieldsJson(old.customFieldsJson);
    const customPatchForDiff =
      input.customFields && typeof input.customFields === 'object' && !Array.isArray(input.customFields)
        ? Object.fromEntries(Object.entries(input.customFields).map(([k, v]) => [String(k).trim(), String(v ?? '').trim()]))
        : undefined;
    const latestSheetRef = old.sheetReferences?.[0];
    const diffChanges = diffLeadFields(
      old as unknown as Record<string, unknown>,
      patch as unknown as Record<string, unknown>,
      {
        customFieldsBefore: existingCustomBefore,
        customFieldsPatch: customPatchForDiff,
      },
    );
    for (const chg of diffChanges) {
      await recordLeadActivity(prisma, {
        leadId: id,
        at: today,
        by: actorLabel,
        ownerUserId: options?.actorUser?.id || null,
        actorRole,
        ch: chg.channel,
        activityType: chg.activityType,
        oldValue: chg.oldValue,
        newValue: chg.newValue,
        sourceSheetId: latestSheetRef?.sheetId ?? null,
        sourceSheetName: latestSheetRef?.sheetRef?.name || latestSheetRef?.sheetName || '',
        productName: updated.product || old.product || '',
        campaignName: updated.campaign || old.campaign || '',
        st: chg.st ?? null,
        text: options?.noteText?.trim() && chg.field === 'status'
          ? `${chg.text} — ${options.noteText.trim()}`
          : chg.text,
      });
    }
    if (options?.noteText?.trim() && !diffChanges.some((c) => c.field === 'status')) {
      await recordLeadActivity(prisma, {
        leadId: id,
        at: today,
        by: actorLabel,
        ownerUserId: options?.actorUser?.id || null,
        actorRole,
        ch: 'Note',
        activityType: 'remarks_added',
        oldValue: '',
        newValue: options.noteText.trim(),
        sourceSheetId: latestSheetRef?.sheetId ?? null,
        sourceSheetName: latestSheetRef?.sheetRef?.name || latestSheetRef?.sheetName || '',
        productName: updated.product || old.product || '',
        campaignName: updated.campaign || old.campaign || '',
        st: patch.status ?? null,
        text: options.noteText.trim(),
      });
    }

    if (transitionedToWon) {
      await auditService.log({
        event: 'lead_won_locked',
        module: 'leads',
        recordId: id,
        actorUserId: options?.actorUser?.id || null,
        actorEmail: options?.actorUser?.email || '',
        previousValue: { status: old.status },
        newValue: { status: 'Won', wonByName: wonMetaPatch.wonByName || '' },
        details: { leadToken: old.token || id },
        ipAddress: options?.ipAddress || '',
      });
    }

    // Emit specific audit events for status change, assignment/reassignment, and general updates
    const event =
      patch.owner !== undefined
        ? old.owner
          ? 'lead_reassigned'
          : 'lead_assigned'
        : patch.status !== undefined
          ? 'lead_status_changed'
          : 'lead_updated';

    const prevSnap: Record<string, unknown> = {};
    const nextSnap: Record<string, unknown> = {};
    for (const k of Object.keys(patch)) {
      prevSnap[k] = (old as unknown as Record<string, unknown>)[k];
      nextSnap[k] = (updated as unknown as Record<string, unknown>)[k];
    }

    await auditService.log({
      event,
      module: 'leads',
      recordId: id,
      actorUserId: options?.actorUser?.id || null,
      actorEmail: options?.actorUser?.email || '',
      previousValue: prevSnap,
      newValue: nextSnap,
      ipAddress: options?.ipAddress || '',
    });

    // Per-field edit audit entries for Phase 2F traceability
    for (const change of changedFieldsAudit) {
      await auditService.log({
        event: 'lead_field_edited',
        module: 'leads',
        recordId: id,
        actorUserId: options?.actorUser?.id || null,
        actorEmail: options?.actorUser?.email || '',
        previousValue: { field: change.field, value: change.previousValue },
        newValue: { field: change.field, value: change.newValue },
        details: {
          field: change.field,
          leadToken: old.token || id,
          actorName: options?.actorUser?.name || actorName || '',
        },
        ipAddress: options?.ipAddress || '',
      });
    }

    return toLeadDTO(updated);
  },

  async getLeadAuditHistory(leadId: string) {
    const entries = await auditService.list(120, {
      module: 'leads',
      recordId: leadId,
    });
    return entries.map((r) => ({
      id: r.id,
      event: r.event,
      actorEmail: r.actorEmail,
      previousValue: r.previousValue,
      newValue: r.newValue,
      reason: r.reason,
      details: r.details,
      createdAt: r.createdAt,
    }));
  },

  async reviewLead(
    id: string,
    decision: 'approved' | 'rejected',
    note: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO | null> {
    const old = await leadRepository.findById(id);
    if (!old) return null;
    if (old.isArchived) {
      throw Object.assign(new Error('Archived leads cannot be reviewed.'), { status: 409 });
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const updated = await leadRepository.update(
      id,
      {
        approvalStatus: decision,
        reviewedById: actor.id,
        reviewedAt: new Date(),
        reviewNote: note.trim(),
      },
      [
        {
          at: today,
          by: actor.name,
          ch: 'System',
          text: `Review ${decision}${note.trim() ? `: ${note.trim()}` : ''}`,
        },
      ],
      actor.id,
    );

    await auditService.log({
      event: 'lead_reviewed',
      module: 'leads',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { approvalStatus: old.approvalStatus },
      newValue: { approvalStatus: decision, reviewNote: note.trim() },
      reason: note.trim(),
      ipAddress,
    });

    return toLeadDTO(updated);
  },

  async logActivity(
    id: string,
    payload: {
      channel: string;
      status: string;
      nextFollowUp: string;
      text: string;
      by: string;
      outcome?: string;
      nextActionDate?: string;
      sourceEventKey?: string;
    },
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO | null> {
    const old = await leadRepository.findById(id);
    if (!old) return null;

    if (old.status === 'Won' && actor?.role === 'executive') {
      await auditService.log({
        event: 'lead_won_edit_blocked',
        module: 'leads',
        recordId: old.id,
        actorUserId: actor.id,
        actorEmail: actor.email,
        reason: 'Executive attempted to modify/log status change on a Won lead',
        ipAddress,
      });
      throw Object.assign(
        new Error('This lead is marked Won and locked against Executive editing.'),
        { status: 403, code: 'WON_LOCKED' },
      );
    }

    // Deduplicate if sourceEventKey already exists
    if (payload.sourceEventKey) {
      const existingAct = await prisma.activity.findUnique({ where: { sourceEventKey: payload.sourceEventKey } });
      if (existingAct) {
        return toLeadDTO(old);
      }
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const newStatus = payload.status || old.status;
    const isClosed = CLOSED_STATUSES.has(newStatus);
    const nextFollowUp = isClosed ? '' : (payload.nextFollowUp || '').slice(0, 10);
    const transitionedToWon = newStatus === 'Won' && old.status !== 'Won';

    const updated = await leadRepository.update(
      id,
      {
        status: newStatus,
        nextFollowUp,
        lastContact: today,
        ...(transitionedToWon
          ? {
              wonAt: new Date(),
              wonByUserId: actor?.id || null,
              wonByName: actor?.name || payload.by || '',
            }
          : {}),
      },
      [],
      actor?.id || null,
    );

    const latestSheetRefLog = old.sheetReferences?.[0];
    await recordLeadActivity(prisma, {
      leadId: id,
      at: today,
      by: actor?.name || payload.by || '',
      ownerUserId: actor?.id || null,
      actorRole: actor?.role || '',
      ch: payload.channel || 'Call',
      activityType: transitionedToWon
        ? 'lead_won'
        : newStatus !== old.status
          ? 'lead_status_changed'
          : 'remarks_added',
      oldValue: newStatus !== old.status ? old.status : '',
      newValue: newStatus !== old.status ? newStatus : (payload.outcome || '').trim(),
      sourceSheetId: latestSheetRefLog?.sheetId ?? null,
      sourceSheetName: latestSheetRefLog?.sheetRef?.name || latestSheetRefLog?.sheetName || '',
      productName: old.product || '',
      campaignName: old.campaign || '',
      ...(newStatus !== old.status ? { st: newStatus } : {}),
      outcome: (payload.outcome || '').trim(),
      nextActionDate: (payload.nextActionDate || nextFollowUp || '').slice(0, 10),
      sourceEventKey: payload.sourceEventKey || null,
      text: payload.text.trim() || '(no note)',
    });

    if (transitionedToWon) {
      await auditService.log({
        event: 'lead_won_locked',
        module: 'leads',
        recordId: id,
        actorUserId: actor?.id || null,
        actorEmail: actor?.email || '',
        previousValue: { status: old.status },
        newValue: { status: 'Won', wonByName: actor?.name || payload.by || '' },
        ipAddress,
      });
    }

    await auditService.log({
      event: newStatus !== old.status ? 'lead_status_changed' : 'lead_activity_logged',
      module: 'leads',
      recordId: id,
      actorUserId: actor?.id || null,
      actorEmail: actor?.email || '',
      previousValue: { status: old.status, nextFollowUp: old.nextFollowUp },
      newValue: { status: newStatus, nextFollowUp, channel: payload.channel || 'Call', outcome: payload.outcome || '' },
      ipAddress,
    });

    return toLeadDTO(updated);
  },

  async mergeRepeatEnquiry(
    id: string,
    incoming: {
      email?: string;
      workEmail?: string;
      institute?: string;
      designation?: string;
      city?: string;
      state?: string;
      campaign?: string;
      product?: string;
      source?: string;
      value?: string;
      note?: string;
      by?: string;
    },
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO | null> {
    const ex = await leadRepository.findById(id);
    if (!ex) return null;

    const patch: Record<string, string> = {};
    const mergeKeys = ['email', 'workEmail', 'institute', 'designation', 'city', 'state', 'campaign', 'product', 'value'] as const;
    for (const k of mergeKeys) {
      const val = String(incoming[k] || '').trim();
      if (!ex[k] && val) {
        patch[k] = k === 'email' || k === 'workEmail' ? val.toLowerCase() : val;
      }
    }

    if (CLOSED_STATUSES.has(ex.status) && ex.status !== 'Won') {
      patch.status = 'New';
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const txt = `Repeat enquiry via ${incoming.source || 'unknown source'}${
      incoming.product ? ` for ${incoming.product}` : ''
    }${incoming.campaign ? ` (${incoming.campaign})` : ''}${incoming.note ? `: ${incoming.note}` : ''}`;

    const updated = await leadRepository.update(
      id,
      patch,
      [
        {
          at: today,
          by: actor?.name || incoming.by || '',
          ch: 'Enquiry',
          text: txt,
        },
      ],
      actor?.id || null,
    );

    await auditService.log({
      event: 'lead_duplicate_resolved',
      module: 'leads',
      recordId: id,
      actorUserId: actor?.id || null,
      actorEmail: actor?.email || '',
      newValue: { mergedFields: Object.keys(patch), source: incoming.source || '' },
      reason: 'Repeat enquiry merged into central Lead ID',
      ipAddress,
    });

    return toLeadDTO(updated);
  },

  async resolveDuplicate(
    primaryId: string,
    duplicateId: string,
    reason: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ primary: LeadDTO; movedActivities: number; movedSheetRefs: number }> {
    if (primaryId === duplicateId) {
      throw Object.assign(new Error('Choose two different leads to merge.'), { status: 400 });
    }
    const [primary, dup] = await Promise.all([
      leadRepository.findById(primaryId),
      leadRepository.findById(duplicateId),
    ]);
    if (!primary) throw Object.assign(new Error('Primary lead not found.'), { status: 404 });
    if (!dup) throw Object.assign(new Error('Duplicate lead not found.'), { status: 404 });

    const primaryPatch: Record<string, string> = {};
    const fillKeys = ['phone', 'email', 'workEmail', 'institute', 'designation', 'city', 'state', 'campaign', 'product', 'value'] as const;
    for (const k of fillKeys) {
      if (!primary[k] && dup[k]) {
        primaryPatch[k] = dup[k];
      }
    }
    if (!primary.institutionId && dup.institutionId) {
      primaryPatch.institutionId = dup.institutionId;
    }
    // Preserve the earliest active follow-up date
    if (dup.nextFollowUp && (!primary.nextFollowUp || dup.nextFollowUp < primary.nextFollowUp)) {
      if (!CLOSED_STATUSES.has(primary.status)) {
        primaryPatch.nextFollowUp = dup.nextFollowUp;
      }
    }

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const noteText = `Merged duplicate lead ${dup.token || dup.id} (${dup.name}) into central Lead ID ${primary.token || primary.id}${reason ? `: ${reason}` : ''}`;

    const result = await leadRepository.resolveDuplicateTransaction({
      primaryId,
      duplicateId,
      primaryPatch,
      noteText,
      actorName: actor.name,
      today,
      reason,
    });

    await auditService.log({
      event: 'lead_duplicate_resolved',
      module: 'leads',
      recordId: primaryId,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { duplicateId, duplicateToken: dup.token, duplicateName: dup.name },
      newValue: {
        primaryId,
        primaryToken: primary.token,
        movedActivities: result.movedActivities,
        movedSheetRefs: result.movedSheetRefs,
        filledFields: Object.keys(primaryPatch),
      },
      reason,
      ipAddress,
    });

    return {
      primary: toLeadDTO(result.primary),
      movedActivities: result.movedActivities,
      movedSheetRefs: result.movedSheetRefs,
    };
  },

  async linkSheetReference(
    leadId: string,
    input: { sheetName: string; sheetRefId?: string; source?: string },
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO | null> {
    const existing = await leadRepository.findById(leadId);
    if (!existing) return null;

    const ref = await leadRepository.linkSheetReference({
      leadId,
      sheetName: input.sheetName,
      sheetRefId: input.sheetRefId,
      source: input.source,
      importedById: actor.id,
    });

    await auditService.log({
      event: 'lead_sheet_linked',
      module: 'sheets',
      recordId: leadId,
      actorUserId: actor.id,
      actorEmail: actor.email,
      newValue: {
        leadId,
        sheetRefId: ref.id,
        sheetName: ref.sheetName,
        externalRef: ref.sheetRefId,
        source: ref.source,
      },
      ipAddress,
    });

    const refreshed = await leadRepository.findById(leadId);
    return refreshed ? toLeadDTO(refreshed) : null;
  },

  async bulkUpdate(
    ids: string[],
    field: 'owner' | 'status',
    value: string,
    actorName: string,
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ updated: number; skippedUnapproved: number }> {
    let count = 0;
    let skippedUnapproved = 0;
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);

    for (const id of ids) {
      const l = await leadRepository.findById(id);
      if (!l || l.isArchived || l[field] === value) continue;

      if (field === 'owner' && value && l.approvalStatus !== 'approved' && actor?.role !== 'super_admin') {
        skippedUnapproved++;
        continue;
      }

      const patch: Record<string, string> = { [field]: value };
      if (field === 'status' && CLOSED_STATUSES.has(value)) {
        patch.nextFollowUp = '';
      }
      await leadRepository.update(
        id,
        patch,
        [
          {
            at: today,
            by: actor?.name || actorName || '',
            ch: '',
            ...(field === 'status' ? { st: value } : {}),
            text: `Updated ${field} → ${value}`,
          },
        ],
        actor?.id || null,
      );
      if (field === 'owner') {
        await prisma.leadAllocation.updateMany({
          where: {
            leadId: id,
            status: 'active',
            OR: [{ assignedToRole: 'executive' }, { assignedToRole: '' }],
          },
          data: { status: 'reassigned' },
        });
        const nextOwnerName = value.trim();
        if (nextOwnerName) {
          const matchedUsers = await prisma.user.findMany({
            where: { name: nextOwnerName, role: 'executive', status: 'active' },
            select: { id: true, name: true, role: true },
          });
          if (matchedUsers.length === 1) {
            const matchedUser = matchedUsers[0];
            await prisma.leadAllocation.create({
              data: {
                leadId: id,
                sheetId: l.sheetReferences?.[0]?.sheetId || null,
                batchId: l.sheetReferences?.[0]?.batchId || null,
                productId: l.productId || null,
                productName: l.product || '',
                campaignId: l.campaignId || null,
                assignedToId: matchedUser.id,
                assignedToName: matchedUser.name,
                assignedToRole: matchedUser.role,
                assignedById: actor?.id || 'system',
                assignedByName: actor?.name || actorName || 'System',
                assignedByRole: actor?.role || 'super_admin',
                previousOwner: l.owner || '',
                allocationMode: 'manual',
                status: 'active',
                note: 'Bulk owner update',
              },
            });
          }
        }
      }
      count++;
    }

    await auditService.log({
      event: field === 'owner' ? 'lead_assigned' : 'lead_bulk_updated',
      module: 'leads',
      recordId: `bulk:${count}`,
      actorUserId: actor?.id || null,
      actorEmail: actor?.email || '',
      newValue: { field, value, requestedCount: ids.length, updatedCount: count, skippedUnapproved },
      ipAddress,
    });

    return { updated: count, skippedUnapproved };
  },

  async archiveLead(
    id: string,
    reason: string,
    actor: PublicUserDTO,
    ipAddress = '',
  ): Promise<LeadDTO | null> {
    const existing = await leadRepository.findById(id);
    if (!existing) return null;
    if (existing.isArchived) return toLeadDTO(existing);

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const archived = await leadRepository.archive(id, reason, actor.name, today);

    await recordLeadActivity(prisma, {
      leadId: id,
      at: today,
      by: actor.name,
      ownerUserId: actor.id,
      actorRole: actor.role,
      ch: 'System',
      activityType: 'lead_archived',
      oldValue: 'Active',
      newValue: 'Archived',
      productName: existing.product || '',
      campaignName: existing.campaign || '',
      text: `Lead archived${reason ? `: ${reason}` : ''}`,
    });

    await auditService.log({
      event: 'lead_archived',
      module: 'leads',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { isArchived: false },
      newValue: { isArchived: true, preservedActivities: existing.activities.length },
      reason,
      ipAddress,
    });

    return toLeadDTO(archived);
  },

  async restoreLead(id: string, actor: PublicUserDTO, ipAddress = ''): Promise<LeadDTO | null> {
    const existing = await leadRepository.findById(id);
    if (!existing) return null;
    if (!existing.isArchived) return toLeadDTO(existing);

    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    const restored = await leadRepository.restore(id, actor.name, today);

    await recordLeadActivity(prisma, {
      leadId: id,
      at: today,
      by: actor.name,
      ownerUserId: actor.id,
      actorRole: actor.role,
      ch: 'System',
      activityType: 'lead_restored',
      oldValue: 'Archived',
      newValue: 'Active',
      productName: existing.product || '',
      campaignName: existing.campaign || '',
      text: 'Lead restored from archive',
    });

    await auditService.log({
      event: 'lead_restored',
      module: 'leads',
      recordId: id,
      actorUserId: actor.id,
      actorEmail: actor.email,
      previousValue: { isArchived: true },
      newValue: { isArchived: false },
      ipAddress,
    });

    return toLeadDTO(restored);
  },

  async deleteLead(id: string, actor?: PublicUserDTO, ipAddress = ''): Promise<boolean> {
    const existing = await leadRepository.findById(id);
    if (!existing) return false;

    const deps = await leadRepository.countDependentRecords(id);
    if (deps.activities > 0 || deps.sheetReferences > 0) {
      throw Object.assign(
        new Error(
          `Cannot permanently delete this lead because it has ${deps.activities} activity record(s) and ${deps.sheetReferences} sheet reference(s). Use Archive instead to preserve history.`,
        ),
        { status: 409 },
      );
    }

    await auditService.log({
      event: 'lead_deleted',
      module: 'leads',
      recordId: id,
      actorUserId: actor?.id || null,
      actorEmail: actor?.email || '',
      previousValue: { id: existing.id, token: existing.token, name: existing.name },
      ipAddress,
    });

    await leadRepository.delete(id);
    return true;
  },

  async importLeads(
    records: Array<{
      name: string;
      phone: string;
      email: string;
      workEmail: string;
      institute: string;
      designation: string;
      city: string;
      state: string;
      source: string;
      campaign: string;
      product: string;
      owner: string;
      status: string;
      enquiryDate: string;
      nextFollowUp?: string;
      sheetName?: string;
      sheetRefId?: string;
      notes: Array<{ at: string; by: string; ch: string; text: string }>;
    }>,
    mode: 'merge' | 'skip',
    actor?: PublicUserDTO,
    sheetNameDefault = '',
    ipAddress = '',
  ): Promise<{ added: number; merged: number; skipped: number; failed: number; sheetLinked: number }> {
    const existingAll = await leadRepository.findAll({ includeArchived: true });
    const existingIds = new Set(existingAll.map((l) => l.id));
    let maxTok = await getHighToken();
    const tz = await settingsService.getTimezone();
    const nowDay = todayInTimezone(tz);
    const isSeoImport = actor?.role === 'seo_manager';

    const byPhone = new Map<string, (typeof existingAll)[number]>();
    const byEmail = new Map<string, (typeof existingAll)[number]>();
    for (const l of existingAll) {
      const pk = phoneKey(l.phone);
      if (pk.length >= 8 && !byPhone.has(pk)) byPhone.set(pk, l);
      if (l.email) byEmail.set(l.email.toLowerCase(), l);
      if (l.workEmail) byEmail.set(l.workEmail.toLowerCase(), l);
    }

    let added = 0;
    let merged = 0;
    let skipped = 0;
    let failed = 0;
    let sheetLinked = 0;

    for (const r of records) {
      try {
        const pk = phoneKey(r.phone);
        const em = (r.email || '').toLowerCase();
        const we = (r.workEmail || '').toLowerCase();
        const effectiveSheet = (r.sheetName || sheetNameDefault || '').trim();
        const dup =
          (pk.length >= 8 ? byPhone.get(pk) : undefined) ||
          (em ? byEmail.get(em) : undefined) ||
          (we ? byEmail.get(we) : undefined);

        if (dup) {
          if (effectiveSheet) {
            await leadRepository.linkSheetReference({
              leadId: dup.id,
              sheetName: effectiveSheet,
              sheetRefId: r.sheetRefId || '',
              source: r.source || '',
              importedById: actor?.id || null,
            });
            sheetLinked++;
          }
          if (mode === 'skip') {
            skipped++;
            continue;
          }
          const patch: Record<string, string> = {};
          const keys = isSeoImport
            ? (['email', 'workEmail', 'institute', 'designation', 'city', 'state', 'campaign', 'product', 'source'] as const)
            : (['email', 'workEmail', 'institute', 'designation', 'city', 'state', 'campaign', 'product', 'owner', 'source'] as const);
          for (const k of keys) {
            if (!dup[k] && r[k]) {
              patch[k] = k === 'email' || k === 'workEmail' ? r[k].toLowerCase() : r[k];
            }
          }
          const haveNotes = new Set(dup.activities.map((a) => a.text));
          const newNotes = (r.notes || []).filter((n) => n.text && !haveNotes.has(n.text));
          if (Object.keys(patch).length > 0 || newNotes.length > 0) {
            const updated = await leadRepository.update(dup.id, patch, newNotes, actor?.id || null);
            dup.activities = updated.activities;
            Object.assign(dup, patch);
            merged++;
          } else {
            skipped++;
          }
        } else {
          const phone = fmtPhone(r.phone);
          const id = makeLeadId(phone, existingIds);
          existingIds.add(id);
          const token = formatToken(++maxTok);
          const created = await leadRepository.create({
            id,
            token,
            name: r.name || '(no name)',
            phone,
            email: em,
            workEmail: we,
            institute: r.institute || '',
            designation: r.designation || '',
            city: r.city || '',
            state: r.state || '',
            source: r.source || '',
            campaign: r.campaign || '',
            product: r.product || '',
            owner: isSeoImport ? '' : r.owner || '',
            status: r.status || 'New',
            enquiryDate: (r.enquiryDate || nowDay).slice(0, 10),
            nextFollowUp: (r.nextFollowUp || '').slice(0, 10),
            value: '',
            lastContact: '',
            approvalStatus: isSeoImport ? 'pending_review' : 'approved',
            actorUserId: actor?.id || null,
            notes: r.notes || [],
          });
          if (effectiveSheet) {
            await leadRepository.linkSheetReference({
              leadId: created.id,
              sheetName: effectiveSheet,
              sheetRefId: r.sheetRefId || '',
              source: r.source || '',
              importedById: actor?.id || null,
            });
            sheetLinked++;
          }
          await recordLeadActivity(prisma, {
            leadId: created.id,
            at: nowDay,
            by: actor?.name || 'System',
            ownerUserId: actor?.id || null,
            actorRole: actor?.role || 'system',
            ch: 'System',
            activityType: 'lead_imported',
            oldValue: '',
            newValue: effectiveSheet ? `Sheet: ${effectiveSheet}` : r.status || 'New',
            sourceSheetName: effectiveSheet,
            productName: created.product || '',
            campaignName: created.campaign || '',
            sourceEventKey: `lead:import:${created.id}`,
            text: effectiveSheet
              ? `Lead imported from sheet "${effectiveSheet}"`
              : 'Lead imported into central Lead Desk',
          });
          if (pk.length >= 8) byPhone.set(pk, created);
          if (em) byEmail.set(em, created);
          if (we) byEmail.set(we, created);
          added++;
        }
      } catch {
        failed++;
      }
    }

    await auditService.log({
      event: 'lead_imported',
      module: 'leads',
      recordId: sheetNameDefault || 'import',
      actorUserId: actor?.id || null,
      actorEmail: actor?.email || '',
      newValue: {
        mode,
        sheetName: sheetNameDefault,
        approvalStatus: isSeoImport ? 'pending_review' : 'approved',
        added,
        merged,
        skipped,
        failed,
        sheetLinked,
      },
      ipAddress,
    });

    return { added, merged, skipped, failed, sheetLinked };
  },

  async assignMissingTokens(): Promise<number> {
    const all = await leadRepository.findAllTokens();
    let maxTok = 0;
    for (const r of all) maxTok = Math.max(maxTok, tokenNumber(r.token));

    const missing = all
      .filter((r) => !r.token)
      .sort((a, b) => {
        const ax = (a.enquiryDate || '9') + a.createdAt.toISOString();
        const bx = (b.enquiryDate || '9') + b.createdAt.toISOString();
        return ax < bx ? -1 : ax > bx ? 1 : 0;
      });

    for (const m of missing) {
      await leadRepository.update(m.id, { token: formatToken(++maxTok) });
    }
    return missing.length;
  },
};
