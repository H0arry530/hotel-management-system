import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { bookingLookupSchema } from '../../../shared/schemas';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Field';

const lookupSchema = bookingLookupSchema.extend({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^HB-[A-Z0-9]{8}$/, 'Enter your booking reference, e.g. HB-7K3M9Q2X.'),
});
export type Lookup = z.output<typeof lookupSchema>;

export function LookupForm({ onLookup, pending }: { onLookup: (lookup: Lookup) => void; pending: boolean }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ resolver: zodResolver(lookupSchema), defaultValues: { reference: '', email: '' } });

  return (
    <form onSubmit={handleSubmit(onLookup)} noValidate aria-label="Find my booking" className="flex flex-col gap-5">
      <Field label="Booking reference" error={errors.reference?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            placeholder="HB-7K3M9Q2X"
            autoCapitalize="characters"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            {...register('reference')}
          />
        )}
      </Field>
      <Field label="Email used to book" error={errors.email?.message}>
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
      <Button type="submit" loading={pending}>
        Find my booking
      </Button>
    </form>
  );
}
