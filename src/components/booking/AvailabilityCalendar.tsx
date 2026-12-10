import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Slot } from "@/mocks/db";
import {
  addDays,
  addMonths,
  dayKey,
  fmtKey,
  localInputToIso,
  minutesOfDay,
  todayKey,
  weekStartKey,
} from "@/lib/time";
import { cn } from "@/lib/utils";
/**
 * True when the viewport is too narrow for seven calendar columns (week or month).
 * The `cal` breakpoint (440px) is declared in src/styles.css; keep the two in step.
 */
function useNarrowCalendar() {
  const query = "(max-width: 439px)";
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setNarrow(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

export type CalView = "day" | "week" | "month";
/** A week packs seven columns, so its hours stay short; a single day has room to breathe. */
const HOUR_WEEK = 48;
const HOUR_DAY = 96;
/** Tallest the grid grows before it scrolls instead of stretching the page. */
const VIEWPORT_CAP = 560;
const VIEWPORT_CAP_DAY = 720;
/** Hours one "show earlier/later" click reveals. Always all offered; the result is clamped. */
const STEP_SIZES = [4, 2, 1] as const;
const pad = (n: number) => String(n).padStart(2, "0");

interface Props {
  slots: Slot[];
  tz: string;
  view: CalView;
  onView: (v: CalView) => void;
  anchor: string;
  onAnchor: (k: string) => void;
  /** True when new availability can't be placed between these times (days out, working hours, days off). */
  blocked: (startIso: string, endIso: string) => boolean;
  onCreate: (startIso: string) => void;
  onSelect: (s: Slot) => void;
  /**
   * What to draw inside a slot. `compact` asks for a one-line version, for boxes too short to
   * carry the normal multi-line label (a 15-minute screening call is only 20px tall).
   */
  label: (s: Slot, compact: boolean) => ReactNode;
  /** Category colour (hex) for a slot. */
  color: (s: Slot) => string | undefined;
  /** Whether a slot is free, held, or withdrawn. */
  state: (s: Slot) => SlotState;
}

const text = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number"
    ? String(n)
    : Array.isArray(n)
      ? n.map(text).join("")
      : typeof n === "object" && n && "props" in n
        ? text((n as { props: { children?: ReactNode } }).props.children)
        : "";

/**
 * How a slot reads at a glance: withdrawn availability, time somebody holds, or time on offer.
 * `state` is supplied by the page because bookings live beside slots, not on them.
 */
export type SlotState = "open" | "provisional" | "confirmed" | "cancelled";

const paint = (state: SlotState, c?: string) =>
  !c || state === "cancelled"
    ? {}
    : state === "confirmed"
      ? { background: c, color: "#fff", borderLeft: `4px solid ${c}` }
      : state === "provisional"
        ? { background: `${c}66`, borderLeft: `4px dashed ${c}` }
        : { background: `${c}1f`, borderLeft: `4px solid ${c}` };
const tone = (state: SlotState) =>
  state === "confirmed"
    ? "bg-primary text-primary-foreground"
    : state === "cancelled"
      ? "bg-muted text-muted-foreground line-through"
      : "bg-accent text-accent-foreground border border-primary/40";

export function AvailabilityCalendar(p: Props) {
  const today = todayKey(p.tz);
  // Seven columns need ~440px to stay readable, so narrower screens only get day view.
  const narrow = useNarrowCalendar();
  const view: CalView = narrow && p.view !== "day" ? "day" : p.view;
  const step = (dir: number) =>
    p.onAnchor(
      view === "month"
        ? addMonths(p.anchor, dir)
        : addDays(p.anchor, dir * (view === "week" ? 7 : 1)),
    );
  const ws = weekStartKey(p.anchor);
  const title =
    view === "month"
      ? fmtKey(p.anchor, { month: "long", year: "numeric" })
      : view === "week"
        ? `${fmtKey(ws, { day: "numeric", month: "short" })} – ${fmtKey(addDays(ws, 6), { day: "numeric", month: "short", year: "numeric" })}`
        : fmtKey(p.anchor, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border p-2 sm:p-3">
        <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto">
          {/* On phones the date leads, so the first thing you read is where you are. */}
          <h3 className="order-1 min-w-0 flex-1 truncate font-display text-base sm:order-none sm:ml-2 sm:flex-none sm:text-lg">
            {title}
          </h3>
          <Button
            size="sm"
            variant="outline"
            className="order-2 shrink-0 sm:order-none"
            onClick={() => p.onAnchor(today)}
          >
            Today
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Previous"
            className="order-3 shrink-0 sm:order-none"
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Next"
            className="order-4 shrink-0 sm:order-none"
            onClick={() => step(1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div
          className="flex rounded-md border border-border p-0.5"
          role="group"
          aria-label="Calendar view"
        >
          {(["day", "week", "month"] as const).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? "default" : "ghost"}
              aria-pressed={view === v}
              onClick={() => p.onView(v)}
              // Week and month need ~440px; below that only day view is readable.
              className={cn("capitalize", v !== "day" && "hidden cal:inline-flex")}
            >
              {v}
            </Button>
          ))}
        </div>
      </div>
      {view === "month" ? (
        <MonthGrid {...p} today={today} />
      ) : (
        <TimeGrid
          {...p}
          days={view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(ws, i)) : [p.anchor]}
          today={today}
        />
      )}
    </div>
  );
}

function TimeGrid(p: Props & { days: string[]; today: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Tooltip/announcement text: always the full label, never the compact one.
  const title = (s: Slot) => text(p.label(s, false));

  // The hours shown start as the bookable part of the day, with "load more" revealing the rest
  // an hour at a time. The window comes from `blocked()` on the first day shown, which already
  // reflects the org window narrowed by the person's own settings.
  const core = useMemo(() => {
    // Consider every day on screen, not just the first: in a week view the first day is often
    // in the past, where every hour is blocked, which used to collapse the axis to a stub.
    const usable = (day: string, h: number) => {
      const iso = localInputToIso(`${day}T${pad(h)}:00`, p.tz);
      return !p.blocked(iso, new Date(Date.parse(iso) + 15 * 60000).toISOString());
    };
    let from = Infinity;
    let lastUsable = -1;
    for (const day of p.days) {
      for (let h = 0; h < 24; h++) {
        if (!usable(day, h)) continue;
        from = Math.min(from, h);
        lastUsable = Math.max(lastUsable, h);
      }
    }
    // Nothing bookable on screen (e.g. a wholly past week): show the usual working day.
    if (lastUsable < 0) return { from: 9, to: 18 };
    // Keep the row after the last usable hour, so the closing time is on the axis.
    return { from, to: Math.min(24, lastUsable + 2) };
  }, [p.days.join(","), p.tz]);

  // Reveal extra hours on request, never more than the day allows.
  // One hour of context above the working day; the closing time is already the last row.
  const [above, setAbove] = useState(1);
  const [below, setBelow] = useState(0);
  useEffect(() => {
    setAbove(1);
    setBelow(0);
  }, [p.days.join(","), p.tz]);

  const first = Math.max(0, core.from - above);
  const last = Math.min(24, core.to + below);
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  // A day view can afford twice the height, which is what makes short slots legible.
  const single = p.days.length === 1;
  const hour = single ? HOUR_DAY : HOUR_WEEK;
  const cap = single ? VIEWPORT_CAP_DAY : VIEWPORT_CAP;

  // One day has the room to show the whole working day at once, and starting at the top means
  // you see the earliest slot rather than half-way down. A week keeps the working day in view.
  // The dependency array length must stay constant, so the span travels as a single value.
  const span = `${first}-${last}`;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const target = p.days.length === 1 ? 0 : Math.max(0, (first - 1) * hour);
    el.scrollTop = Math.min(target, Math.max(0, el.scrollHeight - el.clientHeight));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.days.join(","), p.view, p.tz, span, hour]);

  const cols = `40px repeat(${p.days.length}, minmax(0, 1fr))`;
  return (
    <div>
      <div className="grid border-b border-border" style={{ gridTemplateColumns: cols }}>
        <div />
        {p.days.map((d) => (
          <button
            key={d}
            onClick={() => {
              p.onAnchor(d);
              p.onView("day");
            }}
            className={cn(
              "flex flex-col items-center py-1.5 text-xs leading-tight hover:bg-muted",
              // A single day has room for the full weekday name; seven columns do not.
              p.days.length === 1
                ? "gap-0.5 text-sm"
                : "sm:flex-row sm:justify-center sm:gap-1 sm:py-2 sm:text-sm",
              d === p.today && "text-primary font-semibold",
            )}
          >
            {p.days.length === 1 ? (
              <span className="font-display text-base">{fmtKey(d, { weekday: "long" })}</span>
            ) : (
              <>
                {/* Abbreviated to one letter on phones so seven columns never collide. */}
                <span aria-hidden className="sm:hidden">
                  {fmtKey(d, { weekday: "narrow" })}
                </span>
                <span className="hidden sm:inline">{fmtKey(d, { weekday: "short" })}</span>
              </>
            )}
            <span className={cn(p.days.length === 1 ? "text-xs" : "text-sm sm:text-base")}>
              {fmtKey(d, { day: "numeric" })}
            </span>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[20rem]">
          <LoadMore
            direction="above"
            onStep={(hours) => setAbove((n) => Math.min(n + hours, core.from))}
          />
          {/* As tall as the hours actually shown, capped so a long day still scrolls rather
              than pushing the rest of the page out of view. */}
          <div
            ref={scroller}
            className="overflow-y-auto"
            style={{ height: Math.min(hours.length * hour, cap) }}
          >
            <div className="relative grid" style={{ gridTemplateColumns: cols }}>
              <div>
                {hours.map((h) => (
                  <div
                    key={h}
                    style={{ height: hour }}
                    className="pr-2 text-right text-xs text-muted-foreground"
                  >
                    {h ? `${pad(h)}:00` : ""}
                  </div>
                ))}
              </div>
              {p.days.map((d) => (
                <div key={d} className="relative border-l border-border">
                  {hours.map((h) => {
                    const iso = localInputToIso(`${d}T${pad(h)}:00`, p.tz);
                    const blocked = p.blocked(
                      iso,
                      new Date(Date.parse(iso) + 15 * 60000).toISOString(),
                    );
                    return (
                      <button
                        key={h}
                        style={{ height: hour }}
                        disabled={blocked}
                        aria-label={blocked ? undefined : `Add availability ${d} ${pad(h)}:00`}
                        onClick={() => p.onCreate(iso)}
                        className={cn(
                          "block w-full border-b border-border/60",
                          blocked ? "cursor-not-allowed bg-muted/60" : "hover:bg-accent/60",
                        )}
                      />
                    );
                  })}
                  {p.slots
                    .filter((s) => dayKey(s.start, p.tz) === d)
                    .map((s) => {
                      // Position relative to the first hour shown, not midnight. The height is
                      // proportional, never padded to a minimum — padding short slots to a
                      // readable height makes back-to-back 15-minute calls overlap.
                      const top = (minutesOfDay(s.start, p.tz) / 60 - first) * hour;
                      const height = Math.min(
                        ((Date.parse(s.end) - Date.parse(s.start)) / 3600000) * hour,
                        hours.length * hour - top,
                      );
                      // Too short for several lines: draw the compact one-line label instead.
                      const compact = height < 40;
                      // A booking outside the shown hours would otherwise float over the wrong row.
                      if (top < 0 || top >= hours.length * hour) return null;
                      return (
                        <button
                          key={s.id}
                          onClick={() => p.onSelect(s)}
                          // Narrow cells truncate visually; the full entry is still announced
                          // and available on hover, so nothing is actually lost.
                          title={title(s)}
                          aria-label={title(s)}
                          style={{
                            top,
                            height,
                            ...paint(p.state(s), p.color(s)),
                          }}
                          className={cn(
                            "absolute inset-x-1 flex flex-col overflow-hidden rounded-md text-left text-xs shadow-sm",
                            // A week column leaves ~55px inside a box, so keep the padding tight.
                            compact ? "justify-center px-1 py-0" : "px-1 py-1",
                            tone(p.state(s)),
                          )}
                        >
                          {p.label(s, compact)}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
          <LoadMore
            direction="below"
            onStep={(hours) => setBelow((n) => Math.min(n + hours, 24 - core.to))}
          />
        </div>
      </div>
    </div>
  );
}

/** Reveals more of the day above or below the working window, in 1/2/4/8-hour blocks. */
function LoadMore({
  direction,
  onStep,
}: {
  direction: "above" | "below";
  onStep: (hours: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-1 border-b border-border bg-card px-2 py-1 last:border-b-0">
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <ChevronUp className={cn("size-3", direction === "below" && "rotate-180")} />
        {direction === "above" ? "Show earlier" : "Show later"}
      </span>
      {STEP_SIZES.map((n) => (
        <Button
          key={n}
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={() => onStep(n)}
          aria-label={`Show ${n} more ${n === 1 ? "hour" : "hours"} ${direction === "above" ? "earlier" : "later"}`}
        >
          {n}h
        </Button>
      ))}
    </div>
  );
}

function MonthGrid(p: Props & { today: string }) {
  // Tooltip/announcement text: always the full label, never the compact one.
  const title = (s: Slot) => text(p.label(s, false));
  const first = weekStartKey(p.anchor.slice(0, 8) + "01");
  const month = p.anchor.slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  // Every row is exactly as tall as the others, so one busy day cannot stretch the whole month.
  return (
    // Seven rows: an auto-sized weekday header, then six equal weeks. Without the explicit
    // template the header joins the six rows and gets stretched into a large empty band.
    <div className="grid grid-cols-7 grid-rows-[auto_repeat(6,7rem)]">
      {days.slice(0, 7).map((d) => (
        <div
          key={d}
          className="border-b border-border py-2 text-center text-xs text-muted-foreground"
        >
          {fmtKey(d, { weekday: "short" })}
        </div>
      ))}
      {days.map((d) => {
        const list = p.slots.filter((s) => dayKey(s.start, p.tz) === d);
        const blocked = Array.from({ length: 24 }, (_, h) =>
          localInputToIso(`${d}T${pad(h)}:00`, p.tz),
        ).every((iso) => p.blocked(iso, new Date(Date.parse(iso) + 15 * 60000).toISOString()));
        // Show as many entries as the fixed cell has room for: three, or two when the rest
        // will not fit alongside a "+n more" line. Nothing is hidden without saying so.
        const entries = list.length > 3 ? 2 : list.length;
        const shown = list.slice(0, entries);
        const hidden = list.length - entries;
        return (
          <div
            key={d}
            className={cn(
              "flex min-h-0 flex-col overflow-hidden border-b border-l border-border p-1",
              d.slice(0, 7) !== month && "opacity-50",
              blocked && "bg-muted/60",
            )}
          >
            <button
              onClick={() => {
                p.onAnchor(d);
                p.onView("day");
              }}
              className={cn(
                "mb-1 w-fit shrink-0 rounded px-1.5 text-sm hover:bg-muted",
                d === p.today && "bg-primary text-primary-foreground",
              )}
            >
              {fmtKey(d, { day: "numeric" })}
            </button>
            <div className="min-h-0 shrink space-y-1 overflow-hidden">
              {shown.map((s) => (
                <button
                  key={s.id}
                  onClick={() => p.onSelect(s)}
                  title={title(s)}
                  aria-label={title(s)}
                  style={paint(p.state(s), p.color(s))}
                  className={cn(
                    "block w-full truncate rounded px-1.5 py-0.5 text-left text-xs",
                    tone(p.state(s)),
                  )}
                >
                  {p.label(s, false)}
                </button>
              ))}
              {hidden > 0 && (
                // The month cell never grows: it says how many more bookings there are, and
                // clicking opens that day, where every booking has room.
                <button
                  onClick={() => {
                    p.onAnchor(d);
                    p.onView("day");
                  }}
                  title={`See all ${list.length} bookings on this day`}
                  aria-label={`See all ${list.length} bookings on this day`}
                  className="block w-full truncate rounded px-1.5 text-left text-xs font-medium text-primary hover:bg-muted"
                >
                  +{hidden} booking{hidden === 1 ? "" : "s"} · day view
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
