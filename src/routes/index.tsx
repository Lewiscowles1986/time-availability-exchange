import { createFileRoute } from "@tanstack/react-router";
import { AdminHome } from "@/components/booking/AdminHome";
import { Home } from "@/components/booking/Home";
import { GuestView } from "@/components/booking/GuestView";
import { HostView } from "@/components/booking/HostView";
import { useCurrentUser } from "@/hooks/use-current-user";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "time-coordinator — offer and reserve time" },
      {
        name: "description",
        content: "Offer your time or reserve someone else's, and download calendar invites.",
      },
      { property: "og:title", content: "time-coordinator" },
      {
        property: "og:description",
        content: "Offer your time or reserve someone else's, and download calendar invites.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user } = useCurrentUser();
  // Signed out, "/" is the way in: what the app is, plus links to /sign-in and /demo.
  if (!user) return <Home />;
  const host = user.role === "host";
  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <p className="mb-6 text-sm tracking-widest text-primary uppercase">
        {user.role === "admin" ? "Overview" : host ? "Offering availability" : "Reserving time"} ·{" "}
        {user.name}
      </p>
      {user.role === "admin" ? <AdminHome /> : host ? <HostView /> : <GuestView />}
    </main>
  );
}
