'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { apiJson } from '@/lib/http/apiClient';

const INPUT_CLASS = 'todo-input h-[3rem] px-[0.875rem] text-base sm:text-sm';
const LINK_CLASS = 'inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4';

export default function PasswordRecoveryModule() {
  const { user, logout } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const readLink = () => {
      const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
      setToken(token || '');
      if (token) {
        setCompleted(false);
        setError('');
      }
    };
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);

  const resetting = Boolean(token);
  const title = resetting ? 'Choose a new password' : 'Reset your password';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (resetting && password !== confirmation) {
      setError('The passwords must match.');
      return;
    }
    if (resetting && (Array.from(password).length < 8 || new TextEncoder().encode(password).length > 72)) {
      setError('Use at least 8 characters and at most 72 bytes for your password.');
      return;
    }
    setSubmitting(true);
    try {
      await apiJson(resetting ? '/auth/reset-password' : '/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify(resetting ? { token, password } : { email: email.trim() }),
      });
      if (resetting) {
        window.history.replaceState(null, '', window.location.pathname);
        setPassword('');
        setConfirmation('');
        if (user) logout();
      }
      setCompleted(true);
    } catch (error) {
      setError(error instanceof Error && error.message !== 'Failed to fetch'
        ? error.message
        : 'Could not reach LabNinja. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const requestNewLink = () => {
    setToken('');
    setPassword('');
    setConfirmation('');
    setError('');
  };

  return (
    <main className="fixed inset-0 overflow-y-auto bg-background">
      <div className="flex min-h-full flex-col items-center justify-center px-4 py-8">
        <p className="mb-5 font-heading text-[1.0625rem] font-bold text-foreground">LabNinja</p>
        <section aria-labelledby="recovery-title" className="w-full max-w-md rounded-[22px] border mix-border-foreground/10 bg-card p-7 shadow-2xl">
          <h1 id="recovery-title" className="font-heading text-[1.375rem] font-bold text-foreground">
            {completed ? (resetting ? 'Password updated' : 'Check your email') : title}
          </h1>
          {completed ? (
            <p role="status" className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {resetting
                ? 'You can now sign in with your new password.'
                : 'If an account exists for that email, you’ll receive a reset link. Check your spam folder if you don’t see it.'}
            </p>
          ) : token !== null && (
            <form onSubmit={submit} className="mt-4 space-y-4">
              {resetting ? (
                <>
                  <div>
                    <label htmlFor="new-password" className="mb-1 block text-sm font-medium">New password</label>
                    <input
                      id="new-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                      required value={password} onChange={(event) => setPassword(event.target.value)}
                      className={INPUT_CLASS} aria-describedby={error ? 'recovery-error' : 'password-hint'}
                    />
                    <p id="password-hint" className="mt-1 text-sm text-muted-foreground">Use at least 8 characters.</p>
                  </div>
                  <div>
                    <label htmlFor="confirm-password" className="mb-1 block text-sm font-medium">Confirm password</label>
                    <input
                      id="confirm-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                      required value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
                      className={INPUT_CLASS}
                    />
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
                      <input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />
                      Show passwords
                    </label>
                  </div>
                </>
              ) : (
                <div>
                  <p className="mb-4 text-sm leading-relaxed text-muted-foreground">Enter your email address to receive a password reset link.</p>
                  <label htmlFor="recovery-email" className="mb-1 block text-sm font-medium">Email address</label>
                  <input
                    id="recovery-email" type="email" autoComplete="email" autoCapitalize="none" required
                    maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={INPUT_CLASS}
                  />
                </div>
              )}
              {error && <p id="recovery-error" role="alert" className="text-sm text-error">{error}</p>}
              <button
                type="submit" disabled={submitting}
                className="h-12 w-full rounded-full bg-primary font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-50"
              >
                {resetting ? (submitting ? 'Updating…' : 'Update password') : (submitting ? 'Sending…' : 'Send reset link')}
              </button>
            </form>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
            <Link href="/login" className={LINK_CLASS}>Back to sign in</Link>
            {resetting && !completed && (
              <button
                type="button" disabled={submitting} className={LINK_CLASS}
                onClick={() => {
                  window.history.replaceState(null, '', window.location.pathname);
                  requestNewLink();
                }}
              >
                Request a new link
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
