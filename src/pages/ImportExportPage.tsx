import * as React from 'react';
import * as XLSX from 'xlsx';
import { Copy, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { LEADDESK_CONFIG, STATUS_NAMES } from '@/src/lib/config';
import type { AppSettings, Lead, Product } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import { ManagedImportWorkflow } from '@/src/components/imports/ManagedImportWorkflow';
import {
  autoMapColumns,
  buildImportRecords,
  detectBestHeader,
  exportLeads,
  readPastedTSV,
  readWorkbookFile,
} from '@/src/lib/excel';
import { findDuplicates, fmtD, today, uniqueValues } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';

interface ImportExportPageProps {
  leads: Lead[];
  settings: AppSettings;
  owners: string[];
  currentUser: string;
  role?: UserRole;
  products?: Product[];
  fileInputTriggerRef?: React.MutableRefObject<(() => void) | null>;
  onImport: (
    records: ReturnType<typeof buildImportRecords>,
    mode: 'merge' | 'skip',
  ) => Promise<{ added: number; merged: number; skipped: number; failed: number }>;
  onDataChanged?: () => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ImportExportPage({
  leads,
  settings,
  owners,
  currentUser,
  role,
  products = [],
  fileInputTriggerRef,
  onImport,
  onDataChanged,
  onNotify,
}: ImportExportPageProps) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const step2Ref = React.useRef<HTMLDivElement>(null);

  const [pasteText, setPasteText] = React.useState('');
  const [wb, setWb] = React.useState<XLSX.WorkBook | null>(null);
  const [sourceName, setSourceName] = React.useState('');
  const [sheet, setSheet] = React.useState('');
  const [rows, setRows] = React.useState<unknown[][]>([]);
  const [headerIdx, setHeaderIdx] = React.useState(0);
  const [heads, setHeads] = React.useState<string[]>([]);
  const [colMap, setColMap] = React.useState<Record<string, number | undefined>>({});
  const [defaults, setDefaults] = React.useState({
    source: '',
    product: '',
    campaign: '',
    owner: currentUser || '',
    status: 'New',
    enquiryDate: today(),
  });
  const [dupMode, setDupMode] = React.useState<'merge' | 'skip'>('merge');
  const [importing, setImporting] = React.useState(false);
  const [resultMsg, setResultMsg] = React.useState('');
  const [exportMsg, setExportMsg] = React.useState('');

  React.useEffect(() => {
    if (fileInputTriggerRef) {
      fileInputTriggerRef.current = () => fileRef.current?.click();
    }
  }, [fileInputTriggerRef]);

  const applySheet = (workbook: XLSX.WorkBook, sheetName: string, fileName: string, overrideHeader?: number) => {
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: '',
      raw: true,
    });
    const hi = overrideHeader !== undefined ? overrideHeader : detectBestHeader(rawRows);
    const { heads: h, map } = autoMapColumns(rawRows, hi);
    const isFB =
      /facebook|fb|meta|lead/i.test(fileName) ||
      h.some((x) => /ad_name|adset|campaign_name|form_name/.test(x));

    setSheet(sheetName);
    setRows(rawRows);
    setHeaderIdx(hi);
    setHeads(h);
    setColMap(map);
    setDefaults((prev) => ({
      ...prev,
      source: isFB ? 'Facebook / Instagram ads' : prev.source,
      owner: currentUser || prev.owner,
      enquiryDate: today(),
    }));
    setResultMsg('');
  };

  const startWorkbook = (workbook: XLSX.WorkBook, name: string) => {
    setWb(workbook);
    setSourceName(name);
    applySheet(workbook, workbook.SheetNames[0], name);
    setTimeout(() => step2Ref.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const workbook = await readWorkbookFile(file);
      startWorkbook(workbook, file.name);
    } catch (err) {
      onNotify((err as Error).message || 'Could not read this file.', 'error');
    }
  };

  const handlePaste = () => {
    if (!pasteText.trim()) {
      onNotify('Paste some rows first.', 'error');
      return;
    }
    try {
      const workbook = readPastedTSV(pasteText);
      startWorkbook(workbook, 'pasted rows');
    } catch (err) {
      onNotify((err as Error).message || 'Could not parse pasted rows.', 'error');
    }
  };

  const records = React.useMemo(() => {
    if (!wb || !rows.length) return [];
    return buildImportRecords(rows, headerIdx, colMap, defaults, currentUser);
  }, [wb, rows, headerIdx, colMap, defaults, currentUser]);

  const dupCount = React.useMemo(
    () => records.filter((r) => findDuplicates(leads, r, '').length > 0).length,
    [records, leads],
  );

  const importFields = React.useMemo(
    () => [
      ...LEADDESK_CONFIG.fields.filter((f) => f.import !== false).map((f) => [f.key, f.label] as const),
      ['notes', 'Remarks / notes'] as const,
    ],
    [],
  );

  const runImport = async () => {
    if (!records.length) {
      onNotify('Nothing to import.', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await onImport(records, dupMode);
      const summary = `Import finished: ${res.added} added, ${res.merged} merged into existing leads, ${res.skipped} skipped${res.failed ? `, ${res.failed} failed` : ''}.`;
      setResultMsg(summary);
      onNotify('Import finished.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const doExport = async (fmt: 'xlsx' | 'csv' | 'copy') => {
    try {
      const msg = await exportLeads(leads, fmt, settings.followUpGapDays);
      setExportMsg(msg);
      onNotify(msg);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  // Phase 2B/2C/2D workflow is strictly enabled for Super Admin & Marketing Manager only.
  // SEO Manager keeps the existing legacy Import/Export workflow untouched.
  const useManagedWorkflow = role === 'super_admin' || role === 'marketing_manager';

  if (useManagedWorkflow) {
    return (
      <div className="space-y-5 animate-fade-in">
        <ManagedImportWorkflow
          role={role}
          products={products}
          fileInputTriggerRef={fileInputTriggerRef}
          onDataChanged={onDataChanged || (() => {})}
          onNotify={onNotify}
        />

        <Card>
          <CardHeader>
            <CardTitle>Export leads</CardTitle>
            <CardDescription>
              Downloads every lead with all fields and the full call history. To export a filtered subset, use “Export this list” on the All leads tab.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => doExport('xlsx')}>
                <FileSpreadsheet className="w-4 h-4" />
                Download Excel (.xlsx)
              </Button>
              <Button variant="outline" onClick={() => doExport('csv')}>
                <Download className="w-4 h-4" />
                Download CSV
              </Button>
              <Button variant="outline" onClick={() => doExport('copy')}>
                <Copy className="w-4 h-4" />
                Copy to clipboard
              </Button>
            </div>
            {exportMsg && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {exportMsg}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Import leads from Excel or CSV</CardTitle>
            <CardDescription>
              Facebook / Instagram lead-ad downloads, website form exports, or any executive’s tracking sheet. Duplicates (same phone or email) are detected automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldLabel>
              <span>Choose a file (.xlsx, .xlsm, .xls, .csv)</span>
              <div className="flex items-center gap-2 pt-0.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xlsm,.xls,.csv"
                  onChange={handleFile}
                  className="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100 cursor-pointer"
                />
              </div>
            </FieldLabel>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>or</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <FieldLabel>
              <span>Paste rows copied from Excel (include the header row)</span>
              <Textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Name\tPhone\tEmail\tInstitute...'}
                className="font-mono text-xs"
              />
            </FieldLabel>
            <div className="flex justify-end">
              <Button variant="outline" onClick={handlePaste}>
                <Upload className="w-4 h-4" />
                Read pasted rows
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Export leads</CardTitle>
            <CardDescription>
              Downloads every lead with all fields and the full call history. To export a filtered subset, use “Export this list” on the All leads tab.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => doExport('xlsx')}>
                <FileSpreadsheet className="w-4 h-4" />
                Download Excel (.xlsx)
              </Button>
              <Button variant="outline" onClick={() => doExport('csv')}>
                <Download className="w-4 h-4" />
                Download CSV
              </Button>
              <Button variant="outline" onClick={() => doExport('copy')}>
                <Copy className="w-4 h-4" />
                Copy to clipboard
              </Button>
            </div>
            {exportMsg && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {exportMsg}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Step 2: Column Mapping */}
      {wb && (
        <div ref={step2Ref}>
          <Card>
            <CardHeader>
              <CardTitle>Match the columns</CardTitle>
              <CardDescription>
                {sourceName}: {Math.max(0, rows.length - headerIdx - 1)} rows found. Columns were matched automatically; verify them below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {wb.SheetNames.length > 1 && (
                  <FieldLabel>
                    <span>Sheet</span>
                    <SelectNative
                      value={sheet}
                      onChange={(e) => applySheet(wb, e.target.value, sourceName)}
                    >
                      {wb.SheetNames.map((sn) => (
                        <option key={sn} value={sn}>
                          {sn}
                        </option>
                      ))}
                    </SelectNative>
                  </FieldLabel>
                )}
                <FieldLabel>
                  <span>Header row</span>
                  <SelectNative
                    value={String(headerIdx)}
                    onChange={(e) => applySheet(wb, sheet, sourceName, Number(e.target.value))}
                  >
                    <option value="-1">No header row</option>
                    {rows.slice(0, 20).map((r, i) => (
                      <option key={i} value={String(i)}>
                        Row {i + 1}: {r.filter(Boolean).slice(0, 3).join(', ').slice(0, 40)}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                  Which column holds each field?
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {importFields.map(([k, label]) => (
                    <FieldLabel key={k}>
                      <span>{label}</span>
                      <SelectNative
                        value={colMap[k] !== undefined ? String(colMap[k]) : ''}
                        onChange={(e) =>
                          setColMap((prev) => ({
                            ...prev,
                            [k]: e.target.value === '' ? undefined : Number(e.target.value),
                          }))
                        }
                      >
                        <option value="">— not in file —</option>
                        {heads.map((h, c) => (
                          <option key={c} value={String(c)}>
                            {h}
                          </option>
                        ))}
                      </SelectNative>
                    </FieldLabel>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                  Default values (used when the file has no matching column)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <FieldLabel>
                    <span>Source</span>
                    <SelectNative
                      value={defaults.source}
                      onChange={(e) => setDefaults((d) => ({ ...d, source: e.target.value }))}
                    >
                      <option value="">—</option>
                      {settings.sources.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </SelectNative>
                  </FieldLabel>
                  <FieldLabel>
                    <span>Product</span>
                    <SelectNative
                      value={defaults.product}
                      onChange={(e) => setDefaults((d) => ({ ...d, product: e.target.value }))}
                    >
                      <option value="">—</option>
                      {settings.products.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </SelectNative>
                  </FieldLabel>
                  <FieldLabel>
                    <span>Campaign</span>
                    <Input
                      list="imp-camp-dl"
                      value={defaults.campaign}
                      onChange={(e) => setDefaults((d) => ({ ...d, campaign: e.target.value }))}
                    />
                    <datalist id="imp-camp-dl">
                      {uniqueValues(leads, 'campaign', settings.campaigns).map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </FieldLabel>
                  <FieldLabel>
                    <span>Owner</span>
                    <SelectNative
                      value={defaults.owner}
                      onChange={(e) => setDefaults((d) => ({ ...d, owner: e.target.value }))}
                    >
                      <option value="">Unassigned</option>
                      {owners.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </SelectNative>
                  </FieldLabel>
                  <FieldLabel>
                    <span>Status</span>
                    <SelectNative
                      value={defaults.status}
                      onChange={(e) => setDefaults((d) => ({ ...d, status: e.target.value }))}
                    >
                      {STATUS_NAMES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </SelectNative>
                  </FieldLabel>
                  <FieldLabel>
                    <span>Enquiry date</span>
                    <Input
                      type="date"
                      value={defaults.enquiryDate}
                      onChange={(e) => setDefaults((d) => ({ ...d, enquiryDate: e.target.value }))}
                    />
                  </FieldLabel>
                </div>
              </div>

              <FieldLabel className="max-w-xs">
                <span>If a lead already exists</span>
                <SelectNative
                  value={dupMode}
                  onChange={(e) => setDupMode(e.target.value as 'merge' | 'skip')}
                >
                  <option value="merge">Merge: add notes and fill empty fields</option>
                  <option value="skip">Skip it</option>
                </SelectNative>
              </FieldLabel>

              {resultMsg ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                  {resultMsg}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
                    <b>{records.length}</b> leads ready to import ·{' '}
                    <b>{records.length - dupCount}</b> new · <b>{dupCount}</b> already in the system
                  </div>

                  {records.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <th className="text-left px-3 py-2">Name</th>
                            <th className="text-left px-3 py-2">Phone</th>
                            <th className="text-left px-3 py-2">Email</th>
                            <th className="text-left px-3 py-2">Institute</th>
                            <th className="text-left px-3 py-2">Source</th>
                            <th className="text-left px-3 py-2">Product</th>
                            <th className="text-left px-3 py-2">Owner</th>
                            <th className="text-left px-3 py-2">Date</th>
                            <th className="text-left px-3 py-2">Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {records.slice(0, 8).map((r, i) => (
                            <tr key={i}>
                              <td className="px-3 py-2 font-medium">{r.name}</td>
                              <td className="px-3 py-2 tabular-nums">{r.phone}</td>
                              <td className="px-3 py-2">{r.email}</td>
                              <td className="px-3 py-2">{r.institute}</td>
                              <td className="px-3 py-2">{r.source}</td>
                              <td className="px-3 py-2">{r.product}</td>
                              <td className="px-3 py-2">{r.owner}</td>
                              <td className="px-3 py-2 whitespace-nowrap">{fmtD(r.enquiryDate)}</td>
                              <td className="px-3 py-2 max-w-[180px] truncate">
                                {r.notes[0]?.text || ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="text-xs text-slate-500">
                    Showing the first {Math.min(8, records.length)} records.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  variant="outline"
                  onClick={() => {
                    setWb(null);
                    setResultMsg('');
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={runImport} disabled={importing || !records.length}>
                  {importing ? 'Importing…' : 'Import'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
