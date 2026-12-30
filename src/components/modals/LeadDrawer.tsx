import * as React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  History,
  Lock,
  MapPin,
  MessageSquarePlus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  ACTIVITY_CHANNELS,
  CLOSED_STATUSES,
  LEADDESK_CONFIG,
  STATUS_NAMES,
} from '@/src/lib/config';
import type { AppSettings, Lead } from '@/src/lib/types';
import { ROLES, type UserRole } from '@/src/lib/roles';
import { api, type LeadAuditEntry } from '@/src/services/api';
import type { LeadColumnConfig } from '@/src/services/columnsApi';
import { followUpsApi, type FollowUpRecord } from '@/src/services/followUpsApi';
import { scheduleApi, type MeetingRecord, type VisitRecord } from '@/src/services/scheduleApi';
import {
  findDuplicates,
  fmtD,
  fmtPhone,
  outcome,
  today,
  uniqueValues,
} from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input, SelectNative, Textarea } from '@/src/components/ui/input';
import { OutcomeBadge, StatusBadge } from '@/src/components/ui/crm-badges';

function isSafeHttpsUrl(raw: string): boolean {
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

interface LeadDrawerProps {
  open: boolean;
  lead: Lead | null; // null = new enquiry
  allLeads: Lead[];
  settings: AppSettings;
  owners: string[];
  currentUser: string;
  role: UserRole;
  columnConfigs?: LeadColumnConfig[];
  onClose: () => void;
  onCreate: (payload: Partial<Lead> & { note?: string; actor?: string }) => Promise<Lead>;
  onUpdate: (
    id: string,
    payload: Partial<Lead> & { actor?: string; expectedVersion?: number },
  ) => Promise<Lead>;
  onDelete: (id: string) => Promise<void>;
  onLogActivity: (
    id: string,
    payload: { channel: string; status: string; nextFollowUp: string; text: string; by: string },
  ) => Promise<Lead>;
  onMergeRepeat: (
    id: string,
    payload: Partial<Lead> & { note?: string; by?: string },
  ) => Promise<Lead>;
  onOpenLead: (id: string) => void;
  onOpenReport: (lead: Lead) => void;
  onDataChanged?: () => void;
  onNavigateSchedule?: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function LeadDrawer({
  open,
  lead,
  allLeads,
  settings,
  owners,
  currentUser,
  role,
  columnConfigs = [],
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onLogActivity,
  onMergeRepeat,
  onOpenLead,
  onOpenReport,
  onDataChanged,
  onNavigateSchedule,
  onNotify,
}: LeadDrawerProps) {
  const isNew = !lead;
  const isAdmin = ROLES[role].permissions.canDeleteLeads;
  const isWonLockedForExec = Boolean(lead && lead.status === 'Won' && role === 'executive');
  const canScheduleFollowUp =
    Boolean(lead) && !isWonLockedForExec && role !== 'director' && role !== 'seo_manager';

  const customColumns = React.useMemo(
    () =>
      columnConfigs
        .filter((c) => !c.isCore && c.isActive && !c.isArchived && c.sourceStatus !== 'detected_pending')
        .sort((a, b) => a.defaultOrder - b.defaultOrder || a.displayName.localeCompare(b.displayName)),
    [columnConfigs],
  );

  const [form, setForm] = React.useState<Record<string, string>>({});
  const [customForm, setCustomForm] = React.useState<Record<string, string>>({});
  const [firstNote, setFirstNote] = React.useState('');
  const [actCh, setActCh] = React.useState<string>('Call');
  const [actSt, setActSt] = React.useState('New');
  const [actFu, setActFu] = React.useState('');
  const [actText, setActText] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [logging, setLogging] = React.useState(false);
  const [delArm, setDelArm] = React.useState(false);
  const [forceDup, setForceDup] = React.useState(false);
  const [auditOpen, setAuditOpen] = React.useState(false);
  const [auditEntries, setAuditEntries] = React.useState<LeadAuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = React.useState(false);
  const [auditLoadedFor, setAuditLoadedFor] = React.useState<string | null>(null);

  const [linkedFollowUps, setLinkedFollowUps] = React.useState<FollowUpRecord[]>([]);
  const [linkedMeetings, setLinkedMeetings] = React.useState<MeetingRecord[]>([]);
  const [linkedVisits, setLinkedVisits] = React.useState<VisitRecord[]>([]);
  const [relatedLoading, setRelatedLoading] = React.useState(false);
  const [showFuForm, setShowFuForm] = React.useState(false);
  const [fuDate, setFuDate] = React.useState(today());
  const [fuTime, setFuTime] = React.useState('10:00');
  const [fuMethod, setFuMethod] = React.useState('Call');
  const [fuRemarks, setFuRemarks] = React.useState('');
  const [savingFu, setSavingFu] = React.useState(false);

  const loadRelated = React.useCallback(async (leadId: string) => {
    if (role === 'seo_manager') {
      setLinkedFollowUps([]);
      setLinkedMeetings([]);
      setLinkedVisits([]);
      return;
    }
    setRelatedLoading(true);
    try {
      const [fuRes, mtgRes, visRes] = await Promise.all([
        followUpsApi.list({ leadId }).catch(() => ({ followUps: [] as FollowUpRecord[] })),
        scheduleApi.listMeetings({ leadId }).catch(() => ({ meetings: [] as MeetingRecord[] })),
        scheduleApi.listVisits({ leadId }).catch(() => ({ visits: [] as VisitRecord[] })),
      ]);
      setLinkedFollowUps(fuRes.followUps || []);
      setLinkedMeetings(mtgRes.meetings || []);
      setLinkedVisits(visRes.visits || []);
    } finally {
      setRelatedLoading(false);
    }
  }, [role]);

  React.useEffect(() => {
    if (!open) return;
    setDelArm(false);
    setForceDup(false);
    setFirstNote('');
    setAuditOpen(false);
    setAuditEntries([]);
    setAuditLoadedFor(null);
    setShowFuForm(false);
    setFuDate(today());
    setFuTime('10:00');
    setFuMethod('Call');
    setFuRemarks('');
    if (lead) {
      const initial: Record<string, string> = {};
      for (const f of LEADDESK_CONFIG.fields) {
        const val = String((lead as unknown as Record<string, unknown>)[f.key] ?? '');
        initial[f.key] = f.type === 'date' ? val.slice(0, 10) : val;
      }
      initial.enquiry = String(lead.enquiry ?? '');
      setForm(initial);
      setCustomForm({ ...(lead.customFields || {}) });
      setActSt(lead.status);
      setActFu(lead.nextFollowUp || '');
      setActText('');
      setActCh('Call');
      void loadRelated(lead.id);
    } else {
      const initial: Record<string, string> = {};
      for (const f of LEADDESK_CONFIG.fields) initial[f.key] = '';
      initial.enquiry = '';
      initial.owner = currentUser || '';
      initial.status = STATUS_NAMES[0];
      initial.enquiryDate = today();
      setForm(initial);
      setCustomForm({});
      setLinkedFollowUps([]);
      setLinkedMeetings([]);
      setLinkedVisits([]);
    }
  }, [open, lead, currentUser, loadRelated]);

  const loadAudit = React.useCallback(async (leadId: string) => {
    setAuditLoading(true);
    try {
      const entries = await api.getLeadAudit(leadId);
      setAuditEntries(entries);
      setAuditLoadedFor(leadId);
    } catch (e) {
      onNotify((e as Error).message || 'Could not load audit history.', 'error');
    } finally {
      setAuditLoading(false);
    }
  }, [onNotify]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const dups = React.useMemo(() => {
    if (!open) return [];
    if (!form.phone && !form.email && !form.workEmail) return [];
    return findDuplicates(allLeads, form, lead?.id || '');
  }, [open, allLeads, form, lead?.id]);

  if (!open) return null;

  const setField = (key: string, val: string) => {
    setForceDup(false);
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const optionsFor = (listKey?: string, currentVal?: string) => {
    let base: string[] = [];
    if (listKey === 'owners') base = owners;
    else if (listKey === 'statuses') base = STATUS_NAMES;
    else if (listKey === 'sources') base = uniqueValues(allLeads, 'source', settings.sources);
    else if (listKey === 'products') base = uniqueValues(allLeads, 'product', settings.products);
    else if (listKey === 'campaigns') base = uniqueValues(allLeads, 'campaign', settings.campaigns);
    return [...new Set([...base, currentVal || ''].filter(Boolean))];
  };

  const handleSaveDetails = async () => {
    if (isWonLockedForExec) {
      onNotify('This Won lead is locked against Executive editing.', 'error');
      return;
    }
    if (!form.name?.trim()) {
      onNotify('Please enter a name.', 'error');
      return;
    }
    if (!form.phone?.trim() && !form.email?.trim() && !form.workEmail?.trim()) {
      onNotify('Please enter a phone number or email.', 'error');
      return;
    }
    if (isNew && dups.length > 0 && !forceDup) {
      onNotify('Possible duplicate detected. Merge into the existing lead or click Save again to create anyway.', 'error');
      setForceDup(true);
      return;
    }

    const payload: Partial<Lead> = {
      ...form,
      customFields: customForm,
    };
    if (payload.phone) payload.phone = fmtPhone(payload.phone) || payload.phone;
    if (payload.email) payload.email = payload.email.toLowerCase();
    if (payload.workEmail) payload.workEmail = payload.workEmail.toLowerCase();

    setSaving(true);
    try {
      if (isNew) {
        await onCreate({ ...payload, note: firstNote.trim(), actor: currentUser });
        onNotify('Enquiry saved.');
        onClose();
      } else if (lead) {
        await onUpdate(lead.id, {
          ...payload,
          actor: currentUser,
          expectedVersion: lead.version,
        });
        setAuditLoadedFor(null);
        if (auditOpen) void loadAudit(lead.id);
        onDataChanged?.();
        onNotify('Lead details saved.');
      }
    } catch (e) {
      const err = e as Error & { status?: number; code?: string };
      if (err.status === 409 || err.code === 'VERSION_CONFLICT') {
        onNotify('This lead was updated by another user. Close and reopen to load the latest version.', 'error');
      } else {
        onNotify(err.message, 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMerge = async (targetId: string) => {
    setSaving(true);
    try {
      const updated = await onMergeRepeat(targetId, {
        ...form,
        note: firstNote.trim(),
        by: currentUser,
      });
      onNotify('Added as repeat enquiry on existing lead.');
      onOpenLead(updated.id);
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLog = async () => {
    if (!lead) return;
    if (isWonLockedForExec) {
      onNotify('This Won lead is locked against Executive editing.', 'error');
      return;
    }
    if (!actText.trim() && actSt === lead.status && actFu === (lead.nextFollowUp || '')) {
      onNotify('Write what happened, or change status / follow-up date.', 'error');
      return;
    }
    setLogging(true);
    try {
      const updated = await onLogActivity(lead.id, {
        channel: actCh,
        status: actSt,
        nextFollowUp: CLOSED_STATUSES.includes(actSt) ? '' : actFu,
        text: actText.trim() || '(no note)',
        by: currentUser,
      });
      setActText('');
      setActSt(updated.status);
      setActFu(updated.nextFollowUp || '');
      void loadRelated(lead.id);
      onDataChanged?.();
      onNotify('Activity logged.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setLogging(false);
    }
  };

  const handleCreateFollowUp = async () => {
    if (!lead || !canScheduleFollowUp) return;
    if (!fuDate) {
      onNotify('Select a follow-up date.', 'error');
      return;
    }
    setSavingFu(true);
    try {
      await followUpsApi.create({
        leadId: lead.id,
        followUpDate: fuDate,
        followUpTime: fuTime,
        method: fuMethod,
        remarks: fuRemarks.trim(),
      });
      setShowFuForm(false);
      setFuRemarks('');
      await loadRelated(lead.id);
      onDataChanged?.();
      onNotify('Follow-up scheduled.');
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSavingFu(false);
    }
  };

  const handleDelete = async () => {
    if (!lead || !isAdmin) return;
    if (!delArm) {
      setDelArm(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(lead.id);
      onNotify('Lead deleted.');
      onClose();
    } catch (e) {
      onNotify((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[680px] bg-white h-full overflow-y-auto shadow-2xl border-l border-slate-200 flex flex-col animate-fade-in"
      >
        {/* Sticky Drawer Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-slate-900 truncate">
              {isNew ? 'New enquiry' : lead.name || '(no name)'}
            </h2>
            {isNew ? (
              <p className="text-xs text-slate-500 mt-0.5">
                Fill in what you know. Name and phone (or email) are required.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500">
                {lead.token && (
                  <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                    {lead.token}
                  </span>
                )}
                <StatusBadge status={lead.status} />
                <OutcomeBadge outcome={outcome(lead)} />
                <span className="truncate">
                  {[lead.institute, lead.source].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close drawer">
            <X className="w-4.5 h-4.5" />
          </Button>
        </div>

        {/* Drawer Body */}
        <div className="p-6 space-y-6 flex-1">
          {/* Duplicate Warning */}
          {dups.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4.5 h-4.5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="font-semibold text-red-800">Possible duplicate enquiry</p>
                  <p className="text-xs text-red-700 leading-relaxed">
                    Same phone or email as:{' '}
                    {dups.map((d, i) => (
                      <React.Fragment key={d.id}>
                        {i > 0 && ', '}
                        <button
                          type="button"
                          onClick={() => onOpenLead(d.id)}
                          className="font-semibold underline hover:text-red-900 cursor-pointer"
                        >
                          {d.name} ({d.source || 'no source'}, {d.owner || 'unassigned'})
                        </button>
                      </React.Fragment>
                    ))}
                  </p>
                  {isNew && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleMerge(dups[0].id)}
                      disabled={saving}
                      className="border-red-300 text-red-800 hover:bg-red-100"
                    >
                      Add as a repeat enquiry on existing lead
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Won Lead Lock Banner (Executive view-only) */}
          {!isNew && lead && isWonLockedForExec && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Won — Locked against Executive editing
                </p>
                <p className="text-emerald-800/90">
                  This record is view-only for Executives. Super Admin or Marketing Manager retains edit access.
                  {(lead.wonByName || lead.wonAt) && (
                    <span className="block mt-0.5 text-[11px] text-emerald-700">
                      Marked Won{lead.wonByName ? ` by ${lead.wonByName}` : ''}
                      {lead.wonAt ? ` on ${fmtD(lead.wonAt)}` : ''}.
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Linked Uploaded Sheet References */}
          {!isNew && lead && lead.sheetReferences && lead.sheetReferences.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold text-slate-500 mr-1">Sheets:</span>
              {lead.sheetReferences.map((ref) => (
                <span
                  key={ref.id}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700"
                >
                  <span className="font-medium">{ref.sheetName}</span>
                  {ref.sheetCode && <span className="font-mono text-[10px] text-slate-400">{ref.sheetCode}</span>}
                  {ref.productName && <span className="text-slate-400">· {ref.productName}</span>}
                </span>
              ))}
            </div>
          )}

          {/* Log Activity Section (existing leads) */}
          {!isNew && lead && !isWonLockedForExec && (
            <div className="rounded-xl border border-blue-200/70 bg-blue-50/40 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-[var(--color-brand)]" />
                <h3 className="text-sm font-semibold text-slate-900">Log activity</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FieldLabel>
                  <span>Channel</span>
                  <SelectNative value={actCh} onChange={(e) => setActCh(e.target.value)}>
                    {ACTIVITY_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel>
                  <span>New status</span>
                  <SelectNative
                    value={actSt}
                    onChange={(e) => {
                      const next = e.target.value;
                      setActSt(next);
                      if (CLOSED_STATUSES.includes(next)) setActFu('');
                    }}
                  >
                    {STATUS_NAMES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectNative>
                </FieldLabel>
                <FieldLabel>
                  <span>Next follow-up</span>
                  <Input
                    type="date"
                    value={actFu}
                    onChange={(e) => setActFu(e.target.value)}
                    disabled={CLOSED_STATUSES.includes(actSt)}
                  />
                </FieldLabel>
              </div>
              <FieldLabel>
                <span>What happened?</span>
                <Textarea
                  value={actText}
                  onChange={(e) => setActText(e.target.value)}
                  placeholder="e.g. Spoke to HOD, wants quotation for 3 departments. Call back Monday."
                  className="min-h-[70px] bg-white"
                />
              </FieldLabel>
              <div className="flex justify-end">
                <Button onClick={handleLog} disabled={logging}>
                  {logging ? 'Saving…' : 'Save activity'}
                </Button>
              </div>
            </div>
          )}

          {/* Lead Details Form */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">Lead details</h3>
            <fieldset disabled={isWonLockedForExec} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {LEADDESK_CONFIG.fields.map((f) => {
                const isReq = f.required || f.key === 'phone';
                const val = form[f.key] ?? '';
                if (f.type === 'select') {
                  const opts = optionsFor(f.list, val);
                  return (
                    <FieldLabel key={f.key}>
                      <span>
                        {f.label}
                        {isReq ? ' *' : ''}
                      </span>
                      <SelectNative
                        value={val}
                        onChange={(e) => setField(f.key, e.target.value)}
                      >
                        {f.key !== 'status' && <option value="">—</option>}
                        {opts.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </SelectNative>
                    </FieldLabel>
                  );
                }
                if (f.type === 'combo') {
                  const opts = optionsFor(f.list, val);
                  return (
                    <FieldLabel key={f.key}>
                      <span>{f.label}</span>
                      <Input
                        list={`dl_${f.key}`}
                        value={val}
                        onChange={(e) => setField(f.key, e.target.value)}
                        placeholder={f.placeholder}
                      />
                      <datalist id={`dl_${f.key}`}>
                        {opts.map((o) => (
                          <option key={o} value={o} />
                        ))}
                      </datalist>
                    </FieldLabel>
                  );
                }
                return (
                  <FieldLabel key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
                    <span>
                      {f.label}
                      {isReq ? ' *' : ''}
                    </span>
                    <Input
                      type={
                        f.type === 'date'
                          ? 'date'
                          : f.type === 'email'
                            ? 'email'
                            : f.type === 'tel'
                              ? 'tel'
                              : 'text'
                      }
                      inputMode={f.type === 'number' ? 'decimal' : undefined}
                      value={val}
                      onChange={(e) => setField(f.key, e.target.value)}
                      placeholder={f.placeholder}
                    />
                  </FieldLabel>
                );
              })}

              <FieldLabel className="sm:col-span-2">
                <span>Enquiry Details</span>
                <Textarea
                  value={form.enquiry ?? ''}
                  onChange={(e) => setField('enquiry', e.target.value)}
                  placeholder="Specific enquiry, requirement, or question from the lead"
                  className="min-h-[64px]"
                />
              </FieldLabel>

              {customColumns.length > 0 && (
                <>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Custom &amp; Detected Fields
                    </span>
                  </div>
                  {customColumns.map((col) => {
                    const cVal = customForm[col.fieldKey] ?? '';
                    const setCustom = (v: string) =>
                      setCustomForm((prev) => ({ ...prev, [col.fieldKey]: v }));
                    if (col.dataType === 'textarea') {
                      return (
                        <FieldLabel key={col.id} className="sm:col-span-2">
                          <span>{col.displayName}</span>
                          <Textarea
                            value={cVal}
                            onChange={(e) => setCustom(e.target.value)}
                            className="min-h-[60px]"
                          />
                        </FieldLabel>
                      );
                    }
                    if (col.dataType === 'select' && col.options.length > 0) {
                      return (
                        <FieldLabel key={col.id}>
                          <span>{col.displayName}</span>
                          <SelectNative value={cVal} onChange={(e) => setCustom(e.target.value)}>
                            <option value="">—</option>
                            {col.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                            {cVal && !col.options.includes(cVal) && (
                              <option value={cVal}>{cVal}</option>
                            )}
                          </SelectNative>
                        </FieldLabel>
                      );
                    }
                    return (
                      <FieldLabel key={col.id}>
                        <span>{col.displayName}</span>
                        <Input
                          type={
                            col.dataType === 'date'
                              ? 'date'
                              : col.dataType === 'email'
                                ? 'email'
                                : col.dataType === 'tel'
                                  ? 'tel'
                                  : col.dataType === 'number'
                                    ? 'number'
                                    : 'text'
                          }
                          value={cVal}
                          onChange={(e) => setCustom(e.target.value)}
                        />
                      </FieldLabel>
                    );
                  })}
                </>
              )}

              {isNew && (
                <FieldLabel className="sm:col-span-2">
                  <span>Enquiry message / first note</span>
                  <Textarea
                    value={firstNote}
                    onChange={(e) => setFirstNote(e.target.value)}
                    placeholder="What did they ask for?"
                  />
                </FieldLabel>
              )}
            </fieldset>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100">
              {!isNew && lead && (
                <>
                  <Button variant="outline" onClick={() => onOpenReport(lead)}>
                    <FileText className="w-4 h-4" />
                    Lead report
                  </Button>
                  {isAdmin && (
                    <Button
                      variant={delArm ? 'destructiveSolid' : 'destructive'}
                      onClick={handleDelete}
                      disabled={saving}
                    >
                      <Trash2 className="w-4 h-4" />
                      {delArm ? 'Click again to delete permanently' : 'Delete lead'}
                    </Button>
                  )}
                </>
              )}
              {!isWonLockedForExec && (
                <Button onClick={handleSaveDetails} disabled={saving}>
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Saving…' : isNew ? 'Save enquiry' : 'Save details'}
                </Button>
              )}
            </div>
          </div>

          {/* Follow-ups Section (multiple non-overwriting follow-ups) */}
          {!isNew && lead && role !== 'seo_manager' && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <CalendarClock className="w-4 h-4 text-slate-500" />
                  Follow-ups ({linkedFollowUps.length})
                </h3>
                {canScheduleFollowUp && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowFuForm((v) => !v)}
                  >
                    {showFuForm ? 'Cancel' : 'Schedule follow-up'}
                  </Button>
                )}
              </div>

              {showFuForm && canScheduleFollowUp && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <FieldLabel>
                      <span>Date</span>
                      <Input type="date" value={fuDate} onChange={(e) => setFuDate(e.target.value)} />
                    </FieldLabel>
                    <FieldLabel>
                      <span>Time</span>
                      <Input type="time" value={fuTime} onChange={(e) => setFuTime(e.target.value)} />
                    </FieldLabel>
                    <FieldLabel>
                      <span>Method</span>
                      <SelectNative value={fuMethod} onChange={(e) => setFuMethod(e.target.value)}>
                        {ACTIVITY_CHANNELS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </SelectNative>
                    </FieldLabel>
                  </div>
                  <FieldLabel>
                    <span>Remarks</span>
                    <Input
                      value={fuRemarks}
                      onChange={(e) => setFuRemarks(e.target.value)}
                      placeholder="Purpose or agenda for this follow-up"
                    />
                  </FieldLabel>
                  <div className="flex justify-end">
                    <Button size="sm" onClick={handleCreateFollowUp} disabled={savingFu}>
                      {savingFu ? 'Saving…' : 'Add follow-up'}
                    </Button>
                  </div>
                </div>
              )}

              {relatedLoading ? (
                <p className="text-xs text-slate-500">Loading follow-ups…</p>
              ) : linkedFollowUps.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {lead.nextFollowUp
                    ? `Scheduled on ${fmtD(lead.nextFollowUp)} (legacy date).`
                    : 'No follow-ups recorded yet.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {linkedFollowUps.map((fu) => (
                    <li
                      key={fu.id}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {fmtD(fu.followUpDate)}{fu.followUpTime ? ` · ${fu.followUpTime}` : ''} · {fu.method}
                        </span>
                        <span
                          className={
                            fu.bucket === 'overdue'
                              ? 'rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700'
                              : fu.bucket === 'due_today'
                                ? 'rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800'
                                : fu.status === 'completed'
                                  ? 'rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700'
                                  : 'rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700'
                          }
                        >
                          {fu.bucket.replace(/_/g, ' ')}
                        </span>
                      </div>
                      {fu.remarks && <p className="text-slate-600">{fu.remarks}</p>}
                      {fu.outcome && (
                        <p className="text-emerald-700 font-medium">Outcome: {fu.outcome}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Meetings & Visits linked to this lead */}
          {!isNew && lead && role !== 'seo_manager' && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Video className="w-4 h-4 text-slate-500" />
                  Meetings &amp; Visits ({linkedMeetings.length + linkedVisits.length})
                </h3>
                {onNavigateSchedule && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onClose();
                      onNavigateSchedule('meetings');
                    }}
                  >
                    Open Schedule
                  </Button>
                )}
              </div>

              {relatedLoading ? (
                <p className="text-xs text-slate-500">Loading meetings &amp; visits…</p>
              ) : linkedMeetings.length === 0 && linkedVisits.length === 0 ? (
                <p className="text-xs text-slate-500">No meetings or visits linked to this lead.</p>
              ) : (
                <ul className="space-y-2">
                  {linkedMeetings.map((m) => (
                    <li key={m.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <Video className="w-3.5 h-3.5 text-blue-600" />
                          {m.title}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {m.status}
                        </span>
                      </div>
                      <p className="text-slate-600 tabular-nums">
                        {fmtD(m.meetingDate)} · {m.startTime}–{m.endTime} · {m.mode}
                      </p>
                      {m.outcome && <p className="text-emerald-700 font-medium">Outcome: {m.outcome}</p>}
                      {m.meetLink && isSafeHttpsUrl(m.meetLink) && (
                        <a
                          href={m.meetLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--color-brand)] font-medium hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" /> Open Meet
                        </a>
                      )}
                    </li>
                  ))}
                  {linkedVisits.map((v) => (
                    <li key={v.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <MapPin className="w-3.5 h-3.5 text-violet-600" />
                          {v.title}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {v.status}
                        </span>
                      </div>
                      <p className="text-slate-600 tabular-nums">
                        {fmtD(v.visitDate)} · {v.startTime}–{v.endTime}
                        {(v.area || v.city) ? ` · ${[v.area, v.city].filter(Boolean).join(', ')}` : ''}
                      </p>
                      {v.outcome && <p className="text-emerald-700 font-medium">Outcome: {v.outcome}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Activity History Timeline */}
          {!isNew && lead && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Activity history ({lead.notes.length})
              </h3>
              {lead.notes.length === 0 ? (
                <p className="text-xs text-slate-500">No activity recorded yet.</p>
              ) : (
                <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
                  {lead.notes
                    .slice()
                    .reverse()
                    .map((n, i) => (
                      <li key={n.id || i} className="pl-5 relative">
                        <span className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-[var(--color-brand)] ring-2 ring-white" />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-medium text-slate-700 tabular-nums">
                            {fmtD(n.at)}
                          </span>
                          {n.by && <span>· {n.by}</span>}
                          {n.ch && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {n.ch}
                            </span>
                          )}
                          {n.st && (
                            <span className="text-[var(--color-brand)] font-semibold">
                              status → {n.st}
                            </span>
                          )}
                          {n.outcome && (
                            <span className="text-emerald-700 font-medium">
                              outcome: {n.outcome}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 mt-1 whitespace-pre-wrap">{n.text}</p>
                        {(n.nextActionDate || n.updatedByName) && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {n.nextActionDate ? `Next action: ${fmtD(n.nextActionDate)}` : ''}
                            {n.nextActionDate && n.updatedByName ? ' · ' : ''}
                            {n.updatedByName ? `Updated by ${n.updatedByName}` : ''}
                          </p>
                        )}
                      </li>
                    ))}
                </ol>
              )}
            </div>
          )}
          {/* Field Audit History (collapsible) */}
          {!isNew && lead && (
            <div className="pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !auditOpen;
                  setAuditOpen(nextOpen);
                  if (nextOpen && auditLoadedFor !== lead.id) {
                    void loadAudit(lead.id);
                  }
                }}
                className="w-full flex items-center justify-between text-left cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 group-hover:text-[var(--color-brand)]">
                  <History className="w-4 h-4 text-slate-500" />
                  Audit history
                  {typeof lead.version === 'number' && (
                    <span className="text-[11px] font-mono font-normal text-slate-400">
                      v{lead.version}
                    </span>
                  )}
                </span>
                {auditOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {auditOpen && (
                <div className="mt-3 space-y-2">
                  {auditLoading ? (
                    <p className="text-xs text-slate-500">Loading audit history…</p>
                  ) : auditEntries.length === 0 ? (
                    <p className="text-xs text-slate-500">No field edits or audit events recorded yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {auditEntries.map((entry) => {
                        const fmtAuditVal = (raw: unknown): string => {
                          if (raw === null || raw === undefined) return '—';
                          if (typeof raw === 'string') return raw || '(empty)';
                          if (typeof raw === 'object' && 'value' in (raw as Record<string, unknown>)) {
                            const inner = (raw as { value?: unknown }).value;
                            if (inner === null || inner === undefined || inner === '') return '(empty)';
                            return typeof inner === 'string' ? inner : JSON.stringify(inner);
                          }
                          return JSON.stringify(raw);
                        };
                        const prevStr = fmtAuditVal(entry.previousValue);
                        const nextStr = fmtAuditVal(entry.newValue);
                        const detailsObj =
                          entry.details && typeof entry.details === 'object'
                            ? (entry.details as { field?: string; source?: string })
                            : null;
                        return (
                          <li
                            key={entry.id}
                            className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">
                                {entry.event === 'lead_field_edited'
                                  ? `Edited ${detailsObj?.field || 'field'}`
                                  : entry.event.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {fmtD(entry.createdAt)}{' '}
                                {new Date(entry.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-1 break-words">
                              {entry.event === 'lead_field_edited' ? (
                                <span>
                                  <span className="line-through text-slate-400">{prevStr}</span>
                                  {' → '}
                                  <span className="font-medium text-slate-900">{nextStr}</span>
                                </span>
                              ) : (
                                entry.reason || (entry.newValue ? nextStr : '')
                              )}
                            </div>
                            {entry.actorEmail && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                by {entry.actorEmail}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
