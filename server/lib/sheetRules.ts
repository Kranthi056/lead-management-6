// Canonical Phase 2A Sheet Lifecycle Rules & Status Transitions (server-side).
// Keep mirrored with src/lib/sheetRules.ts.

export const SHEET_STATUSES = [
  'draft',
  'submitted',
  'awaiting_review',
  'correction_requested',
  'under_review',
  'approved',
  'archived',
] as const;

export type SheetStatus = (typeof SHEET_STATUSES)[number];

export const SHEET_STATUS_LABELS: Record<SheetStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  awaiting_review: 'Awaiting Review',
  correction_requested: 'Correction Requested',
  under_review: 'Under Review',
  approved: 'Approved',
  archived: 'Archived',
};

// Strict state machine preventing arbitrary status jumps.
export const ALLOWED_SHEET_TRANSITIONS: Record<SheetStatus, readonly SheetStatus[]> = {
  draft: ['submitted', 'archived'],
  submitted: ['awaiting_review', 'under_review', 'archived'],
  awaiting_review: ['under_review', 'correction_requested', 'archived'],
  under_review: ['correction_requested', 'approved', 'archived'],
  correction_requested: ['submitted', 'under_review', 'archived'],
  approved: ['archived'],
  archived: [],
};

export const SHEET_HISTORY_EVENTS = [
  'sheet_created',
  'draft_saved',
  'submitted',
  'review_started',
  'correction_requested',
  'resubmitted',
  'approved',
  'archived',
  'status_changed',
] as const;

export type SheetHistoryEventType = (typeof SHEET_HISTORY_EVENTS)[number];

export function isValidSheetStatus(raw: string): raw is SheetStatus {
  return (SHEET_STATUSES as readonly string[]).includes(raw);
}

export function canTransitionSheetStatus(from: string, to: string): boolean {
  if (!isValidSheetStatus(from) || !isValidSheetStatus(to)) return false;
  return ALLOWED_SHEET_TRANSITIONS[from].includes(to);
}

export function eventForTransition(from: string, to: SheetStatus): SheetHistoryEventType {
  if (to === 'submitted') return from === 'correction_requested' ? 'resubmitted' : 'submitted';
  if (to === 'under_review') return 'review_started';
  if (to === 'correction_requested') return 'correction_requested';
  if (to === 'approved') return 'approved';
  if (to === 'archived') return 'archived';
  return 'status_changed';
}

export const LIFECYCLE_STATUS_KEYS = [
  'draft',
  'processing',
  'awaiting_confirmation',
  'confirmed',
  'allocation_pending',
  'allocation_completed',
  'under_review',
  'correction_requested',
  'approved',
  'archived',
  'failed',
] as const;

export type EffectiveSheetLifecycleStatus = (typeof LIFECYCLE_STATUS_KEYS)[number];

export function resolveEffectiveSheetStatus(
  status: string,
  importStatus?: string | null,
): EffectiveSheetLifecycleStatus {
  if (status === 'archived') return 'archived';
  if (importStatus === 'import_failed' || importStatus === 'allocation_failed') return 'failed';
  if (status === 'correction_requested') return 'correction_requested';
  if (status === 'under_review') return 'under_review';
  if (status === 'approved') return 'approved';
  if (importStatus === 'processing') return 'processing';
  if (importStatus === 'awaiting_confirmation') return 'awaiting_confirmation';
  if (importStatus === 'allocation_pending') return 'allocation_pending';
  if (importStatus === 'allocation_completed') return 'allocation_completed';
  if (importStatus === 'confirmed') return 'confirmed';
  if (status === 'awaiting_review' || status === 'submitted') return 'under_review';
  return 'draft';
}

export function csvCell(value: unknown): string {
  let s = String(value ?? '');
  // Neutralize spreadsheet formula injection characters
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}
