import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
function match(path: string) {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
  return router.matchRoutes(path);
}

describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    expect(match("/").at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("has a /sign-in form and a /demo picker", () => {
    expect(match("/sign-in").at(-1)?.routeId).toBe("/sign-in");
    expect(match("/demo").at(-1)?.routeId).toBe("/demo");
  });

  it("keeps /login as an alias so old links still resolve", () => {
    expect(match("/login").at(-1)?.routeId).toBe("/login");
  });

  it("has /settings for the signed-in settings page", () => {
    expect(match("/settings").at(-1)?.routeId).toBe("/settings");
  });
});
