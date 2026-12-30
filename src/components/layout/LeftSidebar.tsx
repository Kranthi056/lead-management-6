import * as React from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  FileCode2,
  FileSpreadsheet,
  GitBranch,
  Layers,
  LayoutDashboard,
  Pin,
  PinOff,
  PlusCircle,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { LEADDESK_CONFIG, type PageId } from '@/src/lib/config';
import { EXECUTIVE_SIDEBAR_GROUPS, ROLES, SIDEBAR_GROUPS, type UserRole } from '@/src/lib/roles';
import { cn } from '@/src/lib/utils';

const ICON_MAP = {
  overview: LayoutDashboard,
  leads: Users,
  manual_sheets: FileSpreadsheet,
  followups: CalendarClock,
  schedule: CalendarDays,
  activity: Activity,
  new_enquiry: PlusCircle,
  pipeline: GitBranch,
  sheets: FileSpreadsheet,
  templates: FileCode2,
  import: FileSpreadsheet,
  team: UserCog,
  users: ShieldCheck,
  performance: TrendingUp,
  reports: BarChart3,
  settings: Settings,
  help: BookOpen,
};

type SidebarSubAction =
  | 'all_leads'
  | 'new_enquiry'
  | 'sheet_overview'
  | 'sheet_all'
  | 'schedule_meetings'
  | 'schedule_visits'
  | 'schedule_calendar';

export interface SidebarSubmenuProps {
  items: Array<{ id: string; label: string; action: SidebarSubAction }>;
  activePage: PageId;
  activeSheetTab?: 'overview' | 'all' | 'allocations';
  activeScheduleTab?: 'meetings' | 'visits' | 'calendar';
  onSelect: (action: SidebarSubAction) => void;
}

export function SidebarSubmenu({
  items,
  activePage,
  activeSheetTab = 'overview',
  activeScheduleTab = 'meetings',
  onSelect,
}: SidebarSubmenuProps) {
  return (
    <div className="mt-0.5 ml-8 pl-2.5 border-l border-slate-200 space-y-0.5">
      {items.map((sub) => {
        const isCurrent =
          (sub.action === 'all_leads' && activePage === 'leads') ||
          (sub.action === 'sheet_overview' && activePage === 'sheets' && activeSheetTab === 'overview') ||
          (sub.action === 'sheet_all' && activePage === 'sheets' && activeSheetTab === 'all') ||
          (sub.action === 'schedule_meetings' && activePage === 'schedule' && activeScheduleTab === 'meetings') ||
          (sub.action === 'schedule_visits' && activePage === 'schedule' && activeScheduleTab === 'visits') ||
          (sub.action === 'schedule_calendar' && activePage === 'schedule' && activeScheduleTab === 'calendar');
        return (
          <button
            key={sub.id}
            type="button"
            onClick={() => onSelect(sub.action)}
            className={cn(
              'w-full text-left px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
              isCurrent
                ? 'text-[var(--color-brand)] bg-blue-50/70 font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80',
            )}
          >
            {sub.label}
          </button>
        );
      })}
    </div>
  );
}

export interface SidebarMenuItemProps {
  icon: keyof typeof ICON_MAP;
  label: string;
  active: boolean;
  expanded: boolean;
  badge?: number;
  badgeTone?: 'danger' | 'brand';
  hasChildren?: boolean;
  submenuOpen?: boolean;
  onClick: () => void;
}

export function SidebarMenuItem({
  icon,
  label,
  active,
  expanded,
  badge = 0,
  badgeTone = 'brand',
  hasChildren = false,
  submenuOpen = false,
  onClick,
}: SidebarMenuItemProps) {
  const Icon = ICON_MAP[icon];
  return (
    <button
      type="button"
      onClick={onClick}
      title={!expanded ? label : undefined}
      className={cn(
        'relative w-full flex items-center rounded-lg text-[13px] font-medium transition-all cursor-pointer group',
        expanded ? 'h-9 px-2.5 gap-2.5 justify-start' : 'h-10 w-10 mx-auto justify-center',
        active
          ? 'bg-blue-50 text-[var(--color-brand)] font-semibold'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
      )}
    >
      {active && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--color-brand)]" />
      )}
      <Icon className={cn('w-[18px] h-[18px] shrink-0', active ? 'text-[var(--color-brand)]' : 'text-slate-500 group-hover:text-slate-800')} />
      {expanded && (
        <>
          <span className="truncate flex-1 text-left whitespace-nowrap">{label}</span>
          {badge > 0 && (
            <span
              className={cn(
                'rounded-md px-1.5 min-w-[20px] h-[18px] inline-flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0',
                badgeTone === 'danger'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-blue-100 text-[var(--color-brand)]',
              )}
            >
              {badge}
            </span>
          )}
          {hasChildren && (
            <ChevronDown
              className={cn(
                'w-3.5 h-3.5 text-slate-400 transition-transform shrink-0',
                submenuOpen && 'rotate-180',
              )}
            />
          )}
        </>
      )}
      {!expanded && badge > 0 && (
        <span
          className={cn(
            'absolute top-1 right-1 w-2 h-2 rounded-full ring-2 ring-white',
            badgeTone === 'danger' ? 'bg-red-500' : 'bg-[var(--color-brand)]',
          )}
        />
      )}
    </button>
  );
}

interface LeftSidebarProps {
  role: UserRole;
  activePage: PageId;
  activeSheetTab?: 'overview' | 'all' | 'allocations';
  activeScheduleTab?: 'meetings' | 'visits' | 'calendar';
  pinned: boolean;
  onTogglePin: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  dueFollowUpCount: number;
  unreadReportsCount: number;
  onNavigate: (page: PageId) => void;
  onNavigateSheets?: (tab: 'overview' | 'all') => void;
  onNavigateSchedule?: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onNewEnquiry: () => void;
}

export function LeftSidebar({
  role,
  activePage,
  activeSheetTab = 'overview',
  activeScheduleTab = 'meetings',
  pinned,
  onTogglePin,
  mobileOpen,
  onCloseMobile,
  dueFollowUpCount,
  unreadReportsCount,
  onNavigate,
  onNavigateSheets,
  onNavigateSchedule,
  onNewEnquiry,
}: LeftSidebarProps) {
  const [hovered, setHovered] = React.useState(false);
  const [leadsSubOpen, setLeadsSubOpen] = React.useState(true);
  const [sheetsSubOpen, setSheetsSubOpen] = React.useState(true);
  const [scheduleSubOpen, setScheduleSubOpen] = React.useState(true);

  const roleDef = ROLES[role];
  const allowed = new Set<PageId>(roleDef.allowedPages);
  const expanded = pinned || hovered;

  const visibleGroups = React.useMemo(() => {
    const sourceGroups = role === 'executive' ? EXECUTIVE_SIDEBAR_GROUPS : SIDEBAR_GROUPS;
    return sourceGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => item.isAction || allowed.has(item.id)),
      }))
      .filter((g) => g.items.length > 0);
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleNav = (page: PageId) => {
    onNavigate(page);
    onCloseMobile();
  };

  const handleSubAction = (action: SidebarSubAction) => {
    if (action === 'all_leads') {
      onNavigate('leads');
    } else if (action === 'sheet_overview') {
      if (onNavigateSheets) onNavigateSheets('overview');
      else onNavigate('sheets');
    } else if (action === 'sheet_all') {
      if (onNavigateSheets) onNavigateSheets('all');
      else onNavigate('sheets');
    } else if (action === 'schedule_meetings') {
      if (onNavigateSchedule) onNavigateSchedule('meetings');
      else onNavigate('schedule');
    } else if (action === 'schedule_visits') {
      if (onNavigateSchedule) onNavigateSchedule('visits');
      else onNavigate('schedule');
    } else if (action === 'schedule_calendar') {
      if (onNavigateSchedule) onNavigateSchedule('calendar');
      else onNavigate('schedule');
    } else {
      onNewEnquiry();
    }
    onCloseMobile();
  };

  const renderContent = (isExpanded: boolean, isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand header */}
      <div
        className={cn(
          'h-14 border-b border-slate-100 flex items-center shrink-0',
          isExpanded ? 'px-4 justify-between gap-2' : 'justify-center px-2',
        )}
      >
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-[var(--color-brand)] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Layers className="w-4 h-4" />
          </div>
          {isExpanded && (
            <div className="min-w-0 text-left leading-tight">
              <div className="font-display font-bold text-sm text-slate-900 truncate whitespace-nowrap">
                {LEADDESK_CONFIG.appName}
              </div>
              <div className="text-[10px] text-slate-500 truncate whitespace-nowrap">
                Enterprise CRM
              </div>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          isExpanded && (
            <button
              type="button"
              onClick={onTogglePin}
              title={pinned ? 'Unpin sidebar (auto-collapse)' : 'Pin sidebar open'}
              aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar'}
              className={cn(
                'w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0',
                pinned
                  ? 'bg-blue-50 text-[var(--color-brand)] hover:bg-blue-100'
                  : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100',
              )}
            >
              {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
          )
        )}
      </div>

      {/* Menu Groups */}
      <nav aria-label="Sidebar navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {visibleGroups.map((group, gIdx) => (
          <div key={group.id} className="space-y-1">
            {isExpanded ? (
              <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {group.heading}
              </div>
            ) : (
              gIdx > 0 && <div className="mx-3 my-2 h-px bg-slate-100" />
            )}

            {group.items.map((item) => {
              const isAction = Boolean(item.isAction);
              const isActive = !isAction && activePage === item.id;
              const badge =
                !isAction && item.id === 'followups'
                  ? dueFollowUpCount
                  : !isAction && item.id === 'reports'
                    ? unreadReportsCount
                    : 0;
              const badgeTone = item.id === 'followups' ? 'danger' : 'brand';
              const filteredChildren = item.children?.filter(
                (c) => c.action !== 'new_enquiry' || roleDef.permissions.canAddEnquiry,
              );
              const hasChildren = Boolean(filteredChildren && filteredChildren.length > 0);

              const isSheetsItem = item.id === 'sheets';
              const isScheduleItem = item.id === 'schedule';
              const subOpen = isSheetsItem
                ? sheetsSubOpen
                : isScheduleItem
                  ? scheduleSubOpen
                  : leadsSubOpen;

              return (
                <div key={isAction ? `action-${item.isAction}` : item.id}>
                  <SidebarMenuItem
                    icon={item.icon}
                    label={item.id === 'team' && role === 'super_admin' ? 'Account Control' : item.label}
                    active={isActive}
                    expanded={isExpanded}
                    badge={badge}
                    badgeTone={badgeTone}
                    hasChildren={hasChildren}
                    submenuOpen={subOpen}
                    onClick={() => {
                      if (item.isAction === 'new_enquiry') {
                        onNewEnquiry();
                        onCloseMobile();
                        return;
                      }
                      if (hasChildren && isExpanded) {
                        if (isSheetsItem) setSheetsSubOpen((o) => !o);
                        else if (isScheduleItem) setScheduleSubOpen((o) => !o);
                        else setLeadsSubOpen((o) => !o);
                        if (activePage !== item.id) handleNav(item.id);
                      } else {
                        handleNav(item.id);
                      }
                    }}
                  />
                  {hasChildren && isExpanded && subOpen && filteredChildren && (
                    <SidebarSubmenu
                      items={filteredChildren}
                      activePage={activePage}
                      activeSheetTab={activeSheetTab}
                      activeScheduleTab={activeScheduleTab}
                      onSelect={handleSubAction}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer role indicator */}
      <div
        className={cn(
          'border-t border-slate-100 p-3 shrink-0',
          !isExpanded && 'flex justify-center',
        )}
      >
        {isExpanded ? (
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Active Role
              </div>
              <div className="text-xs font-semibold text-slate-800 truncate">
                {roleDef.label}
              </div>
            </div>
            {!isMobile && (
              <button
                type="button"
                onClick={onTogglePin}
                className="text-[10px] font-medium text-[var(--color-brand)] hover:underline cursor-pointer shrink-0"
              >
                {pinned ? 'Unpin' : 'Pin'}
              </button>
            )}
          </div>
        ) : (
          <span
            title={`Role: ${roleDef.label}`}
            className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center"
          >
            {roleDef.label.slice(0, 1)}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail placeholder keeps main layout rock-steady while hover expands smoothly */}
      <div
        className={cn(
          'hidden lg:block shrink-0 relative z-30 transition-[width] duration-200 ease-out',
          pinned ? 'w-[248px]' : 'w-[68px]',
        )}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <aside
          className={cn(
            'bg-white border-r border-slate-200 h-full transition-[width,box-shadow] duration-200 ease-out overflow-hidden',
            !pinned && 'absolute inset-y-0 left-0',
            expanded ? 'w-[248px]' : 'w-[68px]',
            !pinned && hovered && 'shadow-xl border-slate-300',
          )}
        >
          {renderContent(expanded, false)}
        </aside>
      </div>

      {/* Mobile slide-in navigation drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside className="w-[260px] max-w-[85vw] bg-white h-full shadow-2xl animate-fade-in">
            {renderContent(true, true)}
          </aside>
        </div>
      )}
    </>
  );
}
