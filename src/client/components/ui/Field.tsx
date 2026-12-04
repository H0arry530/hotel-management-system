import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

const control =
  'w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-[15px] text-ink shadow-sm transition ' +
  'placeholder:text-muted/70 focus:border-brass-500 focus:ring-4 focus:ring-brass-300/30 focus:outline-none ' +
  'disabled:bg-sand-100 aria-invalid:border-danger aria-invalid:focus:ring-danger/20';

interface FieldProps {
  label: ReactNode;
  error?: string | undefined;
  hint?: ReactNode;
  className?: string;
  /** Receives the ids to wire the control to its label and messages. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

/** A labelled form control with an optional hint and error message. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-xs font-semibold tracking-[0.08em] text-ink-soft uppercase">
        {label}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, 'appearance-none bg-no-repeat pr-9', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'min-h-28 resize-y', className)} {...props} />;
}
