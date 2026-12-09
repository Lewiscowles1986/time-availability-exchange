import { Link } from "@tanstack/react-router";
import { CalendarCheck2, Fingerprint, KeyRound, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemoCandidates } from "@/lib/api";

/**
 * The signed-out home screen: what the app is, and two ways in — the sign-in form at /sign-in,
 * or straight to the one-click persona picker at /demo.
 */
export function Home() {
  const { data: candidates = [] } = useDemoCandidates();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
      <p className="font-display text-3xl tracking-tight">time-coordinator</p>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Offer your time, or reserve someone else's — with weekly budgets, named interview rounds and
        downloadable calendar invites.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 font-display text-lg">
            <KeyRound className="size-5" aria-hidden /> Sign in
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in with a demo account. Some people, like the admin, can use a passkey instead.
          </p>
          <Button asChild className="mt-4">
            <Link to="/sign-in">
              <KeyRound /> Go to sign in
            </Link>
          </Button>
        </div>
        <div className="rounded-xl border border-primary/30 bg-card p-5">
          <h2 className="flex items-center gap-2 font-display text-lg">
            <Fingerprint className="size-5" aria-hidden /> Jump into the demo
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Skip the form and open any diary — admin, mentor, employee or interview candidate.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/demo">
              <Fingerprint /> Pick a person
            </Link>
          </Button>
        </div>
      </div>

      <ul className="mt-8 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
        <li className="flex items-center gap-2">
          <CalendarCheck2 className="size-4" aria-hidden /> People offering time set a weekly budget
        </li>
        <li className="flex items-center gap-2">
          <Video className="size-4" aria-hidden /> Candidates and mentors reserve the slots they
          need
        </li>
      </ul>

      {candidates.length > 0 && (
        <section className="mt-10 rounded-xl border border-border bg-card p-5">
          <h2 className="font-display text-lg">Demo accounts</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every account uses the password{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono">demo-password</code>.
          </p>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {candidates.map((c) => (
              <li key={c.id} className="min-w-0">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {c.email}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {c.position}
                  {c.location ? ` · ${c.location}` : ""}
                  {c.passkey ? " · passkey" : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
