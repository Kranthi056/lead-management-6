import * as React from 'react';
import { Activity, CalendarDays, MapPin, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Button } from '@/src/components/ui/button';
import type { PageId } from '@/src/lib/config';
import { cn } from '@/src/lib/utils';

interface ExecutiveSchedulePlaceholderProps {
  activeTab: 'meetings' | 'visits' | 'calendar';
  onTabChange: (tab: 'meetings' | 'visits' | 'calendar') => void;
  onNavigate: (page: PageId) => void;
}

export function ExecutiveSchedulePlaceholder({
  activeTab,
  onTabChange,
  onNavigate,
}: ExecutiveSchedulePlaceholderProps) {
  const tabs: Array<{ id: 'meetings' | 'visits' | 'calendar'; label: string; icon: React.ElementType; desc: string }> = [
    {
      id: 'meetings',
      label: 'Meetings',
      icon: Users,
      desc: 'Scheduled demos, calls, and institution meetings linked to your assigned leads.',
    },
    {
      id: 'visits',
      label: 'Visits',
      icon: MapPin,
      desc: 'On-site college and campus visits planned from your enquiry pipeline.',
    },
    {
      id: 'calendar',
      label: 'Calendar',
      icon: CalendarDays,
      desc: 'Unified schedule view combining meetings, campus visits, and follow-up dates.',
    },
  ];
  const current = tabs.find((t) => t.id === activeTab) || tabs[0];
  const Icon = current.icon;

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Meetings, Visits &amp; Calendar
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track scheduled institution meetings, campus visits, and calendar appointments.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('followups')}>
          View Follow-ups
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {tabs.map((tab) => {
          const TabIcon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'bg-blue-50 text-[var(--color-brand)] font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              <TabIcon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader className="text-center pb-2 pt-10">
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
            <Icon className="w-6 h-6" />
          </div>
          <CardTitle className="text-lg">{current.label} module coming soon</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            {current.desc} This module is scheduled for Phase 3E. No placeholder or fabricated appointments are shown.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-center gap-2.5 pb-10 pt-3">
          <Button variant="outline" size="sm" onClick={() => onNavigate('dashboard')}>
            Back to Dashboard
          </Button>
          <Button size="sm" onClick={() => onNavigate('manual_sheets')}>
            Open My Manual Sheets
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function ExecutiveActivityPlaceholder({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Lead Activity
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Dedicated executive call, WhatsApp, email, and follow-up activity workspace.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onNavigate('leads')}>
          My Assigned Leads
        </Button>
      </div>

      <Card>
        <CardHeader className="text-center pb-2 pt-10">
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
            <Activity className="w-6 h-6" />
          </div>
          <CardTitle className="text-lg">Full Lead Activity workspace coming in Phase 3D</CardTitle>
          <CardDescription className="max-w-md mx-auto">
            Your genuine recent activities are already displayed on the Executive Dashboard, and you can log interactions directly inside any assigned lead drawer.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-center gap-2.5 pb-10 pt-3">
          <Button variant="outline" size="sm" onClick={() => onNavigate('dashboard')}>
            View Recent Activity on Dashboard
          </Button>
          <Button size="sm" onClick={() => onNavigate('followups')}>
            Open Follow-ups
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
