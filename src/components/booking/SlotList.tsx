import type { ReactNode } from "react";
import type { Slot } from "@/mocks/db";
import { dayKey, fmtDay, fmtTime } from "@/lib/time";

export function SlotList({
  slots,
  tz,
  render,
  empty,
}: {
  slots: Slot[];
  tz: string;
  render: (s: Slot) => ReactNode;
  empty: string;
}) {
  if (!slots.length)
    return (
      <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
        {empty}
      </p>
    );
  const groups = new Map<string, Slot[]>();
  for (const s of slots)
    groups.set(dayKey(s.start, tz), [...(groups.get(dayKey(s.start, tz)) ?? []), s]);
  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([k, list]) => (
        <section key={k}>
          <h3 className="mb-2 font-display text-lg">{fmtDay(list[0]!.start, tz)}</h3>
          <ul className="space-y-2">
            {list.map((s) => (
              <li key={s.id}>{render(s)}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function timeRange(s: Slot, tz: string) {
  return `${fmtTime(s.start, tz)} – ${fmtTime(s.end, tz)}`;
}
