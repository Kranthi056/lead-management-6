import * as React from 'react';
import { Menu, PanelRightOpen, Plus, Search, Upload } from 'lucide-react';
import { LEADDESK_CONFIG, NAV_TABS, STATUS_NAMES, type PageId } from '@/src/lib/config';
import type { Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import { PAGE_META, ROLES, type UserRole } from '@/src/lib/roles';
import { computeDupSet, fullText, outcome, phoneKey, uniqueValues, cn } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { StatusBadge } from '@/src/components/ui/crm-badges';
import { NotificationPanel } from '@/src/components/layout/NotificationPanel';
import { UserProfileMenu } from '@/src/components/layout/UserProfileMenu';

interface MainHeaderProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  leads: Lead[];
  team: TeamMember[];
  owners: string[];
  sources: string[];
  products: string[];
  campaigns: string[];
  authName: string;
  authEmail: string;
  currentUser: string;
  onUserChange: (name: string) => void;
  role: UserRole;
  unreadReportsCount: number;
  onOpenNewLead: () => void;
  onOpenLead: (id: string) => void;
  onUploadClick: () => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  onOpenMobileLeft: () => void;
  onOpenMobileRight: () => void;
  onLogout: () => Promise<void>;
}

interface SearchHit {
  group: string;
  title: React.ReactNode;
  sub: string;
  onSelect: () => void;
}

export function MainHeader({
  activePage,
  onNavigate,
  leads,
  team,
  owners,
  sources,
  products,
  campaigns,
  authName,
  authEmail,
  currentUser,
  onUserChange,
  role,
  unreadReportsCount,
  onOpenNewLead,
  onOpenLead,
  onUploadClick,
  onGoLeads,
  onOpenMobileLeft,
  onOpenMobileRight,
  onLogout,
}: MainHeaderProps) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [selIdx, setSelIdx] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);

  const roleDef = ROLES[role];
  const meta = PAGE_META[activePage];
  const dupSet = React.useMemo(() => computeDupSet(leads), [leads]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !/INPUT|TEXTAREA|SELECT/.test((document.activeElement?.tagName || '').toUpperCase())
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const hits = React.useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const qd = q.replace(/\D/g, '');
    const list: SearchHit[] = [];

    const visibleLeads = roleDef.permissions.scopeToOwnLeads
      ? leads.filter((l) => !l.owner || l.owner === currentUser)
      : leads;

    const matchedLeads = visibleLeads.filter(
      (l) => fullText(l).includes(q) || (qd.length >= 4 && phoneKey(l.phone).includes(qd)),
    );
    matchedLeads.slice(0, 8).forEach((l) => {
      list.push({
        group: 'Leads',
        title: (
          <span className="flex items-center gap-1.5 flex-wrap">
            {l.token && <span className="font-mono text-[11px] font-semibold text-slate-500">{l.token}</span>}
            <span className="font-medium text-slate-900">{l.name || '(no name)'}</span>
            <StatusBadge status={l.status} className="text-[10px] py-0 px-1.5" />
            {dupSet.has(l.id) && (
              <span className="rounded bg-red-600 text-white text-[10px] font-semibold px-1.5 py-0">
                Duplicate
              </span>
            )}
          </span>
        ),
        sub: [l.institute, l.phone, l.product, l.owner || 'Unassigned'].filter(Boolean).join(' · '),
        onSelect: () => onOpenLead(l.id),
      });
    });

    if (matchedLeads.length > 8) {
      list.push({
        group: 'Leads',
        title: <span className="font-semibold text-[var(--color-brand)]">Show all {matchedLeads.length} matching leads</span>,
        sub: 'Opens All Leads filtered by this search',
        onSelect: () => onGoLeads({ q: query.trim(), range: 'all' }),
      });
    }

    if (roleDef.allowedPages.includes('team')) {
      for (const m of team) {
        if ([m.name, m.email, m.phone, m.role, m.products].join(' ').toLowerCase().includes(q)) {
          list.push({
            group: role === 'super_admin' ? 'Account Control' : 'Team',
            title: <span className="font-medium text-slate-900">{m.name}</span>,
            sub: [m.role, m.email, m.products].filter(Boolean).join(' · '),
            onSelect: () => onNavigate('team'),
          });
        }
      }
    }

    const listChecks: Array<[string, string[], keyof Lead, keyof LeadFilters]> = [
      ['Source', uniqueValues(visibleLeads, 'source', sources), 'source', 'source'],
      ['Product', uniqueValues(visibleLeads, 'product', products), 'product', 'product'],
      ['Campaign', uniqueValues(visibleLeads, 'campaign', campaigns), 'campaign', 'campaign'],
    ];
    for (const [label, vals, leadKey, filterKey] of listChecks) {
      for (const v of vals) {
        if (v.toLowerCase().includes(q)) {
          const cnt = visibleLeads.filter((l) => l[leadKey] === v).length;
          list.push({
            group: 'Lists',
            title: <span>{label}: <b>{v}</b></span>,
            sub: `${cnt} leads`,
            onSelect: () => onGoLeads({ [filterKey]: v, range: 'all' }),
          });
        }
      }
    }

    for (const st of STATUS_NAMES) {
      if (st.toLowerCase().includes(q)) {
        const cnt = visibleLeads.filter((l) => l.status === st).length;
        list.push({
          group: 'Lists',
          title: (
            <span className="inline-flex items-center gap-1.5">
              Status: <StatusBadge status={st} className="text-[10px] py-0 px-1.5" />
            </span>
          ),
          sub: `${cnt} leads`,
          onSelect: () => onGoLeads({ status: st, range: 'all' }),
        });
      }
    }

    for (const o of ['Running', 'Converted', 'Closed'] as const) {
      if (o.toLowerCase().includes(q)) {
        const cnt = visibleLeads.filter((l) => outcome(l) === o).length;
        list.push({
          group: 'Lists',
          title: <span>Outcome: <b>{o}</b></span>,
          sub: `${cnt} leads`,
          onSelect: () => onGoLeads({ special: `oc_${o}`, range: 'all' }),
        });
      }
    }

    for (const tab of NAV_TABS) {
      if (!roleDef.allowedPages.includes(tab.id)) continue;
      if (`${tab.label} ${tab.desc}`.toLowerCase().includes(q)) {
        list.push({
          group: 'Pages',
          title: <span className="font-medium text-slate-900">{tab.label}</span>,
          sub: tab.desc,
          onSelect: () => onNavigate(tab.id),
        });
      }
    }

    return list;
  }, [query, leads, team, sources, products, campaigns, dupSet, roleDef, currentUser, onOpenLead, onGoLeads, onNavigate]);

  const handleSelect = (hit: SearchHit) => {
    setOpen(false);
    inputRef.current?.blur();
    hit.onSelect();
  };

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-5 flex items-center gap-3 shrink-0 z-20">
      {/* Mobile Left Drawer Toggle */}
      <button
        type="button"
        onClick={onOpenMobileLeft}
        aria-label="Open navigation menu"
        className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Menu className="w-4.5 h-4.5" />
      </button>

      {/* Page Title & Breadcrumb */}
      <div className="min-w-0 mr-auto leading-tight">
        <div className="flex items-center gap-2">
          <h1 className="font-display text-[15px] sm:text-base font-bold text-slate-900 truncate">
            {activePage === 'team' && role === 'super_admin' ? 'Account Control' : meta.title}
          </h1>
          <span
            className={cn(
              'hidden md:inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap',
              roleDef.badgeClass,
            )}
          >
            {roleDef.shortLabel}
          </span>
        </div>
        <p className="text-[11px] text-slate-400 hidden sm:block truncate">
          {LEADDESK_CONFIG.appName} /{' '}
          {activePage === 'team' && role === 'super_admin'
            ? 'Operations / Account Control'
            : meta.breadcrumb}
        </p>
      </div>

      {/* Global Search */}
      <div ref={boxRef} className="relative hidden md:block w-[240px] xl:w-[320px] shrink-0">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setSelIdx(0);
          }}
          onFocus={() => {
            if (query.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && hits[selIdx]) {
              e.preventDefault();
              handleSelect(hits[selIdx]);
            } else if (e.key === 'ArrowDown' && hits.length) {
              e.preventDefault();
              setSelIdx((i) => (i + 1) % hits.length);
            } else if (e.key === 'ArrowUp' && hits.length) {
              e.preventDefault();
              setSelIdx((i) => (i - 1 + hits.length) % hits.length);
            }
          }}
          placeholder="Search everything… (/)"
          aria-label="Global search"
          className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 pl-8.5 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]/20 focus:border-[var(--color-brand)] transition-colors"
        />

        {open && query.trim().length >= 2 && (
          <div className="absolute top-[calc(100%+6px)] left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-popover max-h-[65vh] overflow-y-auto z-50 divide-y divide-slate-100">
            {hits.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">Nothing found for “{query.trim()}”.</p>
            ) : (
              hits.map((h, i) => {
                const showHead = i === 0 || hits[i - 1].group !== h.group;
                return (
                  <React.Fragment key={i}>
                    {showHead && (
                      <div className="px-3.5 py-1.5 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        {h.group}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(h);
                      }}
                      className={cn(
                        'w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer block',
                        i === selIdx ? 'bg-blue-50/70' : 'hover:bg-slate-50',
                      )}
                    >
                      <div className="text-xs">{h.title}</div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{h.sub}</div>
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Shortcuts */}
      <div className="flex items-center gap-2 shrink-0">
        {roleDef.permissions.canImportExport && (
          <Button variant="outline" size="sm" onClick={onUploadClick} className="hidden sm:inline-flex h-9">
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden xl:inline">Upload Excel</span>
          </Button>
        )}
        {roleDef.permissions.canAddEnquiry && (
          <Button size="sm" onClick={onOpenNewLead} className="h-9">
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">New Enquiry</span>
          </Button>
        )}

        <NotificationPanel
          leads={
            roleDef.permissions.scopeToOwnLeads
              ? leads.filter((l) => !l.owner || l.owner === currentUser)
              : leads
          }
          unreadReportsCount={unreadReportsCount}
          onNavigate={onNavigate}
          onGoLeads={onGoLeads}
        />

        {/* Slide-over Context Panel Button on < xl screens */}
        <button
          type="button"
          onClick={onOpenMobileRight}
          title="Open context panel"
          aria-label="Open context panel"
          className="xl:hidden w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>

        <UserProfileMenu
          authName={authName}
          authEmail={authEmail}
          currentUser={currentUser}
          owners={owners}
          role={role}
          onUserChange={onUserChange}
          onLogout={onLogout}
          onOpenUserManagement={role === 'super_admin' ? () => onNavigate('users') : undefined}
        />
      </div>
    </header>
  );
}
