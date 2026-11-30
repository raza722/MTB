import "@fontsource-variable/inter";
import "@fontsource-variable/noto-nastaliq-urdu";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";

import { authQueries } from "@mtb/api";
import { ToastProvider, TooltipProvider } from "@mtb/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installPrintWhenReady } from "./app/print/ready";
import { queryClient, sessionExpired } from "./app/query-client";
import { routeTree } from "./routeTree.gen";

installPrintWhenReady();

// A page opened before a new build was put on the server still asks for the old build's page files, which are gone:
// changing page then failed with "Failed to fetch dynamically imported module" and a blank or broken screen (user
// report, 19-Nov-2026). Vite reports that as vite:preloadError; load the new build once instead. The time stamp stops
// a reload loop when the file is missing for another reason.
window.addEventListener("vite:preloadError", (event) => {
  const KEY = "mtb.reloadedForNewBuild";
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY) ?? 0);
  } catch {
    // storage blocked: fall through to one reload
  }
  if (Date.now() - last < 30_000) return;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

// A change that stays on the same page (a search, a filter, a tab, a side panel, the next page of a list) replaces the
// browser's history entry instead of adding one, so the browser's Back button leaves the page instead of stepping back
// through every search (user report, 27-Nov-2026: "say I did 50 searches, now if I press the back button in browser, it
// will stuck on same page adjusting urls"). Moving to another page still adds an entry.
const history = createBrowserHistory();
const pushEntry = history.push;
history.push = (path, state, navigateOpts) => {
  const nextPath = new URL(path, window.location.origin).pathname.replace(/\/$/, "");
  const samePage = nextPath === history.location.pathname.replace(/\/$/, "");
  return samePage ? history.replace(path, state, navigateOpts) : pushEntry(path, state, navigateOpts);
};

const router = createRouter({
  routeTree,
  history,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  // Page changes cross-fade the page area (styles in @mtb/ui motion.css). Filters and search params change in place;
  // the first load and a background tab skip it (a view transition waits for a frame, and a hidden document rejects it).
  defaultViewTransition: {
    types: ({ fromLocation, pathChanged }) => (fromLocation && pathChanged && document.visibilityState === "visible" ? ["mtb-page"] : false),
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

sessionExpired.handle = () => {
  queryClient.removeQueries({ queryKey: authQueries.session().queryKey });
  if (!router.state.location.pathname.startsWith("/login")) void router.navigate({ to: "/login" });
};

async function start() {
  // The demo is the real app: MSW answers /api/* in the browser with fictional data.
  if (import.meta.env.VITE_USE_MOCKS !== "false") {
    const { startMockServer } = await import("@mtb/mocks/browser");
    await startMockServer();
  }
  const container = document.getElementById("root");
  if (!container) throw new Error("Missing #root");
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start();
