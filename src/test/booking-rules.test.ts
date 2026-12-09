import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORG,
  DEMO_CREDENTIALS,
  DEMO_PASSWORD,
  DEFAULT_TYPES,
  bookSlot,
  cancelSlot,
  effectiveWindow,
  offerSlot,
  rescheduleSlot,
  seedState,
  updateOrg,
  updateSettings,
  verifyPassword,
  visibleSlots,
  slotsForGuest,
  slotsForHost,
  windowProblem,
  windowViolation,
  getSettings,
  type DemoState,
  type Slot,
} from "@/mocks/db";

/** Two hosts, two candidates, one open and one booked slot in a weekday working window. */
function fixture(): DemoState {
  const slots: Slot[] = [
    {
      id: "s-open",
      hostId: "u-host-1",
      start: "2030-01-08T09:00:00Z",
      end: "2030-01-08T10:00:00Z",
      status: "open",
      typeId: "t-office",
    },
    {
      id: "s-taken",
      hostId: "u-host-1",
      start: "2030-01-08T11:00:00Z",
      end: "2030-01-08T12:00:00Z",
      status: "booked",
      bookedBy: "u-guest-2",
      typeId: "t-office",
    },
  ];
  return { ...seedState(), slots, settings: {}, org: { ...DEFAULT_ORG } };
}

/** The same people and org window, but no slots: isolates the window rules from booking history. */
function emptyFixture(): DemoState {
  return { ...seedState(), slots: [] };
}

describe("booking rules", () => {
  it("guest can reserve an open slot", () => {
    expect(bookSlot(fixture(), "u-guest-1", "s-open").bookedBy).toBe("u-guest-1");
  });
  it("guest cannot reserve an already booked slot", () => {
    expect(() => bookSlot(fixture(), "u-guest-1", "s-taken")).toThrow();
  });
  it("host cannot reserve time", () => {
    expect(() => bookSlot(fixture(), "u-host-1", "s-open")).toThrow();
  });
  it("guest cannot offer time", () => {
    expect(() =>
      offerSlot(seedState(), "u-guest-1", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"),
    ).toThrow();
  });
  it("only the owning host can reschedule a booked slot, and the booking is kept", () => {
    const s = fixture();
    const to = ["2030-01-08T14:00:00Z", "2030-01-08T15:00:00Z"] as const;
    expect(() => rescheduleSlot(s, "u-guest-2", "s-taken", ...to)).toThrow();
    expect(() => rescheduleSlot(s, "u-host-2", "s-taken", ...to)).toThrow();
    expect(rescheduleSlot(s, "u-host-1", "s-taken", ...to).bookedBy).toBe("u-guest-2");
  });
  it("only the owning host can cancel, reason optional", () => {
    const s = fixture();
    expect(() => cancelSlot(s, "u-guest-2", "s-taken")).toThrow();
    expect(cancelSlot(s, "u-host-1", "s-taken").cancelReason).toBeUndefined();
    expect(cancelSlot(s, "u-host-1", "s-open", "Sick").cancelReason).toBe("Sick");
  });
  it("a candidate sees open time plus only their own appointments", () => {
    const s = fixture();
    cancelSlot(s, "u-host-1", "s-taken");
    // Owned by guest-2: visible to them, including the cancellation.
    expect(visibleSlots(s, "u-guest-2").map((x) => x.id)).toEqual(["s-open", "s-taken"]);
    // Everyone else's booking is not theirs to see.
    expect(visibleSlots(s, "u-guest-1").map((x) => x.id)).toEqual(["s-open"]);
  });
});

describe("availability rules", () => {
  const now = Date.parse("2030-01-07T08:00:00Z"); // Monday
  it("cannot add availability sooner than the days-out setting", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 2, types: DEFAULT_TYPES });
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now),
    ).toThrow();
    expect(
      offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("days out defaults to 0: any future time, never the past", () => {
    const s = seedState();
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-07T07:00:00Z", "2030-01-07T07:30:00Z", "t-office", now),
    ).toThrow();
    expect(
      offerSlot(s, "u-host-1", "2030-01-07T09:00:00Z", "2030-01-07T10:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("days out cannot be negative", () => {
    expect(() =>
      updateSettings(seedState(), "u-host-1", { minNoticeDays: -1, types: DEFAULT_TYPES }),
    ).toThrow();
  });
  it("soft cap above hard cap is rejected", () => {
    expect(() =>
      updateSettings(seedState(), "u-host-1", {
        minNoticeDays: 0,
        types: [{ id: "a", name: "A", color: "#000000", softHours: 5, hardHours: 2 }],
      }),
    ).toThrow();
  });
  it("a soft cap alone never blocks", () => {
    const s = seedState(); // Office hours: soft 5h, no hard cap
    offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T15:00:00Z", "t-office", now);
    expect(
      offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("cannot exceed a type's weekly hard cap", () => {
    const s = seedState(); // Mentoring hard cap = 3h/week
    offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T11:00:00Z", "t-mentoring", now);
    offerSlot(s, "u-host-1", "2030-01-09T09:00:00Z", "2030-01-09T10:00:00Z", "t-mentoring", now);
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-10T09:00:00Z", "2030-01-10T09:30:00Z", "t-mentoring", now),
    ).toThrow();
    // next week has a fresh budget
    expect(
      offerSlot(s, "u-host-1", "2030-01-14T09:00:00Z", "2030-01-14T10:00:00Z", "t-mentoring", now)
        .status,
    ).toBe("open");
  });
});

describe("availability window", () => {
  const now = Date.parse("2030-01-07T15:00:00Z"); // Monday afternoon
  it("days out counts from the start of the day, not the current hour", () => {
    const s = seedState();
    updateSettings(s, "u-host-1", { minNoticeDays: 1, types: DEFAULT_TYPES });
    // Tuesday 09:00 is less than 24h after Monday 15:00, but it is 1 day out
    expect(
      offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-07T16:00:00Z", "2030-01-07T17:00:00Z", "t-office", now),
    ).toThrow();
  });
  it("availability must sit inside working hours", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", {
      minNoticeDays: 0,
      types: DEFAULT_TYPES,
      workStart: "10:00",
      workEnd: "12:00",
    });
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now),
    ).toThrow();
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T11:30:00Z", "2030-01-08T12:30:00Z", "t-office", now),
    ).toThrow();
    expect(
      offerSlot(s, "u-host-1", "2030-01-08T10:00:00Z", "2030-01-08T12:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("switched-off days can't be offered", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, workDays: [1, 3] }); // Mon, Wed
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T10:00:00Z", "2030-01-08T11:00:00Z", "t-office", now),
    ).toThrow(); // Tue
    expect(
      offerSlot(s, "u-host-1", "2030-01-09T10:00:00Z", "2030-01-09T11:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("working hours are read in the host's timezone", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", {
      minNoticeDays: 0,
      types: DEFAULT_TYPES,
      timezone: "America/New_York",
    });
    // 09:00 New York = 14:00 UTC in January
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T13:00:00Z", "2030-01-08T14:00:00Z", "t-office", now),
    ).toThrow();
    expect(
      offerSlot(s, "u-host-1", "2030-01-08T14:00:00Z", "2030-01-08T15:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });
  it("needs at least one day and hours that end after they start", () => {
    expect(() =>
      updateSettings(emptyFixture(), "u-host-1", {
        minNoticeDays: 0,
        types: DEFAULT_TYPES,
        workDays: [],
      }),
    ).toThrow();
    expect(() =>
      updateSettings(emptyFixture(), "u-host-1", {
        minNoticeDays: 0,
        types: DEFAULT_TYPES,
        workStart: "17:00",
        workEnd: "09:00",
      }),
    ).toThrow();
  });
});

describe("slot metadata", () => {
  const now = Date.parse("2030-01-07T08:00:00Z");
  it("stores UTC times plus the author's timezone and locale for debugging", () => {
    const s = seedState();
    const slot = offerSlot(
      s,
      "u-host-1",
      "2030-01-08T09:00:00Z",
      "2030-01-08T10:00:00Z",
      "t-office",
      now,
      { tz: "Europe/London", locale: "en-GB" },
    );
    expect(slot.start).toBe("2030-01-08T09:00:00Z");
    expect(slot.meta).toEqual({
      tz: "Europe/London",
      locale: "en-GB",
      createdAt: "2030-01-07T08:00:00.000Z",
    });
    const moved = rescheduleSlot(
      s,
      "u-host-1",
      slot.id,
      "2030-01-08T11:00:00Z",
      "2030-01-08T12:00:00Z",
      now + 60000,
      { tz: "Asia/Tokyo", locale: "ja-JP" },
    );
    expect(moved.meta).toEqual({
      tz: "Asia/Tokyo",
      locale: "ja-JP",
      createdAt: "2030-01-07T08:00:00.000Z",
      updatedAt: "2030-01-07T08:01:00.000Z",
    });
  });
});

describe("organisation window", () => {
  const now = Date.parse("2030-01-07T08:00:00Z"); // Monday
  const personal = { minNoticeDays: 0, types: DEFAULT_TYPES };

  it("defaults to 9–5, Monday to Friday for everyone", () => {
    const s = seedState();
    expect(s.org).toEqual({ workStart: "09:00", workEnd: "17:00", workDays: [1, 2, 3, 4, 5] });
    expect(effectiveWindow(personal)).toEqual({
      workStart: "09:00",
      workEnd: "17:00",
      workDays: [1, 2, 3, 4, 5],
    });
  });

  it("people can narrow their own days and hours but never widen the org window", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", {
      ...personal,
      workStart: "08:00",
      workEnd: "19:00",
      workDays: [1, 2, 3, 4, 5, 6],
    });
    expect(effectiveWindow(s.settings!["u-host-1"]!, s.org)).toEqual({
      workStart: "09:00",
      workEnd: "17:00",
      workDays: [1, 2, 3, 4, 5],
    });
    updateSettings(s, "u-host-2", {
      ...personal,
      workStart: "10:00",
      workEnd: "12:00",
      workDays: [2, 4],
    });
    expect(effectiveWindow(s.settings!["u-host-2"]!, s.org)).toEqual({
      workStart: "10:00",
      workEnd: "12:00",
      workDays: [2, 4],
    });
  });

  it("weekend availability is refused even if a person asks for it", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", { ...personal, workDays: [0, 6] });
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-12T10:00:00Z", "2030-01-12T11:00:00Z", "t-office", now),
    ).toThrow(); // Saturday
    expect(
      windowProblem(
        { ...personal, workDays: [0, 6] },
        "2030-01-12T10:00:00Z",
        "2030-01-12T11:00:00Z",
        now,
        s.org,
      ),
    ).toMatch(/working days/);
  });

  it("hours outside the org window are refused even when personal settings are wider", () => {
    const s = emptyFixture();
    updateSettings(s, "u-host-1", { ...personal, workStart: "07:00", workEnd: "20:00" });
    // 08:00 is inside the person's window but before the org's 09:00.
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T08:00:00Z", "2030-01-08T09:00:00Z", "t-office", now),
    ).toThrow();
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-08T17:00:00Z", "2030-01-08T18:00:00Z", "t-office", now),
    ).toThrow();
    expect(
      offerSlot(s, "u-host-1", "2030-01-08T09:00:00Z", "2030-01-08T10:00:00Z", "t-office", now)
        .status,
    ).toBe("open");
  });

  it("only an admin can change the organisation window", () => {
    const s = emptyFixture();
    expect(() => updateOrg(s, "u-host-1", DEFAULT_ORG)).toThrow();
    updateOrg(s, "u-admin", { workStart: "08:00", workEnd: "18:00", workDays: [1, 2, 3] });
    expect(s.org).toEqual({ workStart: "08:00", workEnd: "18:00", workDays: [1, 2, 3] });
  });

  it("turning a day off centrally also removes it from everyone's effective window", () => {
    const s = emptyFixture();
    updateOrg(s, "u-admin", { workStart: "09:00", workEnd: "17:00", workDays: [2, 3, 4] }); // Tue–Thu
    expect(() =>
      offerSlot(s, "u-host-1", "2030-01-07T10:00:00Z", "2030-01-07T11:00:00Z", "t-office", now),
    ).toThrow(); // Monday
    expect(
      offerSlot(s, "u-host-1", "2030-01-08T10:00:00Z", "2030-01-08T11:00:00Z", "t-office", now)
        .status,
    ).toBe("open"); // Tuesday
  });
});

describe("no booking is ever left outside working hours", () => {
  it("refuses a personal window that would strand an existing slot", () => {
    // Slots are Tuesday 8 Jan 2030 at 09:00 and 11:00.
    const narrowing = { minNoticeDays: 0, types: DEFAULT_TYPES };
    const s1 = fixture();
    // 09:00–10:00 no longer fits inside 10:00–12:00, so the change itself is refused.
    expect(() =>
      updateSettings(s1, "u-host-1", { ...narrowing, workStart: "10:00", workEnd: "12:00" }),
    ).toThrow(/outside the new window/);
    const s2 = fixture();
    // Turning Tuesday off would strand them too.
    expect(() => updateSettings(s2, "u-host-1", { ...narrowing, workDays: [4] })).toThrow(
      /outside the new window/,
    );
    const s3 = fixture();
    // A window that still contains them is fine.
    expect(
      updateSettings(s3, "u-host-1", { ...narrowing, workStart: "09:00", workEnd: "13:00" })
        .workStart,
    ).toBe("09:00");
  });

  it("refuses an org window that would strand anyone's slot", () => {
    const s = fixture();
    // Slots sit on Tuesday, so a Monday/Wednesday org window would strand them.
    expect(() =>
      updateOrg(s, "u-admin", { workStart: "09:00", workEnd: "17:00", workDays: [1, 3] }),
    ).toThrow(/outside this window/);
    expect(() =>
      updateOrg(s, "u-admin", { workStart: "12:00", workEnd: "17:00", workDays: [2] }),
    ).toThrow();
    // A window that still contains them is fine.
    expect(
      updateOrg(s, "u-admin", { workStart: "09:00", workEnd: "17:00", workDays: [2] }).workDays,
    ).toEqual([2]);
  });

  it("the seed contains no slot outside anyone's working hours", () => {
    const s = seedState();
    for (const slot of s.slots) {
      if (slot.status === "cancelled") continue;
      expect(windowViolation(getSettings(s, slot.hostId), slot.start, slot.end, s.org)).toBeNull();
    }
  });
});

describe("admin overview", () => {
  it("an admin's diary is only screening calls, and only theirs", () => {
    const s = seedState();
    const diary = visibleSlots(s, "u-admin");
    expect(diary.length).toBeGreaterThan(0);
    expect(diary.every((x) => x.hostId === "u-admin")).toBe(true);
    expect(diary.every((x) => x.typeId === "t-screening")).toBe(true);
  });

  it("exposes each host's and each guest's own diary", () => {
    const s = seedState();
    const mine = slotsForHost(s, "u-host-1");
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((x) => x.hostId === "u-host-1")).toBe(true);
    // Sorted for display.
    const starts = mine.map((x) => x.start);
    expect(starts).toEqual([...starts].sort((a, b) => a.localeCompare(b)));

    const theirs = slotsForGuest(s, "u-guest-4");
    expect(theirs.length).toBeGreaterThan(0);
    expect(theirs.every((x) => x.bookedBy === "u-guest-4")).toBe(true);
  });

  it("counts what is waiting, upcoming, lapsed and cancelled", () => {
    const s = seedState();
    const now = Date.now();
    const all = s.slots.filter((x) => !!x.bookedBy);
    expect(all.some((x) => x.status === "cancelled")).toBe(true);
    // The seed has open time to reserve and bookings still in the future.
    expect(s.slots.some((x) => x.status === "open")).toBe(true);
    expect(all.some((x) => x.status === "booked" && Date.parse(x.start) > now)).toBe(true);
  });
});

describe("admin outreach diary", () => {
  const contact = { name: "Ana Silva", email: "ana@example.com", phone: "+44 7700 900123" };

  function withScreeningSlot(): DemoState {
    const s = fixture();
    s.slots.push({
      id: "s-screen",
      hostId: "u-admin",
      start: "2030-01-09T10:00:00Z",
      end: "2030-01-09T11:00:00Z",
      status: "open",
      typeId: "t-screening",
    });
    return s;
  }

  it("the admin may offer time, so their screening diary can exist", () => {
    const s = withScreeningSlot();
    expect(slotsForHost(s, "u-admin").map((x) => x.id)).toEqual(["s-screen"]);
    expect(visibleSlots(s, "u-admin").map((x) => x.id)).toEqual(["s-screen"]);
  });

  it("candidates never see the admin's diary as bookable time", () => {
    const s = withScreeningSlot();
    const theirs = visibleSlots(s, "u-guest-1").map((x) => x.id);
    expect(theirs).not.toContain("s-screen");
  });

  it("only the admin can book a slot for someone else, and it records their contact details", () => {
    const s = withScreeningSlot();
    expect(() => bookSlot(s, "u-guest-1", "s-screen", contact)).toThrow(/Only an admin/);
    const booked = bookSlot(s, "u-admin", "s-screen", contact);
    expect(booked.status).toBe("booked");
    expect(booked.outreach).toEqual({
      name: "Ana Silva",
      email: "ana@example.com",
      phone: "+44 7700 900123",
    });
  });

  it("refuses outreach without a usable name, email or phone", () => {
    const s = withScreeningSlot();
    expect(() => bookSlot(s, "u-admin", "s-screen", { ...contact, name: " " })).toThrow(/name/);
    expect(() => bookSlot(s, "u-admin", "s-screen", { ...contact, email: "nope" })).toThrow(
      /email/,
    );
    expect(() => bookSlot(s, "u-admin", "s-screen", { ...contact, phone: "x" })).toThrow(/phone/);
  });

  it("the candidate whose call it is can still see it", () => {
    const s = withScreeningSlot();
    bookSlot(s, "u-admin", "s-screen", contact);
    // She sees the call she is on, plus ordinary bookable time from the hosts — never the
    // admin's other screening slots.
    const hers = visibleSlots(s, "ana@example.com").map((x) => x.id);
    expect(hers).toContain("s-screen");
    expect(hers).toContain("s-open");
    // But it is not offered to any other candidate.
    expect(visibleSlots(s, "u-guest-1").map((x) => x.id)).not.toContain("s-screen");
  });

  it("an admin's default availability is screening calls", () => {
    const s = seedState();
    expect(getSettings(s, "u-admin").types.map((t) => t.id)).toEqual(["t-screening"]);
    expect(getSettings(s, "u-host-1").types.map((t) => t.id)).toEqual([
      "t-mentoring",
      "t-interview",
      "t-office",
    ]);
  });
});

describe("outreach brings a candidate into the system", () => {
  const contact = { name: "Ana Silva", email: "ana@example.com", phone: "+44 7700 900123" };
  function screening() {
    const s = fixture();
    s.slots.push({
      id: "s-screen",
      hostId: "u-admin",
      start: "2030-01-09T10:00:00Z",
      end: "2030-01-09T11:00:00Z",
      status: "open",
      typeId: "t-screening",
    });
    return s;
  }

  it("adds a new candidate account the admin can then see", () => {
    const s = screening();
    const before = s.users.length;
    const booked = bookSlot(s, "u-admin", "s-screen", contact);

    expect(s.users.length).toBe(before + 1);
    const added = s.users.find((u) => u.email === "ana@example.com")!;
    expect(added).toMatchObject({
      name: "Ana Silva",
      email: "ana@example.com",
      phone: "+44 7700 900123",
      role: "guest",
      kind: "candidate",
    });
    // The booking now belongs to that account, not to a bare email.
    expect(booked.bookedBy).toBe(added.id);
    expect(visibleSlots(s, added.id).map((x) => x.id)).toContain("s-screen");
  });

  it("gives the new candidate a demo credential so they can sign in", () => {
    const s = screening();
    bookSlot(s, "u-admin", "s-screen", contact);
    const added = s.users.find((u) => u.email === "ana@example.com")!;
    const cred = DEMO_CREDENTIALS.find((c) => c.userId === added.id);
    expect(cred?.password).toBe(DEMO_PASSWORD);
    expect(verifyPassword(s.users, "ana@example.com", DEMO_PASSWORD)).toMatchObject({
      user: { id: added.id },
    });
  });

  it("generates a unique id even when the email local part is already taken", () => {
    const s = screening();
    // u-guest-1 is minh.anh@time-coordinator.demo; reuse that local part on another domain.
    bookSlot(s, "u-admin", "s-screen", { ...contact, email: "minh.anh@example.com" });
    const added = s.users.find((u) => u.email === "minh.anh@example.com")!;
    expect(added.id).not.toBe("u-guest-1");
    expect(s.users.filter((u) => u.id === added.id)).toHaveLength(1);
  });

  it("reuses an existing account instead of creating a duplicate", () => {
    const s = screening();
    const before = s.users.length;
    bookSlot(s, "u-admin", "s-screen", { ...contact, email: "ben@time-coordinator.demo" });
    expect(s.users.length).toBe(before);
    expect(s.users.find((u) => u.email === "ben@time-coordinator.demo")?.phone).toBe(
      "+44 7700 900123",
    );
  });
});

describe("default slot length", () => {
  it("screening calls default to 15 minutes, other diaries to an hour", () => {
    const s = seedState();
    expect(getSettings(s, "u-admin").defaultMinutes).toBe(15);
    expect(getSettings(s, "u-host-1").defaultMinutes).toBe(60);
  });

  it("each person can change their own default, and it is validated", () => {
    const s = emptyFixture();
    const saved = updateSettings(s, "u-host-1", {
      minNoticeDays: 0,
      types: DEFAULT_TYPES,
      defaultMinutes: 30,
    });
    expect(saved.defaultMinutes).toBe(30);
    // Theirs only: the other person is untouched.
    expect(getSettings(s, "u-host-2").defaultMinutes).toBe(60);
    expect(() =>
      updateSettings(s, "u-host-1", { minNoticeDays: 0, types: DEFAULT_TYPES, defaultMinutes: 1 }),
    ).toThrow(/between 5 and 1440/);
  });
});
