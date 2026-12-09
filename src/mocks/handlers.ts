import { http, HttpResponse } from "msw";

// Absolute API URLs respect the subpath the app is served from (GitHub Pages).
const api = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, "")}${path}`;
import {
  RuleError,
  bookSlot,
  cancelSlot,
  getSettings,
  updateSettings,
  type HostSettings,
  loadState,
  offerSlot,
  rescheduleSlot,
  saveState,
  seedState,
  visibleSlots,
  type DemoState,
} from "./db";

function uid(req: Request) {
  return req.headers.get("x-user-id") ?? "";
}

async function mutate<T>(fn: (s: DemoState) => T) {
  const s = loadState();
  try {
    const out = fn(s);
    saveState(s);
    return HttpResponse.json(out as object);
  } catch (e) {
    if (e instanceof RuleError) return HttpResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

type Body = { start?: string; end?: string; reason?: string; typeId?: string; tz?: string; locale?: string };

export const handlers = [
  http.get(api("/api/users"), () => HttpResponse.json(loadState().users)),
  http.get(api("/api/slots"), ({ request }) => mutate((s) => visibleSlots(s, uid(request)))),
  http.post(api("/api/slots"), async ({ request }) => {
    const b = (await request.json()) as Body;
    return mutate((s) => offerSlot(s, uid(request), b.start ?? "", b.end ?? "", b.typeId, Date.now(), { tz: b.tz, locale: b.locale }));
  }),
  http.post(api("/api/slots/:id/book"), ({ request, params }) =>
    mutate((s) => bookSlot(s, uid(request), String(params["id"]))),
  ),
  http.patch(api("/api/slots/:id"), async ({ request, params }) => {
    const b = (await request.json()) as Body;
    return mutate((s) => rescheduleSlot(s, uid(request), String(params["id"]), b.start ?? "", b.end ?? "", Date.now(), { tz: b.tz, locale: b.locale }));
  }),
  http.post(api("/api/slots/:id/cancel"), async ({ request, params }) => {
    const b = (await request.json()) as Body;
    return mutate((s) => cancelSlot(s, uid(request), String(params["id"]), b.reason));
  }),
  http.get(api("/api/settings/:userId"), ({ params }) => HttpResponse.json(getSettings(loadState(), String(params["userId"])))),
  http.put(api("/api/settings"), async ({ request }) => {
    const b = (await request.json()) as HostSettings;
    return mutate((s) => updateSettings(s, uid(request), b));
  }),
  // Demo state save/load
  http.get(api("/api/state"), () => HttpResponse.json(loadState())),
  http.put(api("/api/state"), async ({ request }) => {
    const next = (await request.json()) as DemoState;
    if (next?.version !== 1 || !Array.isArray(next.slots) || !Array.isArray(next.users))
      return HttpResponse.json({ error: "Not a valid demo state file" }, { status: 400 });
    saveState(next);
    return HttpResponse.json(next);
  }),
  http.post(api("/api/state/reset"), () => {
    const s = seedState();
    saveState(s);
    return HttpResponse.json(s);
  }),
];
