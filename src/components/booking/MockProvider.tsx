import { useEffect, useState, type ReactNode } from "react";

// Starts the MSW service worker in the browser before any API call is made.
export function MockProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void import("@/mocks/browser").then(({ worker }) =>
      worker.start({ quiet: true }).then(() => setReady(true)),
    );
  }, []);
  if (!ready) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Starting demo…</div>;
  return <>{children}</>;
}
