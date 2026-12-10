import { useState } from "react";
import { toast } from "sonner";
import { CalendarDays, CalendarX, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import type { Booking, Slot, SlotView, User } from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useGuestSlots, useSettings, useSlotActions } from "@/lib/api";
import { buildIcs, downloadFile } from "@/lib/time";
import { SlotList, timeRange } from "./SlotList";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");

export function GuestView() {
  const { user, users, timezone, readOnly } = useCurrentUser();
  const { data: views = [] } = useGuestSlots();
  const { book } = useSlotActions();
  const [cancelling, setCancelling] = useState<{ slot: Slot; booking: Booking } | null>(null);
  const [cancelAll, setCancelAll] = useState(false);
  const host = (id: string) => users.find((u) => u.id === id);

  const ics = (s: Slot, guest?: User | undefined) =>
    downloadFile(`invite-${s.id}.ics`, buildIcs(s, host(s.hostId), guest ?? user), "text/calendar");

  // What they hold and what they gave up: a cancelled booking stays on their record, so the
  // cancellation is still visible after the time has gone back to the pool.
  const mine = views.filter((v) => v.booking || v.cancelledBooking);
  const others = views.filter((v) => !v.booking && !v.cancelledBooking);
  // Everything still to come: cancelling these gives the time back in one go, e.g. when a
  // candidate accepts another offer and withdraws from the whole interview loop.
  const upcoming = mine.filter((v) => v.booking && Date.parse(v.slot.start) > Date.now());

  const mineRow = (v: SlotView) => {
    const s = v.slot;
    const booking = v.booking ?? v.cancelledBooking!;
    const cancelled = booking.status === "cancelled";
    return (
      <div
        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border px-4 py-3 ${
          cancelled ? "border-border bg-muted text-muted-foreground" : "border-primary/40 bg-accent"
        }`}
      >
        <div className="min-w-0">
          <p className="font-medium">
            {timeRange(s, timezone)} · {host(s.hostId)?.name} ·{" "}
            <TypeName hostId={s.hostId} typeId={s.typeId} />
          </p>
          <p className="truncate text-sm">
            {cancelled
              ? `You cancelled this${v.cancelledReason ? ` — “${v.cancelledReason}”` : ""}`
              : (booking.summary ?? host(s.hostId)?.position)}
          </p>
          {cancelled && (
            <p className="truncate text-xs">
              {s.status === "cancelled"
                ? "The host has since withdrawn this time."
                : v.taken
                  ? "Someone else has since taken the time."
                  : "The time is back in the pool for someone else."}
            </p>
          )}
        </div>
        {cancelled ? (
          <Badge variant="outline">cancelled</Badge>
        ) : (
          <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            <Button size="sm" variant="outline" onClick={() => ics(s, user)}>
              <CalendarDays /> Invite
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              disabled={readOnly}
              title={readOnly ? "Read-only: an admin is viewing this schedule" : undefined}
              onClick={() => setCancelling({ slot: s, booking })}
            >
              <CalendarX /> Cancel
            </Button>
          </div>
        )}
      </div>
    );
  };

  const otherRow = (v: SlotView) => {
    const s = v.slot;
    // Only time they can actually take is listed here, so it is always reserable.
    const open = s.status === "open";
    return (
      <div
        className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-lg border border-border px-3 py-3 sm:items-center sm:px-4 ${open ? "bg-card" : "bg-muted text-muted-foreground"}`}
        aria-disabled={!open}
      >
        <div className="min-w-0">
          <p className="font-medium">{timeRange(s, timezone)}</p>
          <p className="truncate text-sm">
            {host(s.hostId)?.name} · <TypeName hostId={s.hostId} typeId={s.typeId} />
          </p>
        </div>
        {open ? (
          <Button
            size="sm"
            variant="outline"
            disabled={book.isPending || readOnly}
            title={readOnly ? "Read-only: an admin is viewing this schedule" : undefined}
            onClick={() =>
              book.mutate(s.id, {
                onSuccess: () =>
                  toast.success("Reserved", {
                    action: { label: "Download invite", onClick: () => ics(s) },
                  }),
                onError: err,
              })
            }
          >
            Reserve
          </Button>
        ) : (
          <span className="flex items-center gap-1 text-sm">
            <Lock className="size-4" /> Taken
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="grid gap-6 sm:gap-8 lg:grid-cols-2">
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl">My appointments</h2>
          {upcoming.length > 1 && !readOnly && (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={() => setCancelAll(true)}
            >
              <CalendarX /> Cancel all upcoming
            </Button>
          )}
        </div>
        <SlotList
          slots={mine.map((v) => v.slot)}
          tz={timezone}
          render={(s) => mineRow(mine.find((v) => v.slot.id === s.id)!)}
          empty="No appointments yet — reserve a slot."
        />
        <h2 className="mt-8 mb-4 font-display text-xl sm:mt-10">
          How people budget their availability
        </h2>
        <div className="space-y-3">
          {users
            .filter((u) => u.role === "host")
            .map((u) => (
              <HostBudget key={u.id} hostId={u.id} name={u.name} />
            ))}
        </div>
      </section>
      <section>
        <h2 className="mb-4 font-display text-xl">Available time</h2>
        {user?.kind === "candidate" && (
          <p className="mb-3 text-sm text-muted-foreground">
            As an interview candidate you can reserve interview time. Mentoring and office hours are
            for employees.
          </p>
        )}
        <SlotList
          slots={others.map((v) => v.slot)}
          tz={timezone}
          render={(s) => otherRow(others.find((v) => v.slot.id === s.id)!)}
          empty="Nobody has offered time you can book yet."
        />
      </section>
      {cancelling && (
        <CancelDialog
          slot={cancelling.slot}
          booking={cancelling.booking}
          onClose={() => setCancelling(null)}
        />
      )}
      {cancelAll && user && (
        <CancelAllDialog
          guestId={user.id}
          count={upcoming.length}
          onClose={() => setCancelAll(false)}
        />
      )}
    </div>
  );
}

/** Withdrawing from everything still to come, in one go. */
function CancelAllDialog({
  guestId,
  count,
  onClose,
}: {
  guestId: string;
  count: number;
  onClose: () => void;
}) {
  const { releaseAll } = useSlotActions();
  const [reason, setReason] = useState("");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    releaseAll.mutate(
      { guestId, reason },
      {
        onSuccess: (books) => {
          toast(`${books.length} appointment${books.length === 1 ? "" : "s"} cancelled`, {
            description: "The time is back in the pool for someone else.",
          });
          onClose();
        },
        onError: err,
      },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Cancel all upcoming appointments</DialogTitle>
            <DialogDescription>
              This cancels the {count} appointments you still have to come and returns the time to
              the pool. Past appointments are left alone, and each cancellation is kept on your
              record.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-all-reason">Reason (optional)</Label>
            <Textarea
              id="cancel-all-reason"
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

/** Giving up a booking: the time returns to the pool, and the reason stays on the record. */
function CancelDialog({
  slot,
  booking,
  onClose,
}: {
  slot: Slot;
  booking: Booking;
  onClose: () => void;
}) {
  const { timezone } = useCurrentUser();
  const { release } = useSlotActions();
  const [reason, setReason] = useState("");
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    release.mutate(
      { bookingId: booking.id, reason },
      {
        onSuccess: () => {
          toast("Appointment cancelled", {
            description: "The time is back in the pool for someone else.",
          });
          onClose();
        },
        onError: err,
      },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Cancel this appointment</DialogTitle>
            <DialogDescription>
              {timeRange(slot, timezone)}
              {booking.summary ? ` · ${booking.summary}` : ""}. The time goes back to the pool for
              someone else to reserve.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Reason (optional)</Label>
            <Textarea
              id="cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Let them know why…"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Keep it
            </Button>
            <Button type="submit" variant="destructive" disabled={release.isPending}>
              Cancel appointment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TypeName({ hostId, typeId }: { hostId: string; typeId: string | undefined }) {
  const { data } = useSettings(hostId);
  const t = data?.types.find((x) => x.id === typeId);
  return (
    <span className="inline-flex items-center gap-1.5">
      {t && <span className="size-2 rounded-full" style={{ background: t.color }} />}
      {t?.name ?? "Availability"}
    </span>
  );
}

function HostBudget({ hostId, name }: { hostId: string; name: string }) {
  const { data } = useSettings(hostId);
  if (!data) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="font-medium">{name}</p>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {data.types.map((t) => (
          <li key={t.id} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: t.color }} />
            {t.name}
            {t.audience === "employees"
              ? " · employees"
              : t.audience === "candidates"
                ? " · interview candidates"
                : ""}
            {t.hardHours !== undefined
              ? ` · up to ${t.hardHours}h/wk`
              : t.softHours !== undefined
                ? ` · about ${t.softHours}h/wk`
                : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
