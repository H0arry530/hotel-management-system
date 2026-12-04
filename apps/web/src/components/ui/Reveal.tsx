import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef, type ElementType, type ReactNode } from 'react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

interface RevealProps {
  as?: ElementType;
  className?: string;
  /** Animate direct children one after another instead of the block as a whole. */
  stagger?: boolean;
  children: ReactNode;
}

/** Fades content up into view as it scrolls onto the screen (skipped for reduced motion). */
export function Reveal({ as: Tag = 'div', className, stagger = false, children }: RevealProps) {
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const targets = stagger ? Array.from(el.children) : el;
        gsap.from(targets, {
          y: 36,
          autoAlpha: 0,
          duration: 1,
          ease: 'power3.out',
          stagger: stagger ? 0.12 : 0,
          scrollTrigger: { trigger: el, start: 'top 85%', once: true },
        });
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} className={className}>
      {children}
    </Tag>
  );
}
