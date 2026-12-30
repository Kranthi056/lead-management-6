import { prisma } from '../lib/prisma.ts';

export type AuditModule =
  | 'auth'
  | 'users'
  | 'leads'
  | 'institutions'
  | 'campaigns'
  | 'sheets'
  | 'meetings'
  | 'visits'
  | 'team'
  | 'settings'
  | 'exports'
  | 'products'
  | 'imports'
  | 'templates'
  | 'followups'
  | 'activities';

export type AuditEvent =
  // Auth & User Management (Phase 1A/1C)
  | 'super_admin_registered'
  | 'setup_blocked_already_exists'
  | 'login_success'
  | 'login_failed'
  | 'login_blocked_inactive'
  | 'login_blocked_unverified'
  | 'login_rate_limited'
  | 'logout'
  | 'user_invited'
  | 'invitation_resent'
  | 'invitation_accepted'
  | 'invitation_invalid_or_expired'
  | 'user_updated'
  | 'user_role_changed'
  | 'user_deactivated'
  | 'user_reactivated'
  | 'user_inactivated'
  | 'password_reset_requested'
  | 'password_reset_admin_initiated'
  | 'password_reset_completed'
  | 'password_reset_invalid_or_expired'
  | 'unauthorized_access_attempt'
  // Common CRM Audit Foundation (Phase 1D)
  | 'lead_created'
  | 'lead_updated'
  | 'lead_assigned'
  | 'lead_reassigned'
  | 'lead_status_changed'
  | 'lead_activity_logged'
  | 'lead_duplicate_resolved'
  | 'lead_imported'
  | 'lead_sheet_linked'
  | 'lead_reviewed'
  | 'lead_archived'
  | 'lead_restored'
  | 'lead_deleted'
  | 'lead_bulk_updated'
  | 'institution_created'
  | 'institution_updated'
  | 'campaign_created'
  | 'campaign_updated'
  | 'team_member_created'
  | 'team_member_updated'
  | 'team_leads_handed_over'
  | 'settings_updated'
  | 'export_generated'
  | 'meeting_changed'
  | 'visit_changed'
  | 'sheet_or_template_changed'
  // Phase 2B, 2C & 2D
  | 'product_created'
  | 'product_updated'
  | 'import_preview_generated'
  | 'import_processing_failed'
  | 'import_mapping_updated'
  | 'import_confirmed'
  | 'import_confirmation_failed'
  | 'lead_allocated'
  | 'lead_allocation_failed'
  // Phase 2E & 2F
  | 'template_created'
  | 'template_updated'
  | 'template_submitted_for_approval'
  | 'template_approved'
  | 'template_rejected'
  | 'template_activated'
  | 'template_deactivated'
  | 'column_created'
  | 'column_updated'
  | 'lead_field_edited'
  // Phase 3B: Executive Manual Sheet Management
  | 'manual_sheet_created'
  | 'manual_sheet_created_and_assigned'
  | 'manual_sheet_assigned'
  | 'manual_sheet_reassigned'
  | 'manual_sheet_renamed'
  | 'manual_sheet_row_created'
  | 'manual_sheet_updated'
  | 'manual_sheet_leads_synced'
  | 'manual_sheet_archived'
  | 'field_change_requested'
  // Phase 3C, 3D & 3E: Follow-ups, Activities, Won Lock, Meetings & Visits
  | 'lead_won_locked'
  | 'lead_won_edit_blocked'
  | 'followup_created'
  | 'followup_updated'
  | 'followup_completed'
  | 'followup_cancelled'
  | 'activity_created'
  | 'activity_updated'
  | 'meeting_created'
  | 'meeting_updated'
  | 'meeting_status_changed'
  | 'visit_created'
  | 'visit_updated'
  | 'visit_status_changed';

const REDACTED_KEYS = ['password', 'passwordhash', 'token', 'tokenhash', 'secret', 'cookie', 'authorization'];

function sanitizeObject(value?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (REDACTED_KEYS.includes(k.toLowerCase())) continue;
    clean[k] = v;
  }
  return clean;
}

function sanitizeJson(value?: Record<string, unknown> | null): string | null {
  const clean = sanitizeObject(value);
  return clean ? JSON.stringify(clean) : null;
}

function inferModule(event: AuditEvent): AuditModule {
  if (event.startsWith('lead_')) return 'leads';
  if (event.startsWith('institution_')) return 'institutions';
  if (event.startsWith('campaign_')) return 'campaigns';
  if (event.startsWith('team_')) return 'team';
  if (event.startsWith('settings_')) return 'settings';
  if (event.startsWith('export_')) return 'exports';
  if (event.startsWith('meeting_')) return 'meetings';
  if (event.startsWith('visit_')) return 'visits';
  if (event.startsWith('followup_')) return 'followups';
  if (event.startsWith('activity_')) return 'activities';
  if (event.startsWith('sheet_') || event.startsWith('manual_sheet_') || event.startsWith('field_change_')) return 'sheets';
  if (event.startsWith('product_')) return 'products';
  if (event.startsWith('import_')) return 'imports';
  if (event.startsWith('template_')) return 'templates';
  if (event.startsWith('column_')) return 'settings';
  if (event.startsWith('user_') || event.startsWith('invitation_')) return 'users';
  return 'auth';
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Append-only common audit service.
// Never exposes update or delete methods so audit history remains immutable.
export const auditService = {
  async log(entry: {
    event: AuditEvent;
    module?: AuditModule;
    recordId?: string;
    actorUserId?: string | null;
    targetUserId?: string | null;
    actorEmail?: string;
    targetEmail?: string;
    previousValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
    reason?: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
  }) {
    try {
      await prisma.authAuditLog.create({
        data: {
          event: entry.event,
          module: entry.module || inferModule(entry.event),
          recordId: entry.recordId || '',
          actorUserId: entry.actorUserId || null,
          targetUserId: entry.targetUserId || null,
          actorEmail: entry.actorEmail || '',
          targetEmail: entry.targetEmail || '',
          previousValueJson: sanitizeJson(entry.previousValue),
          newValueJson: sanitizeJson(entry.newValue),
          reason: entry.reason || '',
          detailsJson: sanitizeJson(entry.details) || '{}',
          ipAddress: entry.ipAddress || '',
        },
      });
    } catch (err) {
      console.error('Audit log write failed:', (err as Error).message);
    }
  },

  async list(limit = 100, filters?: { module?: string; recordId?: string; event?: string }) {
    const where: { module?: string; recordId?: string; event?: string } = {};
    if (filters?.module) where.module = filters.module;
    if (filters?.recordId) where.recordId = filters.recordId;
    if (filters?.event) where.event = filters.event;

    const rows = await prisma.authAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 500),
    });

    return rows.map((r) => ({
      id: r.id,
      event: r.event,
      module: r.module,
      recordId: r.recordId,
      actorUserId: r.actorUserId,
      targetUserId: r.targetUserId,
      actorEmail: r.actorEmail,
      targetEmail: r.targetEmail,
      previousValue: parseJsonObject(r.previousValueJson),
      newValue: parseJsonObject(r.newValueJson),
      reason: r.reason,
      details: parseJsonObject(r.detailsJson) || {},
      ipAddress: r.ipAddress,
      createdAt: r.createdAt.toISOString(),
    }));
  },
};
