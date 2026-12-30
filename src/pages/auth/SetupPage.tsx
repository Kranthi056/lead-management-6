import * as React from 'react';
import { AlertCircle, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { authApi } from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input } from '@/src/components/ui/input';
import { AuthShell } from '@/src/components/auth/AuthShell';
import {
  isStrongPassword,
  PasswordStrengthChecklist,
} from '@/src/components/auth/PasswordStrengthChecklist';

interface SetupPageProps {
  onComplete: (message: string) => void;
  onGoLogin: () => void;
}

export function SetupPage({ onComplete, onGoLogin }: SetupPageProps) {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPw, setShowPw] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!isStrongPassword(password)) {
      setError('Please meet all password strength requirements.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await authApi.registerSuperAdmin({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        confirmPassword,
      });
      onComplete(res.message);
    } catch (err) {
      setError((err as Error).message || 'Could not complete initial setup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      badge="One-time initial setup"
      title="Create Super Admin account"
      subtitle="Register the single primary administrator account. Once created, public signup is permanently disabled."
      footer={
        <span>
          Already completed setup?{' '}
          <button
            type="button"
            onClick={onGoLogin}
            className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
          >
            Go to sign in
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <FieldLabel>
          <span>Full name *</span>
          <Input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Suresh Reddy"
            autoComplete="name"
            required
          />
        </FieldLabel>

        <FieldLabel>
          <span>Email address *</span>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@organization.com"
            autoComplete="email"
            required
          />
        </FieldLabel>

        <FieldLabel>
          <span>Password *</span>
          <div className="relative">
            <Input
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              autoComplete="new-password"
              className="pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </FieldLabel>

        <FieldLabel>
          <span>Confirm password *</span>
          <Input
            type={showPw ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            autoComplete="new-password"
            required
          />
        </FieldLabel>

        <PasswordStrengthChecklist password={password} />

        <Button type="submit" disabled={busy} className="w-full h-10">
          <ShieldCheck className="w-4 h-4" />
          {busy ? 'Creating Super Admin…' : 'Complete Setup & Lock Registration'}
        </Button>
      </form>
    </AuthShell>
  );
}
