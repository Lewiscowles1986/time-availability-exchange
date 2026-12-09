import { createFileRoute } from "@tanstack/react-router";
import { DemoPicker } from "@/components/booking/DemoPicker";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "Demo — pick a person — time-coordinator" },
      {
        name: "description",
        content:
          "Jump straight into any demo diary: the admin, someone offering time, an employee or a candidate.",
      },
      { property: "og:title", content: "Demo — time-coordinator" },
      {
        property: "og:description",
        content:
          "Jump straight into any demo diary: the admin, someone offering time, an employee or a candidate.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DemoPicker,
});
