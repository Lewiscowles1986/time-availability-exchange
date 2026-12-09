import { useEffect, useState, type ReactNode } from "react";

// Where the app and its API are mounted. GitHub Pages sites (and per-branch previews)
// live under a subpath such as /repo/ or /repo/preview-builds/branch/; Vite's BASE_URL
// carries that at build time. Locally it is "/".
const basePath = import.meta.env.BASE_URL;

// Starts the MSW service worker in the browser before any API call is made.
export function MockProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void import("@/mocks/browser").then(({ worker }) =>
      worker
        .start({
          quiet: true,
          serviceWorker: {
            url: `${basePath}mockServiceWorker.js`,
            // Scope to the subpath the app is served from, so the mock covers /repo/api/*.
            options: { scope: basePath },
          },
        })
        .then(() => setReady(true)),
    );
  }, []);
  if (!ready)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Starting demo…
      </div>
    );
  return <>{children}</>;
}
