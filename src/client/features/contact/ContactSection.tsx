import { Mail, MapPin, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HotelInfo } from '../../../shared/types';
import { WhatsAppIcon } from '../../components/layout/WhatsAppButton';
import { Reveal } from '../../components/ui/Reveal';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { cn } from '../../lib/cn';
import { telLink, whatsappLink } from '../../lib/format';
import { ContactForm } from './ContactForm';

export function ContactSection({ hotel }: { hotel: HotelInfo }) {
  return (
    <section id="contact" aria-labelledby="contact-title" className="scroll-mt-20 py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <SectionHeading eyebrow="We're here to help" title={<span id="contact-title">Contact us</span>}>
            Planning a stay, an event or something special? Reach us any way you like.
          </SectionHeading>
        </Reveal>
        <div className="mt-14 grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <Reveal stagger className="grid content-start gap-4">
            <ContactCard
              href={whatsappLink(hotel.whatsapp, `Hello ${hotel.name}, I'd like to make an enquiry.`)}
              external
              icon={<WhatsAppIcon className="size-5" />}
              title="WhatsApp"
              detail={`+${hotel.whatsapp}`}
              note="Fastest way to reach us"
              highlight
            />
            <ContactCard
              href={`mailto:${hotel.email}`}
              icon={<Mail className="size-5" />}
              title="Email"
              detail={hotel.email}
            />
            <ContactCard
              href={telLink(hotel.phone)}
              icon={<Phone className="size-5" />}
              title="Phone"
              detail={hotel.phone}
            />
            <ContactCard icon={<MapPin className="size-5" />} title="Address" detail={hotel.address} />
          </Reveal>
          <Reveal>
            <ContactForm />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

interface ContactCardProps {
  href?: string;
  external?: boolean;
  icon: ReactNode;
  title: string;
  detail: string;
  note?: string;
  highlight?: boolean;
}

function ContactCard({ href, external, icon, title, detail, note, highlight }: ContactCardProps) {
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-full',
          highlight ? 'bg-whatsapp text-white' : 'bg-sand-100 text-brass-600',
        )}
      >
        {icon}
      </span>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-sm text-ink-soft">{detail}</span>
        {note && <span className="block text-xs text-muted">{note}</span>}
      </span>
    </>
  );
  const className = cn(
    'flex items-center gap-4 rounded-2xl border bg-white p-5 transition',
    highlight ? 'border-whatsapp/30' : 'border-ink/10',
    href && 'hover:-translate-y-0.5 hover:shadow-lg',
  );
  if (!href) return <div className={className}>{body}</div>;
  return (
    <a href={href} className={className} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {body}
    </a>
  );
}
