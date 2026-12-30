import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  CLOSED_STATUSES,
  LEADDESK_CONFIG,
  LOST_STATUSES,
  QUALIFIED_STATUSES,
  STAGE_INDEX,
} from './config';
import { classifyFollowUp, todayInTimezone } from './businessRules';
import type { DateFilters, Lead, LeadFilters, LeadOutcome } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const pad = (n: number) => String(n).padStart(2, '0');

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const today = () => todayInTimezone();

export const addDays = (s: string, n: number) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
};

export const dayDiff = (a: string, b: string) => {
  const parse = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((parse(b) - parse(a)) / 864e5);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const fmtD = (s?: string | null) => {
  if (!s) return '';
  const parts = s.slice(0, 10).split('-');
  if (parts.length !== 3) return s;
  const [y, m, d] = parts;
  return `${d} ${MONTHS[Number(m) - 1] || ''} ${y}`;
};

export const phoneKey = (p?: string | null) => {
  let s = String(p || '').replace(/\D/g, '');
  if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return s;
};

export const fmtPhone = (p?: string | null) => {
  const k = phoneKey(p);
  if (!k) return '';
  return k.length === 10 ? `+91 ${k}` : `+${k}`;
};

export const money = (n: number) =>
  `${LEADDESK_CONFIG.currencySymbol}${Math.round(n).toLocaleString(LEADDESK_CONFIG.locale)}`;

export const leadVal = (l: Lead) => Number(String(l.value || '').replace(/[^\d.]/g, '')) || 0;

export const isOpen = (l: Lead) => !CLOSED_STATUSES.includes(l.status);

export const outcome = (l: Lead): LeadOutcome =>
  l.status === 'Won' ? 'Converted' : CLOSED_STATUSES.includes(l.status) ? 'Closed' : 'Running';

export const lastNote = (l: Lead) =>
  l.notes && l.notes.length ? l.notes[l.notes.length - 1] : null;

export const autoFU = (l: Lead, gapDays: number) => {
  if (!isOpen(l)) return '';
  let b = (l.enquiryDate || '').slice(0, 10);
  for (const n of l.notes || []) {
    if (n.ch === 'Enquiry' && n.at && n.at.slice(0, 10) > b) b = n.at.slice(0, 10);
  }
  if (l.lastContact && l.lastContact.slice(0, 10) > b) b = l.lastContact.slice(0, 10);
  return b ? addDays(b, gapDays) : '';
};

export const reached = (l: Lead) => {
  let r = STAGE_INDEX[l.status] ?? 0;
  if (LOST_STATUSES.includes(l.status)) {
    for (const n of l.notes || []) {
      if (n.st && STAGE_INDEX[n.st] != null && !LOST_STATUSES.includes(n.st)) {
        r = Math.max(r, STAGE_INDEX[n.st]);
      }
    }
    if ((STAGE_INDEX[l.status] || 0) > 0 && (l.notes || []).length) {
      r = Math.max(r, 1);
    }
  }
  return r;
};

export const firstContactDays = (l: Lead) => {
  if (!l.enquiryDate) return null;
  const n = (l.notes || []).find((x) => x.ch && x.ch !== 'Enquiry' && x.at);
  return n ? Math.max(0, dayDiff(l.enquiryDate, n.at)) : null;
};

export const median = (arr: number[]) => {
  if (!arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export const pct = (num: number, den: number) =>
  den ? `${Math.round((num / den) * 100)}%` : '–';

export const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c),
  );

export function computeDupSet(leads: Lead[]): Set<string> {
  const by = new Map<string, Set<string>>();
  const dups = new Set<string>();
  for (const l of leads) {
    const keys = [
      phoneKey(l.phone),
      (l.email || '').toLowerCase(),
      (l.workEmail || '').toLowerCase(),
    ];
    for (const k of keys) {
      if (!k) continue;
      if (!by.has(k)) by.set(k, new Set());
      by.get(k)!.add(l.id);
    }
  }
  for (const s of by.values()) {
    if (s.size > 1) s.forEach((id) => dups.add(id));
  }
  return dups;
}

export function findDuplicates(leads: Lead[], target: Partial<Lead>, exceptId = ''): Lead[] {
  const p = phoneKey(target.phone);
  const emails = [target.email, target.workEmail]
    .map((x) => (x || '').toLowerCase().trim())
    .filter(Boolean);
  return leads.filter(
    (x) =>
      x.id !== exceptId &&
      ((p && p.length >= 8 && phoneKey(x.phone) === p) ||
        emails.some(
          (e) =>
            e === (x.email || '').toLowerCase() || e === (x.workEmail || '').toLowerCase(),
        )),
  );
}

export function fullText(l: Lead): string {
  const parts: string[] = [
    outcome(l),
    l.token,
    l.name,
    l.phone,
    l.email,
    l.workEmail,
    l.institute,
    l.designation,
    l.city,
    l.state,
    l.source,
    l.campaign,
    l.product,
    l.owner,
    l.status,
    l.enquiryDate,
    l.enquiry || '',
    l.nextFollowUp,
    l.value,
  ];
  if (l.customFields) {
    for (const v of Object.values(l.customFields)) {
      if (v) parts.push(String(v));
    }
  }
  for (const n of l.notes || []) {
    parts.push(n.text, n.by, n.ch, n.st || '');
  }
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function rangeOk(l: Lead, f: Pick<DateFilters, 'range' | 'from' | 'to'>) {
  if (f.range === 'all') return true;
  const d = (l.enquiryDate || '').slice(0, 10);
  if (!d) return false;
  if (f.range === 'custom') {
    return (!f.from || d >= f.from) && (!f.to || d <= f.to);
  }
  return d >= addDays(today(), -Number(f.range) + 1);
}

export function matchLead(
  l: Lead,
  f: Partial<LeadFilters>,
  dupSet: Set<string>,
): boolean {
  if (f.range && !rangeOk(l, { range: f.range, from: f.from || '', to: f.to || '' })) {
    return false;
  }
  for (const k of ['source', 'product', 'campaign', 'status'] as const) {
    if (f[k] && l[k] !== f[k]) return false;
  }
  if (f.sheetId) {
    if (f.sheetId === '__none') {
      if ((l.sheetReferences || []).length > 0 || l.sourceSheetId) return false;
    } else if (
      l.sourceSheetId !== f.sheetId &&
      !(l.sheetReferences || []).some((sr) => sr.sheetId === f.sheetId)
    ) {
      return false;
    }
  }
  if (f.enquiry) {
    const enqNeedle = f.enquiry.toLowerCase().trim();
    const enqVal = (l.enquiry || '').toLowerCase();
    if (!enqVal.includes(enqNeedle)) return false;
  }
  if (f.owner === '__none') {
    if (l.owner) return false;
  } else if (f.owner && l.owner !== f.owner) {
    return false;
  }
  if (f.q) {
    const q = f.q.toLowerCase().trim();
    const qd = q.replace(/\D/g, '');
    if (q) {
      const hay = fullText(l);
      if (!hay.includes(q) && !(qd.length >= 4 && phoneKey(l.phone).includes(qd))) {
        return false;
      }
    }
  }
  if (f.special) {
    const t = today();
    const fuClass = classifyFollowUp(l.nextFollowUp, isOpen(l), t);
    if (f.special.startsWith('oc_') && outcome(l) !== f.special.slice(3)) return false;
    if (f.special === 'overdue' && fuClass !== 'overdue') return false;
    if (f.special === 'due_today' && fuClass !== 'due_today') return false;
    if (f.special === 'upcoming' && fuClass !== 'upcoming') return false;
    if (f.special === 'qualified' && !QUALIFIED_STATUSES.includes(l.status)) return false;
    if (f.special === 'open' && !isOpen(l)) return false;
    if (f.special === 'dupes' && !dupSet.has(l.id)) return false;
    if (f.special === 'nophone' && phoneKey(l.phone)) return false;
    if (f.special === 'noemail' && (l.email || l.workEmail)) return false;
    if (f.special === 'nosrc' && l.source && l.campaign) return false;
    if (f.special === 'badphone' && !(phoneKey(l.phone) && phoneKey(l.phone).length < 10)) return false;
    if (f.special === 'nofu' && !(fuClass === 'none' && l.status !== 'New')) return false;
    if (f.special === 'nofu_all' && fuClass !== 'none') return false;
    if (f.special === 'website') {
      const s = (l.source || '').toLowerCase();
      if (s !== 'website contact form' && s !== 'demo request') return false;
    }
    if (f.special === 'seo') {
      const s = (l.source || '').toLowerCase();
      const c = (l.campaign || '').toLowerCase();
      const isWeb = s === 'website contact form' || s === 'demo request';
      const isSeoSrc = /\b(seo|organic|search\s*engine)\b/.test(s);
      const isSeoCmp = /\b(seo|organic|website|blog|accreditation series)\b/.test(c);
      if (!isWeb && !isSeoSrc && !isSeoCmp) return false;
    }
  }
  return true;
}

export const SPECIAL_LABELS: Record<string, string> = {
  overdue: 'overdue follow-ups',
  due_today: 'due today',
  upcoming: 'upcoming follow-ups',
  qualified: 'qualified leads',
  open: 'open leads',
  dupes: 'possible duplicates',
  nophone: 'no phone',
  noemail: 'no email',
  nosrc: 'missing source or campaign',
  badphone: 'short phone numbers',
  nofu: 'open, no follow-up date',
  nofu_all: 'no follow-up scheduled',
  website: 'website enquiries',
  seo: 'SEO & website-attributed leads',
  oc_Running: 'running leads',
  oc_Converted: 'converted leads',
  oc_Closed: 'closed leads',
};

export function groupLeads(list: Lead[], key: keyof Lead) {
  const m = new Map<string, { k: string; n: number; w: number; q: number; v: number }>();
  for (const l of list) {
    const raw = String(l[key] || '').trim();
    const k = raw || '(not set)';
    const entry = m.get(k) ?? { k, n: 0, w: 0, q: 0, v: 0 };
    entry.n++;
    if (QUALIFIED_STATUSES.includes(l.status)) entry.q++;
    if (l.status === 'Won') {
      entry.w++;
      entry.v += leadVal(l);
    }
    m.set(k, entry);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

export function uniqueValues(leads: Lead[], key: keyof Lead, base: string[] = []): string[] {
  const s = new Set<string>(base);
  for (const l of leads) {
    const v = String(l[key] || '').trim();
    if (v) s.add(v);
  }
  return [...s];
}

export function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storageSet(key: string, val: string) {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

export function downloadBlob(filename: string, data: BlobPart, type?: string) {
  const blob = data instanceof Blob ? data : new Blob([data], type ? { type } : undefined);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
}

export function toDateInput(v: unknown): string {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : ymd(v);
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 864e5));
    return ymd(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  const s = String(v).trim().split(/\s*\/\s*(?=\d{1,2}[-/.]\d{1,2}[-/.]\d{4})/)[0];
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? '' : ymd(d);
}

export const looksPhone = (v: unknown) => {
  const s = String(v ?? '');
  return !/[a-z@]/i.test(s.replace(/^p:/, '')) && phoneKey(s).length >= 10 && phoneKey(s).length <= 13;
};

export const looksEmail = (v: unknown) => /\S+@\S+\.\S+/.test(String(v ?? ''));
