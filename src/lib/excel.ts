import * as XLSX from 'xlsx';
import { LEADDESK_CONFIG, STATUS_NAMES } from './config';
import type { Lead } from './types';
import { autoFU, downloadBlob, fmtPhone, looksEmail, looksPhone, outcome, phoneKey, toDateInput, today } from './utils';

export const IMPORT_KEYWORDS: Record<string, string[]> = {
  name: ['full name', 'full_name', 'name', 'contact person', 'person'],
  phone: ['phone', 'mobile', 'contact number', 'whatsapp', 'cell'],
  email: ['email', 'e-mail', 'mail id', 'mail'],
  workEmail: ['work email', 'work e-mail', 'official', 'work_email'],
  institute: ['institute', 'institution', 'college', 'organization', 'organisation', 'company', 'university', 'school'],
  designation: ['designation', 'job title', 'job_title', 'role', 'position'],
  city: ['city', 'district', 'location'],
  state: ['state', 'region', 'province'],
  source: ['lead source', 'source', 'channel'],
  campaign: ['campaign', 'ad name', 'ad_name', 'form name', 'form_name', 'adset'],
  product: ['product', 'program', 'programme', 'course', 'application', 'interested in', 'service'],
  owner: ['owner', 'assigned', 'executive'],
  status: ['status', 'stage'],
  enquiryDate: ['created_time', 'enquiry date', 'date', 'created', 'timestamp', 'time'],
  notes: ['remark', 'comment', 'note', 'message', 'query', 'requirement', 'feedback', 'status update'],
};

export function guessColumn(header: unknown): string | null {
  const h = String(header ?? '').toLowerCase().trim();
  if (!h) return null;
  if (/(institut|college|organi|company|universit)/.test(h) && /name/.test(h)) return 'institute';
  if (/(work|official)/.test(h) && /mail/.test(h)) return 'workEmail';
  if (/campaign/.test(h)) return 'campaign';
  for (const [k, ws] of Object.entries(IMPORT_KEYWORDS)) {
    if (ws.some((w) => h === w || h.includes(w))) return k;
  }
  return null;
}

export function detectBestHeader(rows: unknown[][]): number {
  let best = 0;
  let bs = -1;
  rows.slice(0, 20).forEach((r, i) => {
    const score = r.filter((c) => typeof c === 'string' && guessColumn(c)).length;
    if (score > bs) {
      bs = score;
      best = i;
    }
  });
  return bs >= 2 ? best : -1;
}

export function autoMapColumns(rows: unknown[][], headerIdx: number) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const heads = Array.from({ length: width }, (_, c) => {
    const raw = headerIdx >= 0 ? String(rows[headerIdx]?.[c] ?? '').trim() : '';
    if (raw) return raw;
    return `Column ${String.fromCharCode(65 + (c % 26))}${c >= 26 ? Math.floor(c / 26) : ''}`;
  });
  const body = rows.slice(headerIdx + 1);
  const map: Record<string, number> = {};
  const used = new Set<number>();

  if (headerIdx >= 0) {
    heads.forEach((_, c) => {
      const g = guessColumn(rows[headerIdx]?.[c]);
      if (g && !(g in map)) {
        map[g] = c;
        used.add(c);
      }
    });
  }

  const sample = (c: number) => body.slice(0, 60).map((r) => r[c]).filter((v) => v !== '' && v != null);
  if (!('phone' in map)) {
    for (let c = 0; c < width; c++) {
      const s = sample(c);
      if (!used.has(c) && s.length && s.filter(looksPhone).length / s.length > 0.5) {
        map.phone = c;
        used.add(c);
        break;
      }
    }
  }
  for (const k of ['email', 'workEmail']) {
    if (!(k in map)) {
      for (let c = 0; c < width; c++) {
        const s = sample(c);
        if (!used.has(c) && s.length && s.filter(looksEmail).length / s.length > 0.5) {
          map[k] = c;
          used.add(c);
          break;
        }
      }
    }
  }
  return { heads, map };
}

export interface ParsedImportRecord {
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
  notes: Array<{ at: string; by: string; ch: string; text: string }>;
}

export function buildImportRecords(
  rows: unknown[][],
  headerIdx: number,
  colMap: Record<string, number | undefined>,
  defaults: {
    source: string;
    product: string;
    campaign: string;
    owner: string;
    status: string;
    enquiryDate: string;
  },
  actor: string,
): ParsedImportRecord[] {
  const out: ParsedImportRecord[] = [];
  const seen = new Map<string, ParsedImportRecord>();

  for (const r of rows.slice(headerIdx + 1)) {
    const getRaw = (k: string) => (colMap[k] !== undefined ? r[colMap[k]!] : '');
    const getStr = (k: string) => {
      const v = getRaw(k);
      if (v instanceof Date) return toDateInput(v);
      return String(v ?? '').replace(/\s+/g, ' ').trim();
    };

    let name = getStr('name');
    const phone = getStr('phone');
    let email = getStr('email').toLowerCase();
    let we = getStr('workEmail').toLowerCase();
    if (!looksEmail(email)) email = '';
    if (!looksEmail(we)) we = '';
    if (!phoneKey(phone) && !email && !we) continue;
    if (!name) name = email.split('@')[0] || '(no name)';

    const rawStatus = getStr('status');
    const matchedStatus = STATUS_NAMES.find((x) => x.toLowerCase() === rawStatus.toLowerCase());
    const enqDate = toDateInput(getRaw('enquiryDate')) || defaults.enquiryDate || today();

    const rec: ParsedImportRecord = {
      name,
      phone: fmtPhone(phone) || phone,
      email: email || we,
      workEmail: we && we !== email ? we : '',
      institute: getStr('institute'),
      designation: getStr('designation'),
      city: getStr('city'),
      state: getStr('state'),
      source: getStr('source') || defaults.source,
      campaign: getStr('campaign') || defaults.campaign,
      product: getStr('product') || defaults.product,
      owner: getStr('owner') || defaults.owner,
      status: matchedStatus || defaults.status || 'New',
      enquiryDate: enqDate,
      notes: [],
    };

    const nt = getStr('notes');
    if (nt) rec.notes.push({ at: rec.enquiryDate, by: rec.owner || actor, text: nt, ch: 'Imported' });
    if (rawStatus && !matchedStatus) {
      rec.notes.push({
        at: rec.enquiryDate,
        by: rec.owner || actor,
        text: `Status in sheet: ${rawStatus}`,
        ch: 'Imported',
      });
    }

    const key = phoneKey(rec.phone) || rec.email;
    if (seen.has(key)) {
      const prev = seen.get(key)!;
      prev.notes.push(...rec.notes);
      for (const k of ['email', 'workEmail', 'institute', 'designation', 'city', 'state', 'source', 'campaign', 'product', 'owner'] as const) {
        if (!prev[k] && rec[k]) prev[k] = rec[k];
      }
      continue;
    }
    seen.set(key, rec);
    out.push(rec);
  }
  return out;
}

export async function readWorkbookFile(file: File): Promise<XLSX.WorkBook> {
  const buf = await file.arrayBuffer();
  return XLSX.read(buf, { type: 'array', cellDates: true });
}

export function readPastedTSV(text: string): XLSX.WorkBook {
  const rows = text
    .replace(/\r/g, '')
    .split('\n')
    .filter((r) => r.trim())
    .map((r) => r.split('\t'));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  return { SheetNames: ['Pasted'], Sheets: { Pasted: ws } };
}

const EXPORT_COLUMNS: Array<[string, string]> = [
  ['token', 'Token'],
  ['outcome', 'Outcome'],
  ['id', 'Lead ID'],
  ...LEADDESK_CONFIG.fields.map((f): [string, string] => [f.key, f.label]),
  ['autoFU', 'Auto follow-up'],
  ['lastContact', 'Last contact'],
  ['notesText', 'Activity history'],
];

export async function exportLeads(
  leads: Lead[],
  format: 'xlsx' | 'csv' | 'copy',
  gapDays: number,
): Promise<string> {
  if (!leads.length) throw new Error('No leads to export.');
  const rows = leads.map((l) => {
    const out: Record<string, string> = {};
    for (const [k, label] of EXPORT_COLUMNS) {
      if (k === 'outcome') out[label] = outcome(l);
      else if (k === 'autoFU') out[label] = autoFU(l, gapDays);
      else if (k === 'notesText') {
        out[label] = (l.notes || [])
          .map((n) => `${n.at}${n.by ? ` (${n.by})` : ''}${n.ch ? ` [${n.ch}]` : ''}: ${n.text}`)
          .join('\n');
      } else {
        out[label] = String((l as unknown as Record<string, unknown>)[k] ?? '');
      }
    }
    return out;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const fileBase = `IAE-leads-${today()}`;

  if (format === 'copy') {
    const tsv = XLSX.utils.sheet_to_csv(ws, { FS: '\t' });
    await navigator.clipboard.writeText(tsv);
    return 'Copied. Paste into Excel or Google Sheets.';
  }
  if (format === 'csv') {
    const csv = `\ufeff${XLSX.utils.sheet_to_csv(ws)}`;
    downloadBlob(`${fileBase}.csv`, csv, 'text/csv;charset=utf-8');
    return `Downloaded ${fileBase}.csv`;
  }
  ws['!cols'] = EXPORT_COLUMNS.map(([k]) => ({ wch: k === 'notesText' ? 80 : 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leads');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  downloadBlob(
    `${fileBase}.xlsx`,
    new Uint8Array(bytes),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  return `Downloaded ${fileBase}.xlsx`;
}
