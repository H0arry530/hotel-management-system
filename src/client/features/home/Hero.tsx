import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import type { HotelInfo } from '../../../shared/types';
import { WhatsAppIcon } from '../../components/layout/WhatsAppButton';
import { buttonClass } from '../../components/ui/buttonStyles';
import { whatsappLink } from '../../lib/format';

gsap.registerPlugin(useGSAP, ScrollTrigger);

const HERO_IMAGE = 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=2400&q=75';

export function Hero({ hotel }: { hotel: HotelInfo }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap
          .timeline({ defaults: { ease: 'power3.out' } })
          .from('[data-hero="image"]', { scale: 1.18, duration: 2.4, ease: 'power2.out' })
          .from('[data-hero="line"]', { yPercent: 110, duration: 1.2, stagger: 0.12 }, 0.25)
          .from('[data-hero="fade"]', { autoAlpha: 0, y: 24, duration: 0.9, stagger: 0.1 }, 0.8);

        // Gentle parallax: the photo drifts slower than the page as you scroll past.
        gsap.to('[data-hero="image"]', {
          yPercent: 16,
          ease: 'none',
          scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: true },
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  const [first, ...rest] = hotel.name.split(' ');

  return (
    <section
      ref={root}
      aria-label="Welcome"
      className="relative isolate flex min-h-[92svh] items-end overflow-hidden bg-forest-900 text-white"
    >
      <div className="absolute inset-0 -z-10">
        <img
          data-hero="image"
          src={HERO_IMAGE}
          alt=""
          className="size-full scale-105 object-cover"
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-ink/20" />
      </div>

      <div className="mx-auto w-full max-w-7xl px-4 pt-40 pb-32 sm:px-6 lg:px-8">
        <p data-hero="fade" className="text-xs font-semibold tracking-[0.3em] text-brass-300 uppercase">
          Welcome to
        </p>
        <h1 className="mt-5 text-6xl leading-[0.95] font-semibold sm:text-8xl lg:text-9xl">
          <span className="sr-only">{hotel.name}</span>
          <span aria-hidden className="block overflow-hidden pb-2">
            <span data-hero="line" className="block">
              {first}
            </span>
          </span>
          {rest.length > 0 && (
            <span aria-hidden className="block overflow-hidden pb-2">
              <span data-hero="line" className="block italic text-brass-300">
                {rest.join(' ')}
              </span>
            </span>
          )}
        </h1>
        <p data-hero="fade" className="mt-6 max-w-xl text-lg text-white/80">
          {hotel.tagline}
        </p>
        <div data-hero="fade" className="mt-10 flex flex-wrap gap-3">
          <Link to="/#search" className={buttonClass({ variant: 'accent', size: 'lg' })}>
            Check availability
          </Link>
          <a
            href={whatsappLink(hotel.whatsapp, `Hello ${hotel.name}, I'd like to make an enquiry.`)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'light', size: 'lg' })}
          >
            <WhatsAppIcon className="size-5" /> Chat on WhatsApp
          </a>
        </div>
      </div>

      <ArrowDown
        data-hero="fade"
        aria-hidden
        className="absolute bottom-24 left-1/2 hidden size-5 -translate-x-1/2 animate-bounce text-white/60 sm:block"
      />
    </section>
  );
}
