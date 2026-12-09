import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@/mocks/db";
import { useUsers } from "@/lib/api";
import { storageKey } from "@/lib/storage";

// Mock "login": picks a user from the demo state; swap for real auth later.
// Scoped to the deployment sub-path, like the demo state itself.
const USER_KEY = storageKey("demo.userId");
const TZ_KEY = storageKey("demo.timezone");

interface Ctx {
  user: User | undefined;
  users: User[];
  setUserId: (id: string) => void;
  timezone: string;
  setTimezone: (tz: string) => void;
}
const CurrentUserContext = createContext<Ctx | null>(null);

export function CurrentUserProvider({ children }: { children: ReactNode }) {
  const { data: users = [] } = useUsers();
  const [userId, setUserIdState] = useState("");
  const [timezone, setTz] = useState("UTC");

  useEffect(() => {
    setUserIdState(localStorage.getItem(USER_KEY) ?? "");
    setTz(localStorage.getItem(TZ_KEY) ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  const user = users.find((u) => u.id === userId) ?? users[0];
  const setUserId = (id: string) => {
    localStorage.setItem(USER_KEY, id);
    setUserIdState(id);
  };
  const setTimezone = (tz: string) => {
    localStorage.setItem(TZ_KEY, tz);
    setTz(tz);
  };
  return (
    <CurrentUserContext.Provider value={{ user, users, setUserId, timezone, setTimezone }}>
      {children}
    </CurrentUserContext.Provider>
  );
}

export function useCurrentUser() {
  const ctx = useContext(CurrentUserContext);
  if (!ctx) throw new Error("useCurrentUser must be used inside CurrentUserProvider");
  return ctx;
}
