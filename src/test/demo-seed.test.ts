import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  STATE_VERSION,
  blankState,
  cancellationsFor,
  confirmedBooking,
  seedState,
  windowProblem,
} from "@/mocks/db";
import { dayKey } from "@/lib/time";

describe("demo seed", () => {
  const state = seedState();

  it("has an admin whose real-looking address is admin@example.com", () => {
    expect(state.users.find((u) => u.role === "admin")?.email).toBe("admin@example.com");
  });

  it("has candidates from Vietnam, the UK, Germany, France, Italy and Estonia", () => {
    const places = new Set(state.users.filter((u) => u.role === "guest").map((u) => u.location));
    for (const country of ["Vietnam", "United Kingdom", "Germany", "France", "Italy", "Estonia"]) {
      expect(places.has(country)).toBe(true);
    }
  });

  it("only ever books or offers weekday time", () => {
    for (const slot of state.slots) {
      const weekday = new Date(`${dayKey(slot.start, "UTC")}T00:00:00Z`).getUTCDay();
      expect([0, 6]).not.toContain(weekday);
    }
  });

  it("never lands outside the 9–5 organisation window", () => {
    for (const slot of state.slots) {
      // Same rules the calendar greys out and the API enforces.
      const problem = windowProblem(
        { minNoticeDays: 0, types: [], workStart: "00:00", workEnd: "24:00" },
        slot.start,
        slot.end,
        Date.parse("2000-01-01T00:00:00Z"),
        state.org,
      );
      expect(problem).toBeNull();
    }
  });

  it("every guest has a booking of their own, live or cancelled", () => {
    const guests = state.users.filter((u) => u.role === "guest").map((u) => u.id);
    for (const id of guests) {
      expect(state.bookings.some((b) => b.userId === id)).toBe(true);
    }
  });

  it("never leaves a slot with more than one confirmed booking", () => {
    for (const slot of state.slots) {
      const confirmed = state.bookings.filter(
        (b) => b.slotId === slot.id && b.status === "confirmed",
      );
      expect(confirmed.length).toBeLessThanOrEqual(1);
    }
  });

  it("employees only book mentoring or office hours, never interviews", () => {
    // The employees are the guests whose position names a role rather than "Candidate".
    const employees = state.users.filter(
      (u) => u.role === "guest" && u.position.endsWith("Engineer"),
    );
    expect(employees.length).toBeGreaterThan(0);
    for (const e of employees) {
      const types = state.bookings
        .filter((b) => b.userId === e.id)
        .map((b) => state.slots.find((s) => s.id === b.slotId)?.typeId);
      expect(types).not.toContain("t-interview");
      expect(types.every((t) => t === "t-mentoring" || t === "t-office")).toBe(true);
    }
  });

  it("interview candidates only book interviews, each describing the round", () => {
    const candidates = state.users.filter(
      (u) => u.role === "guest" && u.position.endsWith("Candidate"),
    );
    expect(candidates.length).toBeGreaterThan(0);
    for (const c of candidates) {
      const mine = state.bookings.filter((b) => b.userId === c.id);
      expect(mine.length).toBeGreaterThan(0);
      for (const b of mine) {
        expect(state.slots.find((s) => s.id === b.slotId)?.typeId).toBe("t-interview");
        // Each round says which stage it is, so "Interviews" never appears bare.
        expect(b.summary).toMatch(/Interview · .+ \(round \d of \d\)/);
      }
    }
  });

  it("an interview loop's rounds are in order and weeks apart", () => {
    const mine = state.bookings
      .filter((b) => b.userId === "u-guest-4")
      .map((b) => ({ booking: b, slot: state.slots.find((s) => s.id === b.slotId)! }))
      .sort((a, b) => a.slot.start.localeCompare(b.slot.start));
    expect(mine.length).toBeGreaterThan(1);
    const rounds = mine.map((x) => Number(/round (\d)/.exec(x.booking.summary ?? "")?.[1]));
    expect(rounds).toEqual([...rounds].sort((a, b) => a - b));
    for (let i = 1; i < mine.length; i++) {
      const gapDays =
        (Date.parse(mine[i]!.slot.start) - Date.parse(mine[i - 1]!.slot.start)) / 86400000;
      expect(gapDays).toBeGreaterThanOrEqual(14);
    }
  });

  it("includes cancellations with a reason so the cancelled state is visible", () => {
    const cancelled = state.cancellations;
    expect(cancelled.length).toBeGreaterThan(0);
    expect(cancelled.every((c) => !!c.reason)).toBe(true);
    // Each points at a real booking and a real slot, and the booking agrees it was cancelled.
    for (const c of cancelled) {
      expect(state.slots.some((s) => s.id === c.slotId)).toBe(true);
      expect(c.bookingId).toBeTruthy();
      expect(state.bookings.find((b) => b.id === c.bookingId)?.status).toBe("cancelled");
      expect(cancellationsFor(state, c.slotId)).toContainEqual(c);
    }
  });

  it("a cancelled booking's slot is free again unless the host withdrew it", () => {
    for (const c of state.cancellations.filter((x) => x.scope === "booking")) {
      const slot = state.slots.find((s) => s.id === c.slotId)!;
      expect(confirmedBooking(state, slot.id)).toBeUndefined();
      // A guest giving up returns the time; a host pulling the window withdraws it too.
      expect(slot.status).toBe(c.by === "host" ? "cancelled" : "open");
    }
  });

  it("includes past screening calls for the admin, so the overview has history", () => {
    const past = state.slots.filter(
      (s) => s.hostId === "u-admin" && Date.parse(s.end) < Date.now(),
    );
    expect(past.length).toBeGreaterThanOrEqual(3);
    const heldEarlier = state.bookings.filter(
      (b) => past.some((s) => s.id === b.slotId) && b.status === "confirmed",
    );
    // Some already happened, and one was given up.
    expect(heldEarlier.length).toBeGreaterThan(0);
    expect(
      state.bookings.some((b) => past.some((s) => s.id === b.slotId) && b.status === "cancelled"),
    ).toBe(true);
    // Screening is outreach, before someone is in the system: the person is on the booking,
    // not an interview candidate who should only ever hold interview rounds.
    for (const b of heldEarlier) expect(b.outreach).toBeTruthy();
    // And some offered time simply went by untaken.
    expect(past.some((s) => !state.bookings.some((b) => b.slotId === s.id))).toBe(true);
  });

  it("includes past appointments for the hosts too, not just the future", () => {
    expect(state.slots.some((s) => s.hostId !== "u-admin" && Date.parse(s.end) < Date.now())).toBe(
      true,
    );
  });

  it("leaves open windows to reserve", () => {
    expect(state.slots.some((s) => s.status === "open")).toBe(true);
  });
});

describe("blank example state", () => {
  it("has the admin and the people offering time, but no slots", () => {
    const blank = blankState();
    expect(blank.slots).toEqual([]);
    expect(blank.users.map((u) => u.role).sort()).toEqual(["admin", "host", "host"]);
  });

  it("public/empty-state.json is loadable as demo state", () => {
    const raw = readFileSync(resolve(__dirname, "../../public/empty-state.json"), "utf8");
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(STATE_VERSION);
    expect(parsed.slots).toEqual([]);
    expect(parsed.users.find((u: { role: string }) => u.role === "admin")?.email).toBe(
      "admin@example.com",
    );
    // Importing it must be allowed by the /api/state validator's shape check.
    expect(Array.isArray(parsed.users) && Array.isArray(parsed.slots)).toBe(true);
  });
});
