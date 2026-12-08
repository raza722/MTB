import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

// Server settings, strongest first: the shell's environment, this app's .env.local / .env, then mtb/.env.local / .env
// (shared by all three apps; *.local files stay on this computer):
//   MTB_API_TARGET    the backend origin the /api proxy forwards to (default http://127.0.0.1:8100)
//   MTB_DEV_HOST      the address to bind: 0.0.0.0 serves the app to the network (default: Vite's, localhost only)
//   MTB_DEV_PORT      this app's dev port (default 5175)    MTB_PREVIEW_PORT  the built app's port (default 4175)
const dir = (rel: string) => decodeURIComponent(new URL(rel, import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, "");
const shell = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * The built app's files under /assets/ have the content's hash in their names, so a browser may keep them: a new build
 * has new names. The preview server sent them "no-cache", and every visit re-checked all of them (32 requests before
 * the sign-in page; audit, 07-Dec-2026). index.html stays no-cache, so a new build is picked up at once.
 */
function longCacheForBuiltFiles(): Plugin {
  return {
    name: "mtb-long-cache-for-built-files",
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith("/assets/")) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env: Record<string, string | undefined> = { ...loadEnv(mode, dir("../../"), "MTB_"), ...loadEnv(mode, dir("./"), "MTB_"), ...shell };
  const target = env.MTB_API_TARGET ?? "http://127.0.0.1:8100";
  return {
    plugins: [
      // Must come before the React plugin so file routes are generated first.
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
      longCacheForBuiltFiles(),
    ],
    server: {
      port: Number(env.MTB_DEV_PORT ?? 5175),
      strictPort: true,
      host: env.MTB_DEV_HOST,
      // The apps call /api/<path>; the backend serves /api/v1/<path> (backend/docs/INTEGRATION_CONVENTIONS.md §1).
      // MSW still answers the modules that are not built yet and lets the rest through to here. The sign-in cookie
      // (mtb_session, Path=/, no Domain) passes through, so the browser keeps it for this dev origin.
      proxy: {
        "/api": {
          target,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, "/api/v1"),
          // Keep the cookie on this origin even if the backend ever names a Domain (127.0.0.1 is not localhost).
          cookieDomainRewrite: { "*": "" },
          // Spec 12 fix R2: the portal limits code requests per client address. Overwrite X-Forwarded-For with the
          // address this proxy saw (never the browser's own header, which anyone can set), so the backend, which trusts
          // this proxy (FORWARDED_ALLOW_IPS), counts each device and not the proxy as one shared address.
          // The backend's CSRF check trusts only the Origins it knows (localhost dev ports and its own address), so a page
          // opened by network address (http://172.16.1.68:5175) is refused with CSRF_REJECTED. A request from this app's
          // own pages (Origin = the address the browser opened) goes on with the backend's own origin; a request from any
          // other site keeps its Origin and is still refused.
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyReq, req) => {
              proxyReq.setHeader("x-forwarded-for", req.socket.remoteAddress ?? "");
              if (req.headers.origin && req.headers.origin === `http://${req.headers.host}`) proxyReq.setHeader("origin", new URL(target).origin);
            });
          },
        },
      },
    },
    // The built app (`pnpm preview:all`): staff 4173, teacher 4174, portal 4175. Host and /api proxy follow `server`.
    preview: {
      port: Number(env.MTB_PREVIEW_PORT ?? 4175),
      strictPort: true,
    },
  };
});
