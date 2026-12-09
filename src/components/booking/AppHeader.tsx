import { useRef } from "react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { CalendarDays, Download, RotateCcw, Settings, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDemoState } from "@/lib/api";
import { TIMEZONES, downloadFile } from "@/lib/time";

export function AppHeader() {
  const { user, users, setUserId, timezone, setTimezone } = useCurrentUser();
  const { exportState, importState, reset } = useDemoState();
  const fileRef = useRef<HTMLInputElement>(null);
  const zones = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  const onExport = async () => {
    const s = await exportState();
    downloadFile(`time-coordinator-demo-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(s, null, 2), "application/json");
  };
  const onImport = async (f: File) => {
    try {
      await importState.mutateAsync(JSON.parse(await f.text()));
      toast.success("Demo state loaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load that file");
    }
  };

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="font-display text-2xl tracking-tight">time-coordinator</p>
          {user && (
            <p className="truncate text-sm text-muted-foreground" data-testid="current-user">
              {user.email} · {user.position} · <span className="font-mono text-xs">{user.id}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm"><Link to="/" activeOptions={{ exact: true }} activeProps={{ className: "bg-muted" }}><CalendarDays /> Calendar</Link></Button>
            {user?.role === "host" && <Button asChild variant="ghost" size="sm"><Link to="/settings" activeProps={{ className: "bg-muted" }}><Settings /> Settings</Link></Button>}
          </nav>
          <Select value={user?.id ?? ""} onValueChange={setUserId}>
            <SelectTrigger className="w-56" aria-label="Signed in as"><SelectValue placeholder="Choose user" /></SelectTrigger>
            <SelectContent>
              {(["host", "guest"] as const).map((role) => (
                <SelectGroup key={role}>
                  <SelectLabel>{role === "host" ? "Offering availability" : "Reserving time"}</SelectLabel>
                  {users.filter((u) => u.role === role).map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger className="w-48" aria-label="Timezone"><SelectValue /></SelectTrigger>
            <SelectContent>{zones.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={onExport}><Download /> Save demo</Button>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload /> Load demo</Button>
          <Button variant="ghost" size="sm" onClick={() => reset.mutate(undefined, { onSuccess: () => toast("Demo reset to seed data") })}><RotateCcw /> Reset</Button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ""; }} />
        </div>
      </div>
    </header>
  );
}
