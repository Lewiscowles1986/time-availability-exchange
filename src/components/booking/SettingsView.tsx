import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_WORK, type AvailabilityType } from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useSaveSettings, useSettings } from "@/lib/api";

export function SettingsView() {
  const { user, timezone } = useCurrentUser();
  const { data } = useSettings();
  const save = useSaveSettings();
  const [days, setDays] = useState("0");
  const [types, setTypes] = useState<AvailabilityType[]>([]);
  const [workStart, setWorkStart] = useState(DEFAULT_WORK.workStart);
  const [workEnd, setWorkEnd] = useState(DEFAULT_WORK.workEnd);
  const [workDays, setWorkDays] = useState<number[]>(DEFAULT_WORK.workDays);

  useEffect(() => {
    if (!data) return;
    setDays(String(data.minNoticeDays));
    setTypes(data.types);
    setWorkStart(data.workStart ?? DEFAULT_WORK.workStart);
    setWorkEnd(data.workEnd ?? DEFAULT_WORK.workEnd);
    setWorkDays(data.workDays ?? DEFAULT_WORK.workDays);
  }, [data]);

  if (user?.role !== "host") return <p className="text-muted-foreground">Settings are for people offering availability.</p>;

  const patch = (i: number, p: Partial<AvailabilityType>) => setTypes((ts) => ts.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const capInput = (i: number, key: "softHours" | "hardHours", v: number | undefined, label: string) => (
    <Input aria-label={label} type="number" min={0} step={0.5} placeholder="none" value={v ?? ""}
      onChange={(e) => setTypes((ts) => ts.map((t, j) => {
        if (j !== i) return t;
        const { [key]: _drop, ...rest } = t;
        return e.target.value === "" ? rest : { ...rest, [key]: Number(e.target.value) };
      }))} />
  );

  return (
    <div className="max-w-2xl space-y-8">
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Booking window</h2>
        <p className="mb-4 text-sm text-muted-foreground">New availability can only be added from the start of the day this many days out. 0 means any later time today.</p>
        <Label htmlFor="days">Days out</Label>
        <Input id="days" type="number" min={0} step={1} className="mt-1 w-32" value={days} onChange={(e) => setDays(e.target.value)} />
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Working hours</h2>
        <p className="mb-4 text-sm text-muted-foreground">Times and days outside these can't be picked on your calendar. Hours are in {timezone}.</p>
        <div className="flex flex-wrap items-end gap-4">
          <div><Label htmlFor="work-start">From</Label><Input id="work-start" type="time" step={900} className="mt-1 w-32" value={workStart} onChange={(e) => setWorkStart(e.target.value)} /></div>
          <div><Label htmlFor="work-end">Until</Label><Input id="work-end" type="time" step={900} className="mt-1 w-32" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} /></div>
        </div>
        <p className="mb-2 mt-5 text-sm font-medium">Days</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Working days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const on = workDays.includes(d);
            return (
              <Button key={d} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} className="w-14"
                onClick={() => setWorkDays((ws) => (on ? ws.filter((x) => x !== d) : [...ws, d]))}>
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]}
              </Button>
            );
          })}
        </div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Availability types</h2>
        <p className="mb-4 text-sm text-muted-foreground">Others can see these, so everyone knows how your shared time is allocated. Weekly caps in hours: a soft cap warns, a hard cap stops you adding more. Leave blank for none.</p>
        <div className="space-y-2">
          <div className="grid grid-cols-[40px_minmax(0,1fr)_90px_90px_auto] gap-2 text-xs text-muted-foreground"><span>Colour</span><span>Title</span><span>Soft cap</span><span>Hard cap</span><span className="w-9" /></div>
          {types.map((t, i) => (
            <div key={t.id || i} className="grid grid-cols-[40px_minmax(0,1fr)_90px_90px_auto] items-center gap-2">
              <input aria-label="Colour" type="color" value={t.color} onChange={(e) => patch(i, { color: e.target.value })} className="h-9 w-10 cursor-pointer rounded border border-border bg-transparent" />
              <Input aria-label="Title" value={t.name} onChange={(e) => patch(i, { name: e.target.value })} />
              {capInput(i, "softHours", t.softHours, "Soft cap (hours per week)")}
              {capInput(i, "hardHours", t.hardHours, "Hard cap (hours per week)")}
              <Button size="icon" variant="ghost" aria-label={`Remove ${t.name}`} onClick={() => setTypes((ts) => ts.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
        </div>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setTypes((ts) => [...ts, { id: "", name: "", color: "#7c3aed" }])}><Plus /> Add type</Button>
      </section>
      <Button onClick={() => save.mutate({ minNoticeDays: Number(days), types, timezone, workStart, workEnd, workDays }, { onSuccess: () => toast.success("Settings saved"), onError: (e) => toast.error(e.message) })} disabled={save.isPending}>Save settings</Button>
    </div>
  );
}
