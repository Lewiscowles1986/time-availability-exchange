// Demo "database": pure rule functions over a JSON state, persisted in localStorage.
import { storageKey } from "@/lib/storage";
import { addDays, dayKey, isoToLocalInput, localInputToIso, todayKey } from "@/lib/time";
export type Role = "admin" | "host" | "guest";
export interface User {
  id: string;
  name: string;
  email: string;
  position: string;
  /** Where the demo person is based; shown on the demo login screen. */
  location?: string;
  /** Contact number, captured when a candidate is added through outreach. */
  phone?: string;
  /** For guests: an employee booking mentoring/office hours, or an interview candidate. */
  kind?: "employee" | "candidate";
  role: Role;
}

/**
 * Demo-only credentials. These exist so the sign-in screen has something to check; they are
 * NOT a security boundary and must never be reused for a real account.
 */
export interface DemoCredential {
  userId: string;
  /** The password the demo accepts. Everyone may also sign in with their passkey. */
  password: string;
  /** Whether this person has a (fake) passkey registered. */
  passkey?: boolean;
}

export const DEMO_PASSWORD = "demo-password";

export const DEMO_CREDENTIALS: DemoCredential[] = [
  // The admin signs in with a passkey as well as a password.
  { userId: "u-admin", password: DEMO_PASSWORD, passkey: true },
  { userId: "u-host-1", password: DEMO_PASSWORD, passkey: true },
  { userId: "u-host-2", password: DEMO_PASSWORD },
  ...[
    "u-guest-1",
    "u-guest-2",
    "u-guest-3",
    "u-guest-4",
    "u-guest-5",
    "u-guest-6",
    "u-guest-7",
  ].map((userId) => ({ userId, password: DEMO_PASSWORD })),
];

/** The signed-in person for a username + password, or a reason it failed. */
export function verifyPassword(
  users: User[],
  username: string,
  password: string,
): { user: User } | { error: string } {
  const wanted = username.trim().toLowerCase();
  const user = users.find((u) => u.email.toLowerCase() === wanted || u.id.toLowerCase() === wanted);
  // Same message either way, so the demo doesn't reveal which accounts exist.
  if (!user || DEMO_CREDENTIALS.find((c) => c.userId === user.id)?.password !== password)
    return { error: "That username and password don't match a demo account" };
  return { user };
}

/** The signed-in person for a (fake) passkey assertion, or a reason it failed. */
export function verifyPasskey(users: User[], userId: string): { user: User } | { error: string } {
  const user = users.find((u) => u.id === userId);
  if (!user || !DEMO_CREDENTIALS.find((c) => c.userId === userId)?.passkey)
    return { error: "That account has no passkey registered" };
  return { user };
}

/** Whether a person can use a passkey, so the sign-in screen only offers it where it applies. */
export function hasPasskey(userId: string): boolean {
  return DEMO_CREDENTIALS.some((c) => c.userId === userId && c.passkey);
}
/** Availability is either offered, or withdrawn for good by the person who offers it. */
export type SlotStatus = "open" | "cancelled";
/** A reservation goes provisional → confirmed, or is cancelled, but is never deleted. */
export type BookingStatus = "provisional" | "confirmed" | "cancelled";

export interface Slot {
  id: string;
  hostId: string;
  start: string; // ISO UTC
  end: string;
  status: SlotStatus;
  /** Set only when the host withdrew this availability. A cancelled slot can never reopen. */
  cancelReason?: string;
  rescheduledFrom?: string;
  typeId?: string;
  /** Debug metadata: the timezone and locale the author's browser used when the times were entered. Times themselves are always UTC. */
  meta?: SlotMeta;
}
export interface SlotMeta {
  tz: string;
  locale: string;
  createdAt: string;
  updatedAt?: string;
}

/**
 * One person's claim on a slot. A slot may hold several bookings — many provisional ones, and
 * at most one confirmed. Nothing is deleted: a booking that ends keeps its history on the
 * record, and a cancellation points back at both the slot and the booking it ended.
 */
export interface Booking {
  id: string;
  slotId: string;
  /** Who the time is for: a known user id, or (before they have an account) their email. */
  userId: string;
  status: BookingStatus;
  /** What the time is for, e.g. "Interview · Technical interview (round 2 of 3)". */
  summary?: string;
  /**
   * For screening calls the admin books on a candidate's behalf, before that candidate
   * has an account. Email and phone are how they are added to the system.
   */
  outreach?: { name: string; email: string; phone: string };
  /** The admin who booked this on someone else's behalf, when it was not made by the guest. */
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

/** Why a booking ended. Every cancellation is kept, and points at what it cancelled. */
export interface Cancellation {
  id: string;
  slotId: string;
  /** The booking that was given up. Absent when the host withdrew unbooked availability. */
  bookingId?: string;
  at: string;
  /**
   * "host" withdrew their availability; "guest" gave up the booking they held; "admin"
   * cancelled it on the guest's behalf, e.g. when the candidate has withdrawn entirely.
   */
  by: "host" | "guest" | "admin";
  userId: string;
  name: string;
  /** "booking" — a reserved time was released; "availability" — open time the host withdrew. */
  scope: "booking" | "availability";
  reason?: string;
}
/** Timezone + locale sent by the client alongside UTC times. */
export type ClientContext = { tz?: string | undefined; locale?: string | undefined };
const metaFrom = (c: ClientContext | undefined, now: number, prev?: SlotMeta): SlotMeta => ({
  tz: c?.tz || prev?.tz || "UTC",
  locale: c?.locale || prev?.locale || "en",
  createdAt: prev?.createdAt ?? new Date(now).toISOString(),
  ...(prev ? { updatedAt: new Date(now).toISOString() } : {}),
});
/** A category of availability. Caps are weekly hours: soft warns, hard blocks; either, both or neither. */
export interface AvailabilityType {
  id: string;
  name: string;
  color: string;
  softHours?: number;
  hardHours?: number;
  /** Who this kind of time is for. Missing means anyone may book it. */
  audience?: "employees" | "candidates";
}
export interface HostSettings {
  /** Availability can only be added this many days out (0 = from now). */
  minNoticeDays: number;
  types: AvailabilityType[];
  /** Timezone the working hours and days are in. */
  timezone?: string;
  /** Working hours "HH:MM" (local to timezone); availability must sit inside them. */
  workStart?: string;
  workEnd?: string;
  /** Days of the week availability can be added: 0 = Sunday … 6 = Saturday. */
  workDays?: number[];
  /** How long a new slot is by default, in minutes. Personal to each person. */
  defaultMinutes?: number;
}
/** Org-wide window. Personal settings may narrow it, never widen it. Defaults to 9–5, Monday to Friday. */
export interface OrgSettings {
  workStart: string;
  workEnd: string;
  workDays: number[];
}
export const DEFAULT_ORG: OrgSettings = {
  workStart: "09:00",
  workEnd: "17:00",
  workDays: [1, 2, 3, 4, 5],
};
export const DEFAULT_WORK = {
  timezone: "UTC",
  workStart: DEFAULT_ORG.workStart,
  workEnd: DEFAULT_ORG.workEnd,
  workDays: [...DEFAULT_ORG.workDays],
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const orgOf = (s: DemoState): OrgSettings => s.org ?? DEFAULT_ORG;
/** The window a person's availability is actually checked against: their settings ∩ the org window. */
export function effectiveWindow(cfg: HostSettings, org: OrgSettings = DEFAULT_ORG): OrgSettings {
  const ws = Math.max(mins(cfg.workStart ?? org.workStart), mins(org.workStart));
  const we = Math.min(mins(cfg.workEnd ?? org.workEnd), mins(org.workEnd));
  const days = (cfg.workDays ?? org.workDays).filter((d) => org.workDays.includes(d));
  const hhmm = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return { workStart: hhmm(ws), workEnd: hhmm(we), workDays: days };
}
/** Earliest allowed start: midnight (host timezone) n days from today, never before now. */
export function earliestStart(cfg: HostSettings, now: number): number {
  const tz = cfg.timezone ?? DEFAULT_WORK.timezone;
  const key = addDays(dayKey(new Date(now).toISOString(), tz), cfg.minNoticeDays);
  return Math.max(now, Date.parse(localInputToIso(`${key}T00:00`, tz)));
}
/** Why a start/end falls outside the effective working window, or null. Ignores the "days out" rule. */
export function windowViolation(
  cfg: HostSettings,
  start: string,
  end: string,
  org: OrgSettings = DEFAULT_ORG,
): string | null {
  const tz = cfg.timezone ?? DEFAULT_WORK.timezone;
  const a = isoToLocalInput(start, tz);
  const b = isoToLocalInput(end, tz);
  const day = new Date(`${a.slice(0, 10)}T00:00:00Z`).getUTCDay();
  const win = effectiveWindow(cfg, org);
  if (!win.workDays.includes(day))
    return "That day is outside the working days your settings allow";
  const ws = mins(win.workStart);
  const we = mins(win.workEnd);
  const sm = mins(a.slice(11, 16));
  const em =
    b.slice(0, 10) === a.slice(0, 10)
      ? mins(b.slice(11, 16))
      : b.slice(11, 16) === "00:00" && we === 1440
        ? 1440
        : Infinity;
  if (sm < ws || em > we)
    return `Availability must be within working hours (${win.workStart}–${win.workEnd})`;
  return null;
}
/** Why a start/end can't be offered under the host's settings and the org window, or null when fine. */
export function windowProblem(
  cfg: HostSettings,
  start: string,
  end: string,
  now: number,
  org: OrgSettings = DEFAULT_ORG,
): string | null {
  if (Date.parse(start) < earliestStart(cfg, now))
    return cfg.minNoticeDays === 0
      ? "Availability can't be in the past"
      : `Availability must be at least ${cfg.minNoticeDays} day(s) out`;
  return windowViolation(cfg, start, end, org);
}
/**
 * Bumped whenever the demo data shape changes (v2: admin role, organisation window,
 * weekday-only sample data; v3: employees vs interview candidates, named rounds; v4: a
 * `kind` on each guest and a `summary` on bookings; v5: the admin's screening diary; v6: outreach
 * adds the candidate to the system; v7: per-person default slot length; v8: bookings and
 * cancellations are records of their own, availability types name their audience), so a
 * browser holding an older demo state reseeds instead of showing data that no longer
 * matches the code.
 */
export const STATE_VERSION = 8;

export interface DemoState {
  version: number;
  users: User[];
  /** Availability: what a person is offering, and whether they still offer it. */
  slots: Slot[];
  /** Every claim on that availability, kept for good — confirmed, provisional or cancelled. */
  bookings: Booking[];
  /** Every time a booking ended or availability was withdrawn, pointing back at both. */
  cancellations: Cancellation[];
  settings?: Record<string, HostSettings>;
  /** Org-wide limits set by an admin; people can narrow them in their own settings. */
  org?: OrgSettings;
}

/** Anyone who offers availability: the hosts, and the admin (screening calls for outreach). */
export const offersTime = (u: User) => u.role === "host" || u.role === "admin";

export const DEFAULT_TYPES: AvailabilityType[] = [
  {
    id: "t-mentoring",
    name: "Mentoring",
    color: "#c2410c",
    softHours: 2,
    hardHours: 3,
    audience: "employees",
  },
  {
    id: "t-interview",
    name: "Interviews",
    color: "#2563eb",
    hardHours: 4,
    audience: "candidates",
  },
  {
    id: "t-office",
    name: "Office hours",
    color: "#15803d",
    softHours: 5,
    audience: "employees",
  },
];
/** The admin's default availability: screening calls for initial candidate outreach. */
export const SCREENING_TYPES: AvailabilityType[] = [
  { id: "t-screening", name: "Screening calls", color: "#7c3aed", softHours: 4, hardHours: 6 },
];
/** Screening calls are short by default; everything else defaults to an hour. */
export const DEFAULT_MINUTES: Record<"admin" | "other", number> = { admin: 15, other: 60 };
const defaultMinutesFor = (u: User) =>
  u.role === "admin" ? DEFAULT_MINUTES.admin : DEFAULT_MINUTES.other;
const defaultTypesFor = (u: User) =>
  (offersTime(u) && u.role === "admin" ? SCREENING_TYPES : DEFAULT_TYPES).map((t) => ({ ...t }));
export function getSettings(s: DemoState, userId: string): HostSettings {
  return (
    s.settings?.[userId] ?? {
      minNoticeDays: 0,
      types: defaultTypesFor(findUser(s, userId)),
      defaultMinutes: defaultMinutesFor(findUser(s, userId)),
      ...DEFAULT_WORK,
      workDays: [...DEFAULT_WORK.workDays],
    }
  );
}
/** Save an admin's org-wide window. */
export function updateOrg(s: DemoState, userId: string, next: OrgSettings): OrgSettings {
  if (findUser(s, userId).role !== "admin")
    throw new RuleError("Only an admin can change the organisation's working window");
  if (!HHMM.test(next.workStart) || !HHMM.test(next.workEnd))
    throw new RuleError("Working hours must be times like 09:00", 400);
  if (mins(next.workStart) >= mins(next.workEnd))
    throw new RuleError("Working hours must end after they start", 400);
  const workDays = [...new Set(next.workDays.map(Number))].filter((d) => d >= 0 && d <= 6).sort();
  if (!workDays.length) throw new RuleError("Turn on at least one day of the week", 400);
  const org: OrgSettings = { workStart: next.workStart, workEnd: next.workEnd, workDays };
  // The org window binds everyone, so an existing booking outside it would become invalid.
  const stranded = s.slots.filter(
    (x) =>
      x.status !== "cancelled" && windowViolation(getSettings(s, x.hostId), x.start, x.end, org),
  );
  if (stranded.length)
    throw new RuleError(
      `${stranded.length} existing ${stranded.length === 1 ? "slot falls" : "slots fall"} outside this window — move or cancel them first`,
      409,
    );
  s.org = org;
  return s.org;
}
export function updateSettings(s: DemoState, userId: string, next: HostSettings): HostSettings {
  if (!offersTime(findUser(s, userId)))
    throw new RuleError("Only people offering time have availability settings");
  const n = Math.floor(Number(next.minNoticeDays));
  if (!Number.isFinite(n) || n < 0) throw new RuleError("Days out must be 0 or more", 400);
  const types = (next.types ?? []).map((t) => {
    const name = String(t.name ?? "").trim();
    if (!name) throw new RuleError("Every availability type needs a title", 400);
    const cap = (v: unknown) => {
      if (v === undefined || v === null || v === "") return undefined;
      const h = Number(v);
      if (!Number.isFinite(h) || h < 0) throw new RuleError("Caps must be 0 hours or more", 400);
      return h;
    };
    const soft = cap(t.softHours);
    const hard = cap(t.hardHours);
    if (soft !== undefined && hard !== undefined && soft > hard)
      throw new RuleError(`${name}: soft cap can't be above the hard cap`, 400);
    const audience =
      t.audience === "employees" || t.audience === "candidates" ? t.audience : undefined;
    return {
      id: t.id || `t-${Date.now().toString(36)}-${(counter++).toString(36)}`,
      name,
      color: /^#[0-9a-f]{6}$/i.test(t.color ?? "") ? t.color : "#64748b",
      ...(soft !== undefined ? { softHours: soft } : {}),
      ...(hard !== undefined ? { hardHours: hard } : {}),
      ...(audience ? { audience } : {}),
    };
  });
  if (!types.length) throw new RuleError("Keep at least one availability type", 400);
  const workStart = next.workStart ?? DEFAULT_WORK.workStart;
  const workEnd = next.workEnd ?? DEFAULT_WORK.workEnd;
  if (!HHMM.test(workStart) || !HHMM.test(workEnd))
    throw new RuleError("Working hours must be times like 09:00", 400);
  if (mins(workStart) >= mins(workEnd))
    throw new RuleError("Working hours must end after they start", 400);
  const workDays = [...new Set((next.workDays ?? DEFAULT_WORK.workDays).map(Number))]
    .filter((d) => d >= 0 && d <= 6)
    .sort();
  if (!workDays.length) throw new RuleError("Turn on at least one day of the week", 400);
  const defaultMinutes = Math.round(Number(next.defaultMinutes ?? DEFAULT_MINUTES.other));
  if (!Number.isFinite(defaultMinutes) || defaultMinutes < 5 || defaultMinutes > 24 * 60)
    throw new RuleError("Default length must be between 5 and 1440 minutes", 400);
  const out: HostSettings = {
    minNoticeDays: n,
    defaultMinutes,
    types,
    timezone: next.timezone || DEFAULT_WORK.timezone,
    workStart,
    workEnd,
    workDays,
  };
  // Never strand existing availability outside the window: nothing already offered or booked
  // may end up on a switched-off day or outside the hours, so that rule holds for everyone.
  const clashes = s.slots.filter(
    (x) =>
      x.hostId === userId &&
      x.status !== "cancelled" &&
      windowViolation(out, x.start, x.end, orgOf(s)),
  );
  if (clashes.length)
    throw new RuleError(
      `Move or cancel ${clashes.length} existing ${clashes.length === 1 ? "slot" : "slots"} first: they'd fall outside the new window`,
      409,
    );
  s.settings = { ...(s.settings ?? {}), [userId]: out };
  return out;
}

/** Monday 00:00 UTC of the week containing iso. */
export function weekStartUtc(iso: string): number {
  const d = new Date(iso);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}
/** Hours of a type the host has offered in the week containing iso (cancelled excluded). */
export function hoursUsed(
  s: DemoState,
  hostId: string,
  typeId: string,
  iso: string,
  ignoreId?: string,
): number {
  const w = weekStartUtc(iso);
  return s.slots
    .filter(
      (x) =>
        x.hostId === hostId &&
        x.typeId === typeId &&
        x.status !== "cancelled" &&
        x.id !== ignoreId &&
        weekStartUtc(x.start) === w,
    )
    .reduce((a, x) => a + (Date.parse(x.end) - Date.parse(x.start)) / 3600000, 0);
}
function checkAvailabilityRules(
  s: DemoState,
  hostId: string,
  start: string,
  end: string,
  typeId: string | undefined,
  now: number,
  ignoreId?: string,
) {
  const cfg = getSettings(s, hostId);
  const problem = windowProblem(cfg, start, end, now, orgOf(s));
  if (problem) throw new RuleError(problem, 400);
  if (!typeId) return;
  const t = cfg.types.find((x) => x.id === typeId);
  if (!t) throw new RuleError("Unknown availability type", 400);
  const len = (Date.parse(end) - Date.parse(start)) / 3600000;
  if (
    t.hardHours !== undefined &&
    hoursUsed(s, hostId, typeId, start, ignoreId) + len > t.hardHours + 1e-9
  )
    throw new RuleError(`That's over your ${t.hardHours}h hard cap for ${t.name} this week`, 409);
}

/** Scoped to the deployment sub-path, so previews and project sites never share state. */
export const STORAGE_KEY = storageKey("demo.state");

export class RuleError extends Error {
  constructor(
    message: string,
    public status = 403,
  ) {
    super(message);
  }
}

/**
 * An empty starting point: the admin and the two people offering time, no slots at all.
 * Published so the app can load it (public/empty-state.json) when the demo data is too busy.
 */
export function blankState(): DemoState {
  return {
    version: STATE_VERSION,
    users: SEED_USERS.filter((u) => u.role !== "guest").map((u) => ({ ...u })),
    slots: [],
    bookings: [],
    cancellations: [],
    org: { ...DEFAULT_ORG, workDays: [...DEFAULT_ORG.workDays] },
  };
}

/** UTC ISO for a calendar date at a given UTC hour. */
function isoAt(key: string, hour: number, minute = 0): string {
  return `${key}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`;
}
/**
 * The working date n calendar days from today; weekends are skipped so demo data never lands on
 * one. Negative offsets walk backwards, which is how the seed fills in the past.
 */
function workdayFromToday(n: number): string {
  const step = n < 0 ? -1 : 1;
  let key = addDays(todayKey("UTC"), n);
  while ([0, 6].includes(new Date(`${key}T00:00:00Z`).getUTCDay())) key = addDays(key, step);
  return key;
}

/**
 * Demo people. The admin can switch between everyone; the hosts offer time. Guests are two kinds:
 * employees (mentoring / office hours) and interview candidates (named interview rounds), each
 * named for the country they are based in.
 */
const SEED_USERS: User[] = [
  {
    id: "u-admin",
    name: "Avery Quinn",
    email: "admin@example.com",
    position: "Programme Admin",
    location: "United Kingdom",
    role: "admin",
  },
  {
    id: "u-host-1",
    name: "Maya Chen",
    email: "maya@time-coordinator.demo",
    position: "Principal Engineer",
    location: "United Kingdom",
    role: "host",
  },
  {
    id: "u-host-2",
    name: "Tomás Rivera",
    email: "tomas@time-coordinator.demo",
    position: "Design Lead",
    location: "Spain",
    role: "host",
  },
  // Employees: they reserve mentoring and office hours, never interviews.
  {
    id: "u-guest-1",
    kind: "employee",
    name: "Nguyễn Minh Anh",
    email: "minh.anh@time-coordinator.demo",
    position: "Backend Engineer",
    location: "Vietnam",
    role: "guest",
  },
  {
    id: "u-guest-2",
    kind: "employee",
    name: "Ben Okafor",
    email: "ben@time-coordinator.demo",
    position: "Frontend Engineer",
    location: "United Kingdom",
    role: "guest",
  },
  {
    id: "u-guest-3",
    kind: "employee",
    name: "Lena Hoffmann",
    email: "lena@time-coordinator.demo",
    position: "Platform Engineer",
    location: "Germany",
    role: "guest",
  },
  // Interview candidates: they only ever book named interview rounds.
  {
    id: "u-guest-4",
    kind: "candidate",
    name: "Camille Dubois",
    email: "camille@time-coordinator.demo",
    position: "Data Candidate",
    location: "France",
    role: "guest",
  },
  {
    id: "u-guest-5",
    kind: "candidate",
    name: "Giulia Ferrari",
    email: "giulia@time-coordinator.demo",
    position: "Mobile Candidate",
    location: "Italy",
    role: "guest",
  },
  {
    id: "u-guest-6",
    kind: "candidate",
    name: "Karl Tamm",
    email: "karl@time-coordinator.demo",
    position: "Security Candidate",
    location: "Estonia",
    role: "guest",
  },
  {
    id: "u-guest-7",
    kind: "candidate",
    name: "Trần Thu Hà",
    email: "thu.ha@time-coordinator.demo",
    position: "QA Candidate",
    location: "Vietnam",
    role: "guest",
  },
];

/** The stages of an interview loop, in order. */
const INTERVIEW_ROUNDS = [
  "Intro call",
  "Technical interview",
  "Pairing session",
  "System design",
  "Team fit",
  "Offer conversation",
];

/** What an employee books with their mentor or a colleague. */
const EMPLOYEE_SESSIONS = ["Mentoring", "Office hours"];

/**
 * Each demo person's diary makes sense as a story:
 *  - interview candidates book the rounds of their loop, in order, spread over weeks;
 *  - employees book mentoring and office hours, on different days.
 * Every booking carries a `summary` so the calendar says what the time is actually for.
 * Some are cancelled — the slot keeps the record, and where a guest gave it up the time is
 * free again for someone else in the pool.
 */
export function seedState(): DemoState {
  const users = SEED_USERS.map((u) => ({ ...u }));
  const slots: Slot[] = [];
  const bookings: Booking[] = [];
  const cancellations: Cancellation[] = [];
  let n = 0;
  let b = 0;
  /** Offer a slot, and optionally put a booking on it. */
  const add = (
    hostId: string,
    dayOffset: number,
    hour: number,
    typeId: string,
    booking?: {
      userId: string;
      summary?: string;
      status?: BookingStatus;
      outreach?: Booking["outreach"];
      /** When it was given up. Defaults to two days before; a past slot needs it before it. */
      cancelledAt?: number;
      cancel?: { by: Cancellation["by"]; reason: string };
    },
    /** Length in minutes; an hour unless a screening call says otherwise. */
    minutes = 60,
  ) => {
    const start = isoAt(workdayFromToday(dayOffset), hour);
    const end = new Date(Date.parse(start) + minutes * 60000).toISOString();
    const slot: Slot = { id: `s-${++n}`, hostId, start, end, status: "open", typeId };
    // A host who pulled a booked window withdraws the availability itself.
    if (booking?.cancel?.by === "host") slot.status = "cancelled";
    slots.push(slot);
    if (!booking) return;

    const id = `b-${++b}`;
    const record: Booking = {
      id,
      slotId: slot.id,
      userId: booking.userId,
      status: booking.status ?? "confirmed",
      ...(booking.summary ? { summary: booking.summary } : {}),
      ...(booking.outreach ? { outreach: booking.outreach } : {}),
      createdAt: new Date(Date.parse(start) - 7 * 86400000).toISOString(),
    };
    bookings.push(record);
    if (!booking.cancel) return;
    record.status = "cancelled";
    cancellations.push({
      id: `c-${cancellations.length + 1}`,
      slotId: slot.id,
      bookingId: id,
      at: new Date(booking.cancelledAt ?? Date.parse(start) - 2 * 86400000).toISOString(),
      by: booking.cancel.by,
      userId: booking.userId,
      name: users.find((u) => u.id === booking.userId)?.name ?? booking.userId,
      scope: "booking",
      reason: booking.cancel.reason,
    });
  };
  const at = (dayOffset: number, hour: number) => [dayOffset, hour] as const;

  // Interview candidates: one round per visit, in the order of the loop, three weeks apart.
  const candidates = [
    { id: "u-guest-4", host: "u-host-1", rounds: [0, 1, 2], first: at(2, 9) },
    { id: "u-guest-5", host: "u-host-2", rounds: [0, 1, 3], first: at(3, 11) },
    { id: "u-guest-6", host: "u-host-1", rounds: [1, 3, 4], first: at(4, 10) },
    { id: "u-guest-7", host: "u-host-2", rounds: [0, 2, 4], first: at(5, 15) },
  ] as const;
  for (const c of candidates) {
    c.rounds.forEach((round, i) => {
      const [day, hour] = c.first;
      // A candidate who pulled a round gets the time back: the slot stays open for someone else.
      const pulled = i === 1 && c.id !== "u-guest-4";
      add(c.host, day + i * 21, hour, "t-interview", {
        userId: c.id,
        summary: `Interview · ${INTERVIEW_ROUNDS[round]} (round ${i + 1} of ${c.rounds.length})`,
        ...(pulled
          ? {
              cancel: {
                by: "guest",
                reason: "Candidate could not make it — the round moves on",
              },
            }
          : {}),
      });
    });
  }

  // Employees: mentoring with one host, office hours with the other, spread across the quarter.
  const employees = [
    { id: "u-guest-1", mentor: "u-host-1", day: 1, hour: 14 },
    { id: "u-guest-2", mentor: "u-host-2", day: 2, hour: 13 },
    { id: "u-guest-3", mentor: "u-host-1", day: 6, hour: 9 },
  ] as const;
  for (const e of employees) {
    for (let visit = 0; visit < 4; visit++) {
      const kind = EMPLOYEE_SESSIONS[visit % EMPLOYEE_SESSIONS.length]!;
      const typeId = kind === "Mentoring" ? "t-mentoring" : "t-office";
      const pulled = visit === 2 && e.id === "u-guest-2";
      add(e.mentor, e.day + visit * 14, e.hour, typeId, {
        userId: e.id,
        summary: kind === "Mentoring" ? "Career development" : "Project review",
        ...(pulled
          ? { cancel: { by: "guest", reason: "Rescheduled at the employee's request" } }
          : {}),
      });
    }
  }

  // The last few weeks of the hosts' diaries, so their calendars have a past as well as a
  // future: sessions that happened, one the guest gave up, and one the host had to pull.
  const recent = [
    {
      host: "u-host-1",
      guest: "u-guest-1",
      day: -2,
      hour: 14,
      typeId: "t-mentoring",
      what: "Career development",
    },
    {
      host: "u-host-2",
      guest: "u-guest-2",
      day: -3,
      hour: 13,
      typeId: "t-office",
      what: "Project review",
    },
    {
      host: "u-host-1",
      guest: "u-guest-3",
      day: -7,
      hour: 9,
      typeId: "t-mentoring",
      what: "Career development",
    },
  ] as const;
  for (const r of recent)
    add(r.host, r.day, r.hour, r.typeId, { userId: r.guest, summary: r.what });
  // Given up by the employee a day before.
  add("u-host-2", -9, 14, "t-office", {
    userId: "u-guest-2",
    summary: "Project review",
    cancel: { by: "guest", reason: "Rescheduled at the employee's request" },
    cancelledAt: Date.now() - 10 * 86400000,
  });
  // Pulled by the host; the booking went with it, and that is recorded too.
  add("u-host-1", -12, 11, "t-interview", {
    userId: "u-guest-6",
    summary: "Interview · Technical interview (round 1 of 3)",
    cancel: { by: "host", reason: "Panel member unavailable" },
    cancelledAt: Date.now() - 13 * 86400000,
  });

  // The admin's outreach diary: screening calls, offered but not listed to candidates.
  add("u-admin", 1, 10, "t-screening");
  add("u-admin", 1, 15, "t-screening");
  add("u-admin", 2, 11, "t-screening");
  add("u-admin", 3, 14, "t-screening", {
    userId: "sam@example.com",
    summary: "Screening call · candidate outreach",
    outreach: { name: "Sam Whitfield", email: "sam@example.com", phone: "+44 7700 900456" },
  });

  // History, so the admin's diary and the overview have a past: screening calls already held,
  // one candidate who pulled out, and one who was offered time that nobody took. Screening is
  // outreach — it happens before someone is in the system — so these are outreach contacts,
  // not the candidates already interviewing.
  const held = (day: number, hour: number, name: string, email: string, phone: string) =>
    ({
      userId: email,
      summary: "Screening call · candidate outreach",
      outreach: { name, email, phone },
    }) as const;
  add(
    "u-admin",
    -3,
    11,
    "t-screening",
    held(-3, 11, "Priya Raman", "priya@example.com", "+44 7700 900111"),
    15,
  );
  add(
    "u-admin",
    -8,
    10,
    "t-screening",
    held(-8, 10, "Marcus Bell", "marcus@example.com", "+44 7700 900222"),
    15,
  );
  add(
    "u-admin",
    -11,
    11,
    "t-screening",
    held(-11, 11, "Yuki Tanaka", "yuki@example.com", "+44 7700 900333"),
    15,
  );
  // Pulled out before the call.
  add(
    "u-admin",
    -4,
    14,
    "t-screening",
    {
      ...held(-4, 14, "Ola Nowak", "ola@example.com", "+44 7700 900444"),
      cancel: { by: "guest", reason: "Accepted another offer elsewhere" },
      cancelledAt: Date.now() - 5 * 86400000,
    },
    15,
  );
  // Offered, and never taken: the time simply went by.
  add("u-admin", -3, 10, "t-screening", undefined, 15);
  add("u-admin", -6, 15, "t-screening", undefined, 15);

  // A few open windows so there is always something new to reserve.
  add("u-host-1", 1, 11, "t-mentoring");
  add("u-host-1", 2, 15, "t-office");
  add("u-host-1", 5, 9, "t-interview");
  add("u-host-2", 1, 10, "t-office");
  add("u-host-2", 3, 16, "t-interview");
  add("u-host-2", 6, 13, "t-mentoring");

  return {
    version: STATE_VERSION,
    users,
    slots,
    bookings,
    cancellations,
    org: { ...DEFAULT_ORG, workDays: [...DEFAULT_ORG.workDays] },
  };
}

export function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (
        parsed.version === STATE_VERSION &&
        Array.isArray(parsed.slots) &&
        Array.isArray(parsed.bookings) &&
        Array.isArray(parsed.cancellations)
      )
        return { org: DEFAULT_ORG, ...parsed };
    }
  } catch {
    /* fall through to seed */
  }
  const s = seedState();
  saveState(s);
  return s;
}

export function saveState(s: DemoState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

function findUser(s: DemoState, id: string): User {
  const u = s.users.find((x) => x.id === id);
  if (!u) throw new RuleError("Unknown user", 401);
  return u;
}
function findSlot(s: DemoState, id: string): Slot {
  const slot = s.slots.find((x) => x.id === id);
  if (!slot) throw new RuleError("Slot not found", 404);
  return slot;
}
function validRange(start: string, end: string) {
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a)
    throw new RuleError("End must be after start", 400);
}
function overlaps(s: DemoState, hostId: string, start: string, end: string, ignoreId?: string) {
  const a = Date.parse(start);
  const b = Date.parse(end);
  return s.slots.some(
    (x) =>
      x.hostId === hostId &&
      x.id !== ignoreId &&
      x.status !== "cancelled" &&
      Date.parse(x.start) < b &&
      Date.parse(x.end) > a,
  );
}

let counter = 0;
const newId = (prefix = "s") => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** Host offers a new window of time. */
export function offerSlot(
  s: DemoState,
  userId: string,
  start: string,
  end: string,
  typeId?: string,
  now = Date.now(),
  ctx?: ClientContext,
): Slot {
  if (!offersTime(findUser(s, userId)))
    throw new RuleError("Only people offering time can add availability");
  validRange(start, end);
  checkAvailabilityRules(s, userId, start, end, typeId, now);
  if (overlaps(s, userId, start, end))
    throw new RuleError("Overlaps another of your availability", 409);
  const slot: Slot = {
    id: newId(),
    hostId: userId,
    start,
    end,
    status: "open",
    ...(typeId ? { typeId } : {}),
    meta: metaFrom(ctx, now),
  };
  s.slots.push(slot);
  return slot;
}

export interface OutreachContact {
  name: string;
  email: string;
  phone: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Whether a guest may book a slot, or why not. Employees only see mentoring/office hours and
 * candidates only see interview time: availability is offered for one audience or the other.
 */
export function bookingProblem(s: DemoState, guest: User, slot: Slot): string | null {
  const t = getSettings(s, slot.hostId).types.find((x) => x.id === slot.typeId);
  const audience = t?.audience ?? null;
  if (!audience) return null;
  if (
    (guest.kind === "employee" && audience === "employees") ||
    (guest.kind === "candidate" && audience === "candidates")
  )
    return null;
  const name = t?.name ?? "That availability";
  return guest.kind === "candidate"
    ? `${name} is for employees — as a candidate you can only book interview time`
    : `${name} is for interview candidates — as an employee you can only book mentoring and office hours`;
}

/**
 * A guest reserves an open slot. The reservation is confirmed immediately; anyone holding a
 * provisional booking on that slot is cancelled at the same moment, so a slot never has more
 * than one confirmed booking. The admin may instead book it on a candidate's behalf — an
 * outreach screening call — which is the only way someone with no account yet joins.
 */
export function bookSlot(
  s: DemoState,
  userId: string,
  slotId: string,
  outreach?: OutreachContact,
  now = Date.now(),
): Booking {
  const me = findUser(s, userId);
  const slot = findSlot(s, slotId);
  if (!slotIsFree(s, slot)) throw new RuleError("This slot is no longer available", 409);

  let bookedFor = userId;
  if (outreach) {
    if (me.role !== "admin")
      throw new RuleError("Only an admin can book a slot for someone else", 403);
    const name = outreach.name.trim();
    const email = outreach.email.trim().toLowerCase();
    const phone = outreach.phone.trim();
    if (!name) throw new RuleError("A candidate needs a name", 400);
    if (!EMAIL.test(email)) throw new RuleError("That email address doesn't look right", 400);
    if (!/^[\d+()\s-]{6,}$/.test(phone))
      throw new RuleError("That phone number doesn't look right", 400);
    if (
      s.bookings.some(
        (b) => b.status !== "cancelled" && (b.userId === email || b.outreach?.email === email),
      )
    )
      throw new RuleError("That candidate already has an appointment", 409);

    // Outreach is how someone joins: the call adds them to the system as a candidate.
    let guest = s.users.find((u) => u.email.toLowerCase() === email);
    if (!guest) {
      const base =
        email
          .split("@")[0]
          ?.replace(/[^a-z0-9]+/gi, "-")
          .toLowerCase() || "candidate";
      const taken = new Set(s.users.map((u) => u.id));
      let id = `u-${base}`;
      for (let i = 2; taken.has(id); i++) id = `u-${base}-${i}`;
      guest = {
        id,
        name,
        email,
        position: "Outreach candidate",
        phone,
        kind: "candidate",
        role: "guest",
      };
      s.users.push(guest);
      // Demo-only: every demo account shares one password, so the candidate can sign in.
      if (!DEMO_CREDENTIALS.some((c) => c.userId === guest!.id))
        DEMO_CREDENTIALS.push({ userId: guest.id, password: DEMO_PASSWORD });
    } else {
      guest.phone = phone;
      guest.kind ??= "candidate";
    }
    bookedFor = guest.id;
  } else {
    if (me.role !== "guest") throw new RuleError("Only reserving participants can book");
    const problem = bookingProblem(s, me, slot);
    if (problem) throw new RuleError(problem, 403);
  }

  return confirmBooking(
    s,
    slot,
    bookedFor,
    now,
    userId,
    outreach
      ? {
          outreach: {
            name: outreach.name.trim(),
            email: outreach.email.trim().toLowerCase(),
            phone: outreach.phone.trim(),
          },
          summary: "Screening call · candidate outreach",
        }
      : {},
  );
}

/**
 * The admin reserves time for an existing person — e.g. booking a named interview round for a
 * candidate, or moving an employee into a mentoring session. The booking is theirs: it lands on
 * their diary and follows the same rules as if they had booked it themselves.
 */
export function bookForGuest(
  s: DemoState,
  adminId: string,
  guestId: string,
  slotId: string,
  summary: string,
  now = Date.now(),
): Booking {
  const me = findUser(s, adminId);
  if (me.role !== "admin") throw new RuleError("Only an admin can book for someone else", 403);
  const guest = findUser(s, guestId);
  if (guest.role !== "guest")
    throw new RuleError("Only reserving participants can hold a booking", 400);
  const slot = findSlot(s, slotId);
  if (!slotIsFree(s, slot)) throw new RuleError("This slot is no longer available", 409);
  const problem = bookingProblem(s, guest, slot);
  if (problem) throw new RuleError(problem, 403);
  if (bookingOf(s, guest.id, slot.id))
    throw new RuleError(`${guest.name} already has this time`, 409);
  // Nobody should end up with two appointments at once.
  const clash = s.bookings.find(
    (b) =>
      b.userId === guest.id &&
      b.status !== "cancelled" &&
      s.slots.some(
        (x) =>
          x.id === b.slotId &&
          x.status !== "cancelled" &&
          Date.parse(x.start) < Date.parse(slot.end) &&
          Date.parse(x.end) > Date.parse(slot.start),
      ),
  );
  if (clash) throw new RuleError(`${guest.name} is already booked at that time`, 409);
  // A booking always says what the time is for, so nobody's diary has a mystery entry.
  const text = summary?.trim();
  if (!text) throw new RuleError("Say what the time is for", 400);
  return confirmBooking(s, slot, guest.id, now, adminId, {
    summary: text,
    createdBy: adminId,
  });
}

/** Take a free slot for one person: any provisional claims give way, and the booking is confirmed. */
function confirmBooking(
  s: DemoState,
  slot: Slot,
  bookedFor: string,
  now: number,
  actingUserId: string,
  extra: Partial<Booking>,
): Booking {
  // One confirmed booking per slot: confirming this one cancels everyone else's provisionals.
  for (const other of s.bookings) {
    if (other.slotId !== slot.id || other.status !== "provisional") continue;
    cancelBooking(s, other, "A confirmed booking took this time", now, "host", actingUserId);
  }
  const booking: Booking = {
    id: newId("b"),
    slotId: slot.id,
    userId: bookedFor,
    status: "confirmed",
    ...extra,
    createdAt: new Date(now).toISOString(),
  };
  s.bookings.push(booking);
  return booking;
}

/** The confirmed booking on a slot, if it has one. */
export function confirmedBooking(s: DemoState, slotId: string): Booking | undefined {
  return s.bookings.find((b) => b.slotId === slotId && b.status === "confirmed");
}

/** Every live booking on a set of slots, keyed by slot id. */
export function liveBookingsBySlot(s: DemoState, slots: Slot[]): Map<string, Booking> {
  const ids = new Set(slots.map((x) => x.id));
  const map = new Map<string, Booking>();
  for (const b of s.bookings)
    if (ids.has(b.slotId) && b.status !== "cancelled") map.set(b.slotId, b);
  return map;
}

/** The live (provisional) claims on a slot. A slot with any of these is no longer free. */
export function provisionalBookings(s: DemoState, slotId: string): Booking[] {
  return s.bookings.filter((b) => b.slotId === slotId && b.status === "provisional");
}

/** True when nobody has a live claim on this availability. */
export function slotIsFree(s: DemoState, slot: Slot): boolean {
  return (
    slot.status === "open" &&
    !s.bookings.some((b) => b.slotId === slot.id && b.status !== "cancelled")
  );
}

/** Everything that ever cancelled on a slot, newest first. */
export function cancellationsFor(s: DemoState, slotId: string): Cancellation[] {
  return s.cancellations
    .filter((c) => c.slotId === slotId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** End a booking without deleting it, recording who ended it and why. */
function cancelBooking(
  s: DemoState,
  booking: Booking,
  reason: string | undefined,
  now: number,
  by: Cancellation["by"],
  userId: string,
) {
  booking.status = "cancelled";
  booking.updatedAt = new Date(now).toISOString();
  s.cancellations.push({
    id: newId("c"),
    slotId: booking.slotId,
    bookingId: booking.id,
    at: new Date(now).toISOString(),
    by,
    userId,
    name: s.users.find((u) => u.id === userId)?.name ?? userId,
    scope: "booking",
    ...(reason ? { reason } : {}),
  });
}

/** Only the host who owns the slot may move it. A booking stays with its guest. */
export function rescheduleSlot(
  s: DemoState,
  userId: string,
  slotId: string,
  start: string,
  end: string,
  now = Date.now(),
  ctx?: ClientContext,
): Slot {
  const slot = findSlot(s, slotId);
  if (slot.hostId !== userId)
    throw new RuleError("Only the person offering this time can reschedule it");
  if (slot.status === "cancelled")
    throw new RuleError("Cancelled slots cannot be rescheduled", 409);
  validRange(start, end);
  checkAvailabilityRules(s, userId, start, end, slot.typeId, now, slotId);
  if (overlaps(s, userId, start, end, slotId))
    throw new RuleError("Overlaps another of your availability", 409);
  slot.rescheduledFrom = slot.start;
  slot.start = start;
  slot.end = end;
  slot.meta = metaFrom(ctx, now, slot.meta ?? metaFrom(undefined, now));
  return slot;
}

/**
 * The host withdraws this availability for good. Any booking on it is cancelled too, and both
 * the slot and each booking keep the record. A cancelled slot is terminal: it never reopens.
 */
export function cancelSlot(
  s: DemoState,
  userId: string,
  slotId: string,
  reason?: string,
  now = Date.now(),
): Slot {
  const slot = findSlot(s, slotId);
  if (slot.hostId !== userId)
    throw new RuleError("Only the person offering this time can cancel it");
  if (slot.status === "cancelled") throw new RuleError("Already cancelled", 409);
  const r = reason?.trim();
  slot.status = "cancelled";
  if (r) slot.cancelReason = r;
  s.cancellations.push({
    id: newId("c"),
    slotId: slot.id,
    at: new Date(now).toISOString(),
    by: "host",
    userId,
    name: s.users.find((u) => u.id === userId)?.name ?? userId,
    scope: "availability",
    ...(r ? { reason: r } : {}),
  });
  // Availability is gone: the booking that was on it cannot survive either.
  for (const b of s.bookings)
    if (b.slotId === slotId && b.status !== "cancelled")
      cancelBooking(s, b, r, now, "host", userId);
  return slot;
}

/**
 * The person a booking is for can give it up. Their booking is cancelled (kept on the record,
 * with a cancellation pointing back at it) and the time returns to the pool — unless the host
 * has since withdrawn the availability, in which case nothing comes back.
 */
export function releaseBooking(
  s: DemoState,
  userId: string,
  bookingId: string,
  reason?: string,
  now = Date.now(),
): Booking {
  const me = findUser(s, userId);
  const booking = s.bookings.find((x) => x.id === bookingId);
  if (!booking) throw new RuleError("Booking not found", 404);
  // An admin acts on someone's behalf (they run the programme); a guest only on their own.
  const onBehalf = me.role === "admin";
  const mine =
    booking.userId === me.id ||
    booking.userId === me.email ||
    booking.outreach?.email === me.email ||
    s.users.find((u) => u.id === booking.userId)?.email === me.email;
  if (!onBehalf && (me.role !== "guest" || !mine))
    throw new RuleError("Only the person this time is booked for can cancel it");
  if (booking.status === "cancelled") throw new RuleError("Already cancelled", 409);
  cancelBooking(s, booking, reason?.trim(), now, onBehalf ? "admin" : "guest", me.id);
  return booking;
}

/**
 * Cancel every upcoming booking someone holds — a candidate withdrawing from the whole loop,
 * or an admin doing it for them. Past bookings are history and are left alone. Every booking
 * keeps its record, and each cancellation points at the booking and slot it ended.
 */
export function releaseAllUpcoming(
  s: DemoState,
  userId: string,
  guestId: string,
  reason?: string,
  now = Date.now(),
): Booking[] {
  const me = findUser(s, userId);
  const guest = findUser(s, guestId);
  const forSelf = me.id === guest.id;
  if (!forSelf && me.role !== "admin")
    throw new RuleError("Only an admin can cancel another person's bookings");
  const r = reason?.trim();
  const released: Booking[] = [];
  for (const booking of s.bookings) {
    if (booking.userId !== guest.id || booking.status === "cancelled") continue;
    const slot = s.slots.find((x) => x.id === booking.slotId);
    // Only what is still to come: past time cannot be cancelled.
    if (!slot || Date.parse(slot.start) <= now) continue;
    cancelBooking(s, booking, r, now, forSelf ? "guest" : "admin", me.id);
    released.push(booking);
  }
  return released;
}

/** The admin's own diary: screening calls for candidate outreach. Never listed to anyone else. */
export function isAdminDiary(s: DemoState, hostId: string): boolean {
  return s.users.find((u) => u.id === hostId)?.role === "admin";
}

/** The live claim a guest holds on a slot, if any (a confirmed one wins over a provisional). */
export function bookingOf(s: DemoState, userId: string, slotId: string): Booking | undefined {
  const mine = s.bookings.filter((b) => b.slotId === slotId && b.userId === userId);
  return mine.find((b) => b.status === "confirmed") ?? mine.find((b) => b.status === "provisional");
}

/**
 * Whether a guest may book this slot: the availability must still be offered for them, and
 * nobody may already hold a live claim on it.
 */
export function canBook(s: DemoState, guest: User, slot: Slot): boolean {
  return (
    slotIsFree(s, slot) && !isAdminDiary(s, slot.hostId) && bookingProblem(s, guest, slot) === null
  );
}

/** One slot in a guest's own view: what it is, and where they stand on it. */
export interface SlotView {
  slot: Slot;
  /** Their live claim on it, if they have one. */
  booking?: Booking;
  /** What they gave up, when they no longer hold it — the record they keep. */
  cancelledBooking?: Booking;
  /** Why it was given up, if a reason was recorded. */
  cancelledReason?: string;
  /** The booking currently occupying the slot, when it is not theirs. */
  taken?: Booking;
}

/**
 * A guest's own view: the time they hold, the time they gave up (kept so the cancellation stays
 * on their record), open time offered for them, and slots they can no longer take.
 */
export function guestSlots(s: DemoState, guestId: string): SlotView[] {
  const u = s.users.find((x) => x.id === guestId);
  if (!u) return [];
  const theirs = s.bookings.filter((b) => b.userId === u.id);
  const views: SlotView[] = [];
  for (const slot of s.slots) {
    const live = bookingOf(s, u.id, slot.id);
    if (live) {
      views.push({ slot, booking: live });
      continue;
    }
    const cancelled = theirs
      .filter((b) => b.slotId === slot.id && b.status === "cancelled")
      .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))[0];
    const taken = confirmedBooking(s, slot.id);
    if (cancelled) {
      const record = cancellationsFor(s, slot.id).find((c) => c.bookingId === cancelled.id);
      views.push({
        slot,
        cancelledBooking: cancelled,
        ...(record?.reason ? { cancelledReason: record.reason } : {}),
        ...(taken ? { taken } : {}),
      });
    } else if (canBook(s, u, slot)) views.push({ slot });
  }
  return views.sort((a, b) => a.slot.start.localeCompare(b.slot.start));
}

/** Hosts see their own availability; guests see the slots in their own view. */
export function visibleSlots(s: DemoState, userId: string): Slot[] {
  const u = s.users.find((x) => x.id === userId) ?? s.users.find((x) => x.email === userId);
  if (!u || u.role === "host" || u.role === "admin")
    return s.slots
      .filter((x) => x.hostId === (u?.id ?? userId))
      .sort((a, b) => a.start.localeCompare(b.start));
  return guestSlots(s, u.id).map((v) => v.slot);
}

/** One person's diary as the admin sees it: their own slots, oldest first. */
export function slotsForHost(s: DemoState, hostId: string): Slot[] {
  return s.slots.filter((x) => x.hostId === hostId).sort((a, b) => a.start.localeCompare(b.start));
}

/** Everything a candidate has booked (cancelled ones included), oldest first. */
export function bookingsForGuest(s: DemoState, guestId: string): Booking[] {
  const u = s.users.find((x) => x.id === guestId);
  if (!u) return [];
  return s.bookings
    .filter((b) => b.userId === u.id)
    .sort((a, b) => {
      const sa = s.slots.find((x) => x.id === a.slotId)?.start ?? "";
      const sb = s.slots.find((x) => x.id === b.slotId)?.start ?? "";
      return sa.localeCompare(sb);
    });
}

/**
 * A host's diary: their availability with every booking ever made on it (live or cancelled)
 * and the cancellation records, so the calendar can show what each slot is actually for.
 */
export interface HostDiary {
  slots: Slot[];
  bookings: Booking[];
  cancellations: Cancellation[];
}

export function hostDiary(s: DemoState, hostId: string): HostDiary {
  const slots = slotsForHost(s, hostId);
  const ids = new Set(slots.map((x) => x.id));
  return {
    slots,
    bookings: s.bookings
      .filter((b) => ids.has(b.slotId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    cancellations: s.cancellations.filter((c) => ids.has(c.slotId)),
  };
}
