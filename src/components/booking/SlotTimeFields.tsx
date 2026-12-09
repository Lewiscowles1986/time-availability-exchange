import { isoToLocalInput, localInputToIso } from "@/lib/time";

/** Plain-input styling shared by native date/time/select fields. */
export const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

export interface SlotTimes {
  date: string;
  from: string;
  until: string;
}

export function timesFromIso(start: string, end: string, tz: string): SlotTimes {
  const a = isoToLocalInput(start, tz);
  const b = isoToLocalInput(end, tz);
  return { date: a.slice(0, 10), from: a.slice(11, 16), until: b.slice(11, 16) };
}
/** Local date + times in tz -> UTC ISO range, or null when incomplete or the end isn't after the start. */
export function timesToIso(t: SlotTimes, tz: string): { start: string; end: string } | null {
  if (!t.date || !t.from || !t.until) return null;
  const start = localInputToIso(`${t.date}T${t.from}`, tz);
  const end = localInputToIso(`${t.date}T${t.until}`, tz);
  return Date.parse(end) > Date.parse(start) ? { start, end } : null;
}

export function SlotTimeFields({
  value,
  onChange,
  tz,
  legend = "When",
}: {
  value: SlotTimes;
  onChange: (v: SlotTimes) => void;
  tz: string;
  legend?: string;
}) {
  const set = (k: keyof SlotTimes) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...value, [k]: e.target.value });
  return (
    <fieldset className="rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-medium">
        {legend} <span className="font-normal text-muted-foreground">({tz})</span>
      </legend>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">Date</span>
          <input
            type="date"
            required
            className={fieldClass}
            value={value.date}
            onChange={set("date")}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">From</span>
          <input
            type="time"
            required
            step={900}
            className={fieldClass}
            value={value.from}
            onChange={set("from")}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">Until</span>
          <input
            type="time"
            required
            step={900}
            className={fieldClass}
            value={value.until}
            onChange={set("until")}
          />
        </label>
      </div>
    </fieldset>
  );
}
