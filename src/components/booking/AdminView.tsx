import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, CalendarX, Clock, Inbox, PhoneCall, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Booking, Slot, User } from "@/mocks/db";
import { useAdminOverview, useSlotActions } from "@/lib/api";
import { fmtDay, fmtTime } from "@/lib/time";

/**
 * The admin's landing page. An admin has no diary of their own — they watch the queue:
 * who is waiting for a slot, and which of the offered time has already lapsed.
 */
export function AdminView({ onOpenDiary }: { onOpenDiary?: () => void } = {}) {
  const { data, isLoading } = useAdminOverview();
  const [cancelling, setCancelling] = useState<{ guest: User; count: number } | null>(null);
  const now = Date.now();

  const summary = useMemo(() => {
    const bookings = data?.bookings ?? [];
    // Live bookings only: a cancelled one no longer occupies its slot.
    const live = bookings.filter((x) => x.booking.status !== "cancelled");
    const open = (data?.hosts ?? [])
      .flatMap((h) => h.slots)
      .filter((s) => s.status === "open" && !live.some((x) => x.slot.id === s.id));
    const screening = (data?.hosts ?? [])
      .filter((h) => h.host.role === "admin")
      .flatMap((h) => h.slots)
      .filter(
        (s) =>
          s.status === "open" &&
          s.typeId === "t-screening" &&
          !live.some((x) => x.slot.id === s.id),
      );
    const upcoming = live.filter((b) => Date.parse(b.slot.start) >= now);
    // A booking whose time has passed is history, not something still coming up.
    const held = live.filter((b) => Date.parse(b.slot.end) < now);
    // Time that simply went by without anyone taking it — a no-show by omission.
    const lapsedOpen = (data?.hosts ?? [])
      .flatMap((h) => h.slots)
      .filter(
        (s) =>
          s.status === "open" && Date.parse(s.end) < now && !live.some((x) => x.slot.id === s.id),
      );
    const cancelled = bookings.filter((x) => x.booking.status === "cancelled");
    return { open, screening, upcoming, held, lapsedOpen, cancelled };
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
          value={summary.lapsedOpen.length}
          hint="Time offered that nobody took"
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
            <HostLine
              key={host.id}
              host={host}
              slots={slots}
              now={now}
              held={
                new Set(
                  data.bookings
                    .filter((b) => b.booking.status !== "cancelled")
                    .map((b) => b.slot.id),
                )
              }
            />
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="font-display text-xl">History</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Calls that have already happened, bookings that were given up, and offered time nobody
          took. An admin can look, not change them.
        </p>
        {summary.held.length + summary.cancelled.length + summary.lapsedOpen.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
            Nothing in the history yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {[...summary.held, ...summary.cancelled]
              .sort((a, b) => b.slot.start.localeCompare(a.slot.start))
              .map(({ booking, slot, guest }) => (
                <li key={booking.id}>
                  <BookingRow booking={booking} slot={slot} guest={guest} tone="muted" />
                </li>
              ))}
            {summary.lapsedOpen.map((slot) => (
              <li key={slot.id}>
                <LapsedRow
                  slot={slot}
                  host={data.hosts.find((h) => h.host.id === slot.hostId)?.host}
                />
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
            const mine = data.bookings.filter((b) => b.guest?.id === guest.id);
            const upcoming = mine.filter(
              (b) => b.booking.status !== "cancelled" && Date.parse(b.slot.start) > now,
            );
            return (
              <li key={guest.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {guest.name}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      · {guest.position}
                      {guest.location ? ` · ${guest.location}` : ""}
                      {guest.phone ? ` · ${guest.phone}` : ""}
                    </span>
                  </p>
                  {upcoming.length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setCancelling({ guest, count: upcoming.length })}
                    >
                      <CalendarX /> Cancel upcoming
                    </Button>
                  )}
                </div>
                {mine.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing booked yet.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {mine.map(({ booking, slot }) => (
                      <li key={booking.id} className="text-sm text-muted-foreground">
                        {booking.summary ?? "Booking"} · {fmtDay(slot.start, "UTC")} at{" "}
                        {fmtTime(slot.start, "UTC")}
                        {booking.status === "cancelled" ? " — cancelled" : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {cancelling && (
        <CancelGuestDialog
          guest={cancelling.guest}
          count={cancelling.count}
          onClose={() => setCancelling(null)}
        />
      )}
    </div>
  );
}

/** An admin cancels what a candidate still has coming up, on their behalf. */
function CancelGuestDialog({
  guest,
  count,
  onClose,
}: {
  guest: User;
  count: number;
  onClose: () => void;
}) {
  const { releaseAll } = useSlotActions();
  const [reason, setReason] = useState("");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    releaseAll.mutate(
      { guestId: guest.id, reason },
      {
        onSuccess: (books) => {
          toast(`${books.length} of ${guest.name}'s appointments cancelled`, {
            description: "The time is back in the pool for someone else.",
          });
          onClose();
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong"),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Cancel {guest.name}'s upcoming appointments</DialogTitle>
            <DialogDescription>
              This cancels the {count} appointments {guest.name} still has to come and returns the
              time to the pool. Past appointments are left alone, and each cancellation is kept on
              their record.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="admin-cancel-reason">Reason (optional)</Label>
            <Textarea
              id="admin-cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Let them know why…"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Keep them
            </Button>
            <Button type="submit" variant="destructive" disabled={releaseAll.isPending}>
              Cancel {count} appointments
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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

function HostLine({
  host,
  slots,
  now,
  held,
}: {
  host: User;
  slots: Slot[];
  now: number;
  held: Set<string>;
}) {
  const live = slots.filter((s) => s.status !== "cancelled");
  const booked = live.filter((s) => held.has(s.id));
  const open = live.filter((s) => !held.has(s.id));
  // Lapsed here means time that was offered and simply went by untaken.
  const lapsed = open.filter((s) => Date.parse(s.end) < now);
  const past = booked.filter((s) => Date.parse(s.end) < now);
  // Offer the next time still to come, never one that has already gone by.
  const next = open.find((s) => Date.parse(s.start) >= now);
  const hours = (list: Slot[]) =>
    Math.round(
      list.reduce((a, s) => a + (Date.parse(s.end) - Date.parse(s.start)) / 3600000, 0) * 10,
    ) / 10;
  return (
    <li className="rounded-lg border border-border px-3 py-2">
      <p className="font-medium">{host.name}</p>
      <p className="text-sm text-muted-foreground">
        {open.length - lapsed.length} open ({hours(open.filter((s) => Date.parse(s.end) >= now))}h)
        · {booked.length - past.length} booked (
        {hours(booked.filter((s) => Date.parse(s.end) >= now))}h)
        {past.length ? ` · ${past.length} held` : ""}
        {lapsed.length ? ` · ${lapsed.length} lapsed` : ""}
      </p>
      {next && (
        <p className="mt-1 text-xs text-muted-foreground">
          Next free: {fmtDay(next.start, "UTC")} at {fmtTime(next.start, "UTC")}
        </p>
      )}
    </li>
  );
}

function BookingRow({
  booking,
  slot,
  guest,
  tone,
}: {
  booking: Booking;
  slot: Slot;
  guest: User | undefined;
  tone: "muted";
}) {
  return (
    <div
      className={`rounded-lg border border-border px-3 py-2 ${tone === "muted" ? "bg-muted text-muted-foreground" : ""}`}
    >
      <p className="font-medium">
        {fmtDay(slot.start, "UTC")}, {fmtTime(slot.start, "UTC")}–{fmtTime(slot.end, "UTC")} ·{" "}
        {booking.outreach?.name ?? guest?.name ?? booking.userId}
      </p>
      <p className="text-sm">
        {booking.status === "cancelled"
          ? `Cancelled${booking.summary ? ` — ${booking.summary}` : ""}`
          : `${booking.summary ?? "Booking"}${Date.parse(slot.end) < Date.now() ? " · held" : ""}`}
      </p>
    </div>
  );
}

/** Offered time that came and went without anyone reserving it. */
function LapsedRow({ slot, host }: { slot: Slot; host: User | undefined }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted px-3 py-2 text-muted-foreground">
      <p className="font-medium">
        {fmtDay(slot.start, "UTC")}, {fmtTime(slot.start, "UTC")}–{fmtTime(slot.end, "UTC")} ·{" "}
        {host?.name ?? slot.hostId}
      </p>
      <p className="text-sm">Offered but never taken</p>
    </div>
  );
}
