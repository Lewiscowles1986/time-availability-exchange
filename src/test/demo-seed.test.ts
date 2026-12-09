import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STATE_VERSION, blankState, seedState, windowProblem } from "@/mocks/db";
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

  it("every guest has a booked (or cancelled) appointment of their own", () => {
    const guests = state.users.filter((u) => u.role === "guest").map((u) => u.id);
    for (const id of guests) {
      expect(state.slots.some((s) => s.bookedBy === id)).toBe(true);
    }
  });

  it("employees only book mentoring or office hours, never interviews", () => {
    // The employees are the guests whose position names a role rather than "Candidate".
    const employees = state.users.filter(
      (u) => u.role === "guest" && u.position.endsWith("Engineer"),
    );
    expect(employees.length).toBeGreaterThan(0);
    for (const e of employees) {
      const types = state.slots.filter((s) => s.bookedBy === e.id).map((s) => s.typeId);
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
      const mine = state.slots.filter((s) => s.bookedBy === c.id);
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((s) => s.typeId === "t-interview")).toBe(true);
      // Each round says which stage it is, so "Interviews" never appears bare.
      for (const s of mine) expect(s.summary).toMatch(/Interview · .+ \(round \d of \d\)/);
    }
  });

  it("an interview loop's rounds are in order and weeks apart", () => {
    const candidate = state.slots
      .filter((s) => s.bookedBy === "u-guest-4")
      .sort((a, b) => a.start.localeCompare(b.start));
    expect(candidate.length).toBeGreaterThan(1);
    const rounds = candidate.map((s) => Number(/round (\d)/.exec(s.summary ?? "")?.[1]));
    expect(rounds).toEqual([...rounds].sort((a, b) => a - b));
    for (let i = 1; i < candidate.length; i++) {
      const gapDays =
        (Date.parse(candidate[i]!.start) - Date.parse(candidate[i - 1]!.start)) / 86400000;
      expect(gapDays).toBeGreaterThanOrEqual(14);
    }
  });

  it("includes cancellations with a reason so the cancelled state is visible", () => {
    const cancelled = state.slots.filter((s) => s.status === "cancelled");
    expect(cancelled.length).toBeGreaterThan(0);
    expect(cancelled.every((s) => !!s.cancelReason)).toBe(true);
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
