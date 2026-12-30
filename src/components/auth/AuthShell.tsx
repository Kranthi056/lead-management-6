import * as React from 'react';
import { CheckCircle2, Layers, Lock, ShieldCheck, Users } from 'lucide-react';
import { LEADDESK_CONFIG } from '@/src/lib/config';

interface AuthShellProps {
  title: string;
  subtitle: string;
  badge?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, subtitle, badge, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-[var(--color-canvas)] flex flex-col lg:flex-row">
      {/* Left Brand Panel (desktop) */}
      <div className="hidden lg:flex lg:w-[440px] xl:w-[480px] shrink-0 bg-[#0f172a] text-white flex-col justify-between p-10 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1240e0] flex items-center justify-center shadow-lg">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-display text-lg font-bold tracking-tight leading-tight">
                {LEADDESK_CONFIG.appName}
              </div>
              <div className="text-xs text-slate-400">Enterprise Lead Management CRM</div>
            </div>
          </div>

          <div className="mt-14 space-y-4">
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight">
              Centralized enquiries.
              <br />
              Role-aware execution.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed max-w-sm">
              Sign in with your invited account to access your assigned pipeline, follow-ups, analytics, and reports securely.
            </p>
          </div>

          <ul className="mt-10 space-y-3.5 text-sm text-slate-300">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="w-4.5 h-4.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>Server-enforced role-based access control across all 5 CRM roles.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock className="w-4.5 h-4.5 text-blue-400 shrink-0 mt-0.5" />
              <span>HTTP-only session cookies, salted password hashing, and audit trails.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Users className="w-4.5 h-4.5 text-teal-400 shrink-0 mt-0.5" />
              <span>Invite-only team onboarding with single-use activation links.</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 text-xs text-slate-500 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          Protected workspace · {LEADDESK_CONFIG.appName}
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex-1 flex flex-col justify-center items-center px-4 py-8 sm:px-6 lg:px-10">
        {/* Compact Mobile Brand Header */}
        <div className="lg:hidden flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-xl bg-[#1240e0] flex items-center justify-center shadow-sm">
            <Layers className="w-4.5 h-4.5 text-white" />
          </div>
          <div>
            <div className="font-display text-base font-bold text-slate-900 leading-tight">
              {LEADDESK_CONFIG.appName}
            </div>
            <div className="text-[11px] text-slate-500">Enterprise Lead CRM</div>
          </div>
        </div>

        <div className="w-full max-w-[440px]">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-card">
            {badge && (
              <div className="mb-3">
                <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1240e0]">
                  {badge}
                </span>
              </div>
            )}
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {title}
            </h1>
            <p className="text-sm text-slate-500 mt-1 leading-relaxed">{subtitle}</p>

            <div className="mt-6">{children}</div>
          </div>

          {footer && <div className="mt-5 text-center text-xs text-slate-500">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
