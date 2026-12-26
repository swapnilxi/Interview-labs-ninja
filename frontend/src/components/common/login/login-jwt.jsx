'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Icon from '@/components/ui/AppIcon';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z
    .string()
    .min(1, 'Password is required')
    .min(6, 'Password must be at least 6 characters'),
});

/**
 * JWT login form built with react-hook-form + zod validation.
 * Submits credentials to `endpoint` and passes the response payload to `onSuccess`.
 */
export default function LoginJwt({
  endpoint = '/api/auth/login-jwt',
  onSuccess,
  title = 'Sign in with JWT',
  subtitle = 'Enter your credentials to receive an access token.',
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = async (values) => {
    setServerError(null);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setServerError(data?.error || data?.detail || 'Invalid email or password.');
        return;
      }

      onSuccess?.(data);
    } catch (err) {
      setServerError((err instanceof Error && err.message) || 'Network error. Please try again.');
    }
  };

  return (
    <div className="w-full max-w-md overflow-hidden rounded-[22px] border mix-border-foreground/10 bg-card shadow-2xl">
      <div className="px-[1.75rem] pb-1 pt-[1.75rem] text-center">
        <div className="mx-auto mb-[0.875rem] flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-[16px] mix-bg-primary/15">
          <Icon name="LockClosedIcon" size={24} className="lab-ink" />
        </div>
        <h2 className="font-heading text-[1.375rem] font-bold tracking-[-0.022em] text-foreground">
          {title}
        </h2>
        <p className="mx-auto mt-1 max-w-[36ch] text-[13px] leading-snug text-muted-foreground">
          {subtitle}
        </p>
      </div>

      <div className="px-[1.75rem] pb-[1.75rem] pt-[1.5rem]">
        {serverError && (
          <div
            role="alert"
            className="mb-[1.125rem] flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-500"
          >
            <Icon name="ExclamationCircleIcon" size={16} />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-[1.125rem]">
          <div>
            <label
              htmlFor="login-jwt-email"
              className="mb-[0.375rem] block text-[13px] font-medium text-muted-foreground"
            >
              Email address
            </label>
            <input
              id="login-jwt-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="ninja@labs.dev"
              aria-invalid={Boolean(errors.email)}
              {...register('email')}
              className="todo-input h-[3rem] px-[0.875rem] text-base sm:text-sm"
            />
            {errors.email && (
              <p className="mt-1.5 text-xs font-medium text-rose-500">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-jwt-password"
              className="mb-[0.375rem] block text-[13px] font-medium text-muted-foreground"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-jwt-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="go"
                placeholder="••••••••"
                aria-invalid={Boolean(errors.password)}
                {...register('password')}
                className="todo-input h-[3rem] px-[0.875rem] pr-10 text-base sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                <Icon name={showPassword ? 'EyeSlashIcon' : 'EyeIcon'} size={18} />
              </button>
            </div>
            {errors.password && (
              <p className="mt-1.5 text-xs font-medium text-rose-500">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-[0.5rem] flex h-[3rem] w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-95 active:scale-[0.98] disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon name="ArrowRightIcon" size={16} />
            )}
            Sign In
          </button>
        </form>
      </div>
    </div>
  );
}
