// Demo "database": pure rule functions over a JSON state, persisted in localStorage.
import { storageKey } from "@/lib/storage";
import { addDays, dayKey, isoToLocalInput, localInputToIso } from "@/lib/time";
export type Role = "host" | "guest";
export interface User {
  id: string;
  name: string;
  email: string;
  position: string;
  role: Role;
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
}
export const DEFAULT_WORK = { timezone: "UTC", workStart: "09:00", workEnd: "17:00", workDays: [1, 2, 3, 4, 5] };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Earliest allowed start: midnight (host timezone) n days from today, never before now. */
export function earliestStart(cfg: HostSettings, now: number): number {
  const tz = cfg.timezone ?? DEFAULT_WORK.timezone;
  const key = addDays(dayKey(new Date(now).toISOString(), tz), cfg.minNoticeDays);
  return Math.max(now, Date.parse(localInputToIso(`${key}T00:00`, tz)));
}
/** Why a start/end can't be offered under the host's window settings, or null when fine. */
export function windowProblem(cfg: HostSettings, start: string, end: string, now: number): string | null {
  const tz = cfg.timezone ?? DEFAULT_WORK.timezone;
  if (Date.parse(start) < earliestStart(cfg, now))
    return cfg.minNoticeDays === 0 ? "Availability can't be in the past" : `Availability must be at least ${cfg.minNoticeDays} day(s) out`;
  const a = isoToLocalInput(start, tz);
  const b = isoToLocalInput(end, tz);
  const day = new Date(`${a.slice(0, 10)}T00:00:00Z`).getUTCDay();
  if (!(cfg.workDays ?? DEFAULT_WORK.workDays).includes(day)) return "That day is switched off in your settings";
  const ws = mins(cfg.workStart ?? DEFAULT_WORK.workStart);
  const we = mins(cfg.workEnd ?? DEFAULT_WORK.workEnd);
  const sm = mins(a.slice(11, 16));
  const em = b.slice(0, 10) === a.slice(0, 10) ? mins(b.slice(11, 16)) : b.slice(11, 16) === "00:00" && we === 1440 ? 1440 : Infinity;
  if (sm < ws || em > we) return `Availability must be within working hours (${cfg.workStart ?? DEFAULT_WORK.workStart}–${cfg.workEnd ?? DEFAULT_WORK.workEnd})`;
  return null;
}
export interface DemoState {
  version: 1;
  users: User[];
  slots: Slot[];
  settings?: Record<string, HostSettings>;
}

export const DEFAULT_TYPES: AvailabilityType[] = [
  { id: "t-mentoring", name: "Mentoring", color: "#c2410c", softHours: 2, hardHours: 3 },
  { id: "t-interview", name: "Interviews", color: "#2563eb", hardHours: 4 },
  { id: "t-office", name: "Office hours", color: "#15803d", softHours: 5 },
];
export function getSettings(s: DemoState, userId: string): HostSettings {
  return s.settings?.[userId] ?? { minNoticeDays: 0, types: DEFAULT_TYPES.map((t) => ({ ...t })), ...DEFAULT_WORK, workDays: [...DEFAULT_WORK.workDays] };
}
export function updateSettings(s: DemoState, userId: string, next: HostSettings): HostSettings {
  if (findUser(s, userId).role !== "host") throw new RuleError("Only people offering time have availability settings");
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
    if (soft !== undefined && hard !== undefined && soft > hard) throw new RuleError(`${name}: soft cap can't be above the hard cap`, 400);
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
  if (!HHMM.test(workStart) || !HHMM.test(workEnd)) throw new RuleError("Working hours must be times like 09:00", 400);
  if (mins(workStart) >= mins(workEnd)) throw new RuleError("Working hours must end after they start", 400);
  const workDays = [...new Set((next.workDays ?? DEFAULT_WORK.workDays).map(Number))].filter((d) => d >= 0 && d <= 6).sort();
  if (!workDays.length) throw new RuleError("Turn on at least one day of the week", 400);
  const out: HostSettings = { minNoticeDays: n, types, timezone: next.timezone || DEFAULT_WORK.timezone, workStart, workEnd, workDays };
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
export function hoursUsed(s: DemoState, hostId: string, typeId: string, iso: string, ignoreId?: string): number {
  const w = weekStartUtc(iso);
  return s.slots
    .filter((x) => x.hostId === hostId && x.typeId === typeId && x.status !== "cancelled" && x.id !== ignoreId && weekStartUtc(x.start) === w)
    .reduce((a, x) => a + (Date.parse(x.end) - Date.parse(x.start)) / 3600000, 0);
}
function checkAvailabilityRules(s: DemoState, hostId: string, start: string, end: string, typeId: string | undefined, now: number, ignoreId?: string) {
  const cfg = getSettings(s, hostId);
  const problem = windowProblem(cfg, start, end, now);
  if (problem) throw new RuleError(problem, 400);
  if (!typeId) return;
  const t = cfg.types.find((x) => x.id === typeId);
  if (!t) throw new RuleError("Unknown availability type", 400);
  const len = (Date.parse(end) - Date.parse(start)) / 3600000;
  if (t.hardHours !== undefined && hoursUsed(s, hostId, typeId, start, ignoreId) + len > t.hardHours + 1e-9)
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

function at(dayOffset: number, hour: number): string {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return d.toISOString();
}

export function seedState(): DemoState {
  const users: User[] = [
    { id: "u-host-1", name: "Maya Chen", email: "maya@time-coordinator.demo", position: "Principal Engineer", role: "host" },
    { id: "u-host-2", name: "Tomás Rivera", email: "tomas@time-coordinator.demo", position: "Design Lead", role: "host" },
    { id: "u-guest-1", name: "Priya Shah", email: "priya@time-coordinator.demo", position: "Product Manager", role: "guest" },
    { id: "u-guest-2", name: "Ben Okafor", email: "ben@time-coordinator.demo", position: "Junior Developer", role: "guest" },
  ];
  const slots: Slot[] = [
    { id: "s-1", hostId: "u-host-1", start: at(1, 9), end: at(1, 10), status: "open", typeId: "t-mentoring" },
    { id: "s-2", hostId: "u-host-1", start: at(1, 14), end: at(1, 15), status: "booked", bookedBy: "u-guest-2", typeId: "t-mentoring" },
    { id: "s-3", hostId: "u-host-1", start: at(2, 10), end: at(2, 11), status: "open", typeId: "t-office" },
    { id: "s-4", hostId: "u-host-2", start: at(1, 11), end: at(1, 12), status: "open", typeId: "t-interview" },
    { id: "s-5", hostId: "u-host-2", start: at(3, 15), end: at(3, 16), status: "booked", bookedBy: "u-guest-1", typeId: "t-mentoring" },
    { id: "s-6", hostId: "u-host-2", start: at(4, 13), end: at(4, 14), status: "open", typeId: "t-office" },
  ];
  return { version: 1, users, slots };
}

export function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === 1 && Array.isArray(parsed.slots)) return parsed;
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
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) throw new RuleError("End must be after start", 400);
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
export function offerSlot(s: DemoState, userId: string, start: string, end: string, typeId?: string, now = Date.now(), ctx?: ClientContext): Slot {
  if (findUser(s, userId).role !== "host") throw new RuleError("Only people offering time can add availability");
  validRange(start, end);
  checkAvailabilityRules(s, userId, start, end, typeId, now);
  if (overlaps(s, userId, start, end)) throw new RuleError("Overlaps another of your availability", 409);
  const slot: Slot = { id: newId(), hostId: userId, start, end, status: "open", ...(typeId ? { typeId } : {}), meta: metaFrom(ctx, now) };
  s.slots.push(slot);
  return slot;
}

/** Guest reserves an open slot. */
export function bookSlot(s: DemoState, userId: string, slotId: string): Slot {
  if (findUser(s, userId).role !== "guest") throw new RuleError("Only reserving participants can book");
  const slot = findSlot(s, slotId);
  if (slot.status !== "open") throw new RuleError("This slot is no longer available", 409);
  slot.status = "booked";
  slot.bookedBy = userId;
  return slot;
}

/** Only the host who owns the slot may move it. A booking stays with its guest. */
export function rescheduleSlot(s: DemoState, userId: string, slotId: string, start: string, end: string, now = Date.now(), ctx?: ClientContext): Slot {
  const slot = findSlot(s, slotId);
  if (slot.hostId !== userId) throw new RuleError("Only the person offering this time can reschedule it");
  if (slot.status === "cancelled") throw new RuleError("Cancelled slots cannot be rescheduled", 409);
  validRange(start, end);
  checkAvailabilityRules(s, userId, start, end, slot.typeId, now, slotId);
  if (overlaps(s, userId, start, end, slotId)) throw new RuleError("Overlaps another of your availability", 409);
  slot.rescheduledFrom = slot.start;
  slot.start = start;
  slot.end = end;
  slot.meta = metaFrom(ctx, now, slot.meta ?? metaFrom(undefined, now));
  return slot;
}

/** Only the owning host may cancel (pull out), with an optional reason. */
export function cancelSlot(s: DemoState, userId: string, slotId: string, reason?: string): Slot {
  const slot = findSlot(s, slotId);
  if (slot.hostId !== userId) throw new RuleError("Only the person offering this time can cancel it");
  if (slot.status === "cancelled") throw new RuleError("Already cancelled", 409);
  slot.status = "cancelled";
  const r = reason?.trim();
  if (r) slot.cancelReason = r;
  return slot;
}

/** What a given user sees. Hosts: their own slots. Guests: all non-cancelled slots plus their own cancelled bookings. */
export function visibleSlots(s: DemoState, userId: string): Slot[] {
  const u = findUser(s, userId);
  const list =
    u.role === "host"
      ? s.slots.filter((x) => x.hostId === userId)
      : s.slots.filter((x) => x.status !== "cancelled" || x.bookedBy === userId);
  return [...list].sort((a, b) => a.start.localeCompare(b.start));
}
