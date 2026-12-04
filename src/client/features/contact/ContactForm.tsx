import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useForm } from 'react-hook-form';
import { contactSchema, type ContactRequest } from '../../../shared/schemas';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field, Input, Textarea } from '../../components/ui/Field';
import { api } from '../../lib/api';

export function ContactForm() {
  // React Hook Form's reset() needs its inputs to re-register on the next render, which the
  // React Compiler's caching can skip. Opt this component out of compilation.
  'use no memo';
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(contactSchema), defaultValues: { name: '', email: '', phone: '', message: '' } });

  const send = useMutation({ mutationFn: api.contact, onSuccess: () => reset() });

  return (
    <form
      onSubmit={handleSubmit((values: ContactRequest) => send.mutate(values))}
      noValidate
      aria-label="Send us a message"
      className="flex flex-col gap-5 rounded-3xl bg-white p-6 shadow-[0_12px_40px_-12px_rgba(18,22,28,0.18)] sm:p-8"
    >
      <h3 className="text-3xl font-semibold">Send us a message</h3>
      <AnimatePresence mode="wait">
        {send.isSuccess && (
          <motion.div key="ok" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Alert tone="success">Thank you! We've received your message and will reply soon.</Alert>
          </motion.div>
        )}
        {send.isError && (
          <motion.div key="err" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Alert tone="error">{send.error.message}</Alert>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="name"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...register('name')}
            />
          )}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              autoComplete="email"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              {...register('email')}
            />
          )}
        </Field>
      </div>
      <Field label="Phone / WhatsApp (optional)" error={errors.phone?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="tel"
            autoComplete="tel"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...register('phone')}
          />
        )}
      </Field>
      <Field label="Message" error={errors.message?.message}>
        {({ id, describedBy, invalid }) => (
          <Textarea id={id} rows={5} aria-describedby={describedBy} aria-invalid={invalid} {...register('message')} />
        )}
      </Field>
      <Button type="submit" loading={send.isPending} className="self-start">
        Send message
      </Button>
    </form>
  );
}
