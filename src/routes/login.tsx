import { createFileRoute, redirect } from "@tanstack/react-router";

// Kept as an alias so older links land on the sign-in form.
export const Route = createFileRoute("/login")({
  beforeLoad: () => {
    throw redirect({ to: "/sign-in", replace: true });
  },
  component: () => null,
});
