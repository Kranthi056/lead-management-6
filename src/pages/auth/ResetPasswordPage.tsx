import * as React from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { authApi } from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input } from '@/src/components/ui/input';
import { AuthShell } from '@/src/components/auth/AuthShell';
import {
  isStrongPassword,
  PasswordStrengthChecklist,
} from '@/src/components/auth/PasswordStrengthChecklist';

interface ResetPasswordPageProps {
  token: string;
  onResetDone: (message: string) => void;
  onGoLogin: () => void;
}

export function ResetPasswordPage({
  token,
  onResetDone,
  onGoLogin,
}: ResetPasswordPageProps) {
  const [checking, setChecking] = React.useState(true);
  const [invalidReason, setInvalidReason] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPw, setShowPw] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    setChecking(true);
    setInvalidReason('');
    if (!token) {
      setInvalidReason('Missing password reset token in link.');
      setChecking(false);
      return;
    }
    authApi
      .verifyResetToken(token)
      .then((res) => {
        if (!active) return;
        setEmail(res.email);
      })
      .catch((err) => {
        if (!active) return;
        setInvalidReason((err as Error).message || 'Invalid or expired password reset link.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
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
      const res = await authApi.resetPassword({ token, password, confirmPassword });
      onResetDone(res.message);
    } catch (err) {
      setError((err as Error).message || 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      badge="Password recovery"
      title="Set a new password"
      subtitle="Create a strong new password. All existing active sessions will be signed out for security."
      footer={
        <button
          type="button"
          onClick={onGoLogin}
          className="text-[var(--color-brand)] font-semibold hover:underline cursor-pointer"
        >
          Back to sign in
        </button>
      }
    >
      {checking ? (
        <div className="py-10 flex flex-col items-center gap-3 text-slate-500 text-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--color-brand)]" />
          <span>Verifying reset link…</span>
        </div>
      ) : invalidReason ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Reset link unavailable</p>
              <p className="text-xs mt-1 leading-relaxed">{invalidReason}</p>
            </div>
          </div>
          <Button variant="outline" onClick={onGoLogin} className="w-full">
            Return to sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
            <span className="text-slate-500">Account email</span>
            <span className="font-semibold text-slate-800">{email}</span>
          </div>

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
            <span>New password *</span>
            <div className="relative">
              <Input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a new strong password"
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
            <span>Confirm new password *</span>
            <Input
              type={showPw ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              required
            />
          </FieldLabel>

          <PasswordStrengthChecklist password={password} />

          <Button type="submit" disabled={busy} className="w-full h-10">
            <CheckCircle2 className="w-4 h-4" />
            {busy ? 'Updating password…' : 'Update Password'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
