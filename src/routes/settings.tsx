import { createFileRoute } from "@tanstack/react-router";
import { SettingsView } from "@/components/booking/SettingsView";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — time-coordinator" },
      {
        name: "description",
        content: "Set how far out availability can be added and budget your time by type.",
      },
      { property: "og:title", content: "Settings — time-coordinator" },
      {
        property: "og:description",
        content: "Set how far out availability can be added and budget your time by type.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-5 font-display text-2xl sm:mb-6 sm:text-3xl">Availability settings</h1>
      <SettingsView />
    </main>
  );
}
