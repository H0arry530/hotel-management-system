import { zodResolver } from '@hookform/resolvers/zod';
import { motion } from 'motion/react';
import { useForm } from 'react-hook-form';
import {
  loginSchema,
  STAFF_ROLE_DESCRIPTIONS,
  STAFF_ROLE_LABELS,
  type DemoAccount,
  type LoginRequest,
} from '@grandhaven/shared';
import { useSiteConfig } from '@grandhaven/shared/client';
import { Alert, Button, Eyebrow, Field, Input } from '@grandhaven/shared/ui';
import { useLogin } from './queries';

export function LoginPage() {
  // React Hook Form re-registers inputs on render after reset(); the React Compiler's
  // memoization would skip that, so this form component opts out of it.
  'use no memo';
  const config = useSiteConfig();
  const demoAccounts = config?.demoAccounts ?? null;
  const login = useLogin();
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors } = form.formState;

  function signInAs(account: DemoAccount) {
    form.reset({ email: account.email, password: account.password });
    login.mutate({ email: account.email, password: account.password });
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-deep-900 px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-2xl rounded-3xl bg-canvas-50 p-8 shadow-2xl sm:p-10"
      >
        <Eyebrow>{config?.hotel.name ?? 'Hotel'}</Eyebrow>
        <h1 className="mt-4 text-4xl font-semibold">Staff login</h1>

        {demoAccounts && (
          <section aria-labelledby="demo-logins" className="mt-8">
            <h2 id="demo-logins" className="font-sans text-sm font-semibold tracking-normal">
              Try the demo as…
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {demoAccounts.map((account) => (
                <li key={account.role}>
                  <button
                    type="button"
                    onClick={() => signInAs(account)}
                    disabled={login.isPending}
                    className="w-full rounded-2xl bg-white px-4 py-3 text-left shadow-sm ring-1 ring-ink/10 transition hover:ring-accent-400 disabled:opacity-60"
                  >
                    <span className="block text-sm font-semibold">
                      {STAFF_ROLE_LABELS[account.role]}
                      <span className="font-normal text-muted"> · {account.name}</span>
                    </span>
                    <span className="block text-xs text-muted">{STAFF_ROLE_DESCRIPTIONS[account.role]}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">
              Or sign in below with any of them (password <b>{demoAccounts[0]?.password}</b>).
            </p>
          </section>
        )}

        <form
          className="mt-8 flex flex-col gap-5"
          noValidate
          onSubmit={form.handleSubmit((values) => login.mutate(values))}
        >
          {login.error && <Alert tone="error">{login.error.message}</Alert>}
          <Field label="Email" error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                autoComplete="username"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...form.register('email')}
              />
            )}
          </Field>
          <Field label="Password" error={errors.password?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="password"
                autoComplete="current-password"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                {...form.register('password')}
              />
            )}
          </Field>
          <Button type="submit" size="lg" loading={login.isPending}>
            Log in
          </Button>
        </form>
      </motion.div>
    </main>
  );
}
