import { useMemo } from "react";
import { CalendarClock, CalendarX, Clock, Inbox, PhoneCall, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Slot, User } from "@/mocks/db";
import { useAdminOverview } from "@/lib/api";
import { fmtDay, fmtTime } from "@/lib/time";

/**
 * The admin's landing page. An admin has no diary of their own — they watch the queue:
 * who is waiting for a slot, and which of the offered time has already lapsed.
 */
export function AdminView({ onOpenDiary }: { onOpenDiary?: () => void } = {}) {
  const { data, isLoading } = useAdminOverview();
  const now = Date.now();

  const summary = useMemo(() => {
    const bookings = data?.bookings ?? [];
    const open = (data?.hosts ?? []).flatMap((h) => h.slots).filter((s) => s.status === "open");
    const screening = (data?.hosts ?? [])
      .filter((h) => h.host.role === "admin")
      .flatMap((h) => h.slots)
      .filter((s) => s.status === "open" && s.typeId === "t-screening");
    const upcoming = bookings.filter(
      (b) => Date.parse(b.slot.start) >= now && b.slot.status !== "cancelled",
    );
    const lapsed = bookings.filter(
      (b) => Date.parse(b.slot.end) < now && b.slot.status !== "cancelled",
    );
    const cancelled = bookings.filter((b) => b.slot.status === "cancelled");
    return { open, screening, upcoming, lapsed, cancelled };
  }, [data, now]);

  if (isLoading) return <p className="text-muted-foreground">Loading the overview…</p>;
  if (!data) return <p className="text-muted-foreground">Only an admin can see the overview.</p>;

  return (
    <div className="space-y-6">
      {/* Outreach is how a candidate with no account joins: the admin books a screening call. */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium text-accent-foreground">Bring a candidate in</p>
          <p className="text-sm text-accent-foreground/80">
            {summary.screening.length === 0
              ? "Open a screening slot in your diary to book a candidate in."
              : summary.screening.length === 1
                ? "Book your open screening call and capture their name, email and phone."
                : `Book one of your ${summary.screening.length} open screening calls and capture their name, email and phone.`}
          </p>
        </div>
        {onOpenDiary && (
          <Button size="sm" variant="outline" onClick={onOpenDiary}>
            <PhoneCall /> Open screening diary
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={Inbox}
          label="Waiting for a slot"
          value={summary.open.length}
          hint="Offered, not yet booked"
        />
        <Stat
          icon={CalendarClock}
          label="Upcoming bookings"
          value={summary.upcoming.length}
          hint="Still to happen"
        />
        <Stat
          icon={CalendarX}
          label="Lapsed"
          value={summary.lapsed.length}
          hint="Past their slot, never actioned"
        />
        <Stat icon={Users} label="Candidates" value={data.guests.length} hint="Reserving time" />
      </div>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-display text-xl">People offering availability</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          How much time each person has open, and how much of it has already been taken.
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {data.hosts.map(({ host, slots }) => (
            <HostLine key={host.id} host={host} slots={slots} now={now} />
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-display text-xl">Lapsed and cancelled</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Bookings whose slot has passed, and those that were pulled. An admin can look, not change
          them.
        </p>
        {summary.lapsed.length + summary.cancelled.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
            Nothing lapsed or cancelled.
          </p>
        ) : (
          <ul className="space-y-2">
            {[...summary.lapsed, ...summary.cancelled].map(({ slot, guest }) => (
              <li key={slot.id}>
                <BookingRow slot={slot} guest={guest} tone="muted" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-display text-xl">Candidates in the queue</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Everyone reserving time, with what they are waiting on.
        </p>
        <ul className="space-y-4">
          {data.guests.map((guest) => {
            const mine = data.bookings.filter((b) => b.guest.id === guest.id);
            return (
              <li key={guest.id}>
                <p className="font-medium">
                  {guest.name}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    · {guest.position}
                    {guest.location ? ` · ${guest.location}` : ""}
                    {guest.phone ? ` · ${guest.phone}` : ""}
                  </span>
                </p>
                {mine.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing booked yet.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {mine.map(({ slot }) => (
                      <li key={slot.id} className="text-sm text-muted-foreground">
                        {slot.summary ?? "Booking"} · {fmtDay(slot.start, "UTC")} at{" "}
                        {fmtTime(slot.start, "UTC")}
                        {slot.status === "cancelled" ? " — cancelled" : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Clock;
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4" aria-hidden /> {label}
      </p>
      <p className="mt-1 font-display text-3xl tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function HostLine({ host, slots, now }: { host: User; slots: Slot[]; now: number }) {
  const live = slots.filter((s) => s.status !== "cancelled");
  const open = live.filter((s) => s.status === "open");
  const booked = live.filter((s) => s.status === "booked");
  const lapsed = booked.filter((s) => Date.parse(s.end) < now);
  const hours = (list: Slot[]) =>
    Math.round(
      list.reduce((a, s) => a + (Date.parse(s.end) - Date.parse(s.start)) / 3600000, 0) * 10,
    ) / 10;
  return (
    <li className="rounded-lg border border-border px-3 py-2">
      <p className="font-medium">{host.name}</p>
      <p className="text-sm text-muted-foreground">
        {open.length} open ({hours(open)}h) · {booked.length} booked ({hours(booked)}h)
        {lapsed.length ? ` · ${lapsed.length} lapsed` : ""}
      </p>
      {open.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Next free: {fmtDay(open[0]!.start, "UTC")} at {fmtTime(open[0]!.start, "UTC")}
        </p>
      )}
    </li>
  );
}

function BookingRow({ slot, guest, tone }: { slot: Slot; guest: User; tone: "muted" }) {
  return (
    <div
      className={`rounded-lg border border-border px-3 py-2 ${tone === "muted" ? "bg-muted text-muted-foreground" : ""}`}
    >
      <p className="font-medium">
        {fmtDay(slot.start, "UTC")}, {fmtTime(slot.start, "UTC")}–{fmtTime(slot.end, "UTC")} ·{" "}
        {guest.name}
      </p>
      <p className="text-sm">
        {slot.status === "cancelled"
          ? `Cancelled by host${slot.cancelReason ? ` — “${slot.cancelReason}”` : ""}`
          : (slot.summary ?? "Booking")}
      </p>
    </div>
  );
}
