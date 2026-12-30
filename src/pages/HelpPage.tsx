import { ArrowRight } from 'lucide-react';
import { CLOSED_STATUSES, FUNNEL_STAGES, LOST_STATUSES, STATUS_NAMES } from '@/src/lib/config';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card';
import { StatusBadge } from '@/src/components/ui/crm-badges';

export function HelpPage() {
  const keepTrying = STATUS_NAMES.filter(
    (s) => !FUNNEL_STAGES.includes(s) && !CLOSED_STATUSES.includes(s),
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-in">
      <Card>
        <CardHeader>
          <CardTitle>Daily routine for executives</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {[
              {
                title: 'Pick your name',
                desc: 'Select yourself in “I am” at the top bar. Notes and updates you log are signed with your name.',
              },
              {
                title: 'Open Follow-ups each morning',
                desc: 'Overdue calls are listed first. Tick “Only my leads” to focus on your queue.',
              },
              {
                title: 'Log activity after every call, WhatsApp or email',
                desc: 'Click a lead, record what happened, select the updated status, and set the next follow-up date.',
              },
              {
                title: 'New enquiry arrived?',
                desc: 'Press “+ New enquiry”. If the phone or email already exists, the app warns you and lets you merge it as a repeat enquiry.',
              },
            ].map((step, i) => (
              <li key={step.title} className="flex gap-3.5">
                <span className="w-7 h-7 rounded-lg bg-[var(--color-brand)] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where each channel’s leads come from</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5 text-sm text-slate-700 list-disc pl-5 leading-relaxed">
            <li>
              <b className="text-slate-900">Facebook / Instagram lead ads:</b> download the leads CSV from Meta Leads Center and use Upload / export. Campaign names are detected automatically.
            </li>
            <li>
              <b className="text-slate-900">Website Contact Us form:</b> export form entries as CSV and import them, or enter notifications with “+ New enquiry” and source “Website contact form”.
            </li>
            <li>
              <b className="text-slate-900">Email enquiries:</b> “+ New enquiry” with source “Email”.
            </li>
            <li>
              <b className="text-slate-900">Application demo requests:</b> source “Demo request”, and choose the application under Product.
            </li>
            <li>
              <b className="text-slate-900">Old Excel trackers:</b> import them once. Remarks columns become call notes.
            </li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Status flow</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {FUNNEL_STAGES.map((st, i) => (
              <div key={st} className="inline-flex items-center gap-1.5">
                <StatusBadge status={st} />
                {i < FUNNEL_STAGES.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                )}
              </div>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700">Closed without a sale:</span>
              {LOST_STATUSES.map((s) => (
                <StatusBadge key={s} status={s} />
              ))}
            </div>
            {keepTrying.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-700">Keep trying:</span>
                {keepTrying.map((s) => (
                  <StatusBadge key={s} status={s} />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>For the marketing head</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5 text-sm text-slate-700 list-disc pl-5 leading-relaxed">
            <li>Dashboard filters (dates, source, product, campaign, owner) apply to every chart. Click any figure or bar to view the matching leads.</li>
            <li>Select multiple leads on All leads to reassign or update status in bulk.</li>
            <li>Team holds the executives. Only the super admin can add, edit, or deactivate members, change Settings, delete leads, or reassign in bulk.</li>
            <li>Sales funnel displays how many leads reached each stage alongside a drag-and-drop pipeline board.</li>
            <li>“Qualified” means Interested, Demo scheduled, Proposal sent, or Won. Conversion = Won ÷ total leads in the filter. Response time = days from enquiry to first logged activity.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
