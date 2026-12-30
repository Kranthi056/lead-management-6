import * as React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { STATUS_NAMES } from '@/src/lib/config';
import type { DateFilters, Lead, LeadFilters, UploadedSheetOption } from '@/src/lib/types';
import { uniqueValues } from '@/src/lib/utils';
import { FieldLabel, Input, SelectNative } from '@/src/components/ui/input';
import { Button } from '@/src/components/ui/button';

interface FilterBarProps {
  filters: DateFilters & Partial<Pick<LeadFilters, 'q' | 'status' | 'sheetId' | 'enquiry'>>;
  onChange: (patch: Partial<LeadFilters>) => void;
  onReset?: () => void;
  leads: Lead[];
  sources: string[];
  products: string[];
  campaigns: string[];
  owners: string[];
  sheetOptions?: UploadedSheetOption[];
  showSearch?: boolean;
  showStatus?: boolean;
  showSheetFilter?: boolean;
  showEnquiryFilter?: boolean;
  hideOwnerFilter?: boolean;
}

function norm(v?: string | null): string {
  return String(v || '').trim().toLowerCase();
}

function leadMatchesSheet(lead: Lead, sheetId?: string): boolean {
  if (!sheetId) return true;
  const refs = lead.sheetReferences || [];
  if (sheetId === '__none') return refs.length === 0 && !lead.sourceSheetId;
  return (
    lead.sourceSheetId === sheetId ||
    lead.sourceSheetName === sheetId ||
    refs.some((r) => r.sheetId === sheetId || r.sheetName === sheetId)
  );
}

function leadMatchesProduct(lead: Lead, product?: string): boolean {
  if (!product) return true;
  return norm(lead.product) === norm(product);
}

function uniqueSorted(values: Array<string | undefined | null>): string[] {
  const seen = new Map<string, string>();
  for (const raw of values) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const k = trimmed.toLowerCase();
    if (!seen.has(k)) seen.set(k, trimmed);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

function hasOption(options: string[], value?: string): boolean {
  if (!value) return true;
  const target = norm(value);
  return options.some((o) => norm(o) === target);
}

export function FilterBar({
  filters,
  onChange,
  onReset,
  leads,
  sources,
  products,
  campaigns,
  owners,
  sheetOptions = [],
  showSearch = false,
  showStatus = false,
  showSheetFilter = false,
  showEnquiryFilter = false,
  hideOwnerFilter = false,
}: FilterBarProps) {
  // 1. Product options (top of cascade)
  const productOpts = React.useMemo(() => {
    const fromSheets = sheetOptions.map((s) => s.productName).filter(Boolean);
    return uniqueValues(leads, 'product', [...products, ...fromSheets]);
  }, [leads, products, sheetOptions]);

  const leadsByProduct = React.useMemo(
    () => leads.filter((l) => leadMatchesProduct(l, filters.product)),
    [leads, filters.product],
  );

  // 2. Uploaded Sheet options (filtered by Product)
  const filteredSheets = React.useMemo(() => {
    if (!filters.product) return sheetOptions;
    const target = norm(filters.product);
    return sheetOptions.filter((s) => norm(s.productName) === target);
  }, [sheetOptions, filters.product]);

  const leadsBySheet = React.useMemo(
    () => leadsByProduct.filter((l) => leadMatchesSheet(l, filters.sheetId)),
    [leadsByProduct, filters.sheetId],
  );

  // 3. Campaign options (filtered by Product -> Sheet)
  const campaignOpts = React.useMemo(() => {
    const derived = uniqueSorted(leadsBySheet.map((l) => l.campaign));
    if (derived.length > 0 || filters.product || filters.sheetId) return derived;
    return uniqueSorted(campaigns);
  }, [leadsBySheet, campaigns, filters.product, filters.sheetId]);

  const leadsByCampaign = React.useMemo(
    () =>
      filters.campaign
        ? leadsBySheet.filter((l) => norm(l.campaign) === norm(filters.campaign))
        : leadsBySheet,
    [leadsBySheet, filters.campaign],
  );

  // 4. Source options (filtered by Product -> Sheet -> Campaign)
  const sourceOpts = React.useMemo(() => {
    const derived = uniqueSorted(leadsByCampaign.map((l) => l.source));
    if (derived.length > 0 || filters.product || filters.sheetId || filters.campaign) {
      return derived;
    }
    return uniqueSorted(sources);
  }, [leadsByCampaign, sources, filters.product, filters.sheetId, filters.campaign]);

  const leadsBySource = React.useMemo(
    () =>
      filters.source
        ? leadsByCampaign.filter((l) => norm(l.source) === norm(filters.source))
        : leadsByCampaign,
    [leadsByCampaign, filters.source],
  );

  // 5. Status options (filtered by Product -> Sheet -> Campaign -> Source)
  const statusOpts = React.useMemo(() => {
    const derived = uniqueSorted(leadsBySource.map((l) => l.status));
    if (derived.length > 0 && (filters.product || filters.sheetId || filters.campaign || filters.source)) {
      return derived;
    }
    return uniqueSorted([...STATUS_NAMES, ...derived]);
  }, [leadsBySource, filters.product, filters.sheetId, filters.campaign, filters.source]);

  const leadsByStatus = React.useMemo(
    () =>
      filters.status
        ? leadsBySource.filter((l) => norm(l.status) === norm(filters.status))
        : leadsBySource,
    [leadsBySource, filters.status],
  );

  // 6. Enquiry options (filtered by Product -> Sheet -> Campaign -> Source -> Status)
  const enquiryOpts = React.useMemo(
    () => uniqueSorted(leadsByStatus.map((l) => l.enquiry)),
    [leadsByStatus],
  );

  const ownerOpts = React.useMemo(() => uniqueValues(leads, 'owner', owners), [leads, owners]);

  // Cascade helper: recomputes child options for a proposed state and clears invalid children
  const applyCascade = (patch: Partial<LeadFilters>) => {
    const next = { ...filters, ...patch };
    const clearPatch: Partial<LeadFilters> = { ...patch, special: '' };

    const pLeads = leads.filter((l) => leadMatchesProduct(l, next.product));
    if (showSheetFilter && next.sheetId && next.sheetId !== '__none') {
      const validSheets = next.product
        ? sheetOptions.filter((s) => norm(s.productName) === norm(next.product))
        : sheetOptions;
      if (!validSheets.some((s) => s.id === next.sheetId)) {
        next.sheetId = '';
        clearPatch.sheetId = '';
      }
    }

    const sLeads = pLeads.filter((l) => leadMatchesSheet(l, next.sheetId));
    const nextCampaigns =
      sLeads.length > 0 || next.product || next.sheetId
        ? uniqueSorted(sLeads.map((l) => l.campaign))
        : uniqueSorted(campaigns);
    if (next.campaign && !hasOption(nextCampaigns, next.campaign)) {
      next.campaign = '';
      clearPatch.campaign = '';
    }

    const cLeads = next.campaign
      ? sLeads.filter((l) => norm(l.campaign) === norm(next.campaign))
      : sLeads;
    const nextSources =
      cLeads.length > 0 || next.product || next.sheetId || next.campaign
        ? uniqueSorted(cLeads.map((l) => l.source))
        : uniqueSorted(sources);
    if (next.source && !hasOption(nextSources, next.source)) {
      next.source = '';
      clearPatch.source = '';
    }

    const srcLeads = next.source
      ? cLeads.filter((l) => norm(l.source) === norm(next.source))
      : cLeads;
    const derivedStatuses = uniqueSorted(srcLeads.map((l) => l.status));
    const nextStatuses =
      derivedStatuses.length > 0 && (next.product || next.sheetId || next.campaign || next.source)
        ? derivedStatuses
        : uniqueSorted([...STATUS_NAMES, ...derivedStatuses]);
    if (showStatus && next.status && !hasOption(nextStatuses, next.status)) {
      next.status = '';
      clearPatch.status = '';
    }

    const stLeads = next.status
      ? srcLeads.filter((l) => norm(l.status) === norm(next.status))
      : srcLeads;
    const nextEnquiries = uniqueSorted(stLeads.map((l) => l.enquiry));
    if (showEnquiryFilter && next.enquiry && !hasOption(nextEnquiries, next.enquiry)) {
      next.enquiry = '';
      clearPatch.enquiry = '';
    }

    onChange(clearPatch);
  };

  const hasActiveFilter =
    filters.range !== 'all' ||
    Boolean(filters.product) ||
    Boolean(filters.sheetId) ||
    Boolean(filters.campaign) ||
    Boolean(filters.source) ||
    Boolean(filters.status) ||
    Boolean(filters.enquiry) ||
    Boolean(filters.owner) ||
    Boolean(filters.q);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card mb-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 xl:grid-cols-7 gap-3 items-end">
        {showSearch && (
          <FieldLabel className="sm:col-span-2">
            <span>Search name, institute, phone, email</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={filters.q || ''}
                onChange={(e) => onChange({ q: e.target.value, special: '' })}
                placeholder="Search leads…"
                className="pl-8"
              />
            </div>
          </FieldLabel>
        )}

        {/* Strict Cascading Order: 1. Product */}
        <FieldLabel>
          <span>Product</span>
          <SelectNative
            value={filters.product}
            onChange={(e) => applyCascade({ product: e.target.value })}
          >
            <option value="">All products</option>
            {productOpts.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        {/* 2. Uploaded Sheet */}
        {showSheetFilter && (
          <FieldLabel>
            <span>Uploaded Sheet</span>
            <SelectNative
              value={filters.sheetId || ''}
              onChange={(e) => applyCascade({ sheetId: e.target.value })}
            >
              <option value="">
                {filters.product ? `All ${filters.product} sheets` : 'All sheets'}
              </option>
              {filteredSheets.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {sh.name} ({sh.sheetCode})
                </option>
              ))}
              {!filters.product && sheetOptions.length > 0 && (
                <option value="__none">Manual / unlinked leads</option>
              )}
            </SelectNative>
          </FieldLabel>
        )}

        {/* 3. Campaign */}
        <FieldLabel>
          <span>Campaign</span>
          <SelectNative
            value={filters.campaign}
            onChange={(e) => applyCascade({ campaign: e.target.value })}
          >
            <option value="">All campaigns</option>
            {campaignOpts.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        {/* 4. Source */}
        <FieldLabel>
          <span>Source</span>
          <SelectNative
            value={filters.source}
            onChange={(e) => applyCascade({ source: e.target.value })}
          >
            <option value="">All sources</option>
            {sourceOpts.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNative>
        </FieldLabel>

        {/* 5. Status */}
        {showStatus && (
          <FieldLabel>
            <span>Status</span>
            <SelectNative
              value={filters.status || ''}
              onChange={(e) => applyCascade({ status: e.target.value })}
            >
              <option value="">All statuses</option>
              {statusOpts.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </SelectNative>
          </FieldLabel>
        )}

        {/* 6. Enquiry */}
        {showEnquiryFilter && (
          <FieldLabel>
            <span>Enquiry</span>
            <SelectNative
              value={filters.enquiry || ''}
              onChange={(e) => applyCascade({ enquiry: e.target.value })}
            >
              <option value="">All enquiries</option>
              {enquiryOpts.map((enq) => (
                <option key={enq} value={enq}>
                  {enq.length > 42 ? `${enq.slice(0, 42)}…` : enq}
                </option>
              ))}
            </SelectNative>
          </FieldLabel>
        )}

        {!hideOwnerFilter && (
          <FieldLabel>
            <span>Owner</span>
            <SelectNative
              value={filters.owner}
              onChange={(e) => onChange({ owner: e.target.value, special: '' })}
            >
              <option value="">All owners</option>
              {ownerOpts.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
              <option value="__none">Unassigned</option>
            </SelectNative>
          </FieldLabel>
        )}

        <FieldLabel>
          <span>Enquiry date</span>
          <SelectNative
            value={filters.range}
            onChange={(e) => onChange({ range: e.target.value, special: '' })}
          >
            <option value="all">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="custom">Custom…</option>
          </SelectNative>
        </FieldLabel>

        {filters.range === 'custom' && (
          <>
            <FieldLabel>
              <span>From</span>
              <Input
                type="date"
                value={filters.from}
                onChange={(e) => onChange({ from: e.target.value, special: '' })}
              />
            </FieldLabel>
            <FieldLabel>
              <span>To</span>
              <Input
                type="date"
                value={filters.to}
                onChange={(e) => onChange({ to: e.target.value, special: '' })}
              />
            </FieldLabel>
          </>
        )}

        {onReset && hasActiveFilter && (
          <div className="flex items-end">
            <Button
              variant="ghost"
              size="default"
              onClick={onReset}
              className="text-slate-600 hover:text-slate-900"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

