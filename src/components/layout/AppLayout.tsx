import * as React from 'react';
import { Toaster } from 'sonner';
import type { PageId } from '@/src/lib/config';
import type { AppSettings, Lead, LeadFilters, TeamMember } from '@/src/lib/types';
import type { UserRole } from '@/src/lib/roles';
import { storageGet, storageSet } from '@/src/lib/utils';
import { DemoBanner } from '@/src/components/layout/DemoBanner';
import { LeftSidebar } from '@/src/components/layout/LeftSidebar';
import { MainHeader } from '@/src/components/layout/MainHeader';
import { RightSidebar } from '@/src/components/layout/RightSidebar';

interface AppLayoutProps {
  role: UserRole;
  authName: string;
  authEmail: string;
  onLogout: () => Promise<void>;
  activePage: PageId;
  activeSheetTab?: 'overview' | 'all' | 'allocations';
  activeScheduleTab?: 'meetings' | 'visits' | 'calendar';
  onNavigate: (page: PageId) => void;
  onNavigateSheets?: (tab: 'overview' | 'all') => void;
  onNavigateSchedule?: (tab: 'meetings' | 'visits' | 'calendar') => void;
  leads: Lead[];
  team: TeamMember[];
  settings: AppSettings;
  owners: string[];
  currentUser: string;
  onUserChange: (name: string) => void;
  dueFollowUpCount: number;
  unreadReportsCount: number;
  selectedLead: Lead | null;
  onOpenNewLead: () => void;
  onOpenLead: (id: string) => void;
  onUploadClick: () => void;
  onGoLeads: (patch: Partial<LeadFilters>) => void;
  children: React.ReactNode;
}

export function AppLayout({
  role,
  authName,
  authEmail,
  onLogout,
  activePage,
  activeSheetTab,
  activeScheduleTab,
  onNavigate,
  onNavigateSheets,
  onNavigateSchedule,
  leads,
  team,
  settings,
  owners,
  currentUser,
  onUserChange,
  dueFollowUpCount,
  unreadReportsCount,
  selectedLead,
  onOpenNewLead,
  onOpenLead,
  onUploadClick,
  onGoLeads,
  children,
}: AppLayoutProps) {
  const [sidebarPinned, setSidebarPinned] = React.useState<boolean>(
    () => storageGet('leaddesk.sidebar.pinned') === '1',
  );
  const [rightOpen, setRightOpen] = React.useState<boolean>(
    () => storageGet('leaddesk.right.open') !== '0',
  );
  const [mobileLeftOpen, setMobileLeftOpen] = React.useState(false);
  const [mobileRightOpen, setMobileRightOpen] = React.useState(false);

  const togglePin = () => {
    setSidebarPinned((prev) => {
      const next = !prev;
      storageSet('leaddesk.sidebar.pinned', next ? '1' : '0');
      return next;
    });
  };

  const toggleRightDesktop = () => {
    setRightOpen((prev) => {
      const next = !prev;
      storageSet('leaddesk.right.open', next ? '1' : '0');
      return next;
    });
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[var(--color-canvas)] text-slate-900">
      <Toaster position="bottom-center" richColors closeButton />

      <DemoBanner role={role} userEmail={authEmail} />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        <LeftSidebar
          role={role}
          activePage={activePage}
          activeSheetTab={activeSheetTab}
          activeScheduleTab={activeScheduleTab}
          pinned={sidebarPinned}
          onTogglePin={togglePin}
          mobileOpen={mobileLeftOpen}
          onCloseMobile={() => setMobileLeftOpen(false)}
          dueFollowUpCount={dueFollowUpCount}
          unreadReportsCount={unreadReportsCount}
          onNavigate={onNavigate}
          onNavigateSheets={onNavigateSheets}
          onNavigateSchedule={onNavigateSchedule}
          onNewEnquiry={onOpenNewLead}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <MainHeader
            activePage={activePage}
            onNavigate={onNavigate}
            leads={leads}
            team={team}
            owners={owners}
            sources={settings.sources}
            products={settings.products}
            campaigns={settings.campaigns}
            authName={authName}
            authEmail={authEmail}
            currentUser={currentUser}
            onUserChange={onUserChange}
            role={role}
            unreadReportsCount={unreadReportsCount}
            onOpenNewLead={onOpenNewLead}
            onOpenLead={onOpenLead}
            onUploadClick={onUploadClick}
            onGoLeads={onGoLeads}
            onOpenMobileLeft={() => setMobileLeftOpen(true)}
            onOpenMobileRight={() => setMobileRightOpen(true)}
            onLogout={onLogout}
          />

          <div className="flex flex-1 min-h-0 overflow-hidden">
            <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-16 min-w-0">
              <div className="max-w-[1440px] mx-auto">{children}</div>
            </main>

            <RightSidebar
              open={rightOpen}
              mobileOpen={mobileRightOpen}
              onToggleDesktop={toggleRightDesktop}
              onCloseMobile={() => setMobileRightOpen(false)}
              activePage={activePage}
              role={role}
              leads={leads}
              team={team}
              settings={settings}
              currentUser={currentUser}
              selectedLead={selectedLead}
              onOpenLead={onOpenLead}
              onGoLeads={onGoLeads}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
