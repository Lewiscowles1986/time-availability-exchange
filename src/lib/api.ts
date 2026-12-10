import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Booking,
  Cancellation,
  DemoState,
  HostDiary,
  HostSettings,
  OrgSettings,
  Slot,
  SlotView,
  User,
} from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";

// The API lives under the same base path the app is served from (e.g. /repo/api/...).
export const API_ROOT = import.meta.env.BASE_URL.replace(/\/$/, "");

/**
 * Every request carries the account's id. When an admin is only viewing someone else,
 * the server is told that too, so it can refuse anything but reading.
 */
async function req<T>(
  path: string,
  userId: string,
  init?: RequestInit & { readOnlyAs?: string },
): Promise<T> {
  const { readOnlyAs, ...rest } = init ?? {};
  const res = await fetch(`${API_ROOT}${path}`, {
    ...rest,
    headers: {
      "content-type": "application/json",
      "x-user-id": userId,
      ...(readOnlyAs ? { "x-viewing-as": readOnlyAs } : {}),
      ...(rest.headers ?? {}),
    },
  });
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Request failed");
  return body;
}

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: () => req<User[]>("/api/users", "") });
}

/** Everyone the demo login screen may offer. Demo-only route (MSW). */
export interface DemoCandidate {
  id: string;
  name: string;
  email: string;
  position: string;
  location: string;
  /** Employees book mentoring/office hours; interview candidates book named rounds. */
  kind: "employee" | "candidate" | null;
  /** Whether the sign-in screen offers a (fake) passkey for this person. */
  passkey: boolean;
  role: User["role"];
}
/** Sign in with a username + password (demo credentials only), or with a fake passkey. */
export function useDemoLogin() {
  return useMutation({
    mutationFn: (body: { username: string; password: string } | { passkeyUserId: string }) =>
      req<User>("/api/demo/login", "", { method: "POST", body: JSON.stringify(body) }),
  });
}

export function useDemoCandidates() {
  return useQuery({
    queryKey: ["demo", "candidates"],
    queryFn: () => req<DemoCandidate[]>("/api/demo/candidates", ""),
  });
}

/** The organisation-wide working window; personal settings may narrow it but not widen it. */
export function useOrgSettings() {
  return useQuery({ queryKey: ["org"], queryFn: () => req<OrgSettings>("/api/org", "") });
}
export function useSaveOrgSettings() {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: (b: OrgSettings) =>
      req<OrgSettings>("/api/org", user?.id ?? "", { method: "PUT", body: JSON.stringify(b) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["org"] }),
  });
}

/** A host's own availability, or the admin's diary. */
export function useSlots() {
  const { user } = useCurrentUser();
  const id = user?.id ?? "";
  return useQuery({
    queryKey: ["slots", id],
    queryFn: () => req<Slot[]>("/api/slots", id),
    enabled: !!id,
  });
}

/** A host's diary: availability plus every booking and cancellation ever recorded on it. */
export function useHostDiary() {
  const { user } = useCurrentUser();
  const id = user?.id ?? "";
  return useQuery({
    queryKey: ["diary", id],
    queryFn: () => req<HostDiary>("/api/diary", id),
    enabled: !!id,
  });
}

/** A guest's view: their own bookings (cancelled ones too) plus the time they can reserve. */
export function useGuestSlots() {
  const { user } = useCurrentUser();
  const id = user?.id ?? "";
  return useQuery({
    queryKey: ["slots", "mine", id],
    queryFn: () => req<SlotView[]>("/api/slots/mine", id),
    enabled: !!id && user?.role === "guest",
  });
}

export function useSlotActions() {
  const qc = useQueryClient();
  const { user, timezone } = useCurrentUser();
  const id = user?.id ?? "";
  // Times go over the wire as UTC; the author's timezone and locale ride along as debug metadata.
  const ctx = () => ({
    tz: timezone,
    locale: typeof navigator === "undefined" ? "en" : navigator.language,
  });
  // A write can change a host's diary, a guest's queue, the admin overview and settings, and the
  // demo is small, so refresh every query rather than trying to enumerate which ones moved.
  const done = () => qc.invalidateQueries();
  const post = (path: string, body: unknown, method = "POST") =>
    req<Slot>(path, id, { method, body: JSON.stringify(body) });
  return {
    offer: useMutation({
      mutationFn: (b: { start: string; end: string; typeId?: string }) =>
        post("/api/slots", { ...b, ...ctx() }),
      onSuccess: done,
    }),
    book: useMutation({
      mutationFn: (slotId: string) => post(`/api/slots/${slotId}/book`, {}),
      onSuccess: done,
    }),
    /** Admin only: reserve a slot for an existing person, on their diary. */
    bookFor: useMutation({
      mutationFn: (b: { slotId: string; guestId: string; summary?: string }) =>
        req<Booking>(`/api/slots/${b.slotId}/book`, id, {
          method: "POST",
          body: JSON.stringify({
            guestId: b.guestId,
            ...(b.summary ? { summary: b.summary } : {}),
          }),
        }),
      onSuccess: () => qc.invalidateQueries(),
    }),
    /** Admin only: book a screening call for a candidate who has no account yet. */
    bookOutreach: useMutation({
      mutationFn: (b: {
        slotId: string;
        outreach: { name: string; email: string; phone: string };
      }) => post(`/api/slots/${b.slotId}/book`, { outreach: b.outreach }),
      onSuccess: () => qc.invalidateQueries(),
    }),
    reschedule: useMutation({
      mutationFn: (b: { slotId: string; start: string; end: string }) =>
        post(`/api/slots/${b.slotId}`, { start: b.start, end: b.end, ...ctx() }, "PATCH"),
      onSuccess: done,
    }),
    /** Host: withdraw this availability for good. */
    cancel: useMutation({
      mutationFn: (b: { slotId: string; reason: string }) =>
        post(`/api/slots/${b.slotId}/cancel`, { reason: b.reason }),
      onSuccess: done,
    }),
    /** Guest (or an admin on their behalf): cancel every upcoming booking at once. */
    releaseAll: useMutation({
      mutationFn: (b: { guestId: string; reason?: string }) =>
        req<Booking[]>("/api/bookings/cancel-upcoming", id, {
          method: "POST",
          body: JSON.stringify({ guestId: b.guestId, reason: b.reason ?? "" }),
        }),
      onSuccess: done,
    }),
    /** Guest: give up a booking they hold; the time returns to the pool. */
    release: useMutation({
      mutationFn: (b: { bookingId: string; reason?: string }) =>
        req<Booking>(`/api/bookings/${b.bookingId}/cancel`, id, {
          method: "POST",
          body: JSON.stringify({ reason: b.reason ?? "" }),
        }),
      onSuccess: done,
    }),
  };
}

/** The admin's bird's-eye view: everyone offering time, and every booking in play. */
export interface AdminOverview {
  guests: User[];
  hosts: { host: User; slots: Slot[] }[];
  bookings: { booking: Booking; slot: Slot; guest: User | undefined }[];
  cancellations: Cancellation[];
}
export function useAdminOverview() {
  const { user } = useCurrentUser();
  return useQuery({
    queryKey: ["overview"],
    queryFn: () => req<AdminOverview>("/api/overview", user?.id ?? ""),
    enabled: user?.role === "admin",
  });
}

/** Availability settings for a host (defaults to the signed-in user). */
export function useSettings(hostId?: string) {
  const { user } = useCurrentUser();
  const id = hostId ?? user?.id ?? "";
  return useQuery({
    queryKey: ["settings", id],
    queryFn: () => req<HostSettings>(`/api/settings/${id}`, id),
    enabled: !!id,
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: (b: HostSettings) =>
      req<HostSettings>("/api/settings", user?.id ?? "", {
        method: "PUT",
        body: JSON.stringify(b),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}

export function useDemoState() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  return {
    exportState: () => req<DemoState>("/api/state", ""),
    importState: useMutation({
      mutationFn: (s: unknown) =>
        req<DemoState>("/api/state", "", { method: "PUT", body: JSON.stringify(s) }),
      onSuccess: refresh,
    }),
    reset: useMutation({
      mutationFn: () => req<DemoState>("/api/state/reset", "", { method: "POST" }),
      onSuccess: refresh,
    }),
  };
}
