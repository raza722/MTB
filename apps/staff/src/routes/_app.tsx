import { ApiError, authQueries } from "@mtb/api";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "../app/shell/AppShell";

/** Everything behind sign-in. No session → the sign-in page, then back here. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.ensureQueryData(authQueries.session());
    } catch (e) {
      // Only "not signed in" goes to the sign-in page. A server hiccup or a dropped connection (5xx, no response) is
      // shown as an error with Try again: it used to sign people out on a refresh, and they retyped password and code
      // (audit, 07-Dec-2026).
      if (e instanceof ApiError && e.status !== 401) throw e;
      // replace: the signed-out page swaps itself for the sign-in page, so Back after sign-out never lands on an address
      // that only shows the sign-in form (and the address bar always reads /login)
      throw redirect({ to: "/login", search: { redirect: location.href } as never, replace: true });
    }
  },
  component: () => <AppShell />,
});
