import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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
const HOUR = 48;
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
  label: (s: Slot) => ReactNode;
  /** Category colour (hex) for a slot. */
  color: (s: Slot) => string | undefined;
}

const paint = (s: Slot, c?: string) =>
  !c || s.status === "cancelled"
    ? {}
    : s.status === "booked"
      ? { background: c, color: "#fff", borderLeft: `4px solid ${c}` }
      : { background: `${c}1f`, borderLeft: `4px solid ${c}` };
const tone = (s: Slot) =>
  s.status === "booked"
    ? "bg-primary text-primary-foreground"
    : s.status === "cancelled"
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
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 8 * HOUR;
  }, []);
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
          <div ref={scroller} className="h-[480px] overflow-y-auto sm:h-[600px]">
            <div className="relative grid" style={{ gridTemplateColumns: cols }}>
              <div>
                {Array.from({ length: 24 }, (_, h) => (
                  <div
                    key={h}
                    style={{ height: HOUR }}
                    className="pr-2 text-right text-xs text-muted-foreground"
                  >
                    {h ? `${pad(h)}:00` : ""}
                  </div>
                ))}
              </div>
              {p.days.map((d) => (
                <div key={d} className="relative border-l border-border">
                  {Array.from({ length: 24 }, (_, h) => {
                    const iso = localInputToIso(`${d}T${pad(h)}:00`, p.tz);
                    const blocked = p.blocked(
                      iso,
                      new Date(Date.parse(iso) + 15 * 60000).toISOString(),
                    );
                    return (
                      <button
                        key={h}
                        style={{ height: HOUR }}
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
                      const top = (minutesOfDay(s.start, p.tz) / 60) * HOUR;
                      const h = Math.max(
                        20,
                        ((Date.parse(s.end) - Date.parse(s.start)) / 3600000) * HOUR,
                      );
                      return (
                        <button
                          key={s.id}
                          onClick={() => p.onSelect(s)}
                          style={{
                            top,
                            height: Math.min(h, 24 * HOUR - top),
                            ...paint(s, p.color(s)),
                          }}
                          className={cn(
                            "absolute inset-x-1 overflow-hidden rounded-md px-2 py-1 text-left text-xs shadow-sm",
                            tone(s),
                          )}
                        >
                          {p.label(s)}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MonthGrid(p: Props & { today: string }) {
  const first = weekStartKey(p.anchor.slice(0, 8) + "01");
  const month = p.anchor.slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  return (
    <div className="grid grid-cols-7">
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
        return (
          <div
            key={d}
            className={cn(
              "min-h-28 border-b border-l border-border p-1",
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
                "mb-1 rounded px-1.5 text-sm hover:bg-muted",
                d === p.today && "bg-primary text-primary-foreground",
              )}
            >
              {fmtKey(d, { day: "numeric" })}
            </button>
            <div className="space-y-1">
              {list.slice(0, 3).map((s) => (
                <button
                  key={s.id}
                  onClick={() => p.onSelect(s)}
                  style={paint(s, p.color(s))}
                  className={cn(
                    "block w-full truncate rounded px-1.5 py-0.5 text-left text-xs",
                    tone(s),
                  )}
                >
                  {p.label(s)}
                </button>
              ))}
              {list.length > 3 && (
                <p className="px-1.5 text-xs text-muted-foreground">+{list.length - 3} more</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
