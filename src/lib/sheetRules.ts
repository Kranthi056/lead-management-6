// Canonical Phase 2A Sheet Lifecycle Rules & Display Metadata (frontend).
// Keep mirrored with server/lib/sheetRules.ts.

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

export const SHEET_STATUS_META: Record<
  SheetStatus,
  { label: string; badgeClass: string; dotClass: string; description: string }
> = {
  draft: {
    label: 'Draft',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Saved as a draft and not yet submitted for review.',
  },
  submitted: {
    label: 'Submitted',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
    description: 'Submitted by the creator and queued for intake.',
  },
  awaiting_review: {
    label: 'Awaiting Review',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
    description: 'Waiting for a reviewer to start inspection.',
  },
  under_review: {
    label: 'Under Review',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotClass: 'bg-indigo-500',
    description: 'Currently under active verification.',
  },
  correction_requested: {
    label: 'Correction Requested',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Returned for row or field corrections before approval.',
  },
  approved: {
    label: 'Approved',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Approved and verified against governance rules.',
  },
  archived: {
    label: 'Archived',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
    dotClass: 'bg-slate-400',
    description: 'Archived read-only record. Linked central leads remain intact.',
  },
};

export const ALLOWED_SHEET_TRANSITIONS: Record<SheetStatus, readonly SheetStatus[]> = {
  draft: ['submitted', 'archived'],
  submitted: ['awaiting_review', 'under_review', 'archived'],
  awaiting_review: ['under_review', 'correction_requested', 'archived'],
  under_review: ['correction_requested', 'approved', 'archived'],
  correction_requested: ['submitted', 'under_review', 'archived'],
  approved: ['archived'],
  archived: [],
};

export const SHEET_EVENT_META: Record<string, { label: string; toneClass: string }> = {
  sheet_created: { label: 'Sheet Created', toneClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  draft_saved: { label: 'Draft Saved', toneClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  submitted: { label: 'Submitted', toneClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  review_started: { label: 'Review Started', toneClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  correction_requested: { label: 'Correction Requested', toneClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  resubmitted: { label: 'Resubmitted', toneClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  approved: { label: 'Approved', toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  archived: { label: 'Archived', toneClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  status_changed: { label: 'Status Updated', toneClass: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export function getSheetStatusMeta(status: string) {
  return (
    SHEET_STATUS_META[status as SheetStatus] || {
      label: status || 'Unknown',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotClass: 'bg-slate-400',
      description: '',
    }
  );
}

export function getSheetEventMeta(event: string) {
  return (
    SHEET_EVENT_META[event] || {
      label: event.replace(/_/g, ' '),
      toneClass: 'bg-slate-100 text-slate-700 border-slate-200',
    }
  );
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

export const LIFECYCLE_STATUS_META: Record<
  EffectiveSheetLifecycleStatus,
  { label: string; badgeClass: string; dotClass: string; description: string }
> = {
  draft: SHEET_STATUS_META.draft,
  processing: {
    label: 'Processing',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotClass: 'bg-sky-500',
    description: 'File is being parsed and validated against the selected template.',
  },
  awaiting_confirmation: {
    label: 'Awaiting Confirmation',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    description: 'Preview ready. Confirm import before leads are added to the central database.',
  },
  confirmed: {
    label: 'Confirmed',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    dotClass: 'bg-cyan-500',
    description: 'Import confirmed and central Lead IDs created or linked.',
  },
  allocation_pending: {
    label: 'Allocation Pending',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotClass: 'bg-indigo-500',
    description: 'Confirmed leads are ready to be assigned to active employees.',
  },
  allocation_completed: {
    label: 'Allocation Completed',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
    description: 'Eligible leads from this sheet have been allocated.',
  },
  under_review: SHEET_STATUS_META.under_review,
  correction_requested: SHEET_STATUS_META.correction_requested,
  approved: SHEET_STATUS_META.approved,
  archived: SHEET_STATUS_META.archived,
  failed: {
    label: 'Failed',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    dotClass: 'bg-red-500',
    description: 'Import processing or lead allocation encountered an error.',
  },
};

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

export function getLifecycleStatusMeta(key: string) {
  return (
    LIFECYCLE_STATUS_META[key as EffectiveSheetLifecycleStatus] || getSheetStatusMeta(key)
  );
}

export function getAllowedNextStatuses(status: string): SheetStatus[] {
  const list = ALLOWED_SHEET_TRANSITIONS[status as SheetStatus];
  return list ? [...list] : [];
}
