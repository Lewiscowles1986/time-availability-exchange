import { useRouter } from "@tanstack/react-router";
import { CalendarCheck2, ShieldCheck, UserRound } from "lucide-react";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDemoCandidates, type DemoCandidate } from "@/lib/api";
import { Button } from "@/components/ui/button";

// A one-click persona picker for exploring the demo: no password, just "show me this diary".
// Details come from the demo-only GET /api/demo/candidates route.
const ICON: Record<DemoCandidate["role"], typeof UserRound> = {
  admin: ShieldCheck,
  host: CalendarCheck2,
  guest: UserRound,
};

export function DemoPicker() {
  const { setUserId } = useCurrentUser();
  const router = useRouter();
  const signIn = (id: string) => {
    setUserId(id);
    void router.navigate({ to: "/" });
  };
  const { data: candidates = [], isLoading } = useDemoCandidates();
  // Employees and interview candidates both reserve time, but with different diaries.
  const groups = [
    { key: "admin", label: "Admin", people: candidates.filter((c) => c.role === "admin") },
    {
      key: "host",
      label: "Offering availability",
      people: candidates.filter((c) => c.role === "host"),
    },
    {
      key: "employee",
      label: "Employees — mentoring & office hours",
      people: candidates.filter((c) => c.kind === "employee"),
    },
    {
      key: "candidate",
      label: "Interview candidates — interview rounds",
      people: candidates.filter((c) => c.kind === "candidate"),
    },
  ].filter((g) => g.people.length);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8">
        <p className="font-display text-3xl tracking-tight">time-coordinator</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Demo — jump straight into anyone's diary. There is no password here: everyone is served by
          the mock API running in your browser.
        </p>
      </div>
      {isLoading ? (
        <p className="text-muted-foreground">Loading demo people…</p>
      ) : (
        <div className="space-y-10">
          {groups.map(({ key, label, people }) => {
            const Icon = key === "admin" ? ICON.admin : key === "host" ? ICON.host : ICON.guest;
            return (
              <section key={key}>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-widest text-primary uppercase">
                  <Icon className="size-4" /> {label}
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {people.map((p) => (
                    <li key={p.id}>
                      <Button
                        variant="outline"
                        onClick={() => signIn(p.id)}
                        className="h-auto w-full items-start justify-start gap-3 px-4 py-3 text-left whitespace-normal"
                      >
                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
                          {initials(p.name)}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{p.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {p.position}
                            {p.location ? ` · ${p.location}` : ""}
                          </span>
                          <span className="block truncate font-mono text-[11px] text-muted-foreground">
                            {p.email}
                          </span>
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-10 text-xs text-muted-foreground">
        Prefer a sign-in form? Use <span className="font-mono">/sign-in</span> — every account takes
        the password <span className="font-mono">demo-password</span>.
      </p>
    </main>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}
