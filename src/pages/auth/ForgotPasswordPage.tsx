import * as React from 'react';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { authApi } from '@/src/services/authApi';
import { Button } from '@/src/components/ui/button';
import { FieldLabel, Input } from '@/src/components/ui/input';
import { AuthShell } from '@/src/components/auth/AuthShell';

interface ForgotPasswordPageProps {
  onGoLogin: () => void;
}

export function ForgotPasswordPage({ onGoLogin }: ForgotPasswordPageProps) {
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState('');
  const [submittedMsg, setSubmittedMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase());
      setSubmittedMsg(res.message);
    } catch (err) {
      setError((err as Error).message || 'Could not submit reset request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your registered email address and we will send a single-use password reset link if your account is active."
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
      {submittedMsg ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Check your email</p>
              <p className="text-xs mt-1 leading-relaxed">{submittedMsg}</p>
            </div>
          </div>
          <Button variant="outline" onClick={onGoLogin} className="w-full">
            Return to sign in
          </Button>
        </div>
      ) : (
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
            <span>Registered email address</span>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@organization.com"
              autoComplete="email"
              required
            />
          </FieldLabel>

          <Button type="submit" disabled={busy} className="w-full h-10">
            <Mail className="w-4 h-4" />
            {busy ? 'Sending reset link…' : 'Send Reset Link'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
