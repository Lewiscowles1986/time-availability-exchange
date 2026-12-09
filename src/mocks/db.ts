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
export type SlotStatus = "open" | "booked" | "cancelled";
export interface Slot {
  id: string;
  hostId: string;
  start: string; // ISO UTC
  end: string;
  status: SlotStatus;
  bookedBy?: string;
  cancelReason?: string;
  /** What this booking is for, e.g. "Interview · Technical interview (round 2 of 3)". */
  summary?: string;
  /**
   * For screening calls the admin books on a candidate's behalf, before that candidate
   * has an account. Email and phone are how they are added to the system.
   */
  outreach?: { name: string; email: string; phone: string };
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
 * adds the candidate to the system; v7: per-person default slot length), so a
 * browser holding an older demo state reseeds instead of showing data that no longer
 * matches the code.
 */
export const STATE_VERSION = 7;

export interface DemoState {
  version: number;
  users: User[];
  slots: Slot[];
  settings?: Record<string, HostSettings>;
  /** Org-wide limits set by an admin; people can narrow them in their own settings. */
  org?: OrgSettings;
}

/** Anyone who offers availability: the hosts, and the admin (screening calls for outreach). */
export const offersTime = (u: User) => u.role === "host" || u.role === "admin";

export const DEFAULT_TYPES: AvailabilityType[] = [
  { id: "t-mentoring", name: "Mentoring", color: "#c2410c", softHours: 2, hardHours: 3 },
  { id: "t-interview", name: "Interviews", color: "#2563eb", hardHours: 4 },
  { id: "t-office", name: "Office hours", color: "#15803d", softHours: 5 },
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
    return {
      id: t.id || `t-${Date.now().toString(36)}-${(counter++).toString(36)}`,
      name,
      color: /^#[0-9a-f]{6}$/i.test(t.color ?? "") ? t.color : "#64748b",
      ...(soft !== undefined ? { softHours: soft } : {}),
      ...(hard !== undefined ? { hardHours: hard } : {}),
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
    org: { ...DEFAULT_ORG, workDays: [...DEFAULT_ORG.workDays] },
  };
}

/** UTC ISO for a calendar date at a given UTC hour. */
function isoAt(key: string, hour: number, minute = 0): string {
  return `${key}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00.000Z`;
}
/** The working date n calendar days from today; weekends are skipped so demo data never lands on one. */
function workdayFromToday(n: number): string {
  let key = addDays(todayKey("UTC"), n);
  while ([0, 6].includes(new Date(`${key}T00:00:00Z`).getUTCDay())) key = addDays(key, 1);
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
 * Every entry carries a `summary` so the calendar says what the time is actually for.
 */
export function seedState(): DemoState {
  const users = SEED_USERS.map((u) => ({ ...u }));
  const slots: Slot[] = [];
  let n = 0;
  const add = (
    hostId: string,
    dayOffset: number,
    hour: number,
    typeId: string,
    status: SlotStatus,
    extra: Partial<Slot> = {},
  ) => {
    const start = isoAt(workdayFromToday(dayOffset), hour);
    const end = new Date(Date.parse(start) + 3600000).toISOString();
    slots.push({ id: `s-${++n}`, hostId, start, end, status, typeId, ...extra });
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
      // A pulled round is rescheduled, so the same person keeps a coherent (if interrupted) loop.
      const cancelled = i === 1 && c.id !== "u-guest-4";
      add(c.host, day + i * 21, hour, "t-interview", cancelled ? "cancelled" : "booked", {
        bookedBy: c.id,
        summary: `Interview · ${INTERVIEW_ROUNDS[round]} (round ${i + 1} of ${c.rounds.length})`,
        ...(cancelled
          ? { cancelReason: "Panel member unavailable — moved to the next round" }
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
      const cancelled = visit === 2 && e.id === "u-guest-2";
      add(e.mentor, e.day + visit * 14, e.hour, typeId, cancelled ? "cancelled" : "booked", {
        bookedBy: e.id,
        summary: kind === "Mentoring" ? "Career development" : "Project review",
        ...(cancelled ? { cancelReason: "Rescheduled at the employee's request" } : {}),
      });
    }
  }

  // The admin's outreach diary: screening calls, offered but not listed to candidates.
  add("u-admin", 1, 10, "t-screening", "open");
  add("u-admin", 1, 15, "t-screening", "open");
  add("u-admin", 2, 11, "t-screening", "open");
  add("u-admin", 3, 14, "t-screening", "booked", {
    bookedBy: "sam@example.com",
    summary: "Screening call · outreach",
    outreach: { name: "Sam Whitfield", email: "sam@example.com", phone: "+44 7700 900456" },
  });

  // A few open windows so there is always something new to reserve.
  add("u-host-1", 1, 11, "t-mentoring", "open");
  add("u-host-1", 2, 15, "t-office", "open");
  add("u-host-1", 5, 9, "t-interview", "open");
  add("u-host-2", 1, 10, "t-office", "open");
  add("u-host-2", 3, 16, "t-interview", "open");
  add("u-host-2", 6, 13, "t-mentoring", "open");

  return {
    version: STATE_VERSION,
    users,
    slots,
    org: { ...DEFAULT_ORG, workDays: [...DEFAULT_ORG.workDays] },
  };
}

export function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === STATE_VERSION && Array.isArray(parsed.slots))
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
const newId = () => `s-${Date.now().toString(36)}-${(counter++).toString(36)}`;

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
 * A candidate reserves an open slot.
 * The admin may instead book it on a candidate's behalf — an outreach screening call —
 * which is the only way someone with no account yet is brought into the system.
 */
export function bookSlot(
  s: DemoState,
  userId: string,
  slotId: string,
  outreach?: OutreachContact,
): Slot {
  const me = findUser(s, userId);
  const slot = findSlot(s, slotId);
  if (slot.status !== "open") throw new RuleError("This slot is no longer available", 409);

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
    if (s.slots.some((x) => x.bookedBy === email || x.outreach?.email === email))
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

    slot.status = "booked";
    slot.bookedBy = guest.id;
    slot.outreach = { name, email, phone };
    slot.summary = "Screening call · candidate outreach";
    return slot;
  }

  if (me.role !== "guest") throw new RuleError("Only reserving participants can book");
  slot.status = "booked";
  slot.bookedBy = userId;
  return slot;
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

/** Only the owning host may cancel (pull out), with an optional reason. */
export function cancelSlot(s: DemoState, userId: string, slotId: string, reason?: string): Slot {
  const slot = findSlot(s, slotId);
  if (slot.hostId !== userId)
    throw new RuleError("Only the person offering this time can cancel it");
  if (slot.status === "cancelled") throw new RuleError("Already cancelled", 409);
  slot.status = "cancelled";
  const r = reason?.trim();
  if (r) slot.cancelReason = r;
  return slot;
}

/** What a given user sees. Hosts: their own slots. Candidates: open time plus their own appointments (cancelled ones included). */
/** The admin's own diary: screening calls for candidate outreach. Never listed to anyone else. */
export function isAdminDiary(s: DemoState, hostId: string): boolean {
  return s.users.find((u) => u.id === hostId)?.role === "admin";
}

export function visibleSlots(s: DemoState, userId: string): Slot[] {
  // Someone booked by email (an outreach candidate) has no account yet: give them only
  // the call they are personally on.
  const u = s.users.find((x) => x.id === userId) ?? s.users.find((x) => x.email === userId);
  if (!u) {
    // No account at all (e.g. a bare email): only the call recorded against it.
    const email = userId.trim().toLowerCase();
    return s.slots
      .filter((x) => x.outreach?.email === email)
      .sort((a, b) => a.start.localeCompare(b.start));
  }
  // The admin sees their own outreach diary; a candidate sees bookable time from the ordinary
  // hosts (never the admin's private diary), plus any call they are personally on.
  const list =
    u.role === "host" || u.role === "admin"
      ? s.slots.filter((x) => x.hostId === userId)
      : s.slots.filter(
          (x) =>
            x.bookedBy === u.id ||
            x.bookedBy === u.email ||
            x.outreach?.email === u.email ||
            (x.status === "open" && !isAdminDiary(s, x.hostId)),
        );
  return [...list].sort((a, b) => a.start.localeCompare(b.start));
}

/** One person's diary as the admin sees it: their own slots, oldest first. */
export function slotsForHost(s: DemoState, hostId: string): Slot[] {
  return s.slots.filter((x) => x.hostId === hostId).sort((a, b) => a.start.localeCompare(b.start));
}

/** Every booking a candidate holds, oldest first. */
export function slotsForGuest(s: DemoState, guestId: string): Slot[] {
  return s.slots
    .filter((x) => x.bookedBy === guestId)
    .sort((a, b) => a.start.localeCompare(b.start));
}
