import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as XLSX from 'xlsx';
import { DEFAULT_CONFIG } from '../../prisma/seed.ts';
import { prisma } from '../lib/prisma.ts';
import { todayInTimezone, normalizeNameKey as normalizeInstitutionKey } from '../lib/businessRules.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';
import { settingsService } from './settingsService.ts';
import { fmtPhone, phoneKey } from './leadService.ts';
import { compareCentralLeadIdAsc, parseCustomFieldsJson } from '../repositories/leadRepository.ts';
import { allocationService } from './allocationService.ts';
import {
  normalizeFieldKey,
  templateService,
  type TemplateFieldConfig,
} from './templateService.ts';
import { columnConfigService } from './columnConfigService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.resolve(__dirname, '../../storage/uploads');

const ALLOWED_EXTENSIONS = new Set(['.xlsx', '.xlsm', '.xls', '.csv']);
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const IMPORT_FIELD_DEFS = [
  { key: 'name', label: 'Full Name', required: false },
  { key: 'phone', label: 'Phone / Mobile', required: false },
  { key: 'email', label: 'Email', required: false },
  { key: 'workEmail', label: 'Work / Official Email', required: false },
  { key: 'institute', label: 'Institution / College Name', required: false },
  { key: 'designation', label: 'Designation / Role', required: false },
  { key: 'city', label: 'City / District', required: false },
  { key: 'state', label: 'State', required: false },
  { key: 'source', label: 'Lead Source', required: false },
  { key: 'campaign', label: 'Campaign / Ad Name', required: false },
  { key: 'product', label: 'Product (in file)', required: false },
  { key: 'enquiryDate', label: 'Enquiry Date', required: false },
  { key: 'value', label: 'Estimated Value', required: false },
  { key: 'notes', label: 'Remarks / Notes', required: false },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELD_DEFS)[number]['key'];

const IMPORT_KEYWORDS: Record<ImportFieldKey, string[]> = {
  name: ['full name', 'full_name', 'lead name', 'contact person', 'contact name', 'applicant name', 'name', 'person'],
  phone: ['phone number', 'phone_number', 'mobile number', 'mobile', 'contact number', 'whatsapp', 'phone', 'cell', 'tel'],
  email: ['email address', 'email_id', 'e-mail', 'mail id', 'personal email', 'email', 'mail'],
  workEmail: ['work email', 'work e-mail', 'work_email', 'official email', 'official mail', 'institutional email'],
  institute: [
    'institution name',
    'institute name',
    'college name',
    'college',
    'institute',
    'institution',
    'organization',
    'organisation',
    'university',
    'company',
    'school',
  ],
  designation: ['designation', 'job title', 'job_title', 'role', 'position'],
  city: ['city', 'town', 'district', 'location'],
  state: ['state', 'province', 'region'],
  source: ['lead source', 'lead_source', 'source', 'channel', 'platform'],
  campaign: ['campaign name', 'campaign_name', 'campaign', 'ad name', 'ad_name', 'form name', 'form_name', 'adset_name', 'adset'],
  product: ['product', 'program', 'programme', 'course', 'interested in', 'service', 'application'],
  enquiryDate: ['enquiry date', 'inquiry date', 'created_time', 'created_at', 'submitted at', 'date', 'timestamp', 'created'],
  value: ['deal value', 'estimated value', 'budget', 'value', 'amount'],
  notes: ['remarks', 'remark', 'comments', 'comment', 'notes', 'note', 'message', 'query', 'requirement', 'feedback'],
};

const VALID_EXTENSIONS_LIST = ['.xlsx', '.xlsm', '.xls', '.csv'];

export interface CleaningOperation {
  rowNumber: number;
  column: string;
  field: string;
  rawValue: string;
  cleanedValue: string;
  rule: string;
}

export interface RowConflict {
  field: string;
  existingValue: string;
  importedValue: string;
}

export interface PreviewRow {
  rowNumber: number;
  classification: 'new' | 'existing_match' | 'possible_duplicate' | 'in_file_duplicate' | 'invalid';
  valid: boolean;
  errors: string[];
  warnings: string[];
  matchedLeadId: string | null;
  matchedLeadToken: string | null;
  matchedLeadName: string | null;
  matchedLeadOwner: string | null;
  matchedSheets: string[];
  matchReason: string;
  conflicts: RowConflict[];
  duplicateOfRow: number | null;
  cleaned: boolean;
  data: {
    name: string;
    phone: string;
    rawPhone: string;
    email: string;
    workEmail: string;
    institute: string;
    designation: string;
    city: string;
    state: string;
    source: string;
    campaign: string;
    product: string;
    enquiryDate: string;
    value: string;
    notes: string;
  };
  extraFields: Record<string, string>;
}

export interface ImportBatchDTO {
  id: string;
  batchCode: string;
  sheetId: string;
  sheetCode: string;
  sheetName: string;
  productId: string;
  productName: string;
  templateId: string | null;
  templateVersionId: string | null;
  templateName: string;
  templateVersion: string;
  originalFilename: string;
  fileMimeType: string;
  fileSizeBytes: number;
  headerRowIndex: number;
  sheetTabName: string;
  status: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  confirmedById: string | null;
  confirmedByName: string;
  confirmedAt: string | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  newCount: number;
  existingCount: number;
  possibleDupCount: number;
  inFileDupCount: number;
  cleanedCellsCount: number;
  errorMessage: string;
  detectedColumns: Array<{ index: number; header: string; sample: string; mappedTo: string | null; confidence: 'high' | 'medium' | 'unmapped' }>;
  columnMapping: Record<string, number | undefined>;
  unknownColumns: string[];
  cleaningConfig: string[];
  cleaningSummary: CleaningOperation[];
  warnings: string[];
  previewRows: PreviewRow[];
  confirmResult: Record<string, unknown>;
  eligibleLeads: Array<{
    id: string;
    token: string;
    name: string;
    phone: string;
    email: string;
    institute: string;
    owner: string;
    status: string;
    approvalStatus: string;
    product: string;
  }>;
  allocations: Array<{
    id: string;
    leadId: string;
    leadToken: string;
    leadName: string;
    assignedToId: string | null;
    assignedToName: string;
    assignedToRole: string;
    assignedByName: string;
    assignedByRole: string;
    previousOwner: string;
    allocationMode: string;
    status: string;
    note: string;
    assignedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

function resolveSafeUploadPath(storageRef: string): string {
  ensureUploadDir();
  const safeName = path.basename(String(storageRef || ''));
  if (!safeName || safeName === '.' || safeName === '..') {
    throw Object.assign(new Error('Invalid file reference.'), { status: 400 });
  }
  const resolved = path.resolve(UPLOAD_DIR, safeName);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    throw Object.assign(new Error('Access denied for file path.'), { status: 403 });
  }
  return resolved;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

function looksEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
}

function normalizeNameKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(dr|prof|mr|mrs|ms)\.?\s*/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toDateStr(v: unknown): string {
  if (v == null || v === '') return '';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  }
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 864e5));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`;
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return '';
}

function cleanValueWithRules(
  raw: string,
  rules: string[],
): { value: string; matchedRule: string | null; warning: string | null } {
  const trimmed = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return { value: '', matchedRule: null, warning: null };

  for (const rule of rules) {
    const cleanRule = rule.trim().toLowerCase();
    if (!cleanRule || !cleanRule.endsWith(':')) continue;
    const re = new RegExp(`^${escapeRegex(cleanRule)}\\s*`, 'i');
    if (re.test(trimmed)) {
      const stripped = trimmed.replace(re, '').trim();
      if (!stripped) {
        return {
          value: trimmed,
          matchedRule: null,
          warning: `Prefix "${cleanRule}" detected with no remaining value.`,
        };
      }
      return { value: stripped, matchedRule: cleanRule, warning: null };
    }
  }
  return { value: trimmed, matchedRule: null, warning: null };
}

function guessColumn(header: string): { key: ImportFieldKey | null; confidence: 'high' | 'medium' | 'unmapped' } {
  const h = String(header || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!h) return { key: null, confidence: 'unmapped' };

  if (/(institut|college|organi|company|universit|school)/.test(h) && /name/.test(h)) {
    return { key: 'institute', confidence: 'high' };
  }
  if (/(work|official|institutional)/.test(h) && /mail/.test(h)) {
    return { key: 'workEmail', confidence: 'high' };
  }
  if (/campaign|adset|ad name|form name/.test(h)) {
    return { key: 'campaign', confidence: 'high' };
  }

  for (const [k, keywords] of Object.entries(IMPORT_KEYWORDS) as Array<[ImportFieldKey, string[]]>) {
    if (keywords.some((w) => h === w)) {
      return { key: k, confidence: 'high' };
    }
  }
  for (const [k, keywords] of Object.entries(IMPORT_KEYWORDS) as Array<[ImportFieldKey, string[]]>) {
    if (keywords.some((w) => h.includes(w))) {
      return { key: k, confidence: 'medium' };
    }
  }
  return { key: null, confidence: 'unmapped' };
}

function detectHeaderRow(rows: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  rows.slice(0, 20).forEach((r, idx) => {
    const score = (r || []).filter((cell) => typeof cell === 'string' && guessColumn(cell).key !== null).length;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestScore >= 2 ? bestIdx : 0;
}

function tokenNumber(t: string | null | undefined): number {
  const m = String(t || '').match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function formatToken(n: number): string {
  return `${DEFAULT_CONFIG.tokenPrefix}${String(n).padStart(5, '0')}`;
}

async function generateNextSheetCode(): Promise<string> {
  const rows = await prisma.sheet.findMany({ select: { sheetCode: true } });
  let max = 0;
  for (const r of rows) {
    const m = String(r.sheetCode || '').match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `SH-${String(max + 1).padStart(4, '0')}`;
}

async function generateNextBatchCode(): Promise<string> {
  const rows = await prisma.importBatch.findMany({ select: { batchCode: true } });
  let max = 0;
  for (const r of rows) {
    const m = String(r.batchCode || '').match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `IMP-${String(max + 1).padStart(4, '0')}`;
}

function readRawWorkbookFromBuffer(buffer: Buffer, headerRowOverride?: number, tabName?: string) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetTabName =
    tabName && workbook.SheetNames.includes(tabName) ? tabName : workbook.SheetNames[0];
  if (!sheetTabName) {
    throw Object.assign(new Error('The uploaded file contains no readable worksheets.'), { status: 400 });
  }
  const worksheet = workbook.Sheets[sheetTabName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  const headerIdx =
    headerRowOverride !== undefined && headerRowOverride >= 0 && headerRowOverride < rawRows.length
      ? headerRowOverride
      : detectHeaderRow(rawRows);
  return { rawRows, headerIdx, sheetTabName, tabNames: workbook.SheetNames };
}

async function analyzeRows(params: {
  rawRows: unknown[][];
  headerIdx: number;
  productName: string;
  cleaningRules: string[];
  mappingOverride?: Record<string, number | null | undefined>;
  templateFields?: TemplateFieldConfig[];
}) {
  const { rawRows, headerIdx, productName, cleaningRules, mappingOverride, templateFields } = params;
  const headerRow = rawRows[headerIdx] || [];
  const dataRows = rawRows.slice(headerIdx + 1);
  const width = Math.max(headerRow.length, ...dataRows.slice(0, 200).map((r) => (r || []).length), 0);

  const headers = Array.from({ length: width }, (_, idx) => {
    const val = String(headerRow[idx] ?? '').trim();
    return val || `Column ${idx + 1}`;
  });

  // Auto-map columns (template field definitions take priority when an approved template is selected)
  const autoMap: Record<string, number | undefined> = {};
  const confidenceByIdx = new Map<number, 'high' | 'medium' | 'unmapped'>();
  const usedCols = new Set<number>();

  if (templateFields && templateFields.length > 0) {
    const knownCoreKeys = new Set<string>(IMPORT_FIELD_DEFS.map((d) => d.key));
    const aliasToCore: Record<string, ImportFieldKey> = {
      phone_number: 'phone',
      mobile: 'phone',
      mobile_number: 'phone',
      whatsapp: 'phone',
      contact_number: 'phone',
      full_name: 'name',
      lead_name: 'name',
      contact_name: 'name',
      institution_name: 'institute',
      institution: 'institute',
      college: 'institute',
      college_name: 'institute',
      email_address: 'email',
      work_email: 'workEmail',
      official_email: 'workEmail',
      campaign_name: 'campaign',
      lead_source: 'source',
      enquiry_date: 'enquiryDate',
      remarks: 'notes',
      enquiry: 'notes',
      enquiry_details: 'notes',
    };
    const headerKeys = headers.map((h) => normalizeFieldKey(h));
    for (const tf of templateFields.filter((f) => f.active !== false)) {
      const targetKey = knownCoreKeys.has(tf.fieldKey)
        ? (tf.fieldKey as ImportFieldKey)
        : aliasToCore[tf.fieldKey];
      if (!targetKey || autoMap[targetKey] !== undefined) continue;
      const candidateKeys = new Set([
        normalizeFieldKey(tf.fieldKey),
        normalizeFieldKey(tf.fieldName),
        normalizeFieldKey(tf.displayName),
      ]);
      const matchIdx = headerKeys.findIndex((hk, idx) => !usedCols.has(idx) && candidateKeys.has(hk));
      if (matchIdx >= 0) {
        autoMap[targetKey] = matchIdx;
        usedCols.add(matchIdx);
        confidenceByIdx.set(matchIdx, 'high');
      }
    }
  }

  headers.forEach((h, idx) => {
    if (usedCols.has(idx)) return;
    const guess = guessColumn(h);
    confidenceByIdx.set(idx, guess.confidence);
    if (guess.key && autoMap[guess.key] === undefined) {
      autoMap[guess.key] = idx;
      usedCols.add(idx);
    }
  });

  // Content heuristic fallback for phone/email if header names were ambiguous
  if (autoMap.phone === undefined) {
    for (let c = 0; c < width; c++) {
      if (usedCols.has(c)) continue;
      const sample = dataRows.slice(0, 40).map((r) => String(r?.[c] ?? '').trim()).filter(Boolean);
      if (!sample.length) continue;
      const phoneHits = sample.filter((s) => {
        const cleaned = cleanValueWithRules(s, cleaningRules).value;
        const pk = phoneKey(cleaned);
        return !/[a-z@]/i.test(cleaned) && pk.length >= 10 && pk.length <= 13;
      }).length;
      if (phoneHits / sample.length >= 0.5) {
        autoMap.phone = c;
        usedCols.add(c);
        confidenceByIdx.set(c, 'medium');
        break;
      }
    }
  }
  if (autoMap.email === undefined) {
    for (let c = 0; c < width; c++) {
      if (usedCols.has(c)) continue;
      const sample = dataRows.slice(0, 40).map((r) => String(r?.[c] ?? '').trim()).filter(Boolean);
      if (!sample.length) continue;
      const emailHits = sample.filter((s) => looksEmail(cleanValueWithRules(s, cleaningRules).value)).length;
      if (emailHits / sample.length >= 0.5) {
        autoMap.email = c;
        usedCols.add(c);
        confidenceByIdx.set(c, 'medium');
        break;
      }
    }
  }

  // Merge user mapping override safely
  const columnMapping: Record<string, number | undefined> = { ...autoMap };
  if (mappingOverride) {
    for (const def of IMPORT_FIELD_DEFS) {
      if (def.key in mappingOverride) {
        const v = mappingOverride[def.key];
        columnMapping[def.key] = typeof v === 'number' && v >= 0 && v < width ? v : undefined;
      }
    }
  }

  const mappedColSet = new Set<number>();
  const colToField = new Map<number, string>();
  for (const [fieldKey, colIdx] of Object.entries(columnMapping)) {
    if (colIdx !== undefined && colIdx >= 0 && colIdx < width) {
      mappedColSet.add(colIdx);
      colToField.set(colIdx, fieldKey);
    }
  }

  const unknownColumns = headers.filter((_, idx) => !mappedColSet.has(idx));
  const detectedColumns = headers.map((header, index) => {
    const firstNonEmpty = dataRows
      .slice(0, 30)
      .map((r) => r?.[index])
      .find((v) => v !== undefined && v !== null && String(v).trim() !== '');
    const confidence: 'high' | 'medium' | 'unmapped' = colToField.has(index)
      ? (confidenceByIdx.get(index) === 'medium' ? 'medium' : 'high')
      : 'unmapped';
    return {
      index,
      header,
      sample: firstNonEmpty !== undefined ? String(firstNonEmpty).slice(0, 80) : '',
      mappedTo: colToField.get(index) || null,
      confidence,
    };
  });

  // Fetch existing central leads + sheet refs for duplicate checks across DB and previous sheets
  const existingLeads = await prisma.lead.findMany({
    include: {
      sheetReferences: {
        include: {
          sheetRef: { select: { sheetCode: true, name: true } },
        },
      },
    },
  });

  const byPhone = new Map<string, (typeof existingLeads)[number]>();
  const byEmail = new Map<string, (typeof existingLeads)[number]>();
  const byNameInst = new Map<string, (typeof existingLeads)[number]>();

  for (const l of existingLeads) {
    const pk = phoneKey(l.phone);
    if (pk.length >= 8 && !byPhone.has(pk)) byPhone.set(pk, l);
    const em = normalizeEmail(l.email);
    const we = normalizeEmail(l.workEmail);
    if (em && !byEmail.has(em)) byEmail.set(em, l);
    if (we && !byEmail.has(we)) byEmail.set(we, l);
    const nk = normalizeNameKey(l.name);
    const ik = normalizeNameKey(l.institute);
    if (nk && ik) {
      const pairKey = `${nk}::${ik}`;
      if (!byNameInst.has(pairKey)) byNameInst.set(pairKey, l);
    }
  }

  const seenPhoneInFile = new Map<string, number>();
  const seenEmailInFile = new Map<string, number>();

  const cleaningSummary: CleaningOperation[] = [];
  const fileWarnings: string[] = [];
  const previewRows: PreviewRow[] = [];

  if (columnMapping.phone === undefined && columnMapping.email === undefined) {
    fileWarnings.push('Neither Phone nor Email column was detected. Please verify column mappings before confirming.');
  }
  if (unknownColumns.length > 0) {
    fileWarnings.push(`${unknownColumns.length} unmapped column(s) preserved as extra data: ${unknownColumns.slice(0, 6).join(', ')}${unknownColumns.length > 6 ? '…' : ''}.`);
  }

  const tz = await settingsService.getTimezone();
  const defaultDate = todayInTimezone(tz);

  let validRows = 0;
  let invalidRows = 0;
  let newCount = 0;
  let existingCount = 0;
  let possibleDupCount = 0;
  let inFileDupCount = 0;
  let cleanedCellsCount = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const rawRow = dataRows[i] || [];
    const hasAnyValue = rawRow.some((c) => c !== null && c !== undefined && String(c).trim() !== '');
    if (!hasAnyValue) continue;

    const rowNumber = headerIdx + 2 + i;
    const errors: string[] = [];
    const warnings: string[] = [];
    let rowCleaned = false;

    const getCleanField = (fieldKey: ImportFieldKey): { raw: string; cleaned: string } => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined) return { raw: '', cleaned: '' };
      const cell = rawRow[colIdx];
      if (cell instanceof Date) {
        const ds = toDateStr(cell);
        return { raw: ds, cleaned: ds };
      }
      const rawStr = String(cell ?? '').trim();
      if (!rawStr) return { raw: '', cleaned: '' };
      if (fieldKey === 'enquiryDate') {
        const ds = toDateStr(rawStr);
        if (!ds) warnings.push(`Unrecognized date format "${rawStr}" — default date used.`);
        return { raw: rawStr, cleaned: ds || defaultDate };
      }
      const res = cleanValueWithRules(rawStr, cleaningRules);
      if (res.warning) warnings.push(`${headers[colIdx]}: ${res.warning}`);
      if (res.matchedRule && res.value !== rawStr) {
        cleanedCellsCount++;
        rowCleaned = true;
        if (cleaningSummary.length < 250) {
          cleaningSummary.push({
            rowNumber,
            column: headers[colIdx] || fieldKey,
            field: fieldKey,
            rawValue: rawStr,
            cleanedValue: res.value,
            rule: res.matchedRule,
          });
        }
      }
      return { raw: rawStr, cleaned: res.value };
    };

    const nameF = getCleanField('name');
    const phoneF = getCleanField('phone');
    const emailF = getCleanField('email');
    const workEmailF = getCleanField('workEmail');
    const instituteF = getCleanField('institute');
    const designationF = getCleanField('designation');
    const cityF = getCleanField('city');
    const stateF = getCleanField('state');
    const sourceF = getCleanField('source');
    const campaignF = getCleanField('campaign');
    const productF = getCleanField('product');
    const enquiryDateF = getCleanField('enquiryDate');
    const valueF = getCleanField('value');
    const notesF = getCleanField('notes');

    // Preserve unknown columns safely (with prefix cleaning applied too)
    const extraFields: Record<string, string> = {};
    for (let c = 0; c < width; c++) {
      if (mappedColSet.has(c)) continue;
      const cellVal = rawRow[c];
      if (cellVal === undefined || cellVal === null || String(cellVal).trim() === '') continue;
      const rawVal = cellVal instanceof Date ? toDateStr(cellVal) : String(cellVal).trim();
      const cleanedExtra = cleanValueWithRules(rawVal, cleaningRules);
      if (cleanedExtra.matchedRule && cleanedExtra.value !== rawVal) {
        cleanedCellsCount++;
        rowCleaned = true;
        if (cleaningSummary.length < 250) {
          cleaningSummary.push({
            rowNumber,
            column: headers[c],
            field: 'extra',
            rawValue: rawVal,
            cleanedValue: cleanedExtra.value,
            rule: cleanedExtra.matchedRule,
          });
        }
      }
      extraFields[headers[c]] = cleanedExtra.value;
    }

    // Validate phone & email
    const pk = phoneKey(phoneF.cleaned);
    let formattedPhone = phoneF.cleaned;
    if (phoneF.cleaned) {
      if (/[a-z@]/i.test(phoneF.cleaned)) {
        errors.push(`Invalid phone number "${phoneF.cleaned}".`);
      } else if (pk.length < 8 || pk.length > 15) {
        errors.push(`Phone number "${phoneF.cleaned}" must contain 8–15 digits.`);
      } else {
        // Preserve international formats safely when not a standard 10-digit Indian number
        formattedPhone = phoneF.cleaned.startsWith('+') ? phoneF.cleaned : fmtPhone(phoneF.cleaned);
      }
    }

    const email = normalizeEmail(emailF.cleaned);
    if (email && !looksEmail(email)) {
      errors.push(`Invalid email address "${emailF.cleaned}".`);
    }
    const workEmail = normalizeEmail(workEmailF.cleaned);
    if (workEmail && !looksEmail(workEmail)) {
      errors.push(`Invalid work email address "${workEmailF.cleaned}".`);
    }

    if (!pk && !email && !workEmail) {
      errors.push('Missing both phone number and email address.');
    }

    // Apply approved template validation rules when a template is attached
    if (templateFields && templateFields.length > 0) {
      const headerKeys = headers.map((h) => normalizeFieldKey(h));
      const coreValues: Record<string, string> = {
        name: nameF.cleaned,
        phone: phoneF.cleaned,
        email: emailF.cleaned,
        workEmail: workEmailF.cleaned,
        work_email: workEmailF.cleaned,
        institute: instituteF.cleaned,
        institution_name: instituteF.cleaned,
        designation: designationF.cleaned,
        city: cityF.cleaned,
        state: stateF.cleaned,
        source: sourceF.cleaned,
        campaign: campaignF.cleaned,
        product: productF.cleaned || productName,
        enquiryDate: enquiryDateF.cleaned,
        enquiry_date: enquiryDateF.cleaned,
        value: valueF.cleaned,
        notes: notesF.cleaned,
        enquiry: notesF.cleaned,
      };
      for (const tf of templateFields.filter((f) => f.active !== false)) {
        const label = tf.displayName || tf.fieldName;
        let val = coreValues[tf.fieldKey];
        if (val === undefined) {
          const matchIdx = headerKeys.findIndex(
            (hk) =>
              hk === normalizeFieldKey(tf.fieldKey) ||
              hk === normalizeFieldKey(tf.fieldName) ||
              hk === normalizeFieldKey(tf.displayName),
          );
          val = matchIdx >= 0 ? String(rawRow[matchIdx] ?? '').trim() : '';
        }
        if (tf.required && !val) {
          errors.push(`Template required field "${label}" is empty.`);
          continue;
        }
        if (!val) continue;
        if (tf.validationRule === 'email' && !looksEmail(normalizeEmail(val))) {
          errors.push(`Template field "${label}" must be a valid email address.`);
        } else if (tf.validationRule === 'phone' && phoneKey(val).length < 8) {
          errors.push(`Template field "${label}" must be a valid phone number.`);
        } else if (tf.validationRule === 'number' && !Number.isFinite(Number(val.replace(/[, ]+/g, '')))) {
          errors.push(`Template field "${label}" must be numeric.`);
        } else if (tf.validationRule === 'date' && !toDateStr(val)) {
          warnings.push(`Template field "${label}" has unrecognized date "${val}".`);
        } else if (tf.validationRule === 'url' && !/^https?:\/\//i.test(val)) {
          errors.push(`Template field "${label}" must start with http:// or https://.`);
        }
      }
    }

    let finalName = nameF.cleaned;
    if (!finalName) {
      if (email && looksEmail(email)) {
        finalName = email.split('@')[0];
        warnings.push('Name was blank; derived temporarily from email prefix.');
      } else {
        warnings.push('Lead name is blank.');
        finalName = '(no name)';
      }
    }

    // Classify row
    let classification: PreviewRow['classification'] = 'new';
    let matchedLead: (typeof existingLeads)[number] | null = null;
    let matchReason = '';
    let duplicateOfRow: number | null = null;
    const conflicts: RowConflict[] = [];

    if (errors.length > 0) {
      classification = 'invalid';
      invalidRows++;
    } else {
      validRows++;
      const inFilePhoneHit = pk.length >= 8 ? seenPhoneInFile.get(pk) : undefined;
      const inFileEmailHit =
        (email && seenEmailInFile.get(email)) || (workEmail && seenEmailInFile.get(workEmail)) || undefined;

      if (inFilePhoneHit || inFileEmailHit) {
        classification = 'in_file_duplicate';
        duplicateOfRow = inFilePhoneHit || inFileEmailHit || null;
        matchReason = inFilePhoneHit
          ? `Duplicate phone inside file (matches row ${inFilePhoneHit})`
          : `Duplicate email inside file (matches row ${inFileEmailHit})`;
        inFileDupCount++;
      } else {
        if (pk.length >= 8) seenPhoneInFile.set(pk, rowNumber);
        if (email) seenEmailInFile.set(email, rowNumber);
        if (workEmail) seenEmailInFile.set(workEmail, rowNumber);

        const phoneMatch = pk.length >= 8 ? byPhone.get(pk) : undefined;
        const emailMatch = (email && byEmail.get(email)) || (workEmail && byEmail.get(workEmail)) || undefined;
        const nk = normalizeNameKey(finalName);
        const ik = normalizeNameKey(instituteF.cleaned);
        const nameInstMatch = nk && ik ? byNameInst.get(`${nk}::${ik}`) : undefined;

        if (phoneMatch || emailMatch) {
          matchedLead = phoneMatch || emailMatch || null;
          matchReason = phoneMatch && emailMatch
            ? 'Matched existing central lead by phone & email'
            : phoneMatch
              ? 'Matched existing central lead by phone'
              : 'Matched existing central lead by email';

          // Check conflicts without blindly overwriting
          if (matchedLead) {
            const pairs: Array<[string, string, string]> = [
              ['Name', matchedLead.name, finalName],
              ['Institute', matchedLead.institute, instituteF.cleaned],
              ['City', matchedLead.city, cityF.cleaned],
              ['Email', matchedLead.email, email],
              ['Phone', matchedLead.phone, formattedPhone],
            ];
            for (const [label, oldVal, newVal] of pairs) {
              if (oldVal && newVal && oldVal.trim().toLowerCase() !== newVal.trim().toLowerCase()) {
                conflicts.push({ field: label, existingValue: oldVal, importedValue: newVal });
              }
            }
          }
          classification = 'existing_match';
          existingCount++;
          if (conflicts.length > 0) {
            warnings.push(`${conflicts.length} field conflict(s) with existing lead ${matchedLead?.token || matchedLead?.id}. Existing values are preserved unless updated manually.`);
          }
        } else if (nameInstMatch) {
          matchedLead = nameInstMatch;
          matchReason = 'Possible duplicate: same name & institution with different contact info';
          classification = 'possible_duplicate';
          possibleDupCount++;
          warnings.push(`Possible duplicate of ${matchedLead.token || matchedLead.id} (${matchedLead.name}). Review before confirming.`);
        } else {
          classification = 'new';
          newCount++;
        }
      }
    }

    const matchedSheets = matchedLead
      ? [...new Set(matchedLead.sheetReferences.map((sr) => sr.sheetRef?.name || sr.sheetName).filter(Boolean))]
      : [];

    previewRows.push({
      rowNumber,
      classification,
      valid: errors.length === 0,
      errors,
      warnings,
      matchedLeadId: matchedLead?.id || null,
      matchedLeadToken: matchedLead?.token || null,
      matchedLeadName: matchedLead?.name || null,
      matchedLeadOwner: matchedLead?.owner || null,
      matchedSheets,
      matchReason,
      conflicts,
      duplicateOfRow,
      cleaned: rowCleaned,
      data: {
        name: finalName,
        phone: formattedPhone,
        rawPhone: phoneF.raw,
        email,
        workEmail,
        institute: instituteF.cleaned,
        designation: designationF.cleaned,
        city: cityF.cleaned,
        state: stateF.cleaned,
        source: sourceF.cleaned,
        campaign: campaignF.cleaned,
        product: productName,
        enquiryDate: enquiryDateF.cleaned || defaultDate,
        value: valueF.cleaned,
        notes: notesF.cleaned,
      },
      extraFields,
    });
  }

  return {
    headerIdx,
    detectedColumns,
    columnMapping,
    unknownColumns,
    cleaningSummary,
    fileWarnings,
    previewRows,
    stats: {
      totalRows: previewRows.length,
      validRows,
      invalidRows,
      newCount,
      existingCount,
      possibleDupCount,
      inFileDupCount,
      cleanedCellsCount,
    },
  };
}

function serializeBatchDTO(
  batch: {
    id: string;
    batchCode: string;
    sheetId: string;
    productId: string;
    templateId?: string | null;
    templateVersionId?: string | null;
    templateName?: string;
    templateVersion?: string;
    originalFilename: string;
    fileMimeType: string;
    fileSizeBytes: number;
    headerRowIndex: number;
    sheetTabName: string;
    status: string;
    uploadedById: string;
    uploadedByName: string;
    uploadedByRole: string;
    confirmedById: string | null;
    confirmedByName: string;
    confirmedAt: Date | null;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    newCount: number;
    existingCount: number;
    possibleDupCount: number;
    inFileDupCount: number;
    cleanedCellsCount: number;
    errorMessage: string;
    detectedColumnsJson: string;
    columnMappingJson: string;
    unknownColumnsJson: string;
    cleaningConfigJson: string;
    cleaningSummaryJson: string;
    warningsJson: string;
    previewRowsJson: string;
    confirmResultJson: string;
    createdAt: Date;
    updatedAt: Date;
    sheet: { sheetCode: string; name: string };
    product: { name: string };
    allocations?: Array<{
      id: string;
      leadId: string;
      assignedToId: string | null;
      assignedToName: string;
      assignedToRole: string;
      assignedByName: string;
      assignedByRole: string;
      previousOwner: string;
      allocationMode: string;
      status: string;
      note: string;
      assignedAt: Date;
      lead: { token: string | null; name: string };
    }>;
  },
  eligibleLeads: ImportBatchDTO['eligibleLeads'] = [],
): ImportBatchDTO {
  return {
    id: batch.id,
    batchCode: batch.batchCode,
    sheetId: batch.sheetId,
    sheetCode: batch.sheet.sheetCode,
    sheetName: batch.sheet.name,
    productId: batch.productId,
    productName: batch.product.name,
    templateId: batch.templateId ?? null,
    templateVersionId: batch.templateVersionId ?? null,
    templateName: batch.templateName || '',
    templateVersion: batch.templateVersion || '',
    originalFilename: batch.originalFilename,
    fileMimeType: batch.fileMimeType,
    fileSizeBytes: batch.fileSizeBytes,
    headerRowIndex: batch.headerRowIndex,
    sheetTabName: batch.sheetTabName,
    status: batch.status,
    uploadedById: batch.uploadedById,
    uploadedByName: batch.uploadedByName,
    uploadedByRole: batch.uploadedByRole,
    confirmedById: batch.confirmedById,
    confirmedByName: batch.confirmedByName,
    confirmedAt: batch.confirmedAt ? batch.confirmedAt.toISOString() : null,
    totalRows: batch.totalRows,
    validRows: batch.validRows,
    invalidRows: batch.invalidRows,
    newCount: batch.newCount,
    existingCount: batch.existingCount,
    possibleDupCount: batch.possibleDupCount,
    inFileDupCount: batch.inFileDupCount,
    cleanedCellsCount: batch.cleanedCellsCount,
    errorMessage: batch.errorMessage,
    detectedColumns: safeJsonParse(batch.detectedColumnsJson, []),
    columnMapping: safeJsonParse(batch.columnMappingJson, {}),
    unknownColumns: safeJsonParse(batch.unknownColumnsJson, []),
    cleaningConfig: safeJsonParse(batch.cleaningConfigJson, []),
    cleaningSummary: safeJsonParse(batch.cleaningSummaryJson, []),
    warnings: safeJsonParse(batch.warningsJson, []),
    previewRows: safeJsonParse(batch.previewRowsJson, []),
    confirmResult: safeJsonParse(batch.confirmResultJson, {}),
    eligibleLeads,
    allocations: (batch.allocations || []).map((a) => ({
      id: a.id,
      leadId: a.leadId,
      leadToken: a.lead.token || '',
      leadName: a.lead.name,
      assignedToId: a.assignedToId ?? null,
      assignedToName: a.assignedToName,
      assignedToRole: a.assignedToRole || 'executive',
      assignedByName: a.assignedByName,
      assignedByRole: a.assignedByRole,
      previousOwner: a.previousOwner,
      allocationMode: a.allocationMode,
      status: a.status,
      note: a.note,
      assignedAt: a.assignedAt.toISOString(),
    })),
    createdAt: batch.createdAt.toISOString(),
    updatedAt: batch.updatedAt.toISOString(),
  };
}

async function getEligibleLeadsForSheet(sheetId: string): Promise<ImportBatchDTO['eligibleLeads']> {
  const refs = await prisma.leadSheetReference.findMany({
    where: { sheetId },
    include: {
      lead: {
        select: {
          id: true,
          token: true,
          name: true,
          phone: true,
          email: true,
          institute: true,
          owner: true,
          status: true,
          approvalStatus: true,
          product: true,
          isArchived: true,
        },
      },
    },
    orderBy: { importedAt: 'desc' },
  });
  const seen = new Set<string>();
  const out: ImportBatchDTO['eligibleLeads'] = [];
  for (const r of refs) {
    if (seen.has(r.lead.id) || r.lead.isArchived) continue;
    seen.add(r.lead.id);
    out.push({
      id: r.lead.id,
      token: r.lead.token || '',
      name: r.lead.name,
      phone: r.lead.phone,
      email: r.lead.email,
      institute: r.lead.institute,
      owner: r.lead.owner,
      status: r.lead.status,
      approvalStatus: r.lead.approvalStatus,
      product: r.lead.product,
    });
  }
  return out.sort(compareCentralLeadIdAsc);
}

export const importBatchService = {
  async uploadAndProcess(params: {
    productId: string;
    sheetName: string;
    description?: string;
    templateId?: string;
    templateVersionId?: string;
    filename: string;
    mimeType?: string;
    base64Content: string;
    actor: PublicUserDTO;
    ipAddress?: string;
  }): Promise<ImportBatchDTO> {
    const product = await prisma.product.findUnique({ where: { id: params.productId } });
    if (!product || !product.active) {
      throw Object.assign(new Error('Please select a valid active product.'), { status: 400 });
    }

    const sheetName = params.sheetName.trim();
    if (sheetName.length < 2) {
      throw Object.assign(new Error('Sheet Name is required (at least 2 characters).'), { status: 400 });
    }

    let selectedTemplate: { id: string; name: string } | null = null;
    let selectedVersion: { id: string; versionLabel: string; fields: TemplateFieldConfig[] } | null = null;
    if (params.templateId?.trim()) {
      const resolved = await templateService.getApprovedVersionForUpload(
        params.templateId.trim(),
        params.templateVersionId?.trim() || undefined,
      );
      selectedTemplate = { id: resolved.template.id, name: resolved.template.name };
      selectedVersion = {
        id: resolved.version.id,
        versionLabel: resolved.version.versionLabel,
        fields: resolved.version.fields,
      };
    }

    const originalFilename = path.basename(String(params.filename || '').trim());
    const ext = path.extname(originalFilename).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw Object.assign(
        new Error(`Unsupported file type "${ext || 'unknown'}". Upload ${VALID_EXTENSIONS_LIST.join(', ')}.`),
        { status: 400 },
      );
    }

    // Strip optional data URI prefix safely
    const rawB64 = String(params.base64Content || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawB64) {
      throw Object.assign(new Error('Uploaded file content is empty.'), { status: 400 });
    }
    const buffer = Buffer.from(rawB64, 'base64');
    if (buffer.length === 0) {
      throw Object.assign(new Error('Uploaded file appears empty.'), { status: 400 });
    }
    if (buffer.length > MAX_FILE_BYTES) {
      throw Object.assign(new Error('File exceeds the 10 MB maximum upload size.'), { status: 400 });
    }

    // Preserve exact original binary file safely inside storage/uploads/
    ensureUploadDir();
    const storageFilename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    const targetPath = resolveSafeUploadPath(storageFilename);
    fs.writeFileSync(targetPath, buffer);

    const settings = await settingsService.getSettings();
    const cleaningRules = settings.cleaningRules?.length
      ? settings.cleaningRules
      : ['p:', 'f:', 'tel:', 'mob:', 'ph:'];

    let analysis: Awaited<ReturnType<typeof analyzeRows>>;
    let sheetTabName = '';
    try {
      const parsed = readRawWorkbookFromBuffer(buffer);
      sheetTabName = parsed.sheetTabName;
      analysis = await analyzeRows({
        rawRows: parsed.rawRows,
        headerIdx: parsed.headerIdx,
        productName: product.name,
        cleaningRules,
        templateFields: selectedVersion?.fields,
      });
    } catch (err) {
      await auditService.log({
        event: 'import_processing_failed',
        module: 'imports',
        recordId: originalFilename,
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        reason: (err as Error).message,
        ipAddress: params.ipAddress || '',
      });
      throw Object.assign(new Error(`Could not read uploaded file: ${(err as Error).message}`), { status: 400 });
    }

    const now = new Date();
    const sheetCode = await generateNextSheetCode();
    const batchCode = await generateNextBatchCode();

    const created = await prisma.$transaction(async (tx) => {
      const sheet = await tx.sheet.create({
        data: {
          sheetCode,
          name: sheetName,
          createdById: params.actor.id,
          createdByName: params.actor.name,
          creatorRole: params.actor.role,
          productId: product.id,
          templateId: selectedTemplate?.id || null,
          templateVersionId: selectedVersion?.id || null,
          templateName: selectedTemplate?.name || '',
          templateVersion: selectedVersion?.versionLabel || '',
          originalFilename,
          fileStorageRef: storageFilename,
          importStatus: 'awaiting_confirmation',
          uploadedAt: now,
          status: 'draft',
          totalRows: analysis.stats.totalRows,
          validRows: analysis.stats.validRows,
          invalidRows: analysis.stats.invalidRows,
          description: (params.description || '').trim(),
          history: {
            create: {
              event: 'sheet_created',
              fromStatus: '',
              toStatus: 'draft',
              actorUserId: params.actor.id,
              actorName: params.actor.name,
              actorEmail: params.actor.email,
              actorRole: params.actor.role,
              note: `Uploaded ${originalFilename} under product "${product.name}"${selectedTemplate ? ` using template "${selectedTemplate.name} (${selectedVersion?.versionLabel})"` : ''}. Processed ${analysis.stats.totalRows} row(s), awaiting confirmation.`,
            },
          },
        },
      });

      const batch = await tx.importBatch.create({
        data: {
          batchCode,
          sheetId: sheet.id,
          productId: product.id,
          templateId: selectedTemplate?.id || null,
          templateVersionId: selectedVersion?.id || null,
          templateName: selectedTemplate?.name || '',
          templateVersion: selectedVersion?.versionLabel || '',
          originalFilename,
          fileStorageRef: storageFilename,
          fileMimeType: params.mimeType || 'application/octet-stream',
          fileSizeBytes: buffer.length,
          headerRowIndex: analysis.headerIdx,
          sheetTabName,
          status: 'awaiting_confirmation',
          uploadedById: params.actor.id,
          uploadedByName: params.actor.name,
          uploadedByRole: params.actor.role,
          totalRows: analysis.stats.totalRows,
          validRows: analysis.stats.validRows,
          invalidRows: analysis.stats.invalidRows,
          newCount: analysis.stats.newCount,
          existingCount: analysis.stats.existingCount,
          possibleDupCount: analysis.stats.possibleDupCount,
          inFileDupCount: analysis.stats.inFileDupCount,
          cleanedCellsCount: analysis.stats.cleanedCellsCount,
          detectedColumnsJson: JSON.stringify(analysis.detectedColumns),
          columnMappingJson: JSON.stringify(analysis.columnMapping),
          unknownColumnsJson: JSON.stringify(analysis.unknownColumns),
          cleaningConfigJson: JSON.stringify(cleaningRules),
          cleaningSummaryJson: JSON.stringify(analysis.cleaningSummary),
          warningsJson: JSON.stringify(analysis.fileWarnings),
          previewRowsJson: JSON.stringify(analysis.previewRows),
        },
        include: {
          sheet: { select: { sheetCode: true, name: true } },
          product: { select: { name: true } },
          allocations: { include: { lead: { select: { token: true, name: true } } } },
        },
      });

      return batch;
    });

    // Auto-detect unknown uploaded columns into LeadColumnConfig (pending review queue)
    if (analysis.unknownColumns.length > 0) {
      try {
        await columnConfigService.detectAndRegisterUploadedFields({
          headers: analysis.unknownColumns,
          sheetId: created.sheetId,
          sheetName,
          actorId: params.actor.id,
        });
      } catch {
        // Non-blocking: column registration must not fail the import preview
      }
    }

    await auditService.log({
      event: 'import_preview_generated',
      module: 'imports',
      recordId: created.id,
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      newValue: {
        batchCode: created.batchCode,
        sheetCode,
        sheetName,
        product: product.name,
        templateName: selectedTemplate?.name || '',
        templateVersion: selectedVersion?.versionLabel || '',
        originalFilename,
        ...analysis.stats,
      },
      ipAddress: params.ipAddress || '',
    });

    return serializeBatchDTO(created, []);
  },

  async updateMappingAndReprocess(params: {
    batchId: string;
    headerRowIndex?: number;
    mapping: Record<string, number | null | undefined>;
    actor: PublicUserDTO;
    ipAddress?: string;
  }): Promise<ImportBatchDTO> {
    const batch = await prisma.importBatch.findUnique({
      where: { id: params.batchId },
      include: { product: true, sheet: true },
    });
    if (!batch) throw Object.assign(new Error('Import batch not found.'), { status: 404 });
    this.assertCanAccessBatch(batch, params.actor);

    if (['confirmed', 'allocation_pending', 'allocation_completed'].includes(batch.status)) {
      throw Object.assign(new Error('This import batch has already been confirmed and cannot be remapped.'), { status: 409 });
    }

    const filePath = resolveSafeUploadPath(batch.fileStorageRef);
    if (!fs.existsSync(filePath)) {
      throw Object.assign(new Error('Original uploaded file could not be found on server storage.'), { status: 404 });
    }
    const buffer = fs.readFileSync(filePath);
    const settings = await settingsService.getSettings();
    const cleaningRules = settings.cleaningRules?.length
      ? settings.cleaningRules
      : ['p:', 'f:', 'tel:', 'mob:', 'ph:'];

    let templateFields: TemplateFieldConfig[] | undefined;
    if (batch.templateVersionId) {
      const ver = await prisma.sheetTemplateVersion.findUnique({ where: { id: batch.templateVersionId } });
      if (ver) {
        templateFields = safeJsonParse<TemplateFieldConfig[]>(ver.fieldsJson, []);
      }
    }

    const parsed = readRawWorkbookFromBuffer(buffer, params.headerRowIndex, batch.sheetTabName);
    const analysis = await analyzeRows({
      rawRows: parsed.rawRows,
      headerIdx: parsed.headerIdx,
      productName: batch.product.name,
      cleaningRules,
      mappingOverride: params.mapping,
      templateFields,
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.sheet.update({
        where: { id: batch.sheetId },
        data: {
          totalRows: analysis.stats.totalRows,
          validRows: analysis.stats.validRows,
          invalidRows: analysis.stats.invalidRows,
          importStatus: 'awaiting_confirmation',
        },
      });
      return tx.importBatch.update({
        where: { id: batch.id },
        data: {
          headerRowIndex: analysis.headerIdx,
          status: 'awaiting_confirmation',
          errorMessage: '',
          totalRows: analysis.stats.totalRows,
          validRows: analysis.stats.validRows,
          invalidRows: analysis.stats.invalidRows,
          newCount: analysis.stats.newCount,
          existingCount: analysis.stats.existingCount,
          possibleDupCount: analysis.stats.possibleDupCount,
          inFileDupCount: analysis.stats.inFileDupCount,
          cleanedCellsCount: analysis.stats.cleanedCellsCount,
          detectedColumnsJson: JSON.stringify(analysis.detectedColumns),
          columnMappingJson: JSON.stringify(analysis.columnMapping),
          unknownColumnsJson: JSON.stringify(analysis.unknownColumns),
          cleaningConfigJson: JSON.stringify(cleaningRules),
          cleaningSummaryJson: JSON.stringify(analysis.cleaningSummary),
          warningsJson: JSON.stringify(analysis.fileWarnings),
          previewRowsJson: JSON.stringify(analysis.previewRows),
        },
        include: {
          sheet: { select: { sheetCode: true, name: true } },
          product: { select: { name: true } },
          allocations: {
            include: { lead: { select: { token: true, name: true } } },
            orderBy: { assignedAt: 'desc' },
          },
        },
      });
    });

    if (analysis.unknownColumns.length > 0) {
      try {
        await columnConfigService.detectAndRegisterUploadedFields({
          headers: analysis.unknownColumns,
          sheetId: batch.sheetId,
          sheetName: batch.sheet.name,
          actorId: params.actor.id,
        });
      } catch {
        // Non-blocking
      }
    }

    await auditService.log({
      event: 'import_mapping_updated',
      module: 'imports',
      recordId: updated.id,
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      newValue: { batchCode: updated.batchCode, ...analysis.stats },
      ipAddress: params.ipAddress || '',
    });

    return serializeBatchDTO(updated, []);
  },

  async confirmImport(params: {
    batchId: string;
    existingAction: 'merge_empty' | 'skip_existing';
    includePossibleDuplicates: boolean;
    idempotencyKey?: string;
    actor: PublicUserDTO;
    ipAddress?: string;
  }): Promise<ImportBatchDTO> {
    const batch = await prisma.importBatch.findUnique({
      where: { id: params.batchId },
      include: { sheet: true, product: true },
    });
    if (!batch) throw Object.assign(new Error('Import batch not found.'), { status: 404 });
    this.assertCanAccessBatch(batch, params.actor);

    // Prevent accidental double confirmation
    if (
      batch.status === 'confirmed' ||
      batch.status === 'allocation_pending' ||
      batch.status === 'allocation_completed'
    ) {
      return this.getBatchDetail(batch.id, params.actor);
    }

    if (params.idempotencyKey) {
      const existingByKey = await prisma.importBatch.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existingByKey) {
        if (existingByKey.id === batch.id && existingByKey.confirmedAt) {
          return this.getBatchDetail(batch.id, params.actor);
        }
        if (existingByKey.id !== batch.id) {
          throw Object.assign(new Error('Idempotency key was already used by another import batch.'), { status: 409 });
        }
      }
    }

    const previewRows = safeJsonParse<PreviewRow[]>(batch.previewRowsJson, []);
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);

    let added = 0;
    let matchedExisting = 0;
    let updatedExisting = 0;
    let skipped = 0;
    let failed = 0;
    const errorDetails: string[] = [];

    try {
      await prisma.$transaction(async (tx) => {
        // Re-check status inside transaction for race safety
        const freshBatch = await tx.importBatch.findUnique({ where: { id: batch.id } });
        if (!freshBatch) throw new Error('Import batch not found.');
        if (['confirmed', 'allocation_pending', 'allocation_completed'].includes(freshBatch.status)) {
          return;
        }

        const tokenRows = await tx.lead.findMany({ select: { id: true, token: true } });
        const existingIds = new Set(tokenRows.map((t) => t.id));
        let maxTok = 0;
        for (const r of tokenRows) maxTok = Math.max(maxTok, tokenNumber(r.token));

        const instRows = await tx.institution.findMany({ select: { id: true, nameKey: true, institutionCode: true } });
        const instByKey = new Map(instRows.map((r) => [r.nameKey, r.id]));
        let maxInstCode = 0;
        for (const r of instRows) {
          const m = r.institutionCode.match(/(\d+)$/);
          if (m) maxInstCode = Math.max(maxInstCode, Number(m[1]));
        }

        for (const row of previewRows) {
          if (row.classification === 'invalid' || row.classification === 'in_file_duplicate') {
            skipped++;
            continue;
          }

          if (row.classification === 'possible_duplicate' && !params.includePossibleDuplicates) {
            skipped++;
            continue;
          }

          const extraEntries = Object.entries(row.extraFields || {}).filter(([, v]) => Boolean(v));
          const extraNote = extraEntries.length
            ? `Additional columns from "${batch.sheet.name}": ${extraEntries.map(([k, v]) => `${k}: ${v}`).join(' | ')}`
            : '';

          if (row.classification === 'existing_match' && row.matchedLeadId) {
            const existingLead = await tx.lead.findUnique({ where: { id: row.matchedLeadId } });
            if (!existingLead) {
              failed++;
              errorDetails.push(`Row ${row.rowNumber}: Matched lead ${row.matchedLeadId} no longer exists.`);
              continue;
            }
            matchedExisting++;

            if (params.existingAction === 'merge_empty') {
              const patch: Record<string, string | null> = {};
              const fillKeys: Array<keyof typeof row.data> = [
                'email', 'workEmail', 'institute', 'designation', 'city', 'state', 'source', 'campaign', 'value',
              ];
              for (const fk of fillKeys) {
                const cur = String((existingLead as unknown as Record<string, unknown>)[fk] || '');
                const inc = String(row.data[fk] || '');
                if (!cur && inc) patch[fk] = inc;
              }
              if (!existingLead.product && batch.product.name) {
                patch.product = batch.product.name;
                patch.productId = batch.productId;
              }
              // Preserve imported extra/unknown columns in customFieldsJson without overwriting existing values
              if (extraEntries.length > 0) {
                const existingCustom = parseCustomFieldsJson(existingLead.customFieldsJson);
                let addedCustom = false;
                for (const [k, v] of extraEntries) {
                  const normKey = normalizeFieldKey(k);
                  if (normKey && !existingCustom[normKey]) {
                    existingCustom[normKey] = v;
                    addedCustom = true;
                  }
                }
                if (addedCustom) {
                  patch.customFieldsJson = JSON.stringify(existingCustom);
                }
              }
              if (Object.keys(patch).length > 0) {
                await tx.lead.update({ where: { id: existingLead.id }, data: patch });
                updatedExisting++;
              }
              const notesToAdd: string[] = [];
              if (row.data.notes) notesToAdd.push(row.data.notes);
              if (extraNote) notesToAdd.push(extraNote);
              if (notesToAdd.length > 0) {
                await tx.activity.create({
                  data: {
                    leadId: existingLead.id,
                    at: row.data.enquiryDate || today,
                    by: params.actor.name,
                    ch: 'Imported',
                    text: `[Sheet: ${batch.sheet.name}] ${notesToAdd.join(' · ')}`,
                  },
                });
              }
            }

            // Always link central lead to this sheet without creating a duplicate Lead ID
            await tx.leadSheetReference.upsert({
              where: {
                leadId_sheetName_sheetRefId: {
                  leadId: existingLead.id,
                  sheetName: batch.sheet.name,
                  sheetRefId: `R${row.rowNumber}`,
                },
              },
              update: {
                sheetId: batch.sheetId,
                batchId: batch.id,
                source: row.data.source || '',
              },
              create: {
                leadId: existingLead.id,
                sheetId: batch.sheetId,
                batchId: batch.id,
                sheetName: batch.sheet.name,
                sheetRefId: `R${row.rowNumber}`,
                source: row.data.source || '',
                importedById: params.actor.id,
              },
            });
            continue;
          }

          // New central Lead record (or possible_duplicate explicitly approved for creation)
          const pk = phoneKey(row.data.phone);
          let leadId = pk && !existingIds.has(`L${pk}`)
            ? `L${pk}`
            : `L${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
          existingIds.add(leadId);
          const token = formatToken(++maxTok);

          const campaignId = row.data.campaign
            ? (
                await tx.campaign.upsert({
                  where: { name: row.data.campaign.trim() },
                  update: {},
                  create: { name: row.data.campaign.trim(), active: true, status: 'active' },
                })
              ).id
            : null;

          let institutionId: string | null = null;
          if (row.data.institute) {
            const trimmedInst = row.data.institute.trim();
            const instKey = normalizeInstitutionKey(trimmedInst);
            if (instKey) {
              const foundInstId = instByKey.get(instKey);
              if (foundInstId) {
                institutionId = foundInstId;
              } else {
                const institutionCode = `INS-${String(++maxInstCode).padStart(5, '0')}`;
                const createdInst = await tx.institution.create({
                  data: {
                    institutionCode,
                    name: trimmedInst,
                    nameKey: instKey,
                    city: (row.data.city || '').trim(),
                    state: (row.data.state || '').trim(),
                    status: 'active',
                    createdById: params.actor.id,
                    updatedById: params.actor.id,
                  },
                });
                instByKey.set(instKey, createdInst.id);
                institutionId = createdInst.id;
              }
            }
          }

          const activitiesToCreate: Array<{
            at: string;
            by: string;
            ownerUserId?: string | null;
            actorRole?: string;
            ch: string;
            activityType?: string;
            oldValue?: string;
            newValue?: string;
            sourceSheetId?: string | null;
            sourceSheetName?: string;
            productName?: string;
            campaignName?: string;
            sourceEventKey?: string;
            text: string;
          }> = [
            {
              at: row.data.enquiryDate || today,
              by: params.actor.name,
              ownerUserId: params.actor.id,
              actorRole: params.actor.role,
              ch: 'Imported',
              activityType: 'lead_imported',
              oldValue: '',
              newValue: batch.sheet.name,
              sourceSheetId: batch.sheetId,
              sourceSheetName: batch.sheet.name,
              productName: batch.product.name,
              campaignName: row.data.campaign || '',
              sourceEventKey: `batch:import:${batch.id}:${leadId}`,
              text: `Lead imported from sheet "${batch.sheet.name}" (Row ${row.rowNumber})`,
            },
          ];
          if (row.data.notes) {
            activitiesToCreate.push({
              at: row.data.enquiryDate || today,
              by: params.actor.name,
              ownerUserId: params.actor.id,
              actorRole: params.actor.role,
              ch: 'Imported',
              activityType: 'remarks_added',
              sourceSheetId: batch.sheetId,
              sourceSheetName: batch.sheet.name,
              productName: batch.product.name,
              campaignName: row.data.campaign || '',
              text: row.data.notes,
            });
          }
          if (extraNote) {
            activitiesToCreate.push({
              at: row.data.enquiryDate || today,
              by: params.actor.name,
              ownerUserId: params.actor.id,
              actorRole: params.actor.role,
              ch: 'Imported',
              activityType: 'remarks_added',
              sourceSheetId: batch.sheetId,
              sourceSheetName: batch.sheet.name,
              productName: batch.product.name,
              campaignName: row.data.campaign || '',
              text: extraNote,
            });
          }

          const customFieldsMap: Record<string, string> = {};
          for (const [k, v] of extraEntries) {
            const normKey = normalizeFieldKey(k);
            if (normKey && v) customFieldsMap[normKey] = v;
          }

          await tx.lead.create({
            data: {
              id: leadId,
              token,
              name: row.data.name || '(no name)',
              phone: row.data.phone || '',
              email: row.data.email || '',
              workEmail: row.data.workEmail || '',
              institute: row.data.institute || '',
              institutionId,
              designation: row.data.designation || '',
              city: row.data.city || '',
              state: row.data.state || '',
              source: row.data.source || '',
              campaign: row.data.campaign || '',
              campaignId,
              product: batch.product.name,
              productId: batch.productId,
              owner: '',
              status: 'New',
              enquiryDate: (row.data.enquiryDate || today).slice(0, 10),
              enquiry: row.data.notes || '',
              customFieldsJson: JSON.stringify(customFieldsMap),
              version: 1,
              nextFollowUp: '',
              value: row.data.value || '',
              lastContact: '',
              approvalStatus: 'approved',
              activities: { create: activitiesToCreate },
            },
          });

          await tx.leadSheetReference.create({
            data: {
              leadId,
              sheetId: batch.sheetId,
              batchId: batch.id,
              sheetName: batch.sheet.name,
              sheetRefId: `R${row.rowNumber}`,
              source: row.data.source || '',
              importedById: params.actor.id,
            },
          });

          added++;
        }

        const totalEligible = added + matchedExisting;
        const nextStatus = totalEligible > 0 ? 'allocation_pending' : 'confirmed';
        const confirmResult = {
          added,
          matchedExisting,
          updatedExisting,
          skipped,
          failed,
          totalEligible,
          existingAction: params.existingAction,
          includePossibleDuplicates: params.includePossibleDuplicates,
          errorDetails: errorDetails.slice(0, 20),
          confirmedAt: new Date().toISOString(),
        };

        await tx.importBatch.update({
          where: { id: batch.id },
          data: {
            status: nextStatus,
            confirmedById: params.actor.id,
            confirmedByName: params.actor.name,
            confirmedAt: new Date(),
            idempotencyKey: params.idempotencyKey || `${batch.id}-confirmed`,
            confirmResultJson: JSON.stringify(confirmResult),
            errorMessage: '',
          },
        });

        await tx.sheet.update({
          where: { id: batch.sheetId },
          data: {
            importStatus: nextStatus,
            status: batch.sheet.status === 'draft' ? 'submitted' : batch.sheet.status,
            previousStatus: batch.sheet.status,
            submittedRows: totalEligible,
          },
        });

        await tx.sheetHistoryEvent.create({
          data: {
            sheetId: batch.sheetId,
            event: 'submitted',
            fromStatus: batch.sheet.status,
            toStatus: batch.sheet.status === 'draft' ? 'submitted' : batch.sheet.status,
            actorUserId: params.actor.id,
            actorName: params.actor.name,
            actorEmail: params.actor.email,
            actorRole: params.actor.role,
            note: `Confirmed import ${batch.batchCode}: ${added} new lead(s), ${matchedExisting} matched existing, ${skipped} skipped.`,
          },
        });
      });
    } catch (err) {
      await prisma.importBatch.update({
        where: { id: batch.id },
        data: { status: 'import_failed', errorMessage: (err as Error).message },
      });
      await prisma.sheet.update({
        where: { id: batch.sheetId },
        data: { importStatus: 'import_failed' },
      });
      await auditService.log({
        event: 'import_confirmation_failed',
        module: 'imports',
        recordId: batch.id,
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        reason: (err as Error).message,
        ipAddress: params.ipAddress || '',
      });
      throw Object.assign(new Error(`Import confirmation failed safely: ${(err as Error).message}`), { status: 500 });
    }

    await auditService.log({
      event: 'import_confirmed',
      module: 'imports',
      recordId: batch.id,
      actorUserId: params.actor.id,
      actorEmail: params.actor.email,
      newValue: {
        batchCode: batch.batchCode,
        sheetCode: batch.sheet.sheetCode,
        product: batch.product.name,
        added,
        matchedExisting,
        updatedExisting,
        skipped,
        failed,
      },
      ipAddress: params.ipAddress || '',
    });

    return this.getBatchDetail(batch.id, params.actor);
  },

  async allocateLeads(params: {
    batchId: string;
    mode: 'single' | 'round_robin' | 'custom_counts' | 'manual';
    leadIds: string[];
    employeeIds?: string[];
    customCounts?: Array<{ employeeId: string; count: number }>;
    manualAssignments?: Array<{ leadId: string; employeeId: string }>;
    allowReassign?: boolean;
    note?: string;
    actor: PublicUserDTO;
    ipAddress?: string;
  }): Promise<ImportBatchDTO> {
    const batch = await prisma.importBatch.findUnique({
      where: { id: params.batchId },
      include: { sheet: true, product: true },
    });
    if (!batch) throw Object.assign(new Error('Import batch not found.'), { status: 404 });
    this.assertCanAccessBatch(batch, params.actor);

    if (!['confirmed', 'allocation_pending', 'allocation_completed', 'allocation_failed'].includes(batch.status)) {
      throw Object.assign(new Error('Confirm the import before allocating leads.'), { status: 409 });
    }

    await allocationService.allocateSheetLeads({
      sheetId: batch.sheetId,
      batchId: batch.id,
      mode: params.mode,
      leadIds: params.leadIds,
      employeeIds: params.employeeIds,
      customCounts: params.customCounts,
      manualAssignments: params.manualAssignments,
      allowReassign: params.allowReassign,
      note: params.note,
      actor: params.actor,
      ipAddress: params.ipAddress,
    });

    return this.getBatchDetail(batch.id, params.actor);
  },

  assertCanAccessBatch(batch: { uploadedById: string; uploadedByRole: string }, actor: PublicUserDTO) {
    if (actor.role === 'super_admin') return;
    if (actor.role === 'marketing_manager') {
      if (batch.uploadedById === actor.id || batch.uploadedByRole === 'marketing_manager' || batch.uploadedByRole === 'super_admin') {
        return;
      }
    }
    throw Object.assign(new Error('You do not have permission to access this import batch.'), { status: 403 });
  },

  async listBatches(actor: PublicUserDTO): Promise<ImportBatchDTO[]> {
    const where =
      actor.role === 'super_admin'
        ? {}
        : {
            OR: [
              { uploadedById: actor.id },
              { uploadedByRole: 'marketing_manager' },
              { uploadedByRole: 'super_admin' },
            ],
          };

    const rows = await prisma.importBatch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        sheet: { select: { sheetCode: true, name: true } },
        product: { select: { name: true } },
        allocations: {
          include: { lead: { select: { token: true, name: true } } },
          orderBy: { assignedAt: 'desc' },
          take: 50,
        },
      },
    });
    return rows.map((r) => serializeBatchDTO(r, []));
  },

  async getBatchDetail(id: string, actor: PublicUserDTO): Promise<ImportBatchDTO> {
    const row = await prisma.importBatch.findUnique({
      where: { id },
      include: {
        sheet: { select: { sheetCode: true, name: true } },
        product: { select: { name: true } },
        allocations: {
          include: { lead: { select: { token: true, name: true } } },
          orderBy: { assignedAt: 'desc' },
        },
      },
    });
    if (!row) throw Object.assign(new Error('Import batch not found.'), { status: 404 });
    this.assertCanAccessBatch(row, actor);
    const eligible = ['confirmed', 'allocation_pending', 'allocation_completed', 'allocation_failed'].includes(row.status)
      ? await getEligibleLeadsForSheet(row.sheetId)
      : [];
    return serializeBatchDTO(row, eligible);
  },

  async getOriginalFileForDownload(id: string, actor: PublicUserDTO): Promise<{ filename: string; path: string; mimeType: string }> {
    const batch = await prisma.importBatch.findUnique({ where: { id } });
    if (!batch) throw Object.assign(new Error('Import batch not found.'), { status: 404 });
    this.assertCanAccessBatch(batch, actor);
    const filePath = resolveSafeUploadPath(batch.fileStorageRef);
    if (!fs.existsSync(filePath)) {
      throw Object.assign(new Error('Original file is no longer available on disk.'), { status: 404 });
    }
    return {
      filename: batch.originalFilename.replace(/[^A-Za-z0-9._ -]/g, '_'),
      path: filePath,
      mimeType: batch.fileMimeType || 'application/octet-stream',
    };
  },
};
