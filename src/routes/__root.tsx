import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { AppHeader } from "@/components/booking/AppHeader";
import { Home } from "@/components/booking/Home";
import { MockProvider } from "@/components/booking/MockProvider";
import { PreviewBanner } from "@/components/booking/PreviewBanner";
import { CurrentUserProvider, useCurrentUser } from "@/hooks/use-current-user";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href={import.meta.env.BASE_URL}
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "time-coordinator" },
      { name: "description", content: "Offer your time or reserve someone else's." },
      { name: "author", content: "Lovable" },
      { property: "og:title", content: "time-coordinator" },
      { property: "og:description", content: "Offer your time or reserve someone else's." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500&family=Inter:wght@400;500;600&display=swap",
      },
      // Resolved against Vite's base so the icon still loads under a sub-path deployment.
      { rel: "icon", href: `${import.meta.env.BASE_URL}favicon.ico`, type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {/* The client-only (GitHub Pages) build mounts the router into #root. */}
        <div id="root">{children}</div>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <MockProvider>
        <CurrentUserProvider>
          <SignedIn />
        </CurrentUserProvider>
      </MockProvider>
      <Toaster />
    </QueryClientProvider>
  );
}

/**
 * The gate. `/sign-in` (the form) and `/demo` (the picker) are their own screens, with no header;
 * every other page needs a person — signed out, `/` is the home screen and anything else sends the
 * visitor back to it. Signed in, `/` is the calendar and the header and banner appear.
 */
function SignedIn() {
  const { user } = useCurrentUser();
  const router = useRouter();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Ignore any deployment sub-path, so this works both at "/" and under GitHub Pages.
  const route = `/${(path.split("/").filter(Boolean).pop() ?? "").toLowerCase()}`;
  const standalone = route === "/sign-in" || route === "/demo";
  const publicHome = route === "/" || standalone;

  useEffect(() => {
    if (!user && !publicHome) void router.navigate({ to: "/", replace: true });
  }, [user, publicHome, router]);

  // The sign-in and picker screens are complete on their own, signed in or not.
  if (standalone) return <Outlet />;
  if (!user) return <Home />;
  return (
    <>
      <PreviewBanner />
      <AppHeader />
      <Outlet />
    </>
  );
}
