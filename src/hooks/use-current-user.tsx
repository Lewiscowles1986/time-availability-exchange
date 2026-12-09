import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@/mocks/db";
import { useUsers } from "@/lib/api";
import { storageKey } from "@/lib/storage";

// Demo "login": the chosen demo person is remembered, with no password check.
// Swap this provider for real auth later; the rest of the app only reads the context.
const USER_KEY = storageKey("demo.userId");
// Only an admin may act as someone else; this is who they are currently viewing.
const VIEW_AS_KEY = storageKey("demo.viewAsId");
const TZ_KEY = storageKey("demo.timezone");

interface Ctx {
  /** The person acting: the signed-in account, or the person an admin is viewing as. */
  user: User | undefined;
  /** Who actually signed in. Stays put while an admin views other people's schedules. */
  account: User | undefined;
  /** The admin's "view as" target, when it differs from the account. */
  viewingAs: User | undefined;
  /**
   * True whenever the signed-in person cannot act on what is on screen: an admin only ever looks
   * (at their own overview or someone else's diary), so nothing is ever offered or booked for them.
   */
  readOnly: boolean;
  /** Only the admin gets more than themselves back; anyone else only ever gets their own user. */
  users: User[];
  isAdmin: boolean;
  /** False until the user list has loaded, so callers don't treat "not signed in" too early. */
  ready: boolean;
  setUserId: (id: string) => void;
  /** Admin only: render the app as another person, while still being signed in as the account. */
  setViewAsId: (id: string) => void;
  signOut: () => void;
  timezone: string;
  setTimezone: (tz: string) => void;
}
const CurrentUserContext = createContext<Ctx | null>(null);

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const { data: users = [], isLoading } = useUsers();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [viewAsId, setViewAsState] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [timezone, setTz] = useState("UTC");

  useEffect(() => {
    setAccountId(localStorage.getItem(USER_KEY));
    setViewAsState(localStorage.getItem(VIEW_AS_KEY));
    setTz(localStorage.getItem(TZ_KEY) ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
    setHydrated(true);
  }, []);

  const account = accountId ? users.find((u) => u.id === accountId) : undefined;
  const isAdmin = account?.role === "admin";
  // Only an admin's view-as is honoured, and it must resolve to a real demo person.
  const viewed = isAdmin && viewAsId ? users.find((u) => u.id === viewAsId) : undefined;
  const user = viewed ?? account;
  const viewingAs = viewed && viewed.id !== account?.id ? viewed : undefined;

  const setUserId = (id: string) => {
    localStorage.setItem(USER_KEY, id);
    setAccountId(id);
    // Signing in as someone else ends any impersonation first.
    localStorage.removeItem(VIEW_AS_KEY);
    setViewAsState(null);
  };
  const setViewAsId = (id: string) => {
    if (id === accountId) {
      localStorage.removeItem(VIEW_AS_KEY);
      setViewAsState(null);
      return;
    }
    localStorage.setItem(VIEW_AS_KEY, id);
    setViewAsState(id);
  };
  const signOut = () => {
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(VIEW_AS_KEY);
    setAccountId(null);
    setViewAsState(null);
  };
  const setTimezone = (tz: string) => {
    localStorage.setItem(TZ_KEY, tz);
    setTz(tz);
  };

  return (
    <CurrentUserContext.Provider
      value={{
        user,
        account,
        viewingAs,
        readOnly: isAdmin,
        users,
        isAdmin,
        ready: hydrated && !isLoading,
        setUserId,
        setViewAsId,
        signOut,
        timezone,
        setTimezone,
      }}
    >
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser() {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error("useCurrentUser must be used inside CurrentUserProvider");
  return ctx;
}
