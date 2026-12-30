import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCode2,
  History,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { Product } from '@/src/lib/types';
import {
  TEMPLATE_DATA_TYPES,
  TEMPLATE_VALIDATION_RULES,
  templatesApi,
  type SheetTemplate,
  type TemplateDataType,
  type TemplateFieldConfig,
} from '@/src/services/templatesApi';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';

interface TemplatesPageProps {
  products: Product[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DEFAULT_TEMPLATE_FIELDS: TemplateFieldConfig[] = [
  {
    fieldName: 'Name',
    fieldKey: 'name',
    displayName: 'Name',
    dataType: 'text',
    required: true,
    validationRule: 'non_empty',
    columnOrder: 1,
    active: true,
  },
  {
    fieldName: 'Phone Number',
    fieldKey: 'phone',
    displayName: 'Phone Number',
    dataType: 'tel',
    required: false,
    validationRule: 'phone',
    columnOrder: 2,
    active: true,
  },
  {
    fieldName: 'Email',
    fieldKey: 'email',
    displayName: 'Email',
    dataType: 'email',
    required: false,
    validationRule: 'email',
    columnOrder: 3,
    active: true,
  },
  {
    fieldName: 'Institution Name',
    fieldKey: 'institute',
    displayName: 'Institution Name',
    dataType: 'text',
    required: false,
    validationRule: 'none',
    columnOrder: 4,
    active: true,
  },
  {
    fieldName: 'Product',
    fieldKey: 'product',
    displayName: 'Product',
    dataType: 'text',
    required: false,
    validationRule: 'none',
    columnOrder: 5,
    active: true,
  },
  {
    fieldName: 'Campaign',
    fieldKey: 'campaign',
    displayName: 'Campaign',
    dataType: 'text',
    required: false,
    validationRule: 'none',
    columnOrder: 6,
    active: true,
  },
  {
    fieldName: 'Source',
    fieldKey: 'source',
    displayName: 'Source',
    dataType: 'text',
    required: false,
    validationRule: 'none',
    columnOrder: 7,
    active: true,
  },
  {
    fieldName: 'Enquiry',
    fieldKey: 'enquiry',
    displayName: 'Enquiry',
    dataType: 'textarea',
    required: false,
    validationRule: 'none',
    columnOrder: 8,
    active: true,
  },
  {
    fieldName: 'Status',
    fieldKey: 'status',
    displayName: 'Status',
    dataType: 'select',
    required: false,
    validationRule: 'none',
    columnOrder: 9,
    active: true,
  },
];

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'bg-slate-100 text-slate-700 border-slate-300' },
  pending_approval: {
    label: 'Pending Approval',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved: {
    label: 'Approved',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  rejected: { label: 'Rejected', className: 'bg-red-50 text-red-700 border-red-200' },
  inactive: { label: 'Inactive', className: 'bg-slate-100 text-slate-500 border-slate-200' },
};

function normalizeKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusPill({ status }: { status: string }) {
  const meta = STATUS_BADGE[status] || {
    label: status,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function TemplatesPage({ products, onNotify }: TemplatesPageProps) {
  const [tab, setTab] = React.useState<'all' | 'pending' | 'editor'>('all');
  const [templates, setTemplates] = React.useState<SheetTemplate[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [filterProductId, setFilterProductId] = React.useState('');
  const [filterStatus, setFilterStatus] = React.useState('');

  // Editor state
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [tplName, setTplName] = React.useState('');
  const [tplDesc, setTplDesc] = React.useState('');
  const [tplProductId, setTplProductId] = React.useState('');
  const [tplChangeSummary, setTplChangeSummary] = React.useState('');
  const [tplFields, setTplFields] = React.useState<TemplateFieldConfig[]>(DEFAULT_TEMPLATE_FIELDS);
  const [saving, setSaving] = React.useState(false);

  // Details & Approval drawer
  const [detailTemplate, setDetailTemplate] = React.useState<SheetTemplate | null>(null);
  const [reviewNote, setReviewNote] = React.useState('');
  const [reviewBusy, setReviewBusy] = React.useState(false);

  const loadTemplates = React.useCallback(async () => {
    setLoading(true);
    try {
      const list = await templatesApi.list();
      setTemplates(list);
      setDetailTemplate((prev) =>
        prev ? list.find((t) => t.id === prev.id) || prev : null,
      );
    } catch (err) {
      onNotify((err as Error).message || 'Could not load templates.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  React.useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const activeProducts = React.useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );

  const pendingTemplates = React.useMemo(
    () =>
      templates.filter(
        (t) =>
          t.latestVersion?.status === 'pending_approval' || t.status === 'pending_approval',
      ),
    [templates],
  );

  const filteredTemplates = React.useMemo(() => {
    const base = tab === 'pending' ? pendingTemplates : templates;
    return base.filter((t) => {
      if (filterProductId && (t.productId || '__global') !== filterProductId) return false;
      if (filterStatus && t.status !== filterStatus) return false;
      return true;
    });
  }, [tab, pendingTemplates, templates, filterProductId, filterStatus]);

  const openCreate = () => {
    setEditingId(null);
    setTplName('');
    setTplDesc('');
    setTplProductId('');
    setTplChangeSummary('Initial draft version');
    setTplFields(DEFAULT_TEMPLATE_FIELDS.map((f, idx) => ({ ...f, columnOrder: idx + 1 })));
    setTab('editor');
  };

  const openEdit = (t: SheetTemplate) => {
    const baseVer = t.latestVersion || t.activeVersion;
    setEditingId(t.id);
    setTplName(t.name);
    setTplDesc(t.description || '');
    setTplProductId(t.productId || '');
    setTplChangeSummary(
      baseVer && baseVer.status === 'approved'
        ? `Update creating Version ${t.latestVersionNumber + 1}`
        : baseVer?.changeSummary || '',
    );
    setTplFields(
      baseVer?.fields?.length
        ? baseVer.fields.map((f, idx) => ({ ...f, columnOrder: idx + 1 }))
        : DEFAULT_TEMPLATE_FIELDS.map((f, idx) => ({ ...f, columnOrder: idx + 1 })),
    );
    setTab('editor');
  };

  const updateField = (idx: number, patch: Partial<TemplateFieldConfig>) => {
    setTplFields((prev) =>
      prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    );
  };

  const addFieldRow = () => {
    setTplFields((prev) => [
      ...prev,
      {
        fieldName: '',
        fieldKey: '',
        displayName: '',
        dataType: 'text',
        required: false,
        validationRule: 'none',
        columnOrder: prev.length + 1,
        active: true,
      },
    ]);
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    setTplFields((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((f, i) => ({ ...f, columnOrder: i + 1 }));
    });
  };

  const removeField = (idx: number) => {
    setTplFields((prev) =>
      prev.filter((_, i) => i !== idx).map((f, i) => ({ ...f, columnOrder: i + 1 })),
    );
  };

  const handleSaveTemplate = async (submitImmediately = false) => {
    if (tplName.trim().length < 2) {
      onNotify('Template name must be at least 2 characters.', 'error');
      return;
    }
    const cleanedFields = tplFields.map((f, idx) => {
      const fieldName = f.fieldName.trim() || f.displayName.trim();
      return {
        ...f,
        fieldName,
        displayName: f.displayName.trim() || fieldName,
        fieldKey: normalizeKey(f.fieldKey || fieldName),
        columnOrder: idx + 1,
      };
    });

    if (cleanedFields.length === 0) {
      onNotify('Add at least one field to the template.', 'error');
      return;
    }

    const seen = new Set<string>();
    for (let i = 0; i < cleanedFields.length; i++) {
      const f = cleanedFields[i];
      if (!f.fieldName || !f.fieldKey) {
        onNotify(`Field #${i + 1} needs a valid name and internal identifier.`, 'error');
        return;
      }
      if (seen.has(f.fieldKey)) {
        onNotify(`Duplicate internal field identifier "${f.fieldKey}" is not allowed.`, 'error');
        return;
      }
      seen.add(f.fieldKey);
    }

    setSaving(true);
    try {
      let saved: SheetTemplate;
      if (editingId) {
        saved = await templatesApi.update(editingId, {
          name: tplName.trim(),
          description: tplDesc.trim(),
          productId: tplProductId || null,
          changeSummary: tplChangeSummary.trim(),
          fields: cleanedFields,
        });
      } else {
        saved = await templatesApi.create({
          name: tplName.trim(),
          description: tplDesc.trim(),
          productId: tplProductId || null,
          changeSummary: tplChangeSummary.trim() || 'Initial draft version',
          fields: cleanedFields,
        });
      }

      if (submitImmediately) {
        saved = await templatesApi.submit(saved.id, tplChangeSummary.trim());
        onNotify(`"${saved.name}" submitted for approval.`);
      } else {
        onNotify(
          editingId
            ? `Template "${saved.name}" saved as draft.`
            : `Template "${saved.name}" created (Version 1 Draft).`,
        );
      }

      await loadTemplates();
      setDetailTemplate(saved);
      setTab('all');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async (t: SheetTemplate) => {
    setReviewBusy(true);
    try {
      const updated = await templatesApi.submit(t.id);
      setDetailTemplate(updated);
      await loadTemplates();
      onNotify(`"${updated.name}" (${updated.latestVersion?.versionLabel}) submitted for approval.`);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleReview = async (t: SheetTemplate, decision: 'approved' | 'rejected') => {
    if (decision === 'rejected' && reviewNote.trim().length < 3) {
      onNotify('Provide a rejection reason (at least 3 characters).', 'error');
      return;
    }
    setReviewBusy(true);
    try {
      const updated = await templatesApi.review(t.id, decision, reviewNote.trim());
      setReviewNote('');
      setDetailTemplate(updated);
      await loadTemplates();
      onNotify(
        decision === 'approved'
          ? `Approved "${updated.name}" (${updated.activeVersion?.versionLabel}). It is now available for uploads.`
          : `Rejected "${updated.name}". Reason logged.`,
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleToggleActive = async (t: SheetTemplate) => {
    const nextActive = t.status !== 'approved';
    try {
      const updated = await templatesApi.toggleActive(t.id, nextActive);
      setDetailTemplate(updated);
      await loadTemplates();
      onNotify(
        nextActive
          ? `"${updated.name}" activated for uploads.`
          : `"${updated.name}" deactivated.`,
      );
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const stats = React.useMemo(() => {
    const approved = templates.filter((t) => t.status === 'approved').length;
    const pending = pendingTemplates.length;
    const drafts = templates.filter((t) => t.status === 'draft').length;
    return { total: templates.length, approved, pending, drafts };
  }, [templates, pendingTemplates]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900">Template Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Standardize Excel/CSV upload schemas with product linkage, approval governance, and immutable version history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setTab('all')}>
            All Templates ({stats.total})
          </Button>
          <Button
            variant={tab === 'pending' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('pending')}
          >
            Approval Queue ({stats.pending})
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            Create Template
          </Button>
        </div>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Total Templates</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-medium text-emerald-700 uppercase tracking-wide">Approved &amp; Active</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.approved}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-medium text-amber-700 uppercase tracking-wide">Pending Approval</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Drafts</div>
          <div className="text-2xl font-bold text-slate-700 mt-1 tabular-nums">{stats.drafts}</div>
        </Card>
      </div>

      {tab === 'editor' ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle>{editingId ? 'Edit Template' : 'Create New Template'}</CardTitle>
              <CardDescription>
                {editingId
                  ? 'Editing an approved template branches a new Draft version so historical sheets retain their exact published schema.'
                  : 'Define fields, validation rules, and column order. New templates start as Draft until approved.'}
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setTab('all')}>
              <X className="w-3.5 h-3.5" /> Cancel
            </Button>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <FieldLabel>
                <span>Template Name <span className="text-red-500">*</span></span>
                <Input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g. NBA Workshop Lead Template"
                />
              </FieldLabel>
              <FieldLabel>
                <span>Product Association</span>
                <SelectNative
                  value={tplProductId}
                  onChange={(e) => setTplProductId(e.target.value)}
                >
                  <option value="">All Products (Global Template)</option>
                  {activeProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectNative>
              </FieldLabel>
              <FieldLabel>
                <span>Change Summary / Version Note</span>
                <Input
                  value={tplChangeSummary}
                  onChange={(e) => setTplChangeSummary(e.target.value)}
                  placeholder="Describe what changed in this version"
                />
              </FieldLabel>
            </div>

            <FieldLabel>
              <span>Description (optional)</span>
              <Input
                value={tplDesc}
                onChange={(e) => setTplDesc(e.target.value)}
                placeholder="Guidance for teams uploading with this template"
              />
            </FieldLabel>

            {/* Field Builder */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Template Fields ({tplFields.length})
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addFieldRow}>
                  <Plus className="w-3.5 h-3.5" /> Add Field
                </Button>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                      <th className="py-2 px-2 w-14">Order</th>
                      <th className="py-2 px-2 min-w-[140px]">Field Name</th>
                      <th className="py-2 px-2 min-w-[130px]">Internal Identifier</th>
                      <th className="py-2 px-2 min-w-[140px]">Display Name</th>
                      <th className="py-2 px-2 w-28">Data Type</th>
                      <th className="py-2 px-2 w-32">Validation</th>
                      <th className="py-2 px-2 w-20 text-center">Required</th>
                      <th className="py-2 px-2 w-16 text-center">Active</th>
                      <th className="py-2 px-2 w-20 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tplFields.map((f, idx) => (
                      <tr key={idx} className="border-b border-slate-100 last:border-b-0">
                        <td className="py-1.5 px-2">
                          <div className="flex items-center gap-0.5">
                            <span className="font-mono text-slate-500 w-4">{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Move up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === tplFields.length - 1}
                              className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="Move down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={f.fieldName}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              updateField(idx, {
                                fieldName: nextName,
                                ...(!f.fieldKey || f.fieldKey === normalizeKey(f.fieldName)
                                  ? { fieldKey: normalizeKey(nextName) }
                                  : {}),
                                ...(!f.displayName || f.displayName === f.fieldName
                                  ? { displayName: nextName }
                                  : {}),
                              });
                            }}
                            placeholder="Column header"
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={f.fieldKey}
                            onChange={(e) => updateField(idx, { fieldKey: normalizeKey(e.target.value) })}
                            placeholder="field_key"
                            className="h-8 text-xs font-mono"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            value={f.displayName}
                            onChange={(e) => updateField(idx, { displayName: e.target.value })}
                            placeholder="Display label"
                            className="h-8 text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <SelectNative
                            value={f.dataType}
                            onChange={(e) =>
                              updateField(idx, { dataType: e.target.value as TemplateDataType })
                            }
                            className="h-8 text-xs py-1"
                          >
                            {TEMPLATE_DATA_TYPES.map((dt) => (
                              <option key={dt.value} value={dt.value}>
                                {dt.label}
                              </option>
                            ))}
                          </SelectNative>
                        </td>
                        <td className="py-1.5 px-2">
                          <SelectNative
                            value={f.validationRule}
                            onChange={(e) => updateField(idx, { validationRule: e.target.value })}
                            className="h-8 text-xs py-1"
                          >
                            {TEMPLATE_VALIDATION_RULES.map((vr) => (
                              <option key={vr.value} value={vr.value}>
                                {vr.label}
                              </option>
                            ))}
                          </SelectNative>
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={f.required}
                            onChange={(e) => updateField(idx, { required: e.target.checked })}
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={f.active}
                            onChange={(e) => updateField(idx, { active: e.target.checked })}
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeField(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Remove field"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" onClick={() => setTab('all')} disabled={saving}>
                Cancel
              </Button>
              <Button
                variant="outline"
                onClick={() => handleSaveTemplate(false)}
                disabled={saving}
              >
                Save as Draft
              </Button>
              <Button onClick={() => handleSaveTemplate(true)} disabled={saving}>
                <Send className="w-3.5 h-3.5" />
                Save &amp; Submit for Approval
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle>
                {tab === 'pending' ? 'Templates Pending Approval' : 'All Templates'}
              </CardTitle>
              <CardDescription>
                {tab === 'pending'
                  ? 'Review submitted templates before approving them for upload workflows.'
                  : 'Only approved and active templates appear in the sheet upload selector.'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SelectNative
                value={filterProductId}
                onChange={(e) => setFilterProductId(e.target.value)}
                className="w-44 text-xs"
              >
                <option value="">All products</option>
                <option value="__global">Global only</option>
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectNative>
              {tab === 'all' && (
                <SelectNative
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-40 text-xs"
                >
                  <option value="">All statuses</option>
                  <option value="draft">Draft</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="inactive">Inactive</option>
                </SelectNative>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-500">Loading templates…</div>
            ) : filteredTemplates.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <FileCode2 className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-700">
                  {tab === 'pending' ? 'No templates awaiting approval' : 'No templates configured yet'}
                </div>
                <div className="text-xs text-slate-500">
                  {tab === 'pending'
                    ? 'Submit a draft template to review and approve it here.'
                    : 'Create your first standardized Excel/CSV upload template.'}
                </div>
                {tab === 'all' && (
                  <Button size="sm" className="mt-2" onClick={openCreate}>
                    <Plus className="w-3.5 h-3.5" /> Create Template
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-y border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4">Template</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Active Version</th>
                      <th className="py-2.5 px-3 text-right">Fields</th>
                      <th className="py-2.5 px-3 text-right">Sheets Used</th>
                      <th className="py-2.5 px-3">Updated</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTemplates.map((t) => {
                      const shownVer = t.latestVersion || t.activeVersion;
                      return (
                        <tr
                          key={t.id}
                          className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{t.name}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{t.templateCode}</div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700">
                            {t.productName || 'All Products'}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-col gap-1 items-start">
                              <StatusPill status={t.status} />
                              {t.latestVersion &&
                                t.latestVersion.status !== t.status && (
                                  <span className="text-[10px] text-amber-700 font-medium">
                                    {t.latestVersion.versionLabel}: {t.latestVersion.status.replace('_', ' ')}
                                  </span>
                                )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700">
                            {t.activeVersion ? (
                              <span className="font-medium text-emerald-700">
                                {t.activeVersion.versionLabel}
                              </span>
                            ) : (
                              <span className="text-slate-400">Not published</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right text-xs tabular-nums text-slate-700">
                            {shownVer?.fields.filter((f) => f.active).length ?? 0}
                          </td>
                          <td className="py-3 px-3 text-right text-xs tabular-nums text-slate-700">
                            {t.sheetsUsingCount}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                            {fmtDate(t.updatedAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setDetailTemplate(t);
                                  setReviewNote('');
                                }}
                                title="View details & versions"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openEdit(t)}
                                title="Edit template"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  templatesApi
                                    .downloadCsv(t.id, undefined, `${t.templateCode}.csv`)
                                    .catch((e) => onNotify((e as Error).message, 'error'))
                                }
                                title="Download CSV template"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Template Details, Approval & Version History Drawer */}
      {detailTemplate && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTemplate(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl overflow-y-auto flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {detailTemplate.name}
                  </h3>
                  <StatusPill status={detailTemplate.status} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {detailTemplate.templateCode} · {detailTemplate.productName || 'All Products'} ·{' '}
                  {detailTemplate.sheetsUsingCount} sheet(s) using template
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTemplate(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {detailTemplate.description && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {detailTemplate.description}
                </p>
              )}

              {/* Action bar */}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openEdit(detailTemplate)}>
                  <Edit3 className="w-3.5 h-3.5" />
                  {detailTemplate.latestVersion?.status === 'approved'
                    ? 'Create New Draft Version'
                    : 'Edit Draft'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    templatesApi
                      .downloadCsv(detailTemplate.id, undefined, `${detailTemplate.templateCode}.csv`)
                      .catch((e) => onNotify((e as Error).message, 'error'))
                  }
                >
                  <Download className="w-3.5 h-3.5" /> Download CSV
                </Button>
                {detailTemplate.activeVersionId && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleActive(detailTemplate)}
                  >
                    {detailTemplate.status === 'approved' ? 'Deactivate' : 'Activate'}
                  </Button>
                )}
                {(detailTemplate.latestVersion?.status === 'draft' ||
                  detailTemplate.latestVersion?.status === 'rejected') && (
                  <Button
                    size="sm"
                    onClick={() => handleSubmitForApproval(detailTemplate)}
                    disabled={reviewBusy}
                  >
                    <Send className="w-3.5 h-3.5" /> Submit Latest for Approval
                  </Button>
                )}
              </div>

              {/* Super Admin Approval Box */}
              {detailTemplate.latestVersion &&
                (detailTemplate.latestVersion.status === 'pending_approval' ||
                  detailTemplate.latestVersion.status === 'draft') && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 uppercase tracking-wide">
                      <ShieldCheck className="w-4 h-4" />
                      Super Admin Approval · {detailTemplate.latestVersion.versionLabel}
                    </div>
                    <Textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Optional approval note, or mandatory reason if rejecting…"
                      className="bg-white text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={reviewBusy}
                        onClick={() => handleReview(detailTemplate, 'approved')}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewBusy}
                        className="border-red-200 text-red-700 hover:bg-red-50"
                        onClick={() => handleReview(detailTemplate, 'rejected')}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject with Reason
                      </Button>
                    </div>
                  </div>
                )}

              {/* Version History */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <History className="w-4 h-4" /> Version History ({detailTemplate.versions.length})
                </div>
                {detailTemplate.versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">
                          {detailTemplate.name} – {ver.versionLabel}
                        </span>
                        <StatusPill status={ver.status} />
                        {detailTemplate.activeVersionId === ver.id && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#1240e0] text-[10px] font-bold">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          templatesApi
                            .downloadCsv(
                              detailTemplate.id,
                              ver.id,
                              `${detailTemplate.templateCode}_v${ver.versionNumber}.csv`,
                            )
                            .catch((e) => onNotify((e as Error).message, 'error'))
                        }
                      >
                        <Download className="w-3 h-3" /> CSV
                      </Button>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1">
                      <div>
                        <span className="text-slate-400">Changes:</span>{' '}
                        {ver.changeSummary || '—'}
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Created by {ver.createdByName || '—'} ({fmtDate(ver.createdAt)})
                        </span>
                        {ver.publishedAt && (
                          <span>Published: {fmtDate(ver.publishedAt)}</span>
                        )}
                        {ver.previousVersionId && (
                          <span className="font-mono">Prev ID: {ver.previousVersionId.slice(-6)}</span>
                        )}
                        <span>Sheets bound: {ver.sheetsUsingCount}</span>
                      </div>
                      {ver.reviewNote && (
                        <div className="text-[11px] mt-1 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200 text-slate-700">
                          <b>Review note ({ver.reviewedByName || 'Super Admin'}):</b> {ver.reviewNote}
                        </div>
                      )}
                    </div>

                    <div className="overflow-x-auto border border-slate-100 rounded-lg">
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="bg-slate-50 text-left text-slate-500 border-b border-slate-100">
                            <th className="py-1.5 px-2">#</th>
                            <th className="py-1.5 px-2">Display Name</th>
                            <th className="py-1.5 px-2">Identifier</th>
                            <th className="py-1.5 px-2">Type</th>
                            <th className="py-1.5 px-2">Validation</th>
                            <th className="py-1.5 px-2">Req</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ver.fields.map((f, i) => (
                            <tr key={`${ver.id}-${f.fieldKey}`} className="border-b border-slate-50 last:border-b-0">
                              <td className="py-1 px-2 text-slate-400">{i + 1}</td>
                              <td className="py-1 px-2 font-medium text-slate-800">{f.displayName}</td>
                              <td className="py-1 px-2 font-mono text-slate-500">{f.fieldKey}</td>
                              <td className="py-1 px-2 text-slate-600">{f.dataType}</td>
                              <td className="py-1 px-2 text-slate-600">{f.validationRule}</td>
                              <td className="py-1 px-2">{f.required ? 'Yes' : 'No'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
