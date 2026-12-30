import * as React from 'react';
import { Download, FileDown, Maximize2 } from 'lucide-react';
import type { Lead, ReportDoc, TeamMember } from '@/src/lib/types';
import { buildAnalyticsDoc, buildAnalyticsHTML, downloadReportDoc } from '@/src/lib/reports';
import { today } from '@/src/lib/utils';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, SelectNative } from '@/src/components/ui/input';

interface ReportsPageProps {
  leads: Lead[];
  team: TeamMember[];
  currentUser: string;
  followUpGapDays: number;
  onOpenModalDoc: (doc: ReportDoc) => void;
  onNotify: (msg: string) => void;
}

export function ReportsPage({
  leads,
  team,
  currentUser,
  followUpGapDays,
  onOpenModalDoc,
  onNotify,
}: ReportsPageProps) {
  const [who, setWho] = React.useState('__all');
  const [range, setRange] = React.useState('30');

  const peopleList = React.useMemo(() => {
    const s = new Set<string>(team.filter((m) => m.active !== false).map((m) => m.name));
    for (const l of leads) if (l.owner) s.add(l.owner);
    return [...s].filter(Boolean).sort();
  }, [team, leads]);

  const hasUnassigned = React.useMemo(() => leads.some((l) => !l.owner), [leads]);

  const html = React.useMemo(
    () => buildAnalyticsHTML(leads, who, range, currentUser, followUpGapDays, peopleList),
    [leads, who, range, currentUser, followUpGapDays, peopleList],
  );

  const openFull = () => {
    onOpenModalDoc(buildAnalyticsDoc(leads, who, range, currentUser, followUpGapDays, peopleList));
  };

  const downloadOne = () => {
    downloadReportDoc(buildAnalyticsDoc(leads, who, range, currentUser, followUpGapDays, peopleList));
    onNotify('Report downloaded.');
  };

  const downloadAll = () => {
    const targets = ['__all', ...peopleList];
    const combined = targets
      .map((w, i) => {
        const chunk = buildAnalyticsHTML(leads, w, range, currentUser, followUpGapDays, peopleList);
        return i
          ? `<div class="print-page-break" style="margin-top:48px;border-top:3px solid #0f172a;padding-top:24px">${chunk}</div>`
          : chunk;
      })
      .join('');
    downloadReportDoc({
      title: 'Enquiry analytics – all users',
      filename: `Analytics-all-users-${today()}.html`,
      html: combined,
    });
    onNotify('Combined report downloaded.');
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card flex flex-wrap items-end gap-3">
        <FieldLabel className="w-[200px]">
          <span>Report for</span>
          <SelectNative value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="__all">Whole team</option>
            {peopleList.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            {hasUnassigned && <option value="__none">Unassigned leads</option>}
          </SelectNative>
        </FieldLabel>

        <FieldLabel className="w-[220px]">
          <span>Period (by enquiry date)</span>
          <SelectNative value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="1">Daily (today)</option>
            <option value="7">Weekly (last 7 days)</option>
            <option value="15">Fortnightly (last 15 days)</option>
            <option value="30">Monthly (last 30 days)</option>
            <option value="90">Quarterly (last 90 days)</option>
            <option value="365">Yearly (last 12 months)</option>
            <option value="all">All time</option>
          </SelectNative>
        </FieldLabel>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <Button onClick={openFull}>
            <Maximize2 className="w-4 h-4" />
            Open full report
          </Button>
          <Button variant="outline" onClick={downloadOne}>
            <Download className="w-4 h-4" />
            Download report
          </Button>
          <Button variant="outline" onClick={downloadAll}>
            <FileDown className="w-4 h-4" />
            Download all users
          </Button>
        </div>
      </div>

      <div
        className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 shadow-card"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
