import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { loginSchema, type LoginRequest } from '../../../shared/schemas';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';
import { Eyebrow } from '../../components/ui/SectionHeading';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { useLogin } from './api';

export function LoginPage() {
  // React Hook Form re-registers inputs on render after reset(); the React Compiler's
  // memoization would skip that, so this form component opts out of it.
  'use no memo';
  const config = useSiteConfig();
  const demo = config?.demoLogin ?? null;
  const login = useLogin();
  const form = useForm<LoginRequest>({
    resolver: zodResolver(loginSchema),
    // `values` keeps the demo prefill in sync once the site config has loaded.
    values: demo ? { email: demo.email, password: demo.password } : { email: '', password: '' },
    resetOptions: { keepDirtyValues: true },
  });
  const { errors } = form.formState;

  return (
    <main className="grid min-h-dvh place-items-center bg-forest-900 px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md rounded-3xl bg-sand-50 p-8 shadow-2xl sm:p-10"
      >
        <Eyebrow>{config?.hotel.name ?? 'Back office'}</Eyebrow>
        <h1 className="mt-4 text-4xl font-semibold">Admin login</h1>
        <form
          className="mt-8 flex flex-col gap-5"
          noValidate
          onSubmit={form.handleSubmit((values) => login.mutate(values))}
        >
          {demo && (
            <Alert>
              <b>Demo login</b> (filled in for you)
              <br />
              Email: {demo.email}
              <br />
              Password: {demo.password}
            </Alert>
          )}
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
        <Link to="/" className="mt-6 inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
          <ArrowLeft className="size-4" /> Back to website
        </Link>
      </motion.div>
    </main>
  );
}
