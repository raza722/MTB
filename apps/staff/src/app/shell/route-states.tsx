import { ApiError } from "@mtb/api";
import { Button, EmptyState, Spinner } from "@mtb/ui";
import { useRouter, useRouterState, type ErrorComponentProps } from "@tanstack/react-router";

/*
 * What a page shows while it loads and when it fails (audit, 07-Dec-2026). Before, the first visit to a module showed
 * nothing at all while its code downloaded, and a page that failed showed the router's own red "Something went wrong!"
 * with the raw error.
 */

/** A thin bar under the top bar while a page is on its way (its code or its first data). */
export function RouteProgress() {
  const loading = useRouterState({ select: (s) => s.isLoading });
  return loading ? <div className="mtb-route-progress" role="progressbar" aria-label="Opening the page" /> : null;
}

/** In the page area when a page takes more than a moment to open. */
export function RoutePending() {
  return (
    <div className="grid min-h-[40vh] place-content-center">
      <Spinner label="Opening the page" />
    </div>
  );
}

/** In the page area when a page fails to load or to draw. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const message =
    error instanceof ApiError
      ? error.isNetwork
        ? "No response from the server. Check the connection and try again."
        : error.message
      : "Something went wrong while showing this page. Try again, or reload the page.";
  return (
    <div className="mtb-card">
      <EmptyState
        icon="alertCircle"
        title="This page couldn't be shown"
        description={message}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="primary"
              size="sm"
              icon="refresh"
              onClick={() => {
                reset();
                void router.invalidate();
              }}
            >
              Try again
            </Button>
            <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        }
      />
    </div>
  );
}
