// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { copyFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

// Base path the app is served from. GitHub Pages project sites (and per-branch preview
// builds) live under a subpath, so the workflow passes this explicitly. Locally it is "/".
// Everything derived from it (asset URLs, the MSW worker, API paths, the router basepath and
// the localStorage namespace) reads import.meta.env.BASE_URL, so one value covers them all.
const base = process.env["GITHUB_PAGES_BASE"] || "/";

// GitHub Pages (and any plain static host) can only serve files. With PAGES_STATIC=1 the app
// is prerendered to static HTML and hydrated in the browser, with no Nitro/Worker runtime.
const staticPages = process.env["PAGES_STATIC"] === "1";

/**
 * Static hosts serve 404.html for any path they have no file for. Copying the built shell
 * there keeps deep links (e.g. /settings/team) working: the host returns the app, and the
 * client router renders the matching route. `.nojekyll` stops GitHub Pages from ignoring
 * underscore-prefixed build output.
 */
function staticHostFallback(): Plugin {
  let clientOutDir = resolve("dist/client");

  return {
    name: "static-host-fallback",
    apply: "build",
    // Runs after TanStack Start's own post-build hook, which is what writes the
    // prerendered HTML in the first place.
    enforce: "post",
    configResolved(config) {
      const outDir = config.environments?.["client"]?.build?.outDir;
      if (typeof outDir === "string") clientOutDir = resolve(config.root, outDir);
    },
    buildApp: {
      order: "post",
      async handler() {
        await copyFile(join(clientOutDir, "index.html"), join(clientOutDir, "404.html"));
        await writeFile(join(clientOutDir, ".nojekyll"), "");
      },
    },
  };
}

export default defineConfig({
  // A static deploy has no server to run the SSR entry, so skip the Nitro build entirely.
  ...(staticPages ? { nitro: false } : {}),
  vite: {
    base,
    plugins: staticPages ? [staticHostFallback()] : [],
  },
  tanstackStart: staticPages
    ? {
        // Prerender each route to plain HTML (fast first paint, real meta tags); the client
        // hydrates it and then owns all navigation, so it behaves as a single-page app.
        prerender: { enabled: true, crawlLinks: true },
      }
    : {
        // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
        // nitro/vite builds from this.
        server: { entry: "server" },
      },
});
