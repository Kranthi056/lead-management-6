import * as React from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, LogIn } from 'lucide-react';
import { authApi, type AuthUser } from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { Checkbox } from '@/src/components/ui/checkbox';
import { FieldLabel, Input } from '@/src/components/ui/input';
import { AuthShell } from '@/src/components/auth/AuthShell';

interface LoginPageProps {
  notice?: string;
  needsSetup: boolean;
  onSuccess: (user: AuthUser) => void;
  onForgotPassword: () => void;
  onGoSetup: () => void;
}

export function LoginPage({
  notice,
  needsSetup,
  onSuccess,
  onForgotPassword,
  onGoSetup,
}: LoginPageProps) {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [rememberMe, setRememberMe] = React.useState(false);
  const [showPw, setShowPw] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.login({
        email: email.trim().toLowerCase(),
        password,
        rememberMe,
      });
      onSuccess(res.user);
    } catch (err) {
      setError((err as Error).message || 'Unable to sign in. Please verify your credentials.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Sign in to your account"
      subtitle="Enter your registered credentials. You will be taken directly to your assigned role dashboard."
      footer={
        needsSetup ? (
          <span>
            First-time deployment?{' '}
            <button
              type="button"
              onClick={onGoSetup}
              className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
            >
              Complete initial Super Admin setup
            </button>
          </span>
        ) : (
          <span>Need access? Contact your Super Admin for an email invitation.</span>
        )
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {notice && !error && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{notice}</span>
          </div>
        )}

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
          <span>Email address</span>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@organization.com"
            autoComplete="email"
            required
          />
        </FieldLabel>

        <FieldLabel>
          <span>Password</span>
          <div className="relative">
            <Input
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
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

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <Checkbox
              checked={rememberMe}
              onCheckedChange={(v) => setRememberMe(Boolean(v))}
            />
            Remember me
          </label>
          <button
            type="button"
            onClick={onForgotPassword}
            className="text-xs font-semibold text-[var(--color-brand)] hover:underline cursor-pointer"
          >
            Forgot password?
          </button>
        </div>

        <Button type="submit" disabled={busy} className="w-full h-10">
          <LogIn className="w-4 h-4" />
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthShell>
  );
}
