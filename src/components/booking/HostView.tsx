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
  type Slot,
} from "@/mocks/db";
import { alpha, tint } from "@/lib/color";
import { cn } from "@/lib/utils";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useOrgSettings, useSettings, useSlotActions, useSlots } from "@/lib/api";
import {
  buildIcs,
  downloadFile,
  fmtDay,
  fmtKey,
  localInputToIso,
  todayKey,
  weekStartKey,
} from "@/lib/time";
import { timeRange } from "./SlotList";
import { AvailabilityCalendar, type CalView } from "./AvailabilityCalendar";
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
  const { data: slots = [] } = useSlots();
  const { data: settings } = useSettings();
  const { data: org } = useOrgSettings();
  // Clicking any slot shows its details in the side panel; the dialogs are opened from there.
  const [selected, setSelected] = useState<Slot | null>(null);
  const [managing, setManaging] = useState<Slot | null>(null);
  const [bookingSlot, setBooking] = useState<Slot | null>(null);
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

  const label = (s: Slot) => (
    <>
      <span className="block truncate font-medium">{typeName(s.typeId)}</span>
      <span className="block truncate opacity-80">
        {timeRange(s, timezone)}
        {s.status === "booked" ? ` · ${s.outreach?.name ?? name(s.bookedBy)}` : ""}
      </span>
      {/* The reason for the booking is already in the summary; the type name above covers the
          rest, so repeating "Screening call · outreach" here only truncates in a narrow cell. */}
      {s.summary && !s.summary.startsWith(typeName(s.typeId)) && (
        <span className="block truncate opacity-70">{s.summary}</span>
      )}
    </>
  );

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
          {selected ? (
            <SlotDetails
              slot={selected}
              onClose={() => setSelected(null)}
              onManage={
                readOnly || selected.status === "cancelled"
                  ? undefined
                  : () => {
                      if (selected.status === "open" && outreach && booking) setBooking(selected);
                      else setManaging(selected);
                    }
              }
              manageLabel={
                selected.status === "open" && outreach && booking
                  ? "Book a candidate"
                  : selected.status === "open"
                    ? "Offer details"
                    : "View or cancel"
              }
            />
          ) : (
            <p className="text-muted-foreground">Select an appointment to see its details here.</p>
          )}
        </div>
      </aside>
      {creating && (
        <CreateDialog start={creating} slots={slots} onClose={() => setCreating(null)} />
      )}
      {managing && <ManageDialog slot={managing} onClose={() => setManaging(null)} />}
      {bookingSlot && <OutreachDialog slot={bookingSlot} onClose={() => setBooking(null)} />}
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

function ManageDialog({ slot, onClose }: { slot: Slot; onClose: () => void }) {
  const { timezone, user, users } = useCurrentUser();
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
            {slot.status === "booked" ? " · already booked — the booking moves with it." : ""}
          </DialogDescription>
        </DialogHeader>
        {slot.status === "booked" && (
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() =>
              downloadFile(
                `invite-${slot.id}.ics`,
                buildIcs(
                  slot,
                  user,
                  users.find((u) => u.id === slot.bookedBy),
                ),
                "text/calendar",
              )
            }
          >
            Download invite
          </Button>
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
  onClose,
  onManage,
  manageLabel,
}: {
  slot: Slot;
  onClose: () => void;
  onManage?: (() => void) | undefined;
  manageLabel: string;
}) {
  const { timezone, users } = useCurrentUser();
  const type = useSettings().data?.types.find((t) => t.id === slot.typeId);
  const who =
    slot.outreach?.name ?? users.find((u) => u.id === slot.bookedBy)?.name ?? slot.bookedBy;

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
          <dd className="min-w-0 text-foreground capitalize">{slot.status}</dd>
        </div>
        {slot.status === "booked" && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">Booked by</dt>
            <dd className="min-w-0 text-foreground">
              {who}
              {slot.outreach && (
                <span className="block truncate text-xs text-muted-foreground">
                  {slot.outreach.email} · {slot.outreach.phone}
                </span>
              )}
            </dd>
          </div>
        )}
        {slot.summary && (
          <div className="flex gap-2">
            <dt className="w-20 shrink-0">For</dt>
            <dd className="min-w-0 text-foreground">{slot.summary}</dd>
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
        <Button size="sm" className="w-full" onClick={onManage}>
          {manageLabel}
        </Button>
      )}
    </div>
  );
}
