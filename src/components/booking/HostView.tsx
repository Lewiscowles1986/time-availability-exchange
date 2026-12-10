import { useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Plus, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  effectiveWindow,
  windowProblem,
  weekStartUtc,
  type AvailabilityType,
  type Booking,
  type Cancellation,
  type Slot,
} from "@/mocks/db";
import { alpha, tint } from "@/lib/color";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useHostDiary, useOrgSettings, useSettings, useSlotActions } from "@/lib/api";
import {
  buildIcs,
  downloadFile,
  fmtDay,
  fmtKey,
  fmtTime,
  localInputToIso,
  todayKey,
  weekStartKey,
} from "@/lib/time";
import { timeRange } from "./SlotList";
import { AvailabilityCalendar, type CalView, type SlotState } from "./AvailabilityCalendar";
import {
  SlotTimeFields,
  fieldClass,
  timesFromIso,
  timesToIso,
  type SlotTimes,
} from "./SlotTimeFields";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");

export function HostView({ booking = false }: { booking?: boolean }) {
  const { users, timezone, readOnly, user } = useCurrentUser();
  // The admin's diary is screening calls for outreach: open slots are booked for a candidate,
  // not offered for anyone to take.
  const outreach = user?.role === "admin";
  const { data: diary } = useHostDiary();
  const slots = diary?.slots ?? [];
  const bookings = diary?.bookings ?? [];
  const cancellations = diary?.cancellations ?? [];
  const { data: settings } = useSettings();
  const { data: org } = useOrgSettings();
  // Clicking any slot shows its details in the side panel; the dialogs are opened from there.
  const [selected, setSelected] = useState<Slot | null>(null);
  const [managing, setManaging] = useState<Slot | null>(null);
  const [bookingSlot, setBooking] = useState<Slot | null>(null);
  // Admin only: a free slot can be reserved for an existing person, not just a new one.
  const [bookingFor, setBookingFor] = useState<Slot | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  // Seven columns cannot be read on a phone, so small screens open on a single day.
  const [view, setView] = useState<CalView>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? "day" : "week",
  );
  const [anchor, setAnchor] = useState(() => todayKey(timezone));
  const [showCancelled, setShowCancelled] = useState(false);

  const types = settings?.types ?? [];
  const typeName = (id?: string) => types.find((t) => t.id === id)?.name ?? "Availability";
  // Outreach bookings are held by email until the candidate has an account, so prefer their
  // recorded name, then a known user, and only fall back to the raw value.
  const name = (id?: string) => {
    if (!id) return "—";
    return users.find((u) => u.id === id)?.name ?? id;
  };
  // Greyed out against the personal settings intersected with the org window, exactly as the API enforces it.
  // While an admin only views someone else's diary, every cell is blocked: they may look, not edit.
  const blocked = (a: string, b: string) =>
    readOnly || !settings || windowProblem(settings, a, b, Date.now(), org ?? undefined) !== null;
  const win = settings ? effectiveWindow(settings, org ?? undefined) : undefined;
  const shown = showCancelled ? slots : slots.filter((s) => s.status !== "cancelled");
  const weekIso = localInputToIso(`${weekStartKey(anchor)}T12:00`, timezone);

  /** The live booking occupying a slot, if any. */
  const liveBooking = (slotId: string, status?: "provisional" | "confirmed") =>
    bookings.find(
      (b) => b.slotId === slotId && b.status !== "cancelled" && (!status || b.status === status),
    );
  const state = (s: Slot): SlotState => {
    if (s.status === "cancelled") return "cancelled";
    const live = liveBooking(s.id);
    return live ? (live.status === "confirmed" ? "confirmed" : "provisional") : "open";
  };
  const bookingName = (b: { userId: string; outreach?: { name: string } }) =>
    b.outreach?.name ?? name(b.userId);

  const label = (s: Slot, compact = false) => {
    const live = liveBooking(s.id);
    // A short slot only has room for one short line. The colour already says which kind of time
    // it is, so lead with the time (and who it is for), which is what you cannot infer.
    if (compact)
      return (
        // The time never truncates; the person drops away when the cell is too narrow for both,
        // rather than leaving a dangling separator.
        <span className="flex min-w-0 text-[10px] leading-5">
          <span className="shrink-0">
            {fmtTime(s.start, timezone)}–{fmtTime(s.end, timezone)}
          </span>
          {live && <span className="truncate">{" · " + bookingName(live)}</span>}
        </span>
      );
    // Colour already says which kind of time it is, so lead with the time range (never truncated)
    // and the person, then the reason. A narrow cell keeps the detail in the panel on click.
    return (
      <>
        {/* ~55px is what a week column leaves: the range fits at 10px, nothing wider does. */}
        <span className="block truncate text-[10px] font-semibold leading-4 tabular-nums">
          {fmtTime(s.start, timezone)}–{fmtTime(s.end, timezone)}
        </span>
        <span className="block truncate text-[11px] leading-4 opacity-80">
          {typeName(s.typeId)}
          {live ? ` · ${bookingName(live)}` : ""}
        </span>
        {live?.summary && !live.summary.startsWith(typeName(s.typeId)) && (
          <span className="block truncate text-[10px] leading-4 opacity-70">{live.summary}</span>
        )}
      </>
    );
  };

  return (
    <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <AvailabilityCalendar
        slots={shown}
        tz={timezone}
        view={view}
        onView={setView}
        anchor={anchor}
        onAnchor={setAnchor}
        color={(s) => types.find((t) => t.id === s.typeId)?.color}
        state={state}
        blocked={blocked}
        onCreate={readOnly ? () => {} : setCreating}
        onSelect={setSelected}
        label={label}
      />
      <aside className="space-y-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <h2 className="font-display text-lg">Weekly budget</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Week of {fmtKey(weekStartKey(anchor), { day: "numeric", month: "long" })}
          </p>
          <div className="space-y-4">
            {types.map((t) => {
              const used = hoursUsedIn(slots, t.id, weekIso);
              const max = t.hardHours ?? t.softHours;
              const over = t.softHours !== undefined && used > t.softHours;
              const full = max !== undefined && used >= max - 1e-9;
              const pct = max ? Math.min(100, (used / max) * 100) : 0;
              return (
                <div key={t.id}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 tabular-nums",
                        over ? "font-semibold text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {max === undefined
                        ? `${fmtH(used)} · no cap`
                        : `${fmtH(used)} of ${fmtH(max)}`}
                    </span>
                  </div>
                  <div
                    className="relative mt-1.5 h-3.5 overflow-hidden rounded-full"
                    style={{
                      background: full ? t.color : tint(t.color, 0.82),
                      boxShadow: `inset 0 0 0 1px ${alpha(t.color, 0.25)}`,
                    }}
                    role="progressbar"
                    aria-label={`${t.name} budget used`}
                    aria-valuenow={max === undefined ? undefined : Math.round(pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    {max !== undefined && !full && (
                      <div
                        className="h-full rounded-r-full transition-[width] duration-300"
                        style={{
                          width: `${pct}%`,
                          minWidth: used > 0 ? "0.75rem" : 0,
                          background: t.color,
                        }}
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs" style={{ color: full ? t.color : undefined }}>
                    <span className={cn(!full && "text-muted-foreground")}>
                      {full
                        ? "Budget fully used"
                        : max === undefined
                          ? "No weekly cap"
                          : `${Math.round(pct)}% used`}
                      {capText(t)}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          {readOnly && (
            <p className="mb-2 font-medium text-accent-foreground">
              Read-only: you're signed in as the admin and may look at this schedule, not change it.
            </p>
          )}
          {readOnly ? (
            <p>Availability is added by the person who offers it. Times are in {timezone}.</p>
          ) : (
            <p>
              Click an open time to add availability
              {settings?.minNoticeDays ? ` — from ${settings.minNoticeDays} day(s) out` : ""}.
              Greyed-out times are outside your working hours or days
              {win
                ? ` (${win.workStart}–${win.workEnd}${settings?.timezone && settings.timezone !== timezone ? `, ${settings.timezone}` : ""})`
                : ""}
              . Times are in {timezone}.
            </p>
          )}
          <label className="mt-3 flex items-center gap-2">
            <Switch checked={showCancelled} onCheckedChange={setShowCancelled} /> Show cancelled
          </label>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 text-sm">
          {selected && slots.find((s) => s.id === selected.id) ? (
            (() => {
              // Re-read the slot from the diary on every render: a booking or cancellation changes
              // what it is (and whether it is free) without the slot itself being replaced.
              const current = slots.find((s) => s.id === selected.id)!;
              const free = current.status === "open" && !liveBooking(current.id);
              const canAct = !readOnly && current.status !== "cancelled";
              const bookable = canAct && free && outreach && booking;
              return (
                <SlotDetails
                  slot={current}
                  bookings={bookings}
                  cancellations={cancellations}
                  onClose={() => setSelected(null)}
                  onManage={
                    !canAct
                      ? undefined
                      : () => {
                          if (bookable) setBooking(current);
                          else setManaging(current);
                        }
                  }
                  manageLabel={
                    bookable ? "Book a candidate" : free ? "Offer details" : "View or cancel"
                  }
                  extraAction={
                    bookable
                      ? { label: "Reserve for someone", onClick: () => setBookingFor(current) }
                      : undefined
                  }
                />
              );
            })()
          ) : (
            <p className="text-muted-foreground">Select an appointment to see its details here.</p>
          )}
        </div>
      </aside>
      {creating && (
        <CreateDialog start={creating} slots={slots} onClose={() => setCreating(null)} />
      )}
      {managing && (
        <ManageDialog
          slot={managing}
          bookings={bookings}
          cancellations={cancellations}
          onClose={() => setManaging(null)}
        />
      )}
      {bookingSlot && <OutreachDialog slot={bookingSlot} onClose={() => setBooking(null)} />}
      {bookingFor && <BookForDialog slot={bookingFor} onClose={() => setBookingFor(null)} />}
    </div>
  );
}

const fmtH = (h: number) => `${Math.round(h * 10) / 10}h`;
const capText = (t: AvailabilityType) =>
  [
    t.softHours !== undefined ? ` · soft ${fmtH(t.softHours)}` : "",
    t.hardHours !== undefined ? ` · hard ${fmtH(t.hardHours)}` : "",
  ].join("");
function hoursUsedIn(slots: Slot[], typeId: string, iso: string) {
  const w = weekStartUtc(iso);
  return slots
    .filter((x) => x.typeId === typeId && x.status !== "cancelled" && weekStartUtc(x.start) === w)
    .reduce((a, x) => a + (Date.parse(x.end) - Date.parse(x.start)) / 3600000, 0);
}

function CreateDialog({
  start,
  slots,
  onClose,
}: {
  start: string;
  slots: Slot[];
  onClose: () => void;
}) {
  const { timezone } = useCurrentUser();
  const { data: settings } = useSettings();
  const { data: org } = useOrgSettings();
  const { offer } = useSlotActions();
  const types = settings?.types ?? [];
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  // Each person's own default length (15 minutes for screening calls, an hour otherwise).
  const minutes = settings?.defaultMinutes ?? 60;
  const [times, setTimes] = useState<SlotTimes>(() =>
    timesFromIso(start, new Date(Date.parse(start) + minutes * 60000).toISOString(), timezone),
  );
  const range = timesToIso(times, timezone);
  const hours = range ? (Date.parse(range.end) - Date.parse(range.start)) / 3600000 : 0;
  const problem = !range
    ? "Pick a date and an end time after the start."
    : settings
      ? windowProblem(settings, range.start, range.end, Date.now(), org ?? undefined)
      : null;
  const t = types.find((x) => x.id === typeId);
  const after = t && range ? hoursUsedIn(slots, t.id, range.start) + hours : 0;
  const overHard = !!t && t.hardHours !== undefined && after > t.hardHours + 1e-9;
  const overSoft = !!t && t.softHours !== undefined && after > t.softHours + 1e-9;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!range) return;
    offer.mutate(
      { ...range, typeId },
      {
        onSuccess: () => {
          toast.success("Availability added");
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
            <DialogTitle>Add availability</DialogTitle>
            <DialogDescription>
              {range
                ? `${fmtDay(range.start, timezone)} · ${timeRange(range as Slot, timezone)} · ${fmtH(hours)}`
                : "Choose when you're available."}
            </DialogDescription>
          </DialogHeader>
          <SlotTimeFields value={times} onChange={setTimes} tz={timezone} />
          {problem && <p className="text-sm text-destructive">{problem}</p>}
          <label className="block space-y-1 text-sm">
            <span className="block font-medium">Type</span>
            <select
              className={fieldClass}
              value={typeId}
              onChange={(e) => setTypeId(e.target.value)}
              required
            >
              {types.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {t && (
            <p
              className={cn(
                "flex items-center gap-2 text-xs",
                overHard || overSoft ? "text-destructive" : "text-muted-foreground",
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
              <span>
                {fmtH(after)} this week after adding{capText(t)}
                {overHard
                  ? " — over the hard cap, can't add."
                  : overSoft
                    ? " — over your soft cap, you can still add it."
                    : ""}
              </span>
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={offer.isPending || !typeId || overHard || !!problem}>
              <Plus /> Add availability
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ManageDialog({
  slot,
  bookings,
  cancellations,
  onClose,
}: {
  slot: Slot;
  bookings: Booking[];
  cancellations: Cancellation[];
  onClose: () => void;
}) {
  const { timezone, user, users } = useCurrentUser();
  const live = bookings.find((b) => b.slotId === slot.id && b.status !== "cancelled");
  const history = cancellations.filter((c) => c.slotId === slot.id);
  const guest = live ? users.find((u) => u.id === live.userId) : undefined;
  const { reschedule, cancel } = useSlotActions();
  const [mode, setMode] = useState<"reschedule" | "cancel">("reschedule");
  const { data: settings } = useSettings();
  const { data: org } = useOrgSettings();
  const [times, setTimes] = useState<SlotTimes>(() => timesFromIso(slot.start, slot.end, timezone));
  const range = timesToIso(times, timezone);
  const problem = !range
    ? "Pick a date and an end time after the start."
    : settings
      ? windowProblem(settings, range.start, range.end, Date.now(), org ?? undefined)
      : null;
  const [reason, setReason] = useState("");

  const doReschedule = () => {
    if (!range) return;
    reschedule.mutate(
      { slotId: slot.id, ...range },
      {
        onSuccess: () => {
          toast.success("Rescheduled");
          onClose();
        },
        onError: err,
      },
    );
  };
  const doCancel = () =>
    cancel.mutate(
      { slotId: slot.id, reason },
      {
        onSuccess: () => {
          toast("Availability cancelled");
          onClose();
        },
        onError: err,
      },
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "reschedule"
              ? "Reschedule this availability"
              : "Pull out of this availability"}
          </DialogTitle>
          <DialogDescription>
            {timeRange(slot, timezone)}
            {live
              ? ` · booked by ${live.outreach?.name ?? guest?.name ?? live.userId} — cancelling releases their booking too.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {live && (
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() =>
              downloadFile(`invite-${slot.id}.ics`, buildIcs(slot, user, guest), "text/calendar")
            }
          >
            Download invite
          </Button>
        )}
        {history.length > 0 && (
          <div className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">
              {history.length === 1 ? "Cancelled before" : `Cancelled ${history.length} times`}
            </p>
            <ul className="mt-1 space-y-0.5">
              {history.map((c) => (
                <li key={c.id} className="truncate">
                  {c.by === "host" ? "You" : c.name} · {fmtDay(c.at, timezone)}
                  {c.reason ? ` — “${c.reason}”` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        {mode === "reschedule" ? (
          <div className="space-y-2">
            <SlotTimeFields value={times} onChange={setTimes} tz={timezone} legend="Move to" />
            {problem && <p className="text-sm text-destructive">{problem}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="reason">Reason (optional)</Label>
            <Textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Let them know why…"
            />
          </div>
        )}
        <DialogFooter className="sm:justify-between">
          {mode === "reschedule" ? (
            <>
              <Button
                variant="ghost"
                className="text-destructive"
                onClick={() => setMode("cancel")}
              >
                <XCircle /> I can't make it at all
              </Button>
              <Button onClick={doReschedule} disabled={reschedule.isPending || !!problem}>
                <CalendarClock /> Reschedule
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setMode("reschedule")}>
                Back to reschedule
              </Button>
              <Button variant="destructive" onClick={doCancel} disabled={cancel.isPending}>
                Cancel availability
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Reserving a free slot for an existing person. The admin picks who it is for (and what the
 * time is for, e.g. which interview round); the booking lands on that person's own diary and
 * follows the same audience rules as if they had booked it themselves.
 */
function BookForDialog({ slot, onClose }: { slot: Slot; onClose: () => void }) {
  const { timezone, users } = useCurrentUser();
  const { bookFor } = useSlotActions();
  const { data: settings } = useSettings();
  const guests = users.filter((u) => u.role === "guest");
  const [guestId, setGuestId] = useState(guests[0]?.id ?? "");
  const [summary, setSummary] = useState("");

  // Only people the time is actually offered to: an employee cannot take an interview round.
  const allowed = (id: string) => {
    const g = guests.find((u) => u.id === id);
    if (!g) return false;
    const t = settings?.types.find((x) => x.id === slot.typeId);
    const audience = t?.audience;
    if (!audience) return true;
    return (
      (g.kind === "employee" && audience === "employees") ||
      (g.kind === "candidate" && audience === "candidates")
    );
  };
  const eligible = guests.filter((u) => allowed(u.id));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    bookFor.mutate(
      { slotId: slot.id, guestId, summary },
      {
        onSuccess: (b) => {
          const who = users.find((u) => u.id === b.userId)?.name ?? "that person";
          toast.success(`Reserved for ${who}`);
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
            <DialogTitle>Reserve this time for someone</DialogTitle>
            <DialogDescription>
              {fmtDay(slot.start, timezone)} · {timeRange(slot, timezone)}. It goes on their diary
              exactly as if they had reserved it themselves.
            </DialogDescription>
          </DialogHeader>
          {eligible.length === 0 ? (
            <p className="text-sm text-destructive">
              Nobody can take this time: it is offered to an audience with no matching people.
            </p>
          ) : (
            <>
              <label className="block space-y-1 text-sm">
                <span className="block font-medium">Whose diary</span>
                <select
                  className={fieldClass}
                  value={guestId}
                  onChange={(e) => setGuestId(e.target.value)}
                  required
                >
                  {eligible.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.position}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-sm">
                <span className="block font-medium">What it's for</span>
                <Input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="e.g. Interview · Technical interview (round 2 of 3)"
                  required
                />
                <span className="block text-xs text-muted-foreground">
                  It appears on {users.find((u) => u.id === guestId)?.name ?? "their"} diary, so
                  they know what they are coming to.
                </span>
              </label>
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={bookFor.isPending || eligible.length === 0 || !summary.trim()}
            >
              <Plus /> Reserve
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Booking a screening call on a candidate's behalf. This is also how a candidate with no
 * account is added to the system: their name, email and phone are kept with the booking.
 */
function OutreachDialog({ slot, onClose }: { slot: Slot; onClose: () => void }) {
  const { timezone } = useCurrentUser();
  const { bookOutreach } = useSlotActions();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    bookOutreach.mutate(
      { slotId: slot.id, outreach: { name, email, phone } },
      {
        onSuccess: () => {
          toast.success("Screening call booked");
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
            <DialogTitle>Book a screening call</DialogTitle>
            <DialogDescription>
              {fmtDay(slot.start, timezone)} · {timeRange(slot, timezone)}. Add the candidate's
              details so they can be contacted about it.
            </DialogDescription>
          </DialogHeader>
          <label className="block space-y-1 text-sm">
            <span className="block font-medium">Candidate name</span>
            <Input
              name="outreach-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="block font-medium">Email</span>
            <Input
              name="outreach-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="block font-medium">Phone</span>
            <Input
              name="outreach-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={bookOutreach.isPending}>
              <Plus /> Book call
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Everything about one slot, shown beside the calendar so nothing is hidden by a narrow cell. */
function SlotDetails({
  slot,
  bookings,
  cancellations,
  onClose,
  onManage,
  manageLabel,
  extraAction,
}: {
  slot: Slot;
  bookings: Booking[];
  cancellations: Cancellation[];
  onClose: () => void;
  onManage?: (() => void) | undefined;
  manageLabel: string;
  /** A second action for the same slot, e.g. reserving it for someone on the admin's behalf. */
  extraAction?: { label: string; onClick: () => void } | undefined;
}) {
  const { timezone, users } = useCurrentUser();
  const type = useSettings().data?.types.find((t) => t.id === slot.typeId);
  const live = bookings.find((b) => b.slotId === slot.id && b.status !== "cancelled");
  const history = cancellations.filter((c) => c.slotId === slot.id);
  const who =
    live?.outreach?.name ?? users.find((u) => u.id === live?.userId)?.name ?? live?.userId;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{type?.name ?? "Availability"}</p>
        <Button size="icon" variant="ghost" aria-label="Close details" onClick={onClose}>
          <X />
        </Button>
      </div>
      <dl className="space-y-1 text-muted-foreground">
        <div className="flex gap-2">
          <dt className="w-20 shrink-0">When</dt>
          <dd className="min-w-0 text-foreground">
            {fmtDay(slot.start, timezone)}, {timeRange(slot, timezone)}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-20 shrink-0">Status</dt>
          <dd className="min-w-0 text-foreground">
            {slot.status === "cancelled" ? "withdrawn" : live ? live.status : "open"}
          </dd>
        </div>
        {live && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">
              {live.status === "confirmed" ? "Booked by" : "Held by"}
            </dt>
            <dd className="min-w-0 text-foreground">
              {who}
              {live.outreach && (
                <span className="block truncate text-xs text-muted-foreground">
                  {live.outreach.email} · {live.outreach.phone}
                </span>
              )}
            </dd>
          </div>
        )}
        {live?.summary && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">For</dt>
            <dd className="min-w-0 text-foreground">{live.summary}</dd>
          </div>
        )}
        {history.length > 0 && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">Cancelled</dt>
            <dd className="min-w-0 text-foreground">
              {history.length === 1 ? "once" : `${history.length} times`}
              {history[0]?.reason ? ` — “${history[0].reason}”` : ""}
            </dd>
          </div>
        )}
        {slot.rescheduledFrom && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">Moved</dt>
            <dd className="min-w-0 text-foreground">
              from {fmtDay(slot.rescheduledFrom, timezone)}
            </dd>
          </div>
        )}
        {slot.cancelReason && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">Cancelled</dt>
            <dd className="min-w-0 text-foreground">“{slot.cancelReason}”</dd>
          </div>
        )}
      </dl>
      {onManage && (
        <div className="space-y-2">
          <Button size="sm" className="w-full" onClick={onManage}>
            {manageLabel}
          </Button>
          {extraAction && (
            <Button size="sm" variant="outline" className="w-full" onClick={extraAction.onClick}>
              {extraAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
