import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Fingerprint, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDemoCandidates, useDemoLogin } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// The demo sign-in form. Credentials are checked by the MSW-only POST /api/demo/login;
// some accounts (e.g. the admin) also offer a stand-in passkey prompt. None of this is real auth.

function useSignIn() {
  const { setUserId } = useCurrentUser();
  const router = useRouter();
  return (id: string) => {
    setUserId(id);
    void router.navigate({ to: "/" });
  };
}

export function SignInForm() {
  const { data: candidates = [] } = useDemoCandidates();
  const passkeyAccounts = candidates.filter((c) => c.passkey);
  const admin = candidates.find((c) => c.role === "admin");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8">
        <p className="font-display text-3xl tracking-tight">time-coordinator</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in. This is a demo — the accounts are fake and no real credentials are checked.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <PasswordForm />
        {passkeyAccounts.length > 0 && (
          <PasskeyForm
            accounts={passkeyAccounts}
            defaultAccountId={admin?.id ?? passkeyAccounts[0]!.id}
          />
        )}
      </div>

      <p className="mt-8 text-sm text-muted-foreground">
        Every demo account uses the password{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono">demo-password</code>, with an
        email such as{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono">admin@example.com</code>.
      </p>
    </main>
  );
}

function PasswordForm() {
  const signIn = useSignIn();
  const login = useDemoLogin();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    login.mutate(
      { username, password },
      {
        onSuccess: (user) => signIn(user.id),
        onError: (err) => setError(err instanceof Error ? err.message : "Could not sign in"),
      },
    );
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-xl">
        <KeyRound className="size-5" aria-hidden /> Username and password
      </h2>
      <div className="mt-4 space-y-4">
        <div className="space-y-1">
          <Label htmlFor="username">Email</Label>
          <Input
            id="username"
            name="username"
            autoComplete="username"
            placeholder="admin@example.com"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="demo-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending && <Loader2 className="animate-spin" />} Sign in
        </Button>
      </div>
    </form>
  );
}

function PasskeyForm({
  accounts,
  defaultAccountId,
}: {
  accounts: { id: string; name: string; email: string }[];
  defaultAccountId: string;
}) {
  const signIn = useSignIn();
  const login = useDemoLogin();
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [prompting, setPrompting] = useState(false);
  const account = accounts.find((a) => a.id === accountId);

  const usePasskey = () => {
    setPrompting(true);
    // Pretend the browser is showing a passkey prompt, then accept the fake assertion.
    setTimeout(() => {
      login.mutate(
        { passkeyUserId: accountId },
        {
          onSuccess: (user) => signIn(user.id),
          onError: (err) => {
            setPrompting(false);
            toast.error(err instanceof Error ? err.message : "Passkey sign-in failed");
          },
        },
      );
    }, 600);
  };

  return (
    <section className="rounded-xl border border-primary/30 bg-card p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-display text-xl">
        <Fingerprint className="size-5" aria-hidden /> Passkey
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Some people, like the admin, sign in with a passkey. This stands in for the browser's
        prompt; no device is actually checked.
      </p>
      <div className="mt-4 space-y-4">
        <div className="space-y-1">
          <Label htmlFor="passkey-account">Account</Label>
          <select
            id="passkey-account"
            className="h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.email}
              </option>
            ))}
          </select>
        </div>
        {prompting && account && (
          <p className="rounded-lg border border-border bg-muted px-3 py-2 text-sm" role="status">
            Waiting for your passkey for <strong>{account.name}</strong>…
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={usePasskey}
          disabled={prompting}
        >
          {prompting ? <Loader2 className="animate-spin" /> : <Fingerprint />} Use passkey
        </Button>
      </div>
    </section>
  );
}
