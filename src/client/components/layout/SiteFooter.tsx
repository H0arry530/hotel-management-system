import { Link } from 'react-router';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { telLink, whatsappLink } from '../../lib/format';

export function SiteFooter() {
  const config = useSiteConfig();
  const hotel = config?.hotel;
  return (
    <footer className="no-print bg-forest-900 text-sand-100">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <p className="font-display text-3xl">{hotel?.name}</p>
          <p className="mt-3 max-w-xs text-sm text-sand-100/70">{hotel?.tagline}</p>
        </div>
        <div className="text-sm">
          <p className="text-xs font-semibold tracking-[0.2em] text-brass-300 uppercase">Visit</p>
          <p className="mt-3 text-sand-100/80">{hotel?.address}</p>
          {hotel && (
            <p className="mt-2 text-sand-100/80">
              Check-in from {hotel.checkInTime} · Check-out by {hotel.checkOutTime}
            </p>
          )}
        </div>
        <div className="text-sm">
          <p className="text-xs font-semibold tracking-[0.2em] text-brass-300 uppercase">Contact</p>
          {hotel && (
            <ul className="mt-3 space-y-2 text-sand-100/80">
              <li>
                <a className="hover:text-white" href={`mailto:${hotel.email}`}>
                  {hotel.email}
                </a>
              </li>
              <li>
                <a className="hover:text-white" href={telLink(hotel.phone)}>
                  {hotel.phone}
                </a>
              </li>
              <li>
                <a
                  className="hover:text-white"
                  href={whatsappLink(hotel.whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
              </li>
              <li>
                <Link className="hover:text-white" to="/booking">
                  Find my booking
                </Link>
              </li>
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 py-6 text-center text-xs text-sand-100/50">
        © {new Date().getFullYear()} {hotel?.name}
      </div>
    </footer>
  );
}
