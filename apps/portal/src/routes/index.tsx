import { ApiError, portalQueries } from "@mtb/api";
import { createFileRoute, redirect } from "@tanstack/react-router";

/** Signed in → home; otherwise → sign in. */
export const Route = createFileRoute("/")({
  beforeLoad: async ({ context }) => {
    let signedIn = false;
    try {
      await context.queryClient.ensureQueryData(portalQueries.session());
      signedIn = true;
    } catch (e) {
      // As in _app.tsx: only 401 means signed out; a network failure shows the error screen with Try again.
      if (!(e instanceof ApiError && e.status === 401)) throw e;
      signedIn = false;
    }
    throw redirect({ to: signedIn ? "/home" : "/sign-in" });
  },
});
