import { useRef } from "react";
import { toast } from "sonner";
import { Link, useRouter } from "@tanstack/react-router";
import {
  CalendarDays,
  Download,
  Eye,
  FileText,
  LogOut,
  RotateCcw,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDemoState } from "@/lib/api";
import { TIMEZONES, downloadFile } from "@/lib/time";

// Published in public/: a valid demo state with no slots, for when the sample week is too busy.
const BLANK_STATE_URL = `${import.meta.env.BASE_URL}empty-state.json`;

export function AppHeader() {
  const { user, account, viewingAs, users, isAdmin, setViewAsId, signOut, timezone, setTimezone } =
    useCurrentUser();
  const { exportState, importState, reset } = useDemoState();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const zones = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  const onExport = async () => {
    const s = await exportState();
    downloadFile(
      `time-coordinator-demo-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(s, null, 2),
      "application/json",
    );
  };
  const onImport = async (f: File) => {
    try {
      await importState.mutateAsync(JSON.parse(await f.text()));
      toast.success("Demo state loaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load that file");
    }
  };
  const onBlank = async () => {
    try {
      const res = await fetch(BLANK_STATE_URL, { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`Could not load the blank example (${res.status})`);
      await importState.mutateAsync(await res.json());
      toast.success("Loaded the blank example");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the blank example");
    }
  };

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:px-6 lg:py-5">
        <div className="min-w-0">
          <p className="font-display text-xl tracking-tight sm:text-2xl">time-coordinator</p>
          {/* Always the account: an admin viewing someone else is still signed in as themselves. */}
          {account && (
            <p className="truncate text-sm text-muted-foreground" data-testid="current-user">
              {account.email} · {account.position} ·{" "}
              <span className="font-mono text-xs">{account.id}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <nav className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm" aria-label="Calendar">
              <Link to="/" activeOptions={{ exact: true }} activeProps={{ className: "bg-muted" }}>
                <CalendarDays /> <span className="hidden sm:inline">Calendar</span>
              </Link>
            </Button>
            {(isAdmin || user?.role === "host") && (
              <Button asChild variant="ghost" size="sm" aria-label="Settings">
                <Link to="/settings" activeProps={{ className: "bg-muted" }}>
                  <Settings /> <span className="hidden sm:inline">Settings</span>
                </Link>
              </Button>
            )}
          </nav>
          {/* Only the admin may view another person's diary; a candidate never sees a picker.
              The account stays fixed — this only changes whose schedule is on screen. */}
          {isAdmin && (
            <div className="flex items-center gap-1.5">
              <Eye className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
              <Select value={user?.id ?? account?.id ?? ""} onValueChange={setViewAsId}>
                <SelectTrigger className="w-40 sm:w-56" aria-label="View as">
                  <SelectValue placeholder="View as" />
                </SelectTrigger>
                <SelectContent>
                  {(
                    [
                      {
                        key: "admin",
                        label: "Admin",
                        people: users.filter((u) => u.role === "admin"),
                      },
                      {
                        key: "host",
                        label: "Offering availability",
                        people: users.filter((u) => u.role === "host"),
                      },
                      {
                        key: "employee",
                        label: "Employees",
                        people: users.filter((u) => u.kind === "employee"),
                      },
                      {
                        key: "candidate",
                        label: "Interview candidates",
                        people: users.filter((u) => u.kind === "candidate"),
                      },
                    ] as const
                  ).map((g) =>
                    g.people.length ? (
                      <SelectGroup key={g.key}>
                        <SelectLabel>{g.label}</SelectLabel>
                        {g.people.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ) : null,
                  )}
                </SelectContent>
              </Select>
            </div>
          )}
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger className="w-36 sm:w-48" aria-label="Timezone">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {zones.map((z) => (
                <SelectItem key={z} value={z}>
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={onExport} aria-label="Save demo">
            <Download /> <span className="hidden sm:inline">Save demo</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
            aria-label="Load demo"
          >
            <Upload /> <span className="hidden sm:inline">Load demo</span>
          </Button>
          <Button variant="outline" size="sm" onClick={onBlank} aria-label="Load the blank example">
            <FileText /> <span className="hidden sm:inline">Blank example</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Reset demo"
            onClick={() =>
              reset.mutate(undefined, { onSuccess: () => toast("Demo reset to seed data") })
            }
          >
            <RotateCcw /> <span className="hidden sm:inline">Reset</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Sign out"
            onClick={() => {
              signOut();
              // Show the signed-out landing straight away rather than a page that needs a person.
              void router.navigate({ to: "/" });
            }}
          >
            <LogOut /> <span className="hidden sm:inline">Sign out</span>
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>
      {viewingAs && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-primary/30 bg-accent px-4 py-1.5 text-center text-sm text-accent-foreground"
        >
          <Eye className="size-4" aria-hidden />
          <span>
            Viewing <strong>{viewingAs.name}</strong>'s schedule as {account?.name}. Your account is
            still <span className="font-mono text-xs">{account?.id}</span>.
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setViewAsId(account?.id ?? "")}
            className="h-7 px-2"
          >
            <X /> Stop viewing
          </Button>
        </div>
      )}
    </header>
  );
}
