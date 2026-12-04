import type { ReactNode } from 'react';
import { Eyebrow } from '../../components/ui/SectionHeading';

export function PageHeader({ eyebrow, title, actions }: { eyebrow: string; title: string; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({
  title,
  children,
  className = '',
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl bg-white p-6 shadow-sm ring-1 ring-ink/5 ${className}`}>
      {title && <h2 className="mb-5 font-sans text-base font-semibold tracking-normal">{title}</h2>}
      {children}
    </section>
  );
}
