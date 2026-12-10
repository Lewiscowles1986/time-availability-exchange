import { http, HttpResponse } from "msw";

// Absolute API URLs respect the subpath the app is served from (GitHub Pages).
const api = (path: string) => `${import.meta.env.BASE_URL.replace(/\/$/, "")}${path}`;
import {
  DEFAULT_ORG,
  RuleError,
  bookSlot,
  cancelSlot,
  getSettings,
  updateOrg,
  updateSettings,
  type HostSettings,
  type OrgSettings,
  STATE_VERSION,
  loadState,
  offerSlot,
  rescheduleSlot,
  saveState,
  seedState,
  visibleSlots,
  isAdminDiary,
  guestSlots,
  bookingsForGuest,
  bookingOf,
  confirmedBooking,
  cancellationsFor,
  slotsForHost,
  hostDiary,
  bookForGuest,
  releaseBooking,
  releaseAllUpcoming,
  hasPasskey,
  verifyPasskey,
  verifyPassword,
  type DemoState,
} from "./db";

function uid(req: Request) {
  return req.headers.get("x-user-id") ?? "";
}
/** Set only when an admin is looking at someone else's diary. Such a request may only read. */
function viewingAs(req: Request) {
  return req.headers.get("x-viewing-as") ?? "";
}

async function mutate<T>(fn: (s: DemoState) => T) {
  const s = loadState();
  try {
    const out = fn(s);
    saveState(s);
    return HttpResponse.json(out as object);
  } catch (e) {
    if (e instanceof RuleError)
      return HttpResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

/** Writes are never allowed while an admin is only viewing someone else's diary. */
function readOnly<T>(req: Request, fn: () => T) {
  if (viewingAs(req))
    return HttpResponse.json(
      { error: "An admin can view this schedule, but not change it" },
      { status: 403 },
    );
  return fn();
}

type Body = {
  start?: string;
  end?: string;
  reason?: string;
  typeId?: string;
  tz?: string;
  locale?: string;
  /** Set when the admin books a screening call for a candidate who has no account yet. */
  outreach?: { name: string; email: string; phone: string };
  /** Set when the admin reserves the slot for an existing person. */
  guestId?: string;
  summary?: string;
};

/** Who the demo login screen offers. Only this route exposes everyone at once, and only in this demo. */
export const demoCandidates = () =>
  loadState().users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    position: u.position,
    location: u.location ?? "",
    kind: u.kind ?? null,
    passkey: hasPasskey(u.id),
    role: u.role,
  }));

export const handlers = [
  // The admin sees every person in the picker; everyone else only ever gets themselves back.
  http.get(api("/api/users"), ({ request }) => {
    const s = loadState();
    const me = s.users.find((u) => u.id === uid(request));
    const visible = !me || me.role === "admin" ? s.users : s.users.filter((u) => u.id === me.id);
    return HttpResponse.json(visible);
  }),
  // Demo-only: the people the fake login screen offers. Never used for display elsewhere.
  http.get(api("/api/demo/candidates"), () => HttpResponse.json(demoCandidates())),
  // Demo sign-in. Not real auth: it only checks the demo password from db.ts, or a fake passkey.
  http.post(api("/api/demo/login"), async ({ request }) => {
    const body = (await request.json()) as {
      username?: string;
      password?: string;
      passkeyUserId?: string;
    };
    const users = loadState().users;
    if (body.passkeyUserId) {
      const result = verifyPasskey(users, body.passkeyUserId);
      return "error" in result
        ? HttpResponse.json({ error: result.error }, { status: 401 })
        : HttpResponse.json(result.user);
    }
    const result = verifyPassword(users, body.username ?? "", body.password ?? "");
    return "error" in result
      ? HttpResponse.json({ error: result.error }, { status: 401 })
      : HttpResponse.json(result.user);
  }),
  http.get(api("/api/slots"), ({ request }) => {
    // An admin may read anyone's slots; this never writes, so it isn't a mutate().
    const who = viewingAs(request) || uid(request);
    const s = loadState();
    const me = s.users.find((u) => u.id === uid(request));
    if (who !== uid(request)) {
      // Viewing another person: their diary exactly as they would see it.
      const target = s.users.find((u) => u.id === who);
      if (!target) return HttpResponse.json({ error: "Unknown person" }, { status: 404 });
      // Only the admin may look at their own outreach diary; nobody else is offered it.
      if (isAdminDiary(s, who) && me?.role !== "admin")
        return HttpResponse.json({ error: "That diary is private" }, { status: 403 });
      return HttpResponse.json(
        target.role === "host" || target.role === "admin"
          ? slotsForHost(s, who)
          : guestSlots(s, who),
      );
    }
    return HttpResponse.json(visibleSlots(s, who));
  }),
  // A host's diary: their availability with the bookings and cancellations recorded on it.
  http.get(api("/api/diary"), ({ request }) => {
    const who = viewingAs(request) || uid(request);
    const s = loadState();
    const target = s.users.find((u) => u.id === who);
    if (!target) return HttpResponse.json({ error: "Unknown person" }, { status: 404 });
    const me = s.users.find((u) => u.id === uid(request));
    if (isAdminDiary(s, who) && me?.role !== "admin")
      return HttpResponse.json({ error: "That diary is private" }, { status: 403 });
    // A guest has no diary of their own — they see a queue, via /api/slots/mine.
    if (target.role === "guest")
      return HttpResponse.json(
        { error: "Only people offering time have a diary" },
        { status: 400 },
      );
    return HttpResponse.json(hostDiary(s, who));
  }),
  // A guest's own view: what they hold, what they gave up, and the time they can reserve.
  http.get(api("/api/slots/mine"), ({ request }) => {
    const who = viewingAs(request) || uid(request);
    const s = loadState();
    const target = s.users.find((u) => u.id === who);
    if (!target) return HttpResponse.json({ error: "Unknown person" }, { status: 404 });
    if (target.role !== "guest")
      return HttpResponse.json(
        { error: "Only reserving participants have a queue" },
        { status: 400 },
      );
    return HttpResponse.json(guestSlots(s, target.id));
  }),
  // Admin overview: everyone offering time, and every booking waiting on or past its slot.
  http.get(api("/api/overview"), ({ request }) => {
    const me = loadState().users.find((u) => u.id === uid(request));
    if (me?.role !== "admin") return HttpResponse.json({ error: "Admins only" }, { status: 403 });
    const s = loadState();
    const guests = s.users.filter((u) => u.role === "guest");
    const hosts = s.users
      .filter((u) => u.role === "host" || u.role === "admin")
      .map((host) => ({ host, slots: slotsForHost(s, host.id) }));
    // Everything anyone has reserved, live or given up, with the slot it refers to. A cancelled
    // booking keeps its record here even after its time has gone back to the pool.
    const bookings = s.bookings
      .map((booking) => ({
        booking,
        slot: s.slots.find((x) => x.id === booking.slotId),
        guest: guests.find((g) => g.id === booking.userId),
      }))
      .filter((x) => !!x.slot)
      .sort((a, b) => a.slot!.start.localeCompare(b.slot!.start));
    const cancellations = s.cancellations;
    return HttpResponse.json({ guests, hosts, bookings, cancellations });
  }),
  http.post(api("/api/slots"), async ({ request }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json()) as Body;
    return mutate((s) =>
      offerSlot(s, uid(request), b.start ?? "", b.end ?? "", b.typeId, Date.now(), {
        tz: b.tz,
        locale: b.locale,
      }),
    );
  }),
  http.post(api("/api/slots/:id/book"), async ({ request, params }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json().catch(() => ({}))) as Body;
    // An admin books on someone else's behalf — an outreach call, or a booking for an existing
    // person. That is never a read-only view.
    return mutate((s) =>
      b.guestId
        ? bookForGuest(s, uid(request), b.guestId, String(params["id"]), b.summary ?? "")
        : bookSlot(s, uid(request), String(params["id"]), b.outreach),
    );
  }),
  http.patch(api("/api/slots/:id"), async ({ request, params }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json()) as Body;
    return mutate((s) =>
      rescheduleSlot(
        s,
        uid(request),
        String(params["id"]),
        b.start ?? "",
        b.end ?? "",
        Date.now(),
        { tz: b.tz, locale: b.locale },
      ),
    );
  }),
  // Cancel everything someone still has coming up — a candidate withdrawing from the loop,
  // or an admin doing it for them.
  http.post(api("/api/bookings/cancel-upcoming"), async ({ request }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json().catch(() => ({}))) as Body & { guestId?: string };
    return mutate((s) =>
      releaseAllUpcoming(s, uid(request), b.guestId ?? "", b.reason, Date.now()),
    );
  }),
  // A guest gives up a booking; the time comes back to the pool and the cancellation is kept.
  http.post(api("/api/bookings/:id/cancel"), async ({ request, params }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json().catch(() => ({}))) as Body;
    return mutate((s) => releaseBooking(s, uid(request), String(params["id"]), b.reason));
  }),
  http.post(api("/api/slots/:id/cancel"), async ({ request, params }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json()) as Body;
    return mutate((s) => cancelSlot(s, uid(request), String(params["id"]), b.reason));
  }),
  http.get(api("/api/settings/:userId"), ({ params }) =>
    HttpResponse.json(getSettings(loadState(), String(params["userId"]))),
  ),
  // The effective org window every person's availability is checked against.
  http.get(api("/api/org"), () => {
    const s = loadState();
    return HttpResponse.json(s.org ?? DEFAULT_ORG);
  }),
  http.put(api("/api/org"), async ({ request }) => {
    const b = (await request.json()) as OrgSettings;
    return mutate((s) => updateOrg(s, uid(request), b));
  }),
  http.put(api("/api/settings"), async ({ request }) => {
    if (viewingAs(request))
      return HttpResponse.json(
        { error: "An admin can view this schedule, but not change it" },
        { status: 403 },
      );
    const b = (await request.json()) as HostSettings;
    return mutate((s) => updateSettings(s, uid(request), b));
  }),
  // Demo state save/load
  http.get(api("/api/state"), () => HttpResponse.json(loadState())),
  http.put(api("/api/state"), async ({ request }) => {
    const next = (await request.json()) as DemoState;
    if (next?.version !== STATE_VERSION || !Array.isArray(next.slots) || !Array.isArray(next.users))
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
