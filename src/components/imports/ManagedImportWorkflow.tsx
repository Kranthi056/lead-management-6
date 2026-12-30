import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import type { Product } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import {
  IMPORT_FIELD_DEFS,
  importsApi,
  type ActiveEmployeeOption,
  type ImportBatchDTO,
  type PreviewRow,
} from '@/src/services/importsApi';
import { templatesApi, type SheetTemplate } from '@/src/services/templatesApi';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';

interface ManagedImportWorkflowProps {
  role: UserRole;
  products: Product[];
  fileInputTriggerRef?: React.MutableRefObject<(() => void) | null>;
  onDataChanged: () => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  awaiting_confirmation: {
    label: 'Awaiting Confirmation',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  allocation_pending: {
    label: 'Allocation Pending',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  allocation_completed: {
    label: 'Allocation Completed',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  import_failed: {
    label: 'Import Failed',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  allocation_failed: {
    label: 'Allocation Failed',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
};

const ROW_BADGES: Record<PreviewRow['classification'], { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  existing_match: { label: 'Existing Match', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  possible_duplicate: { label: 'Possible Dup', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_file_duplicate: { label: 'In-File Dup', className: 'bg-slate-100 text-slate-700 border-slate-300' },
  invalid: { label: 'Invalid', className: 'bg-red-50 text-red-700 border-red-200' },
};

function fmtDateTime(iso: string | null | undefined): string {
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

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

const PREVIEW_PAGE_SIZE = 25;

export function ManagedImportWorkflow({
  role,
  products,
  fileInputTriggerRef,
  onDataChanged,
  onNotify,
}: ManagedImportWorkflowProps) {
  const fileRef = React.useRef<HTMLInputElement>(null);

  const activeProducts = React.useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );

  // Batch list + active batch state
  const [batches, setBatches] = React.useState<ImportBatchDTO[]>([]);
  const [loadingBatches, setLoadingBatches] = React.useState(true);
  const [activeBatch, setActiveBatch] = React.useState<ImportBatchDTO | null>(null);
  const [loadingBatchDetail, setLoadingBatchDetail] = React.useState(false);

  // Employees (active only) for Phase 2D allocation
  const [employees, setEmployees] = React.useState<ActiveEmployeeOption[]>([]);

  // Step 1: Upload form state
  const [productId, setProductId] = React.useState('');
  const [approvedTemplates, setApprovedTemplates] = React.useState<SheetTemplate[]>([]);
  const [templateId, setTemplateId] = React.useState('');
  const [sheetName, setSheetName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState('');

  // Quick product creation (Super Admin only)
  const [showNewProduct, setShowNewProduct] = React.useState(false);
  const [newProductName, setNewProductName] = React.useState('');
  const [creatingProduct, setCreatingProduct] = React.useState(false);

  // Step 2: Verification & Mapping state
  const [showMapping, setShowMapping] = React.useState(false);
  const [showCleaningLog, setShowCleaningLog] = React.useState(false);
  const [mappingDraft, setMappingDraft] = React.useState<Record<string, number | null | undefined>>({});
  const [headerRowDraft, setHeaderRowDraft] = React.useState<number>(0);
  const [remapping, setRemapping] = React.useState(false);

  const [rowFilter, setRowFilter] = React.useState<
    'all' | PreviewRow['classification'] | 'cleaned'
  >('all');
  const [rowSearch, setRowSearch] = React.useState('');
  const [rowPage, setRowPage] = React.useState(1);

  // Step 3: Confirmation state
  const [existingAction, setExistingAction] = React.useState<'merge_empty' | 'skip_existing'>('merge_empty');
  const [includePossibleDup, setIncludePossibleDup] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const confirmKeyRef = React.useRef<Record<string, string>>({});

  // Step 4: Allocation state
  const [allocMode, setAllocMode] = React.useState<'round_robin' | 'single' | 'custom_counts' | 'manual'>('round_robin');
  const [selectedLeadIds, setSelectedLeadIds] = React.useState<Set<string>>(new Set());
  const [leadSearch, setLeadSearch] = React.useState('');
  const [selectedEmpIds, setSelectedEmpIds] = React.useState<string[]>([]);
  const [singleEmpId, setSingleEmpId] = React.useState('');
  const [customCounts, setCustomCounts] = React.useState<Record<string, string>>({});
  const [manualMap, setManualMap] = React.useState<Record<string, string>>({});
  const [allocNote, setAllocNote] = React.useState('');
  const [allocating, setAllocating] = React.useState(false);
  const [allowReassign, setAllowReassign] = React.useState(false);
  const [allocConfirmOpen, setAllocConfirmOpen] = React.useState(false);
  const [refreshingEmployees, setRefreshingEmployees] = React.useState(false);

  React.useEffect(() => {
    if (fileInputTriggerRef) {
      fileInputTriggerRef.current = () => fileRef.current?.click();
    }
  }, [fileInputTriggerRef]);

  const loadInitial = React.useCallback(async () => {
    setLoadingBatches(true);
    try {
      const [fetchedBatches, fetchedEmps] = await Promise.all([
        importsApi.listBatches(),
        importsApi.getActiveEmployees(),
      ]);
      setBatches(fetchedBatches);
      setEmployees(fetchedEmps);
    } catch (err) {
      onNotify((err as Error).message || 'Could not load import batches.', 'error');
    } finally {
      setLoadingBatches(false);
    }
  }, [onNotify]);

  React.useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  React.useEffect(() => {
    let active = true;
    templatesApi
      .listApproved(productId || undefined)
      .then((list) => {
        if (!active) return;
        setApprovedTemplates(list);
        setTemplateId((prev) => (prev && list.some((t) => t.id === prev) ? prev : ''));
      })
      .catch(() => {
        if (active) setApprovedTemplates([]);
      });
    return () => {
      active = false;
    };
  }, [productId]);

  const hydrateBatchState = React.useCallback((batch: ImportBatchDTO) => {
    setActiveBatch(batch);
    const nextMap: Record<string, number | null | undefined> = {};
    for (const def of IMPORT_FIELD_DEFS) {
      nextMap[def.key] = batch.columnMapping[def.key];
    }
    setMappingDraft(nextMap);
    setHeaderRowDraft(batch.headerRowIndex);
    setRowFilter('all');
    setRowSearch('');
    setRowPage(1);

    // Pre-select unassigned eligible leads for convenience
    const unassigned = batch.eligibleLeads.filter((l) => !l.owner).map((l) => l.id);
    const defaultIds = unassigned.length > 0 ? unassigned : batch.eligibleLeads.map((l) => l.id);
    setSelectedLeadIds(new Set(defaultIds));
    setManualMap({});
  }, []);

  const openBatch = async (batchId: string) => {
    setLoadingBatchDetail(true);
    try {
      const full = await importsApi.getBatch(batchId);
      hydrateBatchState(full);
      // Expand mapping automatically if neither phone nor email was mapped
      setShowMapping(
        full.status === 'awaiting_confirmation' &&
          full.columnMapping.phone === undefined &&
          full.columnMapping.email === undefined,
      );
      setShowCleaningLog(false);
    } catch (err) {
      onNotify((err as Error).message || 'Failed to open import batch.', 'error');
    } finally {
      setLoadingBatchDetail(false);
    }
  };

  const handleCreateProduct = async () => {
    const trimmed = newProductName.trim();
    if (trimmed.length < 2) {
      onNotify('Enter a product name (at least 2 characters).', 'error');
      return;
    }
    setCreatingProduct(true);
    try {
      const created = await importsApi.createProduct({ name: trimmed });
      setNewProductName('');
      setShowNewProduct(false);
      await onDataChanged();
      setProductId(created.id);
      onNotify(`Product "${created.name}" created.`);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setCreatingProduct(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError('');
    if (!productId) {
      setUploadError('Please select a Product before uploading.');
      return;
    }
    if (sheetName.trim().length < 2) {
      setUploadError('Please enter a Sheet Name (at least 2 characters).');
      return;
    }
    if (!selectedFile) {
      setUploadError('Please choose an Excel or CSV file (.xlsx, .xlsm, .xls, .csv).');
      return;
    }

    setUploading(true);
    try {
      const base64Content = await readFileAsBase64(selectedFile);
      const chosenTpl = approvedTemplates.find((t) => t.id === templateId);
      const batch = await importsApi.uploadBatch({
        productId,
        sheetName: sheetName.trim(),
        description: description.trim(),
        ...(chosenTpl?.activeVersion
          ? {
              templateId: chosenTpl.id,
              templateVersionId: chosenTpl.activeVersion.id,
            }
          : {}),
        filename: selectedFile.name,
        mimeType: selectedFile.type || 'application/octet-stream',
        base64Content,
      });
      hydrateBatchState(batch);
      setBatches((prev) => [batch, ...prev.filter((b) => b.id !== batch.id)]);
      setSheetName('');
      setDescription('');
      setSelectedFile(null);
      if (fileRef.current) fileRef.current.value = '';
      setShowMapping(
        batch.columnMapping.phone === undefined && batch.columnMapping.email === undefined,
      );
      setShowCleaningLog(false);
      await onDataChanged();
      onNotify(`Processed ${batch.totalRows} row(s) for "${batch.sheetName}". Review preview before confirming.`);
    } catch (err) {
      const msg = (err as Error).message || 'Upload processing failed.';
      setUploadError(msg);
      onNotify(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleReprocessMapping = async () => {
    if (!activeBatch) return;
    setRemapping(true);
    try {
      const updated = await importsApi.updateMapping(activeBatch.id, {
        headerRowIndex: headerRowDraft,
        mapping: mappingDraft,
      });
      hydrateBatchState(updated);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      onNotify('Re-processed file using updated column mappings.');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setRemapping(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!activeBatch) return;
    setConfirming(true);
    try {
      if (!confirmKeyRef.current[activeBatch.id]) {
        confirmKeyRef.current[activeBatch.id] = `${activeBatch.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
      const updated = await importsApi.confirmBatch(activeBatch.id, {
        existingAction,
        includePossibleDuplicates: includePossibleDup,
        idempotencyKey: confirmKeyRef.current[activeBatch.id],
      });
      hydrateBatchState(updated);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      await onDataChanged();
      const r = updated.confirmResult || {};
      onNotify(
        `Import confirmed: ${r.added ?? 0} new, ${r.matchedExisting ?? 0} matched existing, ${r.skipped ?? 0} skipped.`,
      );
    } catch (err) {
      // Reload batch detail to reflect import_failed status if updated server-side
      try {
        const latest = await importsApi.getBatch(activeBatch.id);
        hydrateBatchState(latest);
        setBatches((prev) => prev.map((b) => (b.id === latest.id ? latest : b)));
      } catch {
        // ignore reload failure
      }
      onNotify((err as Error).message, 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleDownloadOriginal = async (batch: ImportBatchDTO) => {
    try {
      await importsApi.downloadOriginalFile(batch.id, batch.originalFilename);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  // Filtered & paginated preview rows
  const filteredPreviewRows = React.useMemo(() => {
    if (!activeBatch) return [];
    const q = rowSearch.trim().toLowerCase();
    return activeBatch.previewRows.filter((r) => {
      if (rowFilter === 'cleaned' && !r.cleaned) return false;
      if (rowFilter !== 'all' && rowFilter !== 'cleaned' && r.classification !== rowFilter) return false;
      if (!q) return true;
      const hay = `${r.data.name} ${r.data.phone} ${r.data.email} ${r.data.institute} ${r.data.city} ${r.matchedLeadToken || ''} ${r.matchReason}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeBatch, rowFilter, rowSearch]);

  const totalPreviewPages = Math.max(1, Math.ceil(filteredPreviewRows.length / PREVIEW_PAGE_SIZE));
  const safeRowPage = Math.min(rowPage, totalPreviewPages);
  const pagedPreviewRows = filteredPreviewRows.slice(
    (safeRowPage - 1) * PREVIEW_PAGE_SIZE,
    safeRowPage * PREVIEW_PAGE_SIZE,
  );

  // Eligible leads filtered for allocation
  const filteredEligibleLeads = React.useMemo(() => {
    if (!activeBatch) return [];
    const q = leadSearch.trim().toLowerCase();
    if (!q) return activeBatch.eligibleLeads;
    return activeBatch.eligibleLeads.filter((l) =>
      `${l.token} ${l.name} ${l.phone} ${l.email} ${l.institute} ${l.owner}`.toLowerCase().includes(q),
    );
  }, [activeBatch, leadSearch]);

  const toggleLeadSelection = (id: string) => {
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleEmpSelection = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  // Live allocation preview summary
  const allocationPreview = React.useMemo(() => {
    const leadIds = Array.from(selectedLeadIds);
    const counts = new Map<string, number>();
    const empById = new Map(employees.map((e) => [e.id, e]));
    let totalAssigned = 0;

    if (allocMode === 'single') {
      if (singleEmpId && empById.has(singleEmpId) && leadIds.length > 0) {
        counts.set(singleEmpId, leadIds.length);
        totalAssigned = leadIds.length;
      }
    } else if (allocMode === 'round_robin') {
      const emps = selectedEmpIds.filter((id) => empById.has(id));
      if (emps.length > 0) {
        leadIds.forEach((_, idx) => {
          const id = emps[idx % emps.length];
          counts.set(id, (counts.get(id) || 0) + 1);
          totalAssigned++;
        });
      }
    } else if (allocMode === 'custom_counts') {
      let remaining = leadIds.length;
      for (const emp of employees) {
        const raw = parseInt(customCounts[emp.id] || '0', 10);
        const take = Math.max(0, Math.min(isNaN(raw) ? 0 : raw, remaining));
        if (take > 0) {
          counts.set(emp.id, take);
          remaining -= take;
          totalAssigned += take;
        }
      }
    } else if (allocMode === 'manual') {
      for (const lid of leadIds) {
        const eid = manualMap[lid];
        if (eid && empById.has(eid)) {
          counts.set(eid, (counts.get(eid) || 0) + 1);
          totalAssigned++;
        }
      }
    }

    const leadById = new Map((activeBatch?.eligibleLeads || []).map((l) => [l.id, l]));
    let alreadyAssignedCount = 0;
    const assignedLeadRoleKeys: Array<{ leadId: string; role: string }> = [];

    if (allocMode === 'single' && singleEmpId && empById.has(singleEmpId)) {
      const emp = empById.get(singleEmpId)!;
      leadIds.forEach((lid) => assignedLeadRoleKeys.push({ leadId: lid, role: emp.role }));
    } else if (allocMode === 'round_robin') {
      const emps = selectedEmpIds.filter((id) => empById.has(id)).map((id) => empById.get(id)!);
      if (emps.length > 0) {
        leadIds.forEach((lid, idx) =>
          assignedLeadRoleKeys.push({ leadId: lid, role: emps[idx % emps.length].role }),
        );
      }
    } else if (allocMode === 'custom_counts') {
      let cursor = 0;
      for (const emp of employees) {
        const raw = parseInt(customCounts[emp.id] || '0', 10);
        const take = Math.max(0, Math.min(isNaN(raw) ? 0 : raw, Math.max(0, leadIds.length - cursor)));
        for (let k = 0; k < take; k++, cursor++) {
          assignedLeadRoleKeys.push({ leadId: leadIds[cursor], role: emp.role });
        }
      }
    } else if (allocMode === 'manual') {
      for (const lid of leadIds) {
        const eid = manualMap[lid];
        if (eid && empById.has(eid)) {
          assignedLeadRoleKeys.push({ leadId: lid, role: empById.get(eid)!.role });
        }
      }
    }

    for (const pair of assignedLeadRoleKeys) {
      const l = leadById.get(pair.leadId);
      if (l && pair.role === 'executive' && l.owner) alreadyAssignedCount += 1;
    }

    return {
      totalSelected: leadIds.length,
      totalAssigned,
      alreadyAssignedCount,
      newAssignments: Math.max(0, totalAssigned - alreadyAssignedCount),
      breakdown: Array.from(counts.entries()).map(([id, count]) => ({
        id,
        name: empById.get(id)?.name || id,
        role: (empById.get(id)?.role || '').replace(/_/g, ' '),
        count,
      })),
    };
  }, [allocMode, selectedLeadIds, selectedEmpIds, singleEmpId, customCounts, manualMap, employees, activeBatch]);

  const refreshEmployeesList = async () => {
    setRefreshingEmployees(true);
    try {
      const fetched = await importsApi.getActiveEmployees();
      setEmployees(fetched);
      onNotify(`Loaded ${fetched.length} active eligible employee(s) from User Management.`);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setRefreshingEmployees(false);
    }
  };

  const handleAllocate = async (confirmed = false) => {
    if (!activeBatch) return;
    const leadIds = Array.from(selectedLeadIds);
    if (leadIds.length === 0) {
      onNotify('Select at least one lead to allocate.', 'error');
      return;
    }

    if (allocationPreview.totalAssigned === 0) {
      onNotify('Select at least one active employee to allocate leads.', 'error');
      return;
    }

    if (!confirmed) {
      if (allocationPreview.alreadyAssignedCount > 0 && !allowReassign) {
        onNotify(
          `${allocationPreview.alreadyAssignedCount} selected lead(s) already have an owner. Tick "Allow authorised reassignment" or select unassigned leads only.`,
          'error',
        );
        return;
      }
      setAllocConfirmOpen(true);
      return;
    }

    const payload: Parameters<typeof importsApi.allocateBatch>[1] = {
      mode: allocMode,
      leadIds,
      allowReassign,
      note: allocNote.trim() || undefined,
    };

    if (allocMode === 'single') {
      if (!singleEmpId) {
        onNotify('Select an active employee.', 'error');
        return;
      }
      payload.employeeIds = [singleEmpId];
    } else if (allocMode === 'round_robin') {
      if (selectedEmpIds.length === 0) {
        onNotify('Select at least one active employee for round-robin allocation.', 'error');
        return;
      }
      payload.employeeIds = selectedEmpIds;
    } else if (allocMode === 'custom_counts') {
      const list = employees
        .map((e) => ({ employeeId: e.id, count: Math.max(0, parseInt(customCounts[e.id] || '0', 10) || 0) }))
        .filter((x) => x.count > 0);
      if (list.length === 0) {
        onNotify('Enter at least one custom lead count.', 'error');
        return;
      }
      payload.customCounts = list;
    } else if (allocMode === 'manual') {
      const assignments = leadIds
        .filter((lid) => Boolean(manualMap[lid]))
        .map((lid) => ({ leadId: lid, employeeId: manualMap[lid] }));
      if (assignments.length === 0) {
        onNotify('Assign at least one selected lead to an active employee.', 'error');
        return;
      }
      payload.manualAssignments = assignments;
    }

    setAllocating(true);
    try {
      const updated = await importsApi.allocateBatch(activeBatch.id, payload);
      hydrateBatchState(updated);
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setAllocNote('');
      setAllocConfirmOpen(false);
      setAllowReassign(false);
      await onDataChanged();
      onNotify(`Allocation completed (${allocationPreview.totalAssigned} lead(s) processed).`);
    } catch (err) {
      try {
        const latest = await importsApi.getBatch(activeBatch.id);
        hydrateBatchState(latest);
        setBatches((prev) => prev.map((b) => (b.id === latest.id ? latest : b)));
      } catch {
        // ignore reload failure
      }
      onNotify((err as Error).message, 'error');
    } finally {
      setAllocating(false);
    }
  };

  const canConfirm =
    activeBatch &&
    (activeBatch.status === 'awaiting_confirmation' || activeBatch.status === 'import_failed');
  const canEditMapping = canConfirm;
  const showAllocationSection =
    activeBatch &&
    ['confirmed', 'allocation_pending', 'allocation_completed', 'allocation_failed'].includes(
      activeBatch.status,
    );

  const importableCount = activeBatch
    ? activeBatch.newCount +
      activeBatch.existingCount +
      (includePossibleDup ? activeBatch.possibleDupCount : 0)
    : 0;

  return (
    <div className="space-y-5">
      {/* Step 1: Product Selection, Sheet Name & File Upload */}
      <Card>
        <CardHeader>
          <CardTitle>Upload &amp; Process Sheet</CardTitle>
          <CardDescription>
            Select a product, name this sheet, and upload an Excel or CSV file. Uploaded files are preserved safely and processed for review before any central lead records are created.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <FieldLabel>
                  <span>Product <span className="text-red-500">*</span></span>
                  <div className="flex gap-2">
                    <SelectNative
                      value={productId}
                      onChange={(e) => {
                        setProductId(e.target.value);
                        setUploadError('');
                      }}
                      required
                    >
                      <option value="">Select product…</option>
                      {activeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.productCode})
                        </option>
                      ))}
                    </SelectNative>
                    {role === 'super_admin' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowNewProduct((v) => !v)}
                        title="Add new product"
                        className="shrink-0"
                      >
                        + New
                      </Button>
                    )}
                  </div>
                </FieldLabel>
                {showNewProduct && role === 'super_admin' && (
                  <div className="flex gap-2 pt-1">
                    <Input
                      value={newProductName}
                      onChange={(e) => setNewProductName(e.target.value)}
                      placeholder="Product name (e.g. NBA)"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleCreateProduct}
                      disabled={creatingProduct}
                    >
                      {creatingProduct ? 'Saving…' : 'Add'}
                    </Button>
                  </div>
                )}
              </div>

              <FieldLabel>
                <span>Sheet Name <span className="text-red-500">*</span></span>
                <Input
                  value={sheetName}
                  onChange={(e) => {
                    setSheetName(e.target.value);
                    setUploadError('');
                  }}
                  placeholder="e.g. NBA January Campaign"
                  maxLength={160}
                  required
                />
              </FieldLabel>

              <FieldLabel>
                <span>Notes / Description (optional)</span>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Campaign context or source note"
                  maxLength={400}
                />
              </FieldLabel>
            </div>

            {approvedTemplates.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/60">
                <FieldLabel className="flex-1 max-w-md">
                  <span>Approved Upload Template (optional)</span>
                  <SelectNative
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                  >
                    <option value="">Auto-detect columns (no template)</option>
                    {approvedTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.activeVersion ? ` – ${t.activeVersion.versionLabel}` : ''}
                        {t.productName ? ` (${t.productName})` : ' (Global)'}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                {templateId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const tpl = approvedTemplates.find((t) => t.id === templateId);
                      if (tpl) {
                        templatesApi
                          .downloadCsv(tpl.id, tpl.activeVersion?.id, `${tpl.templateCode}.csv`)
                          .catch((err) => onNotify((err as Error).message, 'error'));
                      }
                    }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Template CSV
                  </Button>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
              <FieldLabel className="flex-1 max-w-lg">
                <span>Excel or CSV File (.xlsx, .xlsm, .xls, .csv — max 10 MB) <span className="text-red-500">*</span></span>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xlsm,.xls,.csv"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setSelectedFile(f);
                    setUploadError('');
                  }}
                  className="block w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-semibold file:bg-slate-50 file:text-slate-800 hover:file:bg-slate-100 cursor-pointer"
                />
              </FieldLabel>

              <Button type="submit" disabled={uploading}>
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing…
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    Upload &amp; Process Preview
                  </>
                )}
              </Button>
            </div>

            {uploadError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Recent Import Batches (Resume any preview / allocation) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle>Recent Upload Batches</CardTitle>
            <CardDescription>
              Reopen any uploaded sheet to resume preview verification, confirm import, or allocate leads.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadInitial} disabled={loadingBatches}>
            <RefreshCw className={`w-3.5 h-3.5 ${loadingBatches ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loadingBatches && batches.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading uploaded batches…
            </div>
          ) : batches.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-500">
              No managed upload batches yet. Select a product, enter a sheet name, and upload a file above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-slate-500">
                    <th className="text-left px-4 py-2.5 font-semibold">Sheet</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Product</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Original File</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Rows</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Status</th>
                    <th className="text-left px-4 py-2.5 font-semibold">Uploaded</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((b) => {
                    const st = STATUS_BADGES[b.status] || {
                      label: b.status,
                      className: 'bg-slate-100 text-slate-700 border-slate-200',
                    };
                    const isActive = activeBatch?.id === b.id;
                    return (
                      <tr
                        key={b.id}
                        className={isActive ? 'bg-indigo-50/50' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">{b.sheetName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {b.sheetCode} · {b.batchCode}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">{b.productName}</td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-[180px] truncate" title={b.originalFilename}>
                          {b.originalFilename}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-slate-700">
                          <span className="font-semibold">{b.totalRows}</span>
                          {b.invalidRows > 0 && (
                            <span className="text-red-600 ml-1">({b.invalidRows} err)</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${st.className}`}>
                            {st.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                          <div>{fmtDateTime(b.createdAt)}</div>
                          <div className="text-[11px] text-slate-400">{b.uploadedByName}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleDownloadOriginal(b)}
                              title="Download preserved original file"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant={isActive ? 'default' : 'outline'}
                              onClick={() => openBatch(b.id)}
                              disabled={loadingBatchDetail}
                            >
                              {isActive ? 'Viewing' : 'Open'}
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

      {loadingBatchDetail && (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading processed batch preview…
        </div>
      )}

      {/* Active Batch Detail: Step 2 (Preview & Verification) + Step 3 (Confirm) + Step 4 (Allocate) */}
      {activeBatch && !loadingBatchDetail && (
        <div className="space-y-5">
          {/* Metadata & KPI Summary */}
          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-3 space-y-0">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[var(--color-brand)]" />
                    {activeBatch.sheetName}
                  </CardTitle>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                      (STATUS_BADGES[activeBatch.status] || {
                        label: activeBatch.status,
                        className: 'bg-slate-100 text-slate-700 border-slate-200',
                      }).className
                    }`}
                  >
                    {(STATUS_BADGES[activeBatch.status] || { label: activeBatch.status }).label}
                  </span>
                </div>
                <CardDescription>
                  Product: <b className="text-slate-800">{activeBatch.productName}</b>
                  {activeBatch.templateName && (
                    <>
                      {' '}· Template:{' '}
                      <b className="text-slate-800">
                        {activeBatch.templateName}
                        {activeBatch.templateVersion ? ` (${activeBatch.templateVersion})` : ''}
                      </b>
                    </>
                  )}{' '}
                  · Sheet ID:{' '}
                  <span className="font-mono text-slate-700">{activeBatch.sheetCode}</span> · Batch:{' '}
                  <span className="font-mono text-slate-700">{activeBatch.batchCode}</span> · File:{' '}
                  <span className="text-slate-700">{activeBatch.originalFilename}</span> ({fmtBytes(activeBatch.fileSizeBytes)}) · Uploaded by{' '}
                  <span className="text-slate-700">{activeBatch.uploadedByName}</span> ({activeBatch.uploadedByRole.replace(/_/g, ' ')}) on{' '}
                  {fmtDateTime(activeBatch.createdAt)}
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleDownloadOriginal(activeBatch)}>
                <Download className="w-3.5 h-3.5" />
                Original File
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                {[
                  { label: 'Total Rows', value: activeBatch.totalRows, cls: 'text-slate-900' },
                  { label: 'Valid', value: activeBatch.validRows, cls: 'text-emerald-700' },
                  { label: 'Invalid', value: activeBatch.invalidRows, cls: 'text-red-600' },
                  { label: 'New Leads', value: activeBatch.newCount, cls: 'text-emerald-700' },
                  { label: 'Existing Match', value: activeBatch.existingCount, cls: 'text-sky-700' },
                  { label: 'Possible Dup', value: activeBatch.possibleDupCount, cls: 'text-amber-700' },
                  { label: 'In-File Dup', value: activeBatch.inFileDupCount, cls: 'text-slate-600' },
                  { label: 'Cleaned Cells', value: activeBatch.cleanedCellsCount, cls: 'text-indigo-700' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {stat.label}
                    </div>
                    <div className={`text-lg font-bold tabular-nums mt-0.5 ${stat.cls}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Warnings */}
              {activeBatch.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                  {activeBatch.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Failure banner if applicable */}
              {activeBatch.errorMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Last error:</span> {activeBatch.errorMessage}
                  </div>
                </div>
              )}

              {/* Expandable Controls: Mapping Review & Cleaning Log */}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowMapping((v) => !v)}
                >
                  {showMapping ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  Column Mapping ({activeBatch.detectedColumns.length} cols, {activeBatch.unknownColumns.length} extra preserved)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCleaningLog((v) => !v)}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Data Cleaning Log ({activeBatch.cleanedCellsCount} cleaned)
                </Button>
              </div>

              {/* Mapping Review Panel */}
              {showMapping && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        Detected Columns &amp; Field Mapping
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Unmapped columns are preserved automatically as additional notes on confirmed leads.
                      </p>
                    </div>
                    {canEditMapping && (
                      <div className="flex items-end gap-2">
                        <FieldLabel className="w-28">
                          <span>Header Row (0-idx)</span>
                          <Input
                            type="number"
                            min={0}
                            max={50}
                            value={String(headerRowDraft)}
                            onChange={(e) => setHeaderRowDraft(Math.max(0, Number(e.target.value) || 0))}
                            className="tabular-nums bg-white"
                          />
                        </FieldLabel>
                        <Button
                          size="sm"
                          onClick={handleReprocessMapping}
                          disabled={remapping}
                        >
                          {remapping ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          Re-run Processing
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {IMPORT_FIELD_DEFS.map((def) => (
                      <FieldLabel key={def.key}>
                        <span>{def.label}</span>
                        <SelectNative
                          disabled={!canEditMapping}
                          value={
                            mappingDraft[def.key] !== undefined && mappingDraft[def.key] !== null
                              ? String(mappingDraft[def.key])
                              : ''
                          }
                          onChange={(e) =>
                            setMappingDraft((prev) => ({
                              ...prev,
                              [def.key]: e.target.value === '' ? null : Number(e.target.value),
                            }))
                          }
                          className="bg-white"
                        >
                          <option value="">— not mapped —</option>
                          {activeBatch.detectedColumns.map((col) => (
                            <option key={col.index} value={String(col.index)}>
                              {col.header}
                            </option>
                          ))}
                        </SelectNative>
                      </FieldLabel>
                    ))}
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="text-left px-3 py-1.5">File Column</th>
                          <th className="text-left px-3 py-1.5">Sample Value</th>
                          <th className="text-left px-3 py-1.5">Mapped Field</th>
                          <th className="text-left px-3 py-1.5">Confidence</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeBatch.detectedColumns.map((col) => (
                          <tr key={col.index}>
                            <td className="px-3 py-1.5 font-medium text-slate-800">{col.header}</td>
                            <td className="px-3 py-1.5 text-slate-500 max-w-[220px] truncate">{col.sample || '—'}</td>
                            <td className="px-3 py-1.5 text-slate-700">
                              {col.mappedTo ? col.mappedTo : <span className="text-slate-400">Preserved as extra column</span>}
                            </td>
                            <td className="px-3 py-1.5 capitalize text-slate-600">{col.confidence}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Data Cleaning Log Panel */}
              {showCleaningLog && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-700">
                      <span className="font-semibold">Active prefix rules:</span>{' '}
                      {activeBatch.cleaningConfig.map((rule) => (
                        <code
                          key={rule}
                          className="inline-block bg-white border border-slate-200 rounded px-1.5 py-0.5 mr-1 text-[11px]"
                        >
                          {rule}
                        </code>
                      ))}
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Showing {activeBatch.cleaningSummary.length} of {activeBatch.cleanedCellsCount} logged cleaning operation(s)
                    </span>
                  </div>
                  {activeBatch.cleaningSummary.length === 0 ? (
                    <p className="text-xs text-slate-500">No prefix artifacts required cleaning in this file.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-60 rounded-lg border border-slate-200 bg-white">
                      <table className="w-full text-[11px] border-collapse">
                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="text-left px-3 py-1.5">Row</th>
                            <th className="text-left px-3 py-1.5">Column</th>
                            <th className="text-left px-3 py-1.5">Rule</th>
                            <th className="text-left px-3 py-1.5">Raw Value</th>
                            <th className="text-left px-3 py-1.5">Cleaned Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeBatch.cleaningSummary.map((op, i) => (
                            <tr key={i}>
                              <td className="px-3 py-1.5 tabular-nums text-slate-600">{op.rowNumber}</td>
                              <td className="px-3 py-1.5 font-medium text-slate-800">{op.column}</td>
                              <td className="px-3 py-1.5 font-mono text-indigo-700">{op.rule}</td>
                              <td className="px-3 py-1.5 text-slate-500 line-through">{op.rawValue}</td>
                              <td className="px-3 py-1.5 text-emerald-700 font-medium">{op.cleanedValue}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', `All (${activeBatch.previewRows.length})`],
                      ['new', `New (${activeBatch.newCount})`],
                      ['existing_match', `Existing (${activeBatch.existingCount})`],
                      ['possible_duplicate', `Possible Dup (${activeBatch.possibleDupCount})`],
                      ['in_file_duplicate', `In-File Dup (${activeBatch.inFileDupCount})`],
                      ['invalid', `Invalid (${activeBatch.invalidRows})`],
                      ['cleaned', `Cleaned`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setRowFilter(key);
                        setRowPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                        rowFilter === key
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={rowSearch}
                    onChange={(e) => {
                      setRowSearch(e.target.value);
                      setRowPage(1);
                    }}
                    placeholder="Search preview rows…"
                    className="pl-8 h-8 text-xs"
                  />
                </div>
              </div>

              {/* Paginated Preview Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="text-left px-3 py-2 font-semibold">Row</th>
                      <th className="text-left px-3 py-2 font-semibold">Status</th>
                      <th className="text-left px-3 py-2 font-semibold">Contact</th>
                      <th className="text-left px-3 py-2 font-semibold">Institute / Location</th>
                      <th className="text-left px-3 py-2 font-semibold">Duplicates, Conflicts &amp; Validation</th>
                      <th className="text-left px-3 py-2 font-semibold">Extra Columns</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedPreviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                          No preview rows match this filter.
                        </td>
                      </tr>
                    ) : (
                      pagedPreviewRows.map((row) => {
                        const rb = ROW_BADGES[row.classification];
                        const extraEntries = Object.entries(row.extraFields || {});
                        return (
                          <tr key={row.rowNumber} className="align-top hover:bg-slate-50/60">
                            <td className="px-3 py-2 tabular-nums text-slate-500 whitespace-nowrap">
                              <div>#{row.rowNumber}</div>
                              {row.cleaned && (
                                <span className="inline-block mt-0.5 text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-1">
                                  Cleaned
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${rb.className}`}>
                                {rb.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 min-w-[180px]">
                              <div className="font-semibold text-slate-900">{row.data.name || '—'}</div>
                              {row.data.phone && (
                                <div className="tabular-nums text-slate-700">
                                  {row.data.phone}
                                  {row.data.rawPhone && row.data.rawPhone !== row.data.phone && (
                                    <span className="text-[10px] text-slate-400 ml-1" title={`Raw: ${row.data.rawPhone}`}>
                                      (from {row.data.rawPhone})
                                    </span>
                                  )}
                                </div>
                              )}
                              {row.data.email && <div className="text-slate-600">{row.data.email}</div>}
                              {row.data.workEmail && <div className="text-[11px] text-slate-500">{row.data.workEmail}</div>}
                            </td>
                            <td className="px-3 py-2 min-w-[160px] text-slate-700">
                              <div className="font-medium">{row.data.institute || '—'}</div>
                              <div className="text-[11px] text-slate-500">
                                {[row.data.city, row.data.state].filter(Boolean).join(', ') || ''}
                              </div>
                              {(row.data.source || row.data.campaign) && (
                                <div className="text-[11px] text-slate-400">
                                  {[row.data.source, row.data.campaign].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 min-w-[240px] space-y-1">
                              {row.errors.map((err, i) => (
                                <div key={i} className="text-[11px] text-red-700 font-medium">
                                  Error: {err}
                                </div>
                              ))}
                              {row.matchReason && (
                                <div className="text-[11px] text-slate-700">
                                  {row.matchReason}
                                  {row.matchedLeadToken && (
                                    <span className="font-mono font-semibold text-sky-700 ml-1">
                                      ({row.matchedLeadToken})
                                    </span>
                                  )}
                                  {row.matchedLeadOwner && (
                                    <span className="text-slate-500 ml-1">· Owner: {row.matchedLeadOwner}</span>
                                  )}
                                </div>
                              )}
                              {row.matchedSheets.length > 0 && (
                                <div className="text-[11px] text-slate-500">
                                  Previous sheets: {row.matchedSheets.join(', ')}
                                </div>
                              )}
                              {row.conflicts.length > 0 && (
                                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 space-y-0.5">
                                  {row.conflicts.map((c, i) => (
                                    <div key={i}>
                                      <b>{c.field}:</b> &ldquo;{c.existingValue}&rdquo; vs file &ldquo;{c.importedValue}&rdquo;
                                    </div>
                                  ))}
                                </div>
                              )}
                              {row.warnings.map((w, i) => (
                                <div key={i} className="text-[11px] text-amber-700">
                                  {w}
                                </div>
                              ))}
                              {!row.errors.length && !row.warnings.length && !row.matchReason && (
                                <span className="text-[11px] text-slate-400">Ready to import</span>
                              )}
                            </td>
                            <td className="px-3 py-2 min-w-[140px] max-w-[220px]">
                              {extraEntries.length === 0 ? (
                                <span className="text-[11px] text-slate-300">—</span>
                              ) : (
                                <div className="space-y-0.5 text-[11px] text-slate-600">
                                  {extraEntries.slice(0, 4).map(([k, v]) => (
                                    <div key={k} className="truncate" title={`${k}: ${v}`}>
                                      <span className="font-medium text-slate-700">{k}:</span> {v}
                                    </div>
                                  ))}
                                  {extraEntries.length > 4 && (
                                    <div className="text-slate-400">+{extraEntries.length - 4} more</div>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPreviewPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {safeRowPage} of {totalPreviewPages} ({filteredPreviewRows.length} rows)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={safeRowPage <= 1}
                      onClick={() => setRowPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={safeRowPage >= totalPreviewPages}
                      onClick={() => setRowPage((p) => Math.min(totalPreviewPages, p + 1))}
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Step 3: Explicit Confirmation Card */}
          {canConfirm && (
            <Card className="border-indigo-200">
              <CardHeader>
                <CardTitle>Confirm Import to Central Lead Database</CardTitle>
                <CardDescription>
                  No central Lead IDs or sheet links have been created yet. Review your duplicate handling choices and explicitly confirm to save this sheet.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex flex-wrap gap-x-5 gap-y-1">
                  <span><b className="text-emerald-700">{activeBatch.newCount}</b> new leads will be created</span>
                  <span><b className="text-sky-700">{activeBatch.existingCount}</b> existing central leads will be linked</span>
                  <span><b className="text-amber-700">{activeBatch.possibleDupCount}</b> possible duplicates</span>
                  <span><b className="text-slate-600">{activeBatch.inFileDupCount}</b> in-file duplicates skipped</span>
                  <span><b className="text-red-600">{activeBatch.invalidRows}</b> invalid rows skipped</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FieldLabel>
                    <span>For existing central lead matches</span>
                    <SelectNative
                      value={existingAction}
                      onChange={(e) => setExistingAction(e.target.value as 'merge_empty' | 'skip_existing')}
                    >
                      <option value="merge_empty">Fill empty fields only &amp; add sheet notes (never overwrite existing values)</option>
                      <option value="skip_existing">Skip field updates (link sheet reference only)</option>
                    </SelectNative>
                  </FieldLabel>

                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includePossibleDup}
                        onChange={(e) => setIncludePossibleDup(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span>
                        Create new leads for <b>{activeBatch.possibleDupCount} possible duplicate(s)</b> (same name &amp; institution with different phone/email). Leave unchecked to skip them safely.
                      </span>
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Total eligible records to process: <b className="text-slate-900">{importableCount}</b>
                  </span>
                  <Button onClick={handleConfirmImport} disabled={confirming || importableCount === 0}>
                    {confirming ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Confirming…
                      </>
                    ) : activeBatch.status === 'import_failed' ? (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        Retry Confirmation
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Confirm &amp; Import Leads
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Post-confirmation Summary Banner */}
          {showAllocationSection && activeBatch.confirmedAt && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Confirmed on {fmtDateTime(activeBatch.confirmedAt)} by <b>{activeBatch.confirmedByName}</b>:{' '}
                  <b>{activeBatch.confirmResult.added ?? 0}</b> new lead(s) created,{' '}
                  <b>{activeBatch.confirmResult.matchedExisting ?? 0}</b> existing matched/linked,{' '}
                  <b>{activeBatch.confirmResult.updatedExisting ?? 0}</b> enriched,{' '}
                  <b>{activeBatch.confirmResult.skipped ?? 0}</b> skipped.
                </span>
              </div>
            </div>
          )}

          {/* Step 4: Lead Allocation Card (Phase 2D) */}
          {showAllocationSection && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--color-brand)]" />
                  Allocate Sheet Leads to Active Employees
                </CardTitle>
                <CardDescription>
                  Only active employees can receive lead allocations. Reallocating preserves full assignment history.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {activeBatch.eligibleLeads.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No eligible central leads are linked to this sheet yet.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Left: Eligible leads picker */}
                      <div className="lg:col-span-6 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            Select Leads ({selectedLeadIds.size} / {activeBatch.eligibleLeads.length})
                          </span>
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
                              onClick={() =>
                                setSelectedLeadIds(
                                  new Set(activeBatch.eligibleLeads.filter((l) => !l.owner).map((l) => l.id)),
                                )
                              }
                            >
                              Unassigned only
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
                              onClick={() =>
                                setSelectedLeadIds(new Set(activeBatch.eligibleLeads.map((l) => l.id)))
                              }
                            >
                              All
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              className="text-slate-500 hover:underline cursor-pointer"
                              onClick={() => setSelectedLeadIds(new Set())}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <Input
                            value={leadSearch}
                            onChange={(e) => setLeadSearch(e.target.value)}
                            placeholder="Filter leads by name, ID, phone, owner…"
                            className="pl-8 h-8 text-xs"
                          />
                        </div>

                        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                          {filteredEligibleLeads.map((lead) => {
                            const checked = selectedLeadIds.has(lead.id);
                            return (
                              <div
                                key={lead.id}
                                className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                  checked ? 'bg-indigo-50/40' : 'bg-white'
                                }`}
                              >
                                <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleLeadSelection(lead.id)}
                                    className="mt-0.5 rounded border-slate-300"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-900 truncate">
                                      {lead.name}{' '}
                                      <span className="font-mono text-[10px] text-slate-500">
                                        {lead.token}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate">
                                      {lead.institute || lead.phone || lead.email || '—'} ·{' '}
                                      {lead.owner ? (
                                        <span className="text-slate-700 font-medium">Owner: {lead.owner}</span>
                                      ) : (
                                        <span className="text-amber-700 font-medium">Unassigned</span>
                                      )}
                                    </div>
                                  </div>
                                </label>
                                {allocMode === 'manual' && checked && (
                                  <SelectNative
                                    value={manualMap[lead.id] || ''}
                                    onChange={(e) =>
                                      setManualMap((prev) => ({ ...prev, [lead.id]: e.target.value }))
                                    }
                                    className="w-40 h-7 text-[11px]"
                                  >
                                    <option value="">Pick employee…</option>
                                    {employees.map((emp) => (
                                      <option key={emp.id} value={emp.id}>
                                        {emp.name}
                                      </option>
                                    ))}
                                  </SelectNative>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Right: Allocation mode & active employee controls */}
                      <div className="lg:col-span-6 space-y-3">
                        <FieldLabel>
                          <span>Allocation Mode</span>
                          <SelectNative
                            value={allocMode}
                            onChange={(e) =>
                              setAllocMode(
                                e.target.value as 'round_robin' | 'single' | 'custom_counts' | 'manual',
                              )
                            }
                          >
                            <option value="round_robin">Round-Robin (even distribution)</option>
                            <option value="single">Single Employee (assign all selected)</option>
                            <option value="custom_counts">Custom Counts per Employee</option>
                            <option value="manual">Manual Lead-by-Lead Assignment</option>
                          </SelectNative>
                        </FieldLabel>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Active verified employees from <b>User Management</b> ({employees.length})
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void refreshEmployeesList()}
                            disabled={refreshingEmployees}
                            className="h-7 text-[11px]"
                          >
                            <RefreshCw className={`w-3 h-3 ${refreshingEmployees ? 'animate-spin' : ''}`} />
                            Refresh
                          </Button>
                        </div>

                        {employees.length === 0 ? (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                            No active, email-verified Executive, Marketing Manager, or SEO Manager accounts found in <b>User Management / Account Control</b>. Activate an employee account there before allocating leads.
                          </div>
                        ) : allocMode === 'single' ? (
                          <FieldLabel>
                            <span>Active Employee</span>
                            <SelectNative
                              value={singleEmpId}
                              onChange={(e) => setSingleEmpId(e.target.value)}
                            >
                              <option value="">Select active employee…</option>
                              {employees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} — {emp.email} ({emp.role.replace(/_/g, ' ')}, {emp.status || 'active'})
                                </option>
                              ))}
                            </SelectNative>
                          </FieldLabel>
                        ) : allocMode === 'round_robin' ? (
                          <div className="space-y-1.5">
                            <span className="text-xs font-medium text-slate-700 block">
                              Select Active Employees ({selectedEmpIds.length} selected)
                            </span>
                            <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                              {employees.map((emp) => (
                                <label
                                  key={emp.id}
                                  className="px-3 py-2 flex items-start justify-between gap-2 text-xs cursor-pointer hover:bg-slate-50"
                                >
                                  <div className="flex items-start gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={selectedEmpIds.includes(emp.id)}
                                      onChange={() => toggleEmpSelection(emp.id)}
                                      className="mt-0.5 rounded border-slate-300"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-medium text-slate-800 truncate">{emp.name}</div>
                                      <div className="text-[11px] text-slate-500 truncate">{emp.email}</div>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="text-[10px] font-medium text-indigo-700 capitalize">
                                      {emp.role.replace(/_/g, ' ')}
                                    </div>
                                    <div className="text-[10px] text-emerald-700 capitalize">
                                      {emp.status || 'active'}
                                    </div>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        ) : allocMode === 'custom_counts' ? (
                          <div className="space-y-1.5">
                            <span className="text-xs font-medium text-slate-700 block">
                              Leads per Active Employee
                            </span>
                            <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                              {employees.map((emp) => (
                                <div key={emp.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-800 truncate">{emp.name}</div>
                                    <div className="text-[10px] text-slate-500 truncate">
                                      {emp.email} · {emp.role.replace(/_/g, ' ')}
                                    </div>
                                  </div>
                                  <Input
                                    type="number"
                                    min={0}
                                    value={customCounts[emp.id] || ''}
                                    onChange={(e) =>
                                      setCustomCounts((prev) => ({ ...prev, [emp.id]: e.target.value }))
                                    }
                                    placeholder="0"
                                    className="w-20 h-7 text-xs tabular-nums"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-600 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                            Use the dropdown beside each checked lead on the left to assign it individually to an active employee.
                          </p>
                        )}

                        <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowReassign}
                            onChange={(e) => setAllowReassign(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <span>
                            <b className="text-slate-800">Allow authorised reassignment</b> of already-assigned leads (preserves previous owner history and audit log).
                          </span>
                        </label>

                        <FieldLabel>
                          <span>Allocation Note (optional)</span>
                          <Textarea
                            value={allocNote}
                            onChange={(e) => setAllocNote(e.target.value)}
                            placeholder="Optional handover or priority instruction…"
                            className="min-h-[60px] text-xs"
                            maxLength={400}
                          />
                        </FieldLabel>

                        {/* Live Preview */}
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs space-y-1.5">
                          <div className="font-semibold text-slate-800">
                            Allocation Preview: {allocationPreview.totalAssigned} of {allocationPreview.totalSelected} selected lead(s) ({allocationPreview.newAssignments} new
                            {allocationPreview.alreadyAssignedCount > 0 ? `, ${allocationPreview.alreadyAssignedCount} already assigned` : ''})
                          </div>
                          {allocationPreview.breakdown.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {allocationPreview.breakdown.map((b) => (
                                <span
                                  key={b.id}
                                  className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                                >
                                  {b.name} ({b.role}): <b className="ml-1 tabular-nums">{b.count}</b>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="text-slate-400">Select leads and active employees to preview distribution.</div>
                          )}
                        </div>

                        {allocConfirmOpen && (
                          <div className="rounded-lg border-2 border-[var(--color-brand)] bg-indigo-50/40 p-3 text-xs space-y-2">
                            <div className="font-bold text-slate-900">Confirm Allocation Before Saving</div>
                            <div className="text-slate-700">
                              Sheet: <b>{activeBatch.sheetName}</b> · Product: <b>{activeBatch.productName}</b> · Total: <b>{allocationPreview.totalAssigned}</b> ({allocationPreview.newAssignments} new, {allocationPreview.alreadyAssignedCount} reassigned)
                            </div>
                            <div className="text-slate-600">
                              Targets: {allocationPreview.breakdown.map((b) => `${b.name} (${b.role}: ${b.count})`).join(', ')}
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setAllocConfirmOpen(false)}
                                disabled={allocating}
                              >
                                Cancel
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void handleAllocate(true)}
                                disabled={allocating}
                              >
                                {allocating ? 'Saving…' : 'Confirm & Save Allocation'}
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end">
                          <Button
                            onClick={() => void handleAllocate(false)}
                            disabled={allocating || allocationPreview.totalAssigned === 0}
                          >
                            {allocating ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Allocating…
                              </>
                            ) : activeBatch.status === 'allocation_failed' ? (
                              <>
                                <RefreshCw className="w-4 h-4" />
                                Retry Allocation
                              </>
                            ) : (
                              <>
                                <Users className="w-4 h-4" />
                                Review & Allocate
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Allocation History Table */}
                    {activeBatch.allocations.length > 0 && (
                      <div className="space-y-2 pt-3 border-t border-slate-100">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                          Allocation History ({activeBatch.allocations.length})
                        </h4>
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                <th className="text-left px-3 py-2 font-semibold">Lead</th>
                                <th className="text-left px-3 py-2 font-semibold">Assigned To</th>
                                <th className="text-left px-3 py-2 font-semibold">Role</th>
                                <th className="text-left px-3 py-2 font-semibold">Previous Owner</th>
                                <th className="text-left px-3 py-2 font-semibold">Assigned By</th>
                                <th className="text-left px-3 py-2 font-semibold">Mode</th>
                                <th className="text-left px-3 py-2 font-semibold">Status</th>
                                <th className="text-left px-3 py-2 font-semibold">Timestamp</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {activeBatch.allocations.map((a) => (
                                <tr key={a.id}>
                                  <td className="px-3 py-2">
                                    <div className="font-medium text-slate-900">{a.leadName}</div>
                                    <div className="font-mono text-[10px] text-slate-500">{a.leadToken}</div>
                                  </td>
                                  <td className="px-3 py-2 font-medium text-slate-800">{a.assignedToName}</td>
                                  <td className="px-3 py-2 text-slate-600 capitalize">
                                    {(a.assignedToRole || 'executive').replace(/_/g, ' ')}
                                  </td>
                                  <td className="px-3 py-2 text-slate-600">{a.previousOwner || 'Unassigned'}</td>
                                  <td className="px-3 py-2 text-slate-600">
                                    {a.assignedByName}{' '}
                                    <span className="text-[10px] text-slate-400">
                                      ({a.assignedByRole.replace(/_/g, ' ')})
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 capitalize text-slate-600">
                                    {a.allocationMode.replace(/_/g, ' ')}
                                  </td>
                                  <td className="px-3 py-2">
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium capitalize ${
                                        a.status === 'active'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-slate-100 text-slate-600 border-slate-200'
                                      }`}
                                    >
                                      {a.status}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                                    {fmtDateTime(a.assignedAt)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
