import { describe, expect, it } from "vitest";
import {
  DEFAULT_ORG,
  DEMO_CREDENTIALS,
  DEMO_PASSWORD,
  DEFAULT_TYPES,
  bookForGuest,
  bookSlot,
  cancelSlot,
  effectiveWindow,
  offerSlot,
  releaseBooking,
  releaseAllUpcoming,
  rescheduleSlot,
  seedState,
  updateOrg,
  updateSettings,
  verifyPassword,
  visibleSlots,
  guestSlots,
  bookingsForGuest,
  bookingOf,
  canBook,
  confirmedBooking,
  cancellationsFor,
  slotsForHost,
  windowProblem,
  windowViolation,
  getSettings,
  type DemoState,
  type Slot,
} from "@/mocks/db";

/**
 * Two hosts, two candidates, one free slot and one held by guest-2 — both mentoring/office
 * hours, so guest-1 (an employee) may reserve the free one.
 */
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
      status: "open",
      typeId: "t-office",
    },
  ];
  const s: DemoState = {
    ...seedState(),
    slots,
    bookings: [
      {
        id: "b-taken",
        slotId: "s-taken",
        userId: "u-guest-2",
        status: "confirmed",
        createdAt: "2030-01-01T00:00:00.000Z",
      },
    ],
    cancellations: [],
    settings: {},
    org: { ...DEFAULT_ORG },
  };
  return s;
}

/** The same people and org window, but no slots: isolates the window rules from booking history. */
function emptyFixture(): DemoState {
  return { ...seedState(), slots: [], bookings: [], cancellations: [] };
}

describe("booking rules", () => {
  it("guest can reserve an open slot", () => {
    const booking = bookSlot(fixture(), "u-guest-1", "s-open");
    expect(booking.userId).toBe("u-guest-1");
    expect(booking.status).toBe("confirmed");
  });
  it("guest cannot reserve a slot someone already holds", () => {
    expect(() => bookSlot(fixture(), "u-guest-1", "s-taken")).toThrow(/no longer available/);
  });
  it("host cannot reserve time", () => {
    expect(() => bookSlot(fixture(), "u-host-1", "s-open")).toThrow();
  });
  it("guest cannot offer time", () => {
    expect(() =>
      offerSlot(seedState(), "u-guest-1", "2030-01-01T09:00:00Z", "2030-01-01T10:00:00Z"),
    ).toThrow();
  });
  it("only the owning host can reschedule a slot, and the booking stays with its guest", () => {
    const s = fixture();
    const to = ["2030-01-08T14:00:00Z", "2030-01-08T15:00:00Z"] as const;
    expect(() => rescheduleSlot(s, "u-guest-2", "s-taken", ...to)).toThrow();
    expect(() => rescheduleSlot(s, "u-host-2", "s-taken", ...to)).toThrow();
    rescheduleSlot(s, "u-host-1", "s-taken", ...to);
    expect(bookingOf(s, "u-guest-2", "s-taken")?.status).toBe("confirmed");
  });
  it("only the owning host can withdraw availability, reason optional", () => {
    expect(() => cancelSlot(fixture(), "u-guest-2", "s-taken")).toThrow();
    expect(cancelSlot(fixture(), "u-host-1", "s-open").cancelReason).toBeUndefined();
    expect(cancelSlot(fixture(), "u-host-1", "s-open", "Sick").cancelReason).toBe("Sick");
  });
  it("a candidate sees open time plus only their own appointments", () => {
    const s = fixture();
    // guest-2 holds s-taken; guest-1 may only see the free slot.
    expect(visibleSlots(s, "u-guest-2").map((x) => x.id)).toEqual(["s-open", "s-taken"]);
    expect(visibleSlots(s, "u-guest-1").map((x) => x.id)).toEqual(["s-open"]);
  });
});

describe("a candidate can cancel their own booking", () => {
  it("returns the time to the pool and keeps a record of who cancelled and why", () => {
    const s = fixture();
    releaseBooking(s, "u-guest-2", "b-taken", "Something came up");
    // The time is free again, so someone else in the pool can reserve it.
    expect(
      canBook(
        s,
        s.users.find((u) => u.id === "u-guest-1")!,
        s.slots[1]!,
      ),
    ).toBe(true);
    expect(confirmedBooking(s, "s-taken")).toBeUndefined();
    expect(bookSlot(s, "u-guest-1", "s-taken").userId).toBe("u-guest-1");
    // The record survives: the booking stays, cancelled, with a cancellation pointing at it.
    const cancelled = s.bookings.find((b) => b.id === "b-taken")!;
    expect(cancelled.status).toBe("cancelled");
    const record = cancellationsFor(s, "s-taken").find((c) => c.bookingId === "b-taken")!;
    expect(record).toMatchObject({
      by: "guest",
      userId: "u-guest-2",
      name: "Ben Okafor",
      scope: "booking",
      reason: "Something came up",
    });
  });

  it("keeps the cancellation on the candidate's own record after the slot is taken", () => {
    const s = fixture();
    releaseBooking(s, "u-guest-2", "b-taken", "Something came up");
    bookSlot(s, "u-guest-1", "s-taken");
    const mine = guestSlots(s, "u-guest-2").find((v) => v.slot.id === "s-taken")!;
    expect(mine.booking).toBeUndefined();
    expect(mine.cancelledBooking?.status).toBe("cancelled");
    expect(mine.cancelledReason).toBe("Something came up");
    expect(bookingsForGuest(s, "u-guest-2").some((b) => b.id === "b-taken")).toBe(true);
  });

  it("nobody else can cancel a booking they do not hold", () => {
    const s = fixture();
    expect(() => releaseBooking(s, "u-guest-1", "b-taken")).toThrow(/Only the person/);
    expect(() => releaseBooking(s, "u-host-1", "b-taken")).toThrow();
  });

  it("cannot cancel the same booking twice", () => {
    const s = fixture();
    releaseBooking(s, "u-guest-2", "b-taken");
    expect(() => releaseBooking(s, "u-guest-2", "b-taken")).toThrow(/Already cancelled/);
  });

  it("does not resurrect time the host has withdrawn", () => {
    const s = fixture();
    cancelSlot(s, "u-host-1", "s-taken", "Panel cancelled");
    // The host's withdrawal has already cancelled the booking and kept both records.
    expect(s.slots.find((x) => x.id === "s-taken")?.status).toBe("cancelled");
    expect(s.bookings.find((b) => b.id === "b-taken")?.status).toBe("cancelled");
    expect(
      cancellationsFor(s, "s-taken")
        .map((c) => c.scope)
        .sort(),
    ).toEqual(["availability", "booking"]);
    expect(() => releaseBooking(s, "u-guest-2", "b-taken")).toThrow(/Already cancelled/);
  });
});

describe("withdrawing from everything upcoming", () => {
  /** guest-4 holds three interviews, one of which is already in the past. */
  function loop(): DemoState {
    const s = seedState();
    const past = new Date(Date.now() - 86400000).toISOString();
    const later = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
    const mk = (id: string, start: string): Slot => ({
      id,
      hostId: "u-host-1",
      start,
      end: new Date(Date.parse(start) + 3600000).toISOString(),
      status: "open",
      typeId: "t-interview",
    });
    s.slots = [mk("s-past", past), mk("s-soon", later(2)), mk("s-later", later(9))];
    s.bookings = [
      { id: "b-past", slotId: "s-past", userId: "u-guest-4", status: "confirmed", createdAt: past },
      { id: "b-soon", slotId: "s-soon", userId: "u-guest-4", status: "confirmed", createdAt: past },
      {
        id: "b-later",
        slotId: "s-later",
        userId: "u-guest-4",
        status: "confirmed",
        createdAt: past,
      },
    ];
    s.cancellations = [];
    return s;
  }

  it("cancels every upcoming booking, giving all that time back", () => {
    const s = loop();
    const now = Date.now();
    const released = releaseAllUpcoming(s, "u-guest-4", "u-guest-4", "Took another offer", now);
    expect(released.map((b) => b.id).sort()).toEqual(["b-later", "b-soon"]);
    // The past appointment is history: it is left as it was.
    expect(s.bookings.find((b) => b.id === "b-past")?.status).toBe("confirmed");
    for (const id of ["s-soon", "s-later"]) expect(confirmedBooking(s, id)).toBeUndefined();
    // One record per booking, each pointing at its own booking and slot.
    const mine = s.cancellations.filter((c) => c.by === "guest");
    expect(mine).toHaveLength(2);
    expect(mine.map((c) => c.bookingId).sort()).toEqual(["b-later", "b-soon"]);
    expect(mine.every((c) => c.reason === "Took another offer")).toBe(true);
  });

  it("an admin can cancel a candidate's upcoming bookings on their behalf", () => {
    const s = loop();
    const released = releaseAllUpcoming(s, "u-admin", "u-guest-4", "Candidate withdrew");
    expect(released).toHaveLength(2);
    expect(s.cancellations.filter((c) => c.by === "admin")).toHaveLength(2);
    // Recorded against the candidate, so their own record still shows it.
    expect(bookingsForGuest(s, "u-guest-4").filter((b) => b.status === "cancelled")).toHaveLength(
      2,
    );
  });

  it("not just anyone can cancel someone else's upcoming bookings", () => {
    const s = loop();
    expect(() => releaseAllUpcoming(s, "u-guest-1", "u-guest-4")).toThrow(
      /Only an admin can cancel another person/,
    );
  });
});

describe("an admin can reserve time for an existing person", () => {
  function withInterview(): DemoState {
    const s = fixture();
    s.slots.push({
      id: "s-interview",
      hostId: "u-host-1",
      start: "2030-01-08T13:00:00Z",
      end: "2030-01-08T14:00:00Z",
      status: "open",
      typeId: "t-interview",
    });
    return s;
  }

  it("books a free slot onto the person's own diary, crediting the admin", () => {
    const s = withInterview();
    const booking = bookForGuest(s, "u-admin", "u-guest-4", "s-interview", "Interview · round 1");
    expect(booking).toMatchObject({
      userId: "u-guest-4",
      slotId: "s-interview",
      status: "confirmed",
      createdBy: "u-admin",
      summary: "Interview · round 1",
    });
    // It shows on their diary exactly as if they had booked it.
    expect(visibleSlots(s, "u-guest-4").map((x) => x.id)).toContain("s-interview");
    expect(confirmedBooking(s, "s-interview")?.userId).toBe("u-guest-4");
  });

  it("an admin can cancel what they booked later, like any other booking", () => {
    const s = withInterview();
    const booking = bookForGuest(s, "u-admin", "u-guest-4", "s-interview", "Interview · round 1");
    releaseBooking(s, "u-admin", booking.id, "Cancelled on their behalf");
    const record = cancellationsFor(s, "s-interview").find((c) => c.bookingId === booking.id)!;
    expect(record.by).toBe("admin");
    expect(confirmedBooking(s, "s-interview")).toBeUndefined();
  });

  it("still respects who the time is offered to", () => {
    const s = withInterview();
    // An employee cannot be put into an interview round.
    expect(() => bookForGuest(s, "u-admin", "u-guest-1", "s-interview", "Interview")).toThrow(
      /for interview candidates/,
    );
    // A candidate cannot be put into mentoring.
    expect(() => bookForGuest(s, "u-admin", "u-guest-4", "s-open", "Mentoring")).toThrow(
      /only book interview/,
    );
  });

  it("refuses a slot that is already held, or a person who is a not participant", () => {
    const s = withInterview();
    expect(() => bookForGuest(s, "u-admin", "u-guest-4", "s-taken", "Interview")).toThrow(
      /no longer available/,
    );
    expect(() => bookForGuest(s, "u-admin", "u-host-2", "s-interview", "Interview")).toThrow(
      /Only reserving participants/,
    );
  });

  it("only an admin may reserve for someone else", () => {
    const s = withInterview();
    expect(() => bookForGuest(s, "u-guest-1", "u-guest-4", "s-interview", "Interview")).toThrow(
      /Only an admin/,
    );
  });

  it("requires saying what the time is for", () => {
    const s = withInterview();
    expect(() => bookForGuest(s, "u-admin", "u-guest-4", "s-interview", "  ")).toThrow(
      /what the time is for/,
    );
  });
});

describe("only the right audience can book a slot", () => {
  function withInterview(): DemoState {
    const s = fixture();
    s.slots.push({
      id: "s-interview",
      hostId: "u-host-1",
      start: "2030-01-08T13:00:00Z",
      end: "2030-01-08T14:00:00Z",
      status: "open",
      typeId: "t-interview",
    });
    return s;
  }

  it("an external candidate cannot book mentoring or office hours", () => {
    const s = withInterview();
    expect(() => bookSlot(s, "u-guest-4", "s-open")).toThrow(/only book interview time/);
    expect(() => bookSlot(s, "u-guest-4", "s-taken")).toThrow();
    expect(bookSlot(s, "u-guest-4", "s-interview").userId).toBe("u-guest-4");
  });

  it("an employee cannot book interview time", () => {
    const s = withInterview();
    expect(() => bookSlot(s, "u-guest-1", "s-interview")).toThrow(/for interview candidates/);
    expect(bookSlot(s, "u-guest-1", "s-open").userId).toBe("u-guest-1");
  });

  it("time offered to the wrong audience is not even listed to them", () => {
    const s = withInterview();
    // The candidate sees the interview they can take, never the employees' mentoring.
    expect(visibleSlots(s, "u-guest-4").map((x) => x.id)).toEqual(["s-interview"]);
    // The employee sees mentoring, never the interview.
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

    const theirs = bookingsForGuest(s, "u-guest-4");
    expect(theirs.length).toBeGreaterThan(0);
    expect(theirs.every((x) => x.userId === "u-guest-4")).toBe(true);
  });

  it("counts what is waiting, upcoming, lapsed and cancelled", () => {
    const s = seedState();
    const now = Date.now();
    expect(s.bookings.some((b) => b.status === "cancelled")).toBe(true);
    // The seed has free time to reserve and bookings still in the future.
    expect(s.slots.some((x) => x.status === "open")).toBe(true);
    expect(
      s.bookings.some(
        (b) =>
          b.status === "confirmed" &&
          Date.parse(s.slots.find((x) => x.id === b.slotId)!.start) > now,
      ),
    ).toBe(true);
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
    expect(booked.status).toBe("confirmed");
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
    expect(booked.userId).toBe(added.id);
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
