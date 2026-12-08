import { authQueries, can, CURRENT_SESSION, dashboardQueries, type CampusScope } from "@mtb/api";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { campusesFor, canTeach, defaultCampus } from "../../app/session";
import { DashboardPage } from "../../features/dashboard/DashboardPage";

export const Route = createFileRoute("/_app/dashboard")({
  // Sign-in lands here. A teacher who can't open the dashboard starts on Teaching › Today instead.
  beforeLoad: async ({ context, search }) => {
    const user = await context.queryClient.ensureQueryData(authQueries.session());
    const wanted = (search as { campus?: CampusScope }).campus;
    const campus = wanted && campusesFor(user).includes(wanted) ? wanted : defaultCampus(user);
    if (!can(user, "dashboard.view", campus) && canTeach(user, campus)) throw redirect({ to: "/teaching" });
    // The context the page's useCtx() will read, so the loader warms the same query key.
    return { dashboardCtx: { campus, session: (search as { session?: number }).session ?? CURRENT_SESSION } };
  },
  loaderDeps: ({ search }) => ({ campus: (search as { campus?: CampusScope }).campus, session: (search as { session?: number }).session }),
  // Starts the summary request while the page's code downloads instead of after it; not awaited, so navigation is not
  // held up and the page shows its skeletons until the figures land (audit, 07-Dec-2026).
  loader: ({ context }) => {
    const user = context.queryClient.getQueryData(authQueries.session().queryKey);
    if (can(user, "dashboard.view", context.dashboardCtx.campus)) void context.queryClient.prefetchQuery(dashboardQueries.summary(context.dashboardCtx));
  },
  component: DashboardPage,
});
