import { createFileRoute } from "@tanstack/react-router";
import { SignInForm } from "@/components/booking/SignInForm";

export const Route = createFileRoute("/sign-in")({
  head: () => ({
    meta: [
      { title: "Sign in — time-coordinator" },
      { name: "description", content: "Sign in with a demo account, or with a passkey." },
      { property: "og:title", content: "Sign in — time-coordinator" },
      { property: "og:description", content: "Sign in with a demo account, or with a passkey." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SignInForm,
});
