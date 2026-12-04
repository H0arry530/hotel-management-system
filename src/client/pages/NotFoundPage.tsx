import { Link } from 'react-router';
import { buttonClass } from '../components/ui/buttonStyles';

export function NotFoundPage() {
  return (
    <section className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 pt-28 text-center">
      <p className="font-display text-8xl text-brass-400">404</p>
      <h1 className="mt-4 text-4xl font-semibold">This page has checked out</h1>
      <p className="mt-3 text-muted">The page you're looking for doesn't exist or has moved.</p>
      <Link to="/" className={buttonClass({ className: 'mt-8' })}>
        Back to the homepage
      </Link>
    </section>
  );
}
