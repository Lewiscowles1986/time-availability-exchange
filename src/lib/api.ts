import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DemoState, HostSettings, Slot, User } from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";

// The API lives under the same base path the app is served from (e.g. /repo/api/...).
export const API_ROOT = import.meta.env.BASE_URL.replace(/\/$/, "");

async function req<T>(path: string, userId: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: { "content-type": "application/json", "x-user-id": userId, ...(init?.headers ?? {}) },
  });
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Request failed");
  return body;
}

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: () => req<User[]>("/api/users", "") });
}

export function useSlots() {
  const { user } = useCurrentUser();
  const id = user?.id ?? "";
  return useQuery({ queryKey: ["slots", id], queryFn: () => req<Slot[]>("/api/slots", id), enabled: !!id });
}

export function useSlotActions() {
  const qc = useQueryClient();
  const { user, timezone } = useCurrentUser();
  const id = user?.id ?? "";
  // Times go over the wire as UTC; the author's timezone and locale ride along as debug metadata.
  const ctx = () => ({ tz: timezone, locale: typeof navigator === "undefined" ? "en" : navigator.language });
  const done = () => qc.invalidateQueries({ queryKey: ["slots"] });
  const post = (path: string, body: unknown, method = "POST") =>
    req<Slot>(path, id, { method, body: JSON.stringify(body) });
  return {
    offer: useMutation({ mutationFn: (b: { start: string; end: string; typeId?: string }) => post("/api/slots", { ...b, ...ctx() }), onSuccess: done }),
    book: useMutation({ mutationFn: (slotId: string) => post(`/api/slots/${slotId}/book`, {}), onSuccess: done }),
    reschedule: useMutation({
      mutationFn: (b: { slotId: string; start: string; end: string }) =>
        post(`/api/slots/${b.slotId}`, { start: b.start, end: b.end, ...ctx() }, "PATCH"),
      onSuccess: done,
    }),
    cancel: useMutation({
      mutationFn: (b: { slotId: string; reason: string }) => post(`/api/slots/${b.slotId}/cancel`, { reason: b.reason }),
      onSuccess: done,
    }),
  };
}

/** Availability settings for a host (defaults to the signed-in user). */
export function useSettings(hostId?: string) {
  const { user } = useCurrentUser();
  const id = hostId ?? user?.id ?? "";
  return useQuery({ queryKey: ["settings", id], queryFn: () => req<HostSettings>(`/api/settings/${id}`, id), enabled: !!id });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  const { user } = useCurrentUser();
  return useMutation({
    mutationFn: (b: HostSettings) => req<HostSettings>("/api/settings", user?.id ?? "", { method: "PUT", body: JSON.stringify(b) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });
}

export function useDemoState() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  return {
    exportState: () => req<DemoState>("/api/state", ""),
    importState: useMutation({
      mutationFn: (s: unknown) => req<DemoState>("/api/state", "", { method: "PUT", body: JSON.stringify(s) }),
      onSuccess: refresh,
    }),
    reset: useMutation({
      mutationFn: () => req<DemoState>("/api/state/reset", "", { method: "POST" }),
      onSuccess: refresh,
    }),
  };
}
