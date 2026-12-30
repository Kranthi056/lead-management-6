// Canonical Phase 1D Business Rules for backend enforcement & validation.
// Keep mirrored with src/lib/businessRules.ts.

export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function todayInTimezone(tz: string = DEFAULT_BUSINESS_TIMEZONE): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export type FollowUpClassification =
  | 'overdue'
  | 'due_today'
  | 'upcoming'
  | 'none'
  | 'closed';

export function classifyFollowUp(
  nextFollowUp: string | null | undefined,
  leadIsOpen: boolean,
  refToday: string = todayInTimezone(),
): FollowUpClassification {
  if (!leadIsOpen) return 'closed';
  const d = String(nextFollowUp || '').slice(0, 10);
  if (!d) return 'none';
  if (d < refToday) return 'overdue';
  if (d === refToday) return 'due_today';
  return 'upcoming';
}

export const MEETING_STATUSES = [
  'Planned',
  'Confirmed',
  'Completed',
  'Cancelled',
  'Rescheduled',
  'Missed',
] as const;

export const MEETING_OUTCOMES = [
  'Interested',
  'Not Interested',
  'Requires More Information',
  'Decision Pending',
  'Proposal / Quotation Requested',
  'Demo Required',
  'Follow-up Meeting Required',
  'Converted',
  'Not Attended',
  // Legacy casings accepted for backwards compatibility
  'Not interested',
  'Requires more information',
  'Decision pending',
  'Proposal/quotation requested',
  'Demo required',
  'Follow-up meeting required',
  'Not attended',
] as const;

export const CANONICAL_MEETING_OUTCOMES = [
  'Interested',
  'Not Interested',
  'Requires More Information',
  'Decision Pending',
  'Proposal / Quotation Requested',
  'Demo Required',
  'Follow-up Meeting Required',
  'Converted',
  'Not Attended',
] as const;

export const isMeetingCompleted = (status: string): boolean => status === 'Completed';
export const isMeetingMissed = (status: string): boolean => status === 'Missed';
export const isMeetingCancelled = (status: string): boolean => status === 'Cancelled';

export function validateMeetingRecord(input: {
  status: string;
  outcome?: string | null;
  outcomeOverrideReason?: string | null;
  rescheduledFromId?: string | null;
  kind?: 'meeting' | 'visit';
}): { valid: true } | { valid: false; error: string } {
  const { status, outcome, outcomeOverrideReason } = input;
  const label = input.kind === 'visit' ? 'visit' : 'meeting';
  if (!(MEETING_STATUSES as readonly string[]).includes(status)) {
    return { valid: false, error: `Invalid ${label} status: ${status}` };
  }

  const trimmedOutcome = String(outcome || '').trim();
  if (trimmedOutcome) {
    if (trimmedOutcome === 'Cancelled' || trimmedOutcome === 'Rescheduled') {
      return {
        valid: false,
        error: `Cancelled and Rescheduled are ${label} statuses only and cannot be recorded as outcomes.`,
      };
    }
    if (!(MEETING_OUTCOMES as readonly string[]).includes(trimmedOutcome)) {
      return { valid: false, error: `Invalid ${label} outcome: ${trimmedOutcome}` };
    }
  }

  const trimmedReason = String(outcomeOverrideReason || '').trim();
  if (status === 'Completed' && !trimmedOutcome && !trimmedReason) {
    return {
      valid: false,
      error: `A ${label} marked Completed must include an actual outcome (or a documented reason if no outcome is available).`,
    };
  }

  if (status === 'Rescheduled' && input.rescheduledFromId !== undefined && input.rescheduledFromId === '') {
    // Allow explicit reschedule creation without blocking edits when not changing link
    return { valid: true };
  }

  return { valid: true };
}

export function validateMeetLink(raw: string | null | undefined): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { valid: true, url: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Google Meet link must be a valid https:// URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only secure https:// meeting links are allowed.' };
  }
  return { valid: true, url: parsed.toString() };
}

export function isIsoDate(raw: string | null | undefined): boolean {
  const s = String(raw || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function dateRangeForPeriod(
  period: string,
  tz: string = DEFAULT_BUSINESS_TIMEZONE,
  customFrom?: string,
  customTo?: string,
): { from: string; to: string; label: string } {
  const today = todayInTimezone(tz);
  const [y, m, d] = today.split('-').map(Number);
  const fmt = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  const base = new Date(Date.UTC(y, m - 1, d));

  if (period === 'today') {
    return { from: today, to: today, label: 'Today' };
  }
  if (period === 'week') {
    // Monday-start week
    const dow = base.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const mon = new Date(base);
    mon.setUTCDate(base.getUTCDate() + diffToMon);
    const sun = new Date(mon);
    sun.setUTCDate(mon.getUTCDate() + 6);
    return { from: fmt(mon), to: fmt(sun), label: 'This Week' };
  }
  if (period === 'quarter') {
    const qStartMonth = Math.floor((m - 1) / 3) * 3;
    const qStart = new Date(Date.UTC(y, qStartMonth, 1));
    const qEnd = new Date(Date.UTC(y, qStartMonth + 3, 0));
    return { from: fmt(qStart), to: fmt(qEnd), label: 'This Quarter' };
  }
  if (period === 'custom' && isIsoDate(customFrom) && isIsoDate(customTo)) {
    const from = String(customFrom);
    const to = String(customTo);
    return from <= to
      ? { from, to, label: `${from} to ${to}` }
      : { from: to, to: from, label: `${to} to ${from}` };
  }
  // Default: month
  const mStart = new Date(Date.UTC(y, m - 1, 1));
  const mEnd = new Date(Date.UTC(y, m, 0));
  return { from: fmt(mStart), to: fmt(mEnd), label: 'This Month' };
}

export const APPROVAL_STATUSES = ['pending_review', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export function normalizeNameKey(raw: string): string {
  return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
