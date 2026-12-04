import { isRouteErrorResponse, useRouteError } from 'react-router';

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : 'Something went wrong.';
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas-50 px-4">
      <div className="max-w-md text-center">
        <h1 className="text-4xl font-semibold">Sorry</h1>
        <p className="mt-3 text-muted">{message} Please reload the page.</p>
        <button type="button" className="mt-6 underline" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </main>
  );
}
