import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BellRing, CalendarCheck, Clock, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { useRef } from 'react';
import type { HotelInfo } from '../../../shared/types';
import { Reveal } from '../../components/ui/Reveal';
import { Eyebrow, SectionHeading } from '../../components/ui/SectionHeading';

gsap.registerPlugin(useGSAP, ScrollTrigger);

const IMAGES = {
  tall: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1200&q=75',
  wide: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=1200&q=75',
};

const STEPS = [
  {
    icon: CalendarCheck,
    title: 'Pick your dates',
    text: 'See which rooms are free and the exact total for your stay.',
  },
  {
    icon: Sparkles,
    title: 'Enter your details',
    text: 'Just your name, email and WhatsApp number. No account needed.',
  },
  {
    icon: ShieldCheck,
    title: 'Pay securely',
    text: 'Card, bank transfer or USSD via Paystack, or reserve and pay when you arrive.',
  },
];

export function ExperienceSection({ hotel }: { hotel: HotelInfo }) {
  const gallery = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference) and (min-width: 768px)', () => {
        // The two photos drift at different speeds for depth.
        gsap.to('[data-depth="1"]', {
          yPercent: -10,
          ease: 'none',
          scrollTrigger: { trigger: gallery.current, scrub: true },
        });
        gsap.to('[data-depth="2"]', {
          yPercent: 12,
          ease: 'none',
          scrollTrigger: { trigger: gallery.current, scrub: true },
        });
      });
      return () => mm.revert();
    },
    { scope: gallery },
  );

  const features = [
    { icon: ShieldCheck, title: 'Secure payments', text: 'Processed by Paystack. We never see your card details.' },
    {
      icon: BellRing,
      title: 'Instant confirmation',
      text: 'Your booking reference and receipt arrive by email right away.',
    },
    {
      icon: MessageCircle,
      title: 'WhatsApp concierge',
      text: "Questions about your stay? Message us and we'll reply quickly.",
    },
    {
      icon: Clock,
      title: 'Easy arrival',
      text: `Check-in from ${hotel.checkInTime}, check-out by ${hotel.checkOutTime}.`,
    },
  ];

  return (
    <section
      id="experience"
      aria-labelledby="experience-title"
      className="scroll-mt-20 overflow-hidden bg-forest-800 py-24 text-sand-50 sm:py-32"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div ref={gallery} className="relative h-[28rem] sm:h-[34rem]" aria-hidden>
          <img
            data-depth="1"
            src={IMAGES.tall}
            alt=""
            loading="lazy"
            className="absolute top-0 left-0 h-[85%] w-[62%] rounded-3xl object-cover shadow-2xl"
          />
          <img
            data-depth="2"
            src={IMAGES.wide}
            alt=""
            loading="lazy"
            className="absolute right-0 bottom-0 h-[55%] w-[58%] rounded-3xl object-cover shadow-2xl ring-8 ring-forest-800"
          />
        </div>

        <div>
          <Reveal>
            <Eyebrow className="text-brass-300">The experience</Eyebrow>
            <h2 id="experience-title" className="mt-4 text-4xl font-semibold sm:text-5xl">
              Thoughtful service, <em className="text-brass-300">from booking to check-out</em>
            </h2>
          </Reveal>
          <Reveal stagger className="mt-10 grid gap-8 sm:grid-cols-2">
            {features.map(({ icon: Icon, title, text }) => (
              <div key={title}>
                <Icon aria-hidden className="size-6 text-brass-300" />
                <h3 className="mt-3 font-sans text-base font-semibold tracking-normal">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-sand-100/70">{text}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </div>

      <div className="mx-auto mt-24 max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <SectionHeading
            eyebrow={<span className="text-brass-300">Simple &amp; secure</span>}
            title="Book in three steps"
          />
        </Reveal>
        <Reveal as="ol" stagger className="mt-12 grid gap-6 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-3xl border border-white/10 bg-white/[0.03] p-8">
              <div className="flex items-center justify-between">
                <span className="font-display text-5xl text-brass-300/80">0{i + 1}</span>
                <Icon aria-hidden className="size-6 text-sand-100/60" />
              </div>
              <h3 className="mt-6 font-sans text-lg font-semibold tracking-normal">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-sand-100/70">{text}</p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
