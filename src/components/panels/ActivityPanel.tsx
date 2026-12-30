import { Mail, MessageSquare, Phone, RefreshCw, Users, Video } from 'lucide-react';
import type { Lead } from '@/src/lib/types';
import { computeRecentActivities } from '@/src/lib/analytics';
import { fmtD } from '@/src/lib/utils';

interface ActivityPanelProps {
  leads: Lead[];
  onOpenLead: (id: string) => void;
  limit?: number;
}

function channelIcon(ch: string) {
  switch (ch) {
    case 'Call':
      return Phone;
    case 'WhatsApp':
      return MessageSquare;
    case 'Email':
      return Mail;
    case 'Meeting':
      return Users;
    case 'Demo':
      return Video;
    default:
      return RefreshCw;
  }
}

export function ActivityPanel({ leads, onOpenLead, limit = 8 }: ActivityPanelProps) {
  const items = computeRecentActivities(leads, limit);

  if (!items.length) {
    return <p className="text-xs text-slate-400">No recent activities logged.</p>;
  }

  return (
    <div className="space-y-2">
      {items.map((item) => {
        const Icon = channelIcon(item.note.ch);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenLead(item.leadId)}
            className="w-full text-left rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50 p-2 transition-colors cursor-pointer flex items-start gap-2.5"
          >
            <span className="w-6 h-6 rounded-md bg-blue-50 text-[var(--color-brand)] flex items-center justify-center shrink-0 mt-0.5">
              <Icon className="w-3 h-3" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-800 truncate">{item.leadName}</span>
                <span className="text-slate-400 shrink-0 tabular-nums">{fmtD(item.note.at).slice(0, 6)}</span>
              </div>
              <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-snug">
                {item.note.text}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5">
                {item.note.by && <span>{item.note.by}</span>}
                {item.note.ch && <span>· {item.note.ch}</span>}
                {item.note.st && <span className="text-[var(--color-brand)] font-medium">→ {item.note.st}</span>}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
