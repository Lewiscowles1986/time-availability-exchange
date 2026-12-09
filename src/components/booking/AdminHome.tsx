import { useState } from "react";
import { CalendarDays, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminView } from "./AdminView";
import { HostView } from "./HostView";

/**
 * An admin lands on the overview, and can switch to their own diary: screening calls they offer
 * for candidate outreach. Neither is anyone else's page.
 */
export function AdminHome() {
  const [tab, setTab] = useState<"overview" | "diary">("overview");
  return (
    <div className="space-y-5">
      <div
        className="flex rounded-md border border-border p-0.5 w-fit"
        role="group"
        aria-label="Admin view"
      >
        <Button
          size="sm"
          variant={tab === "overview" ? "default" : "ghost"}
          aria-pressed={tab === "overview"}
          onClick={() => setTab("overview")}
        >
          <LayoutDashboard /> Overview
        </Button>
        <Button
          size="sm"
          variant={tab === "diary" ? "default" : "ghost"}
          aria-pressed={tab === "diary"}
          onClick={() => setTab("diary")}
        >
          <CalendarDays /> My screening diary
        </Button>
      </div>
      {tab === "overview" ? (
        <AdminView onOpenDiary={() => setTab("diary")} />
      ) : (
        <HostView booking />
      )}
    </div>
  );
}
