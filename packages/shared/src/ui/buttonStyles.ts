import { cn } from './cn';

const variants = {
  primary: 'bg-ink text-canvas-50 hover:bg-ink-soft',
  accent: 'bg-accent-500 text-white hover:bg-accent-600',
  outline: 'border border-ink/20 text-ink hover:border-ink/50 hover:bg-white',
  ghost: 'text-ink hover:bg-ink/5',
  light: 'border border-white/40 text-white hover:bg-white/10',
  whatsapp: 'bg-whatsapp text-white hover:brightness-110',
  danger: 'bg-danger text-white hover:brightness-110',
} as const;

const sizes = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-7 text-base',
} as const;

export interface ButtonStyle {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string | undefined;
}

/** The base button style, for links that should look like buttons. */
export function buttonClass({ variant = 'primary', size = 'md', className }: ButtonStyle = {}) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-wide whitespace-nowrap',
    'transition duration-300 ease-luxe active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
    className,
  );
}
