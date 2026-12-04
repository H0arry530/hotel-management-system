import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

const tones = {
  info: { box: 'bg-accent-400/10 text-accent-600 ring-accent-500/20', Icon: Info },
  success: { box: 'bg-success/8 text-success ring-success/20', Icon: CircleCheck },
  error: { box: 'bg-danger/8 text-danger ring-danger/20', Icon: CircleAlert },
} as const;

export function Alert({
  tone = 'info',
  className,
  children,
}: {
  tone?: keyof typeof tones;
  className?: string;
  children: ReactNode;
}) {
  const { box, Icon } = tones[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-xl px-4 py-3 text-sm ring-1 ring-inset', box, className)}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
