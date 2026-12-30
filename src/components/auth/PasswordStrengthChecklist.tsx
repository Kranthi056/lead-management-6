import * as React from 'react';
import { Check, Circle } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export function isStrongPassword(password: string): boolean {
  return (
    password.length >= 10 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export function PasswordStrengthChecklist({ password }: { password: string }) {
  const rules = [
    { label: 'At least 10 characters', ok: password.length >= 10 },
    { label: 'One uppercase letter (A–Z)', ok: /[A-Z]/.test(password) },
    { label: 'One lowercase letter (a–z)', ok: /[a-z]/.test(password) },
    { label: 'One number (0–9)', ok: /[0-9]/.test(password) },
    { label: 'One special character (!@#$…)', ok: /[^A-Za-z0-9]/.test(password) },
  ];

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-1.5">
      <div className="text-[11px] font-semibold text-slate-600 mb-1">Password requirements</div>
      {rules.map((r) => (
        <div
          key={r.label}
          className={cn(
            'flex items-center gap-2 text-xs transition-colors',
            r.ok ? 'text-emerald-700 font-medium' : 'text-slate-500',
          )}
        >
          {r.ok ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Circle className="w-3 h-3 text-slate-300 shrink-0" />
          )}
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}
