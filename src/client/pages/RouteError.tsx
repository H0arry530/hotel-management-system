import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { buttonClass } from '../components/ui/buttonStyles';

/** Shown when a page fails to load or render. */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : 'Something went wrong on this page.';
  return (
    <section className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 text-center">
      <h1 className="text-4xl font-semibold">We hit a snag</h1>
      <p className="mt-3 text-muted">{message} Please try again.</p>
      <div className="mt-8 flex gap-3">
        <button type="button" className={buttonClass()} onClick={() => window.location.reload()}>
          Reload
        </button>
        <Link to="/" className={buttonClass({ variant: 'outline' })}>
          Go home
        </Link>
      </div>
    </section>
  );
}
