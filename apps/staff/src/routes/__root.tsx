import type { CampusScope } from "@mtb/api";
import { buttonClassName, EmptyState } from "@mtb/ui";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet, retainSearchParams } from "@tanstack/react-router";
import { useEffect } from "react";
import { CAMPUS_CODES } from "../app/shell/campus";

/** A session's start year in the address: a whole year in a sensible range. */
function isSessionYear(v: unknown): boolean {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{4}$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 2000 && n <= 2100;
}

/** Campus and session live in the URL, so links and bookmarks always reopen the same context. */
export interface RootSearch {
  campus?: CampusScope;
  session?: number;
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  validateSearch: (s: Record<string, unknown>): RootSearch => ({
    ...(typeof s.campus === "string" && CAMPUS_CODES.includes(s.campus as CampusScope) ? { campus: s.campus as CampusScope } : {}),
    // Any session the session menu offers (it lists the backend's sessions, back to 2010, and the planned next one). Only
    // 2025 was kept, so choosing any other year quietly stayed on the current session (audit, 07-Dec-2026).
    ...(isSessionYear(s.session) ? { session: Number(s.session) } : {}),
  }),
  search: { middlewares: [retainSearchParams<RootSearch>(["campus", "session"])] },
  component: () => <Outlet />,
  notFoundComponent: () => <NotFound />,
});

/** The tab says so too (it kept the previous page's title, test run F-043). */
function NotFound() {
  useEffect(() => {
    document.title = "Page not found · MTB";
  }, []);
  return (
    <div className="grid min-h-screen place-content-center bg-surface p-6">
      <div className="mtb-card max-w-md">
        <EmptyState
          icon="search"
          title="Page not found"
          description="The link may be old or mistyped."
          action={
            <Link to="/dashboard" className={buttonClassName({ variant: "primary" })}>
              Go to dashboard
            </Link>
          }
        />
      </div>
    </div>
  );
}
