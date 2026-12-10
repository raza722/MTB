import { ApiError, portalQueries } from "@mtb/api";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { PortalShell } from "../app/shell/PortalShell";

/** Everything behind sign-in. No session → the sign-in page. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(portalQueries.session());
    } catch (e) {
      // Only "not signed in" (401) means sign in again. A dropped or weak connection used to land parents on Sign in as
      // if they had been logged out; it now goes to the error screen (__root.tsx) with Try again.
      if (e instanceof ApiError && e.status === 401) throw redirect({ to: "/sign-in" });
      throw e;
    }
  },
  component: PortalShell,
});
