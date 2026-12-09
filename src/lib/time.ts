import type { Slot, User } from "@/mocks/db";

export const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function fmtDay(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}
export function fmtTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
export function dayKey(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
}

function tzOffsetMs(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - date.getTime();
}

/** "2026-12-03T09:30" in tz -> ISO UTC */
export function localInputToIso(value: string, tz: string) {
  const guess = new Date(`${value}:00Z`);
  const off = tzOffsetMs(guess, tz);
  return new Date(guess.getTime() - off).toISOString();
}
/** ISO UTC -> "2026-12-03T09:30" in tz */
export function isoToLocalInput(iso: string, tz: string) {
  const d = new Date(iso);
  const shifted = new Date(d.getTime() + tzOffsetMs(d, tz));
  return shifted.toISOString().slice(0, 16);
}

const icsDate = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function buildIcs(slot: Slot, host?: User, guest?: User) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//time-coordinator//Demo//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${slot.id}@time-coordinator.demo`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(slot.start)}`,
    `DTEND:${icsDate(slot.end)}`,
    `SUMMARY:${host ? `Session with ${host.name}` : "time-coordinator session"}`,
    host ? `ORGANIZER;CN=${host.name}:mailto:${host.email}` : "",
    guest ? `ATTENDEE;CN=${guest.name}:mailto:${guest.email}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// Calendar date-key helpers ("YYYY-MM-DD", calendar days in the chosen timezone).
const parseKey = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
export function addDays(key: string, n: number) {
  return new Date(parseKey(key) + n * 86400000).toISOString().slice(0, 10);
}
export function addMonths(key: string, n: number) {
  const d = new Date(parseKey(key));
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
/** Monday of the week containing key. */
export function weekStartKey(key: string) {
  const dow = (new Date(parseKey(key)).getUTCDay() + 6) % 7;
  return addDays(key, -dow);
}
export function todayKey(tz: string) {
  return dayKey(new Date().toISOString(), tz);
}
/** Minutes since local midnight in tz. */
export function minutesOfDay(iso: string, tz: string) {
  const t = isoToLocalInput(iso, tz).slice(11, 16);
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
}
export function fmtKey(key: string, opts: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(
    new Date(parseKey(key)),
  );
}
