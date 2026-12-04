import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useSiteConfig } from '@grandhaven/shared/client';
import { cn } from '@grandhaven/shared/ui';
import { buttonClass } from '@grandhaven/shared/ui';
import { DemoBanner } from './DemoBanner';

const LINKS = [
  { to: '/#rooms', label: 'Rooms' },
  { to: '/#experience', label: 'Experience' },
  { to: '/#contact', label: 'Contact' },
  { to: '/booking', label: 'My booking' },
];

export function SiteHeader() {
  const config = useSiteConfig();
  const { pathname } = useLocation();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 40));

  // Over the home page hero the header is transparent until you scroll.
  const solid = scrolled || pathname !== '/' || menuOpen;

  return (
    <header
      className={cn(
        'no-print fixed inset-x-0 top-0 z-40 transition-colors duration-500',
        solid ? 'bg-canvas-50/90 text-ink shadow-[0_1px_0_rgba(18,22,28,0.08)] backdrop-blur-md' : 'text-white',
      )}
    >
      {/* Inside the fixed header, so it never covers the navigation. */}
      <DemoBanner />
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="font-display text-2xl font-semibold tracking-tight" onClick={() => setMenuOpen(false)}>
          {config?.hotel.name ?? 'Grand Haven'}
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
          {LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className="text-sm font-medium opacity-80 transition hover:opacity-100">
              {l.label}
            </NavLink>
          ))}
          <Link to="/#search" className={buttonClass({ variant: solid ? 'primary' : 'accent', size: 'sm' })}>
            Book your stay
          </Link>
        </nav>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-full md:hidden"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            id="mobile-menu"
            aria-label="Main"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-ink/10 md:hidden"
          >
            <ul className="flex flex-col gap-1 px-4 py-4">
              {LINKS.map((l, i) => (
                <motion.li
                  key={l.to}
                  initial={{ x: -12, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: 0.05 * i }}
                >
                  <Link
                    to={l.to}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-3 font-display text-2xl"
                  >
                    {l.label}
                  </Link>
                </motion.li>
              ))}
              <li className="pt-2">
                <Link to="/#search" onClick={() => setMenuOpen(false)} className={buttonClass({ className: 'w-full' })}>
                  Book your stay
                </Link>
              </li>
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
