import { describe, expect, it } from "vitest";
import { DEFAULT_TYPES, bookSlot, cancelSlot, offerSlot, rescheduleSlot, seedState, updateSettings, visibleSlots } from "@/mocks/db";

describe("booking rules", () => {
  it("guest can reserve an open slot", () => {
    const s = seedState();
    expect(bookSlot(s, "u-guest-1", "s-1").bookedBy).toBe("u-guest-1");
  });
  it("guest cannot reserve an already booked slot", () => {
    expect(() => bookSlot(seedState(), "u-guest-1", "s-2")).toThrow();
  });
  it("host cannot reserve time", () => {
    expect(() => bookSlot(seedState(), "u-host-1", "s-1")).toThrow();
  });
  it("guest cannot offer time", () => {
    expect(() => offerSlot(seedState(), "u-guest-1", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z")).toThrow();
  });
  it("only the owning host can reschedule a booked slot, and the booking is kept", () => {
    const s = seedState();
    expect(() => rescheduleSlot(s, "u-guest-2", "s-2", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z")).toThrow();
    expect(() => rescheduleSlot(s, "u-host-2", "s-2", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z")).toThrow();
    const moved = rescheduleSlot(s, "u-host-1", "s-2", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z");
    expect(moved.bookedBy).toBe("u-guest-2");
  });
  it("only the owning host can cancel, reason optional", () => {
    const s = seedState();
    expect(() => cancelSlot(s, "u-guest-2", "s-2")).toThrow();
    expect(cancelSlot(s, "u-host-1", "s-2").cancelReason).toBeUndefined();
    expect(cancelSlot(s, "u-host-1", "s-1", "Sick").cancelReason).toBe("Sick");
  });
  it("guest still sees their own cancelled booking", () => {
    const s = seedState();
    cancelSlot(s, "u-host-1", "s-2");
    expect(visibleSlots(s, "u-guest-2").some((x) => x.id === "s-2")).toBe(true);
    expect(visibleSlots(s, "u-guest-1").some((x) => x.id === "s-2")).toBe(false);
  });
});

describe("availability rules", () => {
  const now = Date.parse("2030-01-07T08:00:00Z"); // Monday
  it("cannot add availability sooner than the days-out setting", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 2, types: DEFAULT_TYPES });
    expect(() => offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now)).toThrow();
    expect(offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-office", now).status).toBe("open");
  });
  it("days out defaults to 0: any future time, never the past", () => {
    const s = seedState();
    expect(() => offerSlot(s, "u-host-1", "2030-01-07T07:00:00Z", "2030-01-07T07:30:00Z", "t-office", now)).toThrow();
    expect(offerSlot(s, "u-host-1", "2030-01-07T09:00:00Z", "2030-01-07T10:00:00Z", "t-office", now).status).toBe("open");
  });
  it("days out cannot be negative", () => {
    expect(() => updateSettings(seedState(), "u-host-1", { minNoticeDays: -1, types: DEFAULT_TYPES })).toThrow();
  });
  it("soft cap above hard cap is rejected", () => {
    expect(() => updateSettings(seedState(), "u-host-1", { minNoticeDays: 0, types: [{ id: "a", name: "A", color: "#000000", softHours: 5, hardHours: 2 }] })).toThrow();
  });
  it("a soft cap alone never blocks", () => {
    const s = seedState(); // Office hours: soft 5h, no hard cap
    offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T15:00:00Z", "t-office", now);
    expect(offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-office", now).status).toBe("open");
  });
  it("cannot exceed a type's weekly hard cap", () => {
    const s = seedState(); // Mentoring hard cap = 3h/week
    offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T11:00:00Z", "t-mentoring", now);
    offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-mentoring", now);
    expect(() => offerSlot(s, "u-host-1", "2030-01-10T09:00:00Z", "2030-01-10T09:30:00Z", "t-mentoring", now)).toThrow();
    // next week has a fresh budget
    expect(offerSlot(s, "u-host-1", "2030-01-14T09:00:00Z", "2030-01-14T10:00:00Z", "t-mentoring", now).status).toBe("open");
  });
});

describe("availability window", () => {
  const now = Date.parse("2030-01-07T15:00:00Z"); // Monday afternoon
  it("days out counts from the start of the day, not the current hour", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 1, types: DEFAULT_TYPES });
    // Tuesday 09:00 is less than 24h after Monday 15:00, but it is 1 day out
    expect(offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now).status).toBe("open");
    expect(() => offerSlot(s, "u-host-1", "2030-01-07T16:00:00Z", "2030-01-07T17:00:00Z", "t-office", now)).toThrow();
  });
  it("availability must sit inside working hours", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, workStart: "10:00", workEnd: "12:00" });
    expect(() => offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now)).toThrow();
    expect(() => offerSlot(s, "u-host-1", "2030-01-08T11:30:00Z", "2030-01-08T12:30:00Z", "t-office", now)).toThrow();
    expect(offerSlot(s, "u-host-1", "2030-01-08T10:00:00Z", "2030-01-08T12:00:00Z", "t-office", now).status).toBe("open");
  });
  it("switched-off days can't be offered", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, workDays: [1, 3] }); // Mon, Wed
    expect(() => offerSlot(s, "u-host-1", "2030-01-08T10:00:00Z", "2030-01-08T11:00:00Z", "t-office", now)).toThrow(); // Tue
    expect(offerSlot(s, "u-host-1", "2030-01-09T10:00:00Z", "2030-01-09T11:00:00Z", "t-office", now).status).toBe("open");
  });
  it("working hours are read in the host's timezone", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, timezone: "America/New_York" });
    // 09:00 New York = 14:00 UTC in January
    expect(() => offerSlot(s, "u-host-1", "2030-01-08T13:00:00Z", "2030-01-08T14:00:00Z", "t-office", now)).toThrow();
    expect(offerSlot(s, "u-host-1", "2030-01-08T14:00:00Z", "2030-01-08T15:00:00Z", "t-office", now).status).toBe("open");
  });
  it("needs at least one day and hours that end after they start", () => {
    expect(() => updateSettings(seedState(), "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, workDays: [] })).toThrow();
    expect(() => updateSettings(seedState(), "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, workStart: "17:00", workEnd: "09:00" })).toThrow();
  });
});

describe("slot metadata", () => {
  const now = Date.parse("2030-01-07T08:00:00Z");
  it("stores UTC times plus the author's timezone and locale for debugging", () => {
    const s = seedState();
    const slot = offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now, { tz: "Europe/London", locale: "en-GB" });
    expect(slot.start).toBe("2030-01-08T09:00:00Z");
    expect(slot.meta).toEqual({ tz: "Europe/London", locale: "en-GB", createdAt: "2030-01-07T08:00:00.000Z" });
    const moved = rescheduleSlot(s, "u-host-1", slot.id, "2030-01-08T11:00:00Z", "2030-01-08T12:00:00Z", now + 60000, { tz: "Asia/Tokyo", locale: "ja-JP" });
    expect(moved.meta).toEqual({ tz: "Asia/Tokyo", locale: "ja-JP", createdAt: "2030-01-07T08:00:00.000Z", updatedAt: "2030-01-07T08:01:00.000Z" });
  });
});
