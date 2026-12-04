import type { ReactNode } from 'react';
import { HOUSEKEEPING_LABELS, STATUS_LABELS, type BookingStatus, type HousekeepingStatus } from '../constants';
import { cn } from './cn';

const tones = {
  neutral: 'bg-ink/5 text-ink-soft ring-ink/10',
  success: 'bg-success/10 text-success ring-success/20',
  warn: 'bg-warn/10 text-warn ring-warn/20',
  danger: 'bg-danger/10 text-danger ring-danger/20',
  accent: 'bg-accent-400/15 text-accent-600 ring-accent-500/25',
} as const;
export type Tone = keyof typeof tones;

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONES: Record<BookingStatus, Tone> = {
  pending_payment: 'warn',
  confirmed: 'success',
  checked_in: 'accent',
  checked_out: 'neutral',
  cancelled: 'danger',
  expired: 'danger',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

const HOUSEKEEPING_TONES: Record<HousekeepingStatus, Tone> = {
  clean: 'success',
  inspected: 'accent',
  dirty: 'warn',
  out_of_order: 'danger',
};

export function HousekeepingBadge({ status, className }: { status: HousekeepingStatus; className?: string }) {
  return (
    <Badge tone={HOUSEKEEPING_TONES[status]} className={className}>
      {HOUSEKEEPING_LABELS[status]}
    </Badge>
  );
}
