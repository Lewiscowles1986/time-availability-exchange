import { createFileRoute } from "@tanstack/react-router";
import { GuestView } from "@/components/booking/GuestView";
import { HostView } from "@/components/booking/HostView";
import { useCurrentUser } from "@/hooks/use-current-user";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "time-coordinator — offer and reserve time" },
      { name: "description", content: "Offer your time or reserve someone else's, and download calendar invites." },
      { property: "og:title", content: "time-coordinator" },
      { property: "og:description", content: "Offer your time or reserve someone else's, and download calendar invites." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user } = useCurrentUser();
  if (!user) return null;
  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <p className="mb-6 text-sm uppercase tracking-widest text-primary">
        {user.role === "host" ? "Offering availability" : "Reserving time"} · {user.name}
      </p>
      {user.role === "host" ? <HostView /> : <GuestView />}
    </main>
  );
}
