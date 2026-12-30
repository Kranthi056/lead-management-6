import * as React from 'react';
import {
  Archive,
  CheckCircle2,
  Columns3,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { columnsApi, type LeadColumnConfig } from '@/src/services/columnsApi';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';

interface ColumnManagementSectionProps {
  isAdmin: boolean;
  onColumnsChanged?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DATA_TYPE_OPTIONS = [
  { value: 'text', label: 'Text' },
  { value: 'tel', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' },
  { value: 'textarea', label: 'Long text' },
];

function toFieldKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function ColumnManagementSection({
  isAdmin,
  onColumnsChanged,
  onNotify,
}: ColumnManagementSectionProps) {
  const [columns, setColumns] = React.useState<LeadColumnConfig[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [showArchived, setShowArchived] = React.useState(false);

  const [newName, setNewName] = React.useState('');
  const [newKey, setNewKey] = React.useState('');
  const [newType, setNewType] = React.useState('text');
  const [newShowInTable, setNewShowInTable] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const list = await columnsApi.list({
        includeArchived: isAdmin,
        includePendingDetected: isAdmin,
      });
      setColumns(list);
    } catch (err) {
      onNotify((err as Error).message || 'Could not load column settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onNotify]);

  React.useEffect(() => {
    load();
  }, [load]);

  const notifyAndSync = async (msg: string) => {
    onNotify(msg);
    await load();
    onColumnsChanged?.();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) {
      onNotify('Enter a column display name (at least 2 characters).', 'error');
      return;
    }
    const key = toFieldKey(newKey || newName);
    if (!key) {
      onNotify('Provide a valid internal identifier.', 'error');
      return;
    }
    setCreating(true);
    try {
      await columnsApi.create({
        displayName: newName.trim(),
        fieldKey: key,
        dataType: newType,
        isActive: true,
        showInAllLeads: newShowInTable,
      });
      setNewName('');
      setNewKey('');
      setNewType('text');
      setNewShowInTable(true);
      await notifyAndSync(`Added column "${newName.trim()}".`);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (
    col: LeadColumnConfig,
    patch: Parameters<typeof columnsApi.update>[1],
    msg: string,
  ) => {
    setBusyId(col.id);
    try {
      await columnsApi.update(col.id, patch);
      await notifyAndSync(msg);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (col: LeadColumnConfig) => {
    setBusyId(col.id);
    try {
      await columnsApi.archive(col.id);
      await notifyAndSync(
        `Archived column "${col.displayName}". Existing lead values remain preserved.`,
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const pendingDetected = columns.filter(
    (c) => !c.isArchived && c.sourceStatus === 'detected_pending',
  );
  const managedColumns = columns.filter(
    (c) => c.sourceStatus !== 'detected_pending' && (showArchived || !c.isArchived),
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Columns3 className="w-4 h-4 text-[var(--color-brand)]" />
              All Leads Column Management
            </CardTitle>
            <CardDescription>
              Configure visible columns, add custom lead fields, and review newly detected columns from uploaded sheets. Archiving a column never deletes existing lead values.
            </CardDescription>
          </div>
          {isAdmin && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show archived
            </label>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Pending auto-detected imported fields */}
        {isAdmin && pendingDetected.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 uppercase tracking-wide">
              <Sparkles className="w-4 h-4" />
              Newly Detected Columns From Uploaded Sheets ({pendingDetected.length})
            </div>
            <div className="divide-y divide-amber-200/60 bg-white rounded-lg border border-amber-200/80">
              {pendingDetected.map((col) => (
                <div
                  key={col.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {col.displayName}{' '}
                      <span className="font-mono text-[11px] font-normal text-slate-500">
                        ({col.fieldKey})
                      </span>
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Type: {col.dataType} · Detected from sheet{' '}
                      <b className="text-slate-700">{col.detectedFromSheetName || 'Unknown'}</b>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      disabled={busyId === col.id}
                      onClick={() =>
                        handleUpdate(
                          col,
                          {
                            sourceStatus: 'detected_approved',
                            isActive: true,
                            showInAllLeads: true,
                          },
                          `Activated "${col.displayName}" for All Leads.`,
                        )
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Activate in All Leads
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === col.id}
                      onClick={() => handleArchive(col)}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Add Custom Column Form */}
        {isAdmin && (
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <FieldLabel className="lg:col-span-2">
              <span>New Custom Column Name</span>
              <Input
                value={newName}
                onChange={(e) => {
                  const v = e.target.value;
                  setNewName(v);
                  if (!newKey || newKey === toFieldKey(newName)) {
                    setNewKey(toFieldKey(v));
                  }
                }}
                placeholder="e.g. Accreditation Cycle"
              />
            </FieldLabel>
            <FieldLabel>
              <span>Internal Key</span>
              <Input
                value={newKey}
                onChange={(e) => setNewKey(toFieldKey(e.target.value))}
                placeholder="accreditation_cycle"
                className="font-mono"
              />
            </FieldLabel>
            <FieldLabel>
              <span>Data Type</span>
              <SelectNative value={newType} onChange={(e) => setNewType(e.target.value)}>
                {DATA_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectNative>
            </FieldLabel>
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={newShowInTable}
                  onChange={(e) => setNewShowInTable(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Show
              </label>
              <Button type="submit" size="sm" disabled={creating}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </form>
        )}

        {/* Columns Table */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading columns…</div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500 uppercase tracking-wide text-[10px]">
                  <th className="py-2.5 px-3">Display Name</th>
                  <th className="py-2.5 px-3">Internal Key</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-center">Active</th>
                  <th className="py-2.5 px-3 text-center">Show in All Leads</th>
                  {isAdmin && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {managedColumns.map((col) => (
                  <tr key={col.id} className={col.isArchived ? 'bg-slate-50/70 opacity-70' : ''}>
                    <td className="py-2 px-3 font-medium text-slate-900">
                      {col.displayName}
                      {col.isArchived && (
                        <span className="ml-2 text-[10px] font-semibold text-slate-500 uppercase">
                          Archived
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500">{col.fieldKey}</td>
                    <td className="py-2 px-3 text-slate-600 capitalize">
                      {col.isCore
                        ? 'Core'
                        : col.sourceStatus === 'detected_approved'
                          ? 'Imported'
                          : 'Custom'}
                    </td>
                    <td className="py-2 px-3 text-slate-600 capitalize">{col.dataType}</td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={col.isActive}
                        disabled={!isAdmin || col.isArchived || busyId === col.id || col.fieldKey === 'name'}
                        onChange={(e) =>
                          handleUpdate(
                            col,
                            { isActive: e.target.checked },
                            `${col.displayName} ${e.target.checked ? 'activated' : 'deactivated'}.`,
                          )
                        }
                        className="rounded border-slate-300 cursor-pointer disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={col.showInAllLeads}
                        disabled={!isAdmin || col.isArchived || !col.isActive || busyId === col.id}
                        onChange={(e) =>
                          handleUpdate(
                            col,
                            { showInAllLeads: e.target.checked },
                            `${col.displayName} ${e.target.checked ? 'shown' : 'hidden'} in All Leads.`,
                          )
                        }
                        className="rounded border-slate-300 cursor-pointer disabled:cursor-not-allowed"
                      />
                    </td>
                    {isAdmin && (
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        {col.isArchived ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === col.id}
                            onClick={() =>
                              handleUpdate(
                                col,
                                { isArchived: false, isActive: true, showInAllLeads: true },
                                `Restored column "${col.displayName}".`,
                              )
                            }
                          >
                            <RotateCcw className="w-3 h-3" /> Restore
                          </Button>
                        ) : col.fieldKey !== 'name' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === col.id}
                            onClick={() => handleArchive(col)}
                            title="Archive column without deleting lead values"
                          >
                            <Archive className="w-3 h-3" /> Archive
                          </Button>
                        ) : (
                          <span className="text-[10px] text-slate-400">Primary</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
