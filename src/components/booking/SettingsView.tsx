import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_ORG,
  DEFAULT_WORK,
  effectiveWindow,
  type AvailabilityType,
  type OrgSettings,
} from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useOrgSettings, useSaveOrgSettings, useSaveSettings, useSettings } from "@/lib/api";

const DAY_LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function DayPicker({
  value,
  onChange,
  allowed,
}: {
  value: number[];
  onChange: (days: number[]) => void;
  allowed: number[];
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Working days">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const on = value.includes(d);
        const permitted = allowed.includes(d);
        return (
          <Button
            key={d}
            type="button"
            size="sm"
            variant={on ? "default" : "outline"}
            aria-pressed={on}
            disabled={!permitted}
            title={permitted ? undefined : "Turned off for the whole organisation"}
            className="w-14"
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d].sort())}
          >
            {DAY_LABEL[d]}
          </Button>
        );
      })}
    </div>
  );
}

/** Admin-only: the organisation-wide window that individual settings can only narrow. */
function OrgWindowSection() {
  const { data, isLoading } = useOrgSettings();
  const save = useSaveOrgSettings();
  const [org, setOrg] = useState<OrgSettings>(DEFAULT_ORG);

  useEffect(() => {
    if (data) setOrg(data);
  }, [data]);

  return (
    <section className="rounded-xl border border-primary/30 bg-card p-5">
      <h2 className="font-display text-xl">Organisation window</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Everyone offering availability is limited to these hours and days (default 09:00–17:00,
        Monday to Friday). People can narrow this in their own settings, but can never add time
        outside it.
      </p>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <Label htmlFor="org-start">From</Label>
              <Input
                id="org-start"
                type="time"
                step={900}
                className="mt-1 w-32"
                value={org.workStart}
                onChange={(e) => setOrg({ ...org, workStart: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="org-end">Until</Label>
              <Input
                id="org-end"
                type="time"
                step={900}
                className="mt-1 w-32"
                value={org.workEnd}
                onChange={(e) => setOrg({ ...org, workEnd: e.target.value })}
              />
            </div>
          </div>
          <p className="mb-2 mt-5 text-sm font-medium">Days</p>
          <DayPicker
            value={org.workDays}
            onChange={(workDays) => setOrg({ ...org, workDays })}
            allowed={[0, 1, 2, 3, 4, 5, 6]}
          />
          <div className="mt-4">
            <Button
              onClick={() =>
                save.mutate(org, {
                  onSuccess: () => toast.success("Organisation window saved"),
                  onError: (e) => toast.error(e.message),
                })
              }
              disabled={save.isPending}
            >
              Save organisation window
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function SettingsView() {
  const { isAdmin } = useCurrentUser();
  // An admin sets the org window and the types their screening calls use.
  if (isAdmin)
    return (
      <div className="max-w-2xl space-y-8">
        <OrgWindowSection />
        <HostSettingsForm />
      </div>
    );
  return <HostSettingsForm />;
}

/** A host's own settings: booking window, availability types and a window narrowed inside the org's. */
function HostSettingsForm() {
  const { user, timezone } = useCurrentUser();
  const { data } = useSettings();
  const { data: org } = useOrgSettings();
  const save = useSaveSettings();
  const [days, setDays] = useState("0");
  const [types, setTypes] = useState<AvailabilityType[]>([]);
  const [workStart, setWorkStart] = useState(DEFAULT_WORK.workStart);
  const [workEnd, setWorkEnd] = useState(DEFAULT_WORK.workEnd);
  const [workDays, setWorkDays] = useState<number[]>(DEFAULT_WORK.workDays);
  const [minutes, setMinutes] = useState("60");

  useEffect(() => {
    if (!data) return;
    setDays(String(data.minNoticeDays));
    setTypes(data.types);
    setWorkStart(data.workStart ?? DEFAULT_WORK.workStart);
    setWorkEnd(data.workEnd ?? DEFAULT_WORK.workEnd);
    setWorkDays(data.workDays ?? DEFAULT_WORK.workDays);
    setMinutes(String(data.defaultMinutes ?? 60));
  }, [data]);

  if (user?.role !== "host")
    return (
      <p className="text-muted-foreground">
        Settings are for people offering availability. As a candidate, you'll see your appointments
        on the calendar.
      </p>
    );

  // What this person may choose: the org window, intersected with anything they've narrowed it to.
  const allowed = org
    ? effectiveWindow(data ?? { ...DEFAULT_WORK, minNoticeDays: 0, types: [] }, org)
    : null;

  const patch = (i: number, p: Partial<AvailabilityType>) =>
    setTypes((ts) => ts.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const capInput = (
    i: number,
    key: "softHours" | "hardHours",
    v: number | undefined,
    label: string,
  ) => (
    <Input
      aria-label={label}
      type="number"
      min={0}
      step={0.5}
      placeholder="none"
      value={v ?? ""}
      onChange={(e) =>
        setTypes((ts) =>
          ts.map((t, j) => {
            if (j !== i) return t;
            const { [key]: _drop, ...rest } = t;
            return e.target.value === "" ? rest : { ...rest, [key]: Number(e.target.value) };
          }),
        )
      }
    />
  );

  return (
    <div className="max-w-2xl space-y-8">
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Booking window</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          New availability can only be added from the start of the day this many days out. 0 means
          any later time today.
        </p>
        <Label htmlFor="days">Days out</Label>
        <Input
          id="days"
          type="number"
          min={0}
          step={1}
          className="mt-1 w-32"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
        <p className="mt-4 mb-1 text-sm text-muted-foreground">
          New slots are this long by default. This only affects your own diary.
        </p>
        <Label htmlFor="default-minutes">Default length (minutes)</Label>
        <Input
          id="default-minutes"
          type="number"
          min={5}
          step={5}
          className="mt-1 w-32"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Working hours</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Times and days outside these can't be picked on your calendar. Hours are in {timezone}.
          {org
            ? ` You can narrow the organisation's ${org.workStart}–${org.workEnd}, ${org.workDays.map((d) => DAY_LABEL[d]).join("/")} window, but not go beyond it.`
            : ""}
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <Label htmlFor="work-start">From</Label>
            <Input
              id="work-start"
              type="time"
              step={900}
              min={org?.workStart}
              max={org?.workEnd}
              className="mt-1 w-32"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="work-end">Until</Label>
            <Input
              id="work-end"
              type="time"
              step={900}
              min={org?.workStart}
              max={org?.workEnd}
              className="mt-1 w-32"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
            />
          </div>
        </div>
        <p className="mb-2 mt-5 text-sm font-medium">Days</p>
        <DayPicker
          value={workDays}
          onChange={setWorkDays}
          allowed={allowed ? (org?.workDays ?? DEFAULT_ORG.workDays) : DEFAULT_ORG.workDays}
        />
        {allowed && allowed.workDays.length === 0 && (
          <p className="mt-2 text-sm text-destructive">
            Your choices are entirely outside the organisation window — the organisation needs to
            open at least one of these days.
          </p>
        )}
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl">Availability types</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Others can see these, so everyone knows how your shared time is allocated. Caps are{" "}
          <strong>weekly hours</strong>: a soft cap warns, a hard cap stops you adding more in that
          week. Leave blank for none.
        </p>
        <div className="space-y-2">
          <div className="grid grid-cols-[40px_minmax(0,1fr)_90px_90px_auto] gap-2 text-xs text-muted-foreground">
            <span>Colour</span>
            <span>Title</span>
            <span>Soft cap</span>
            <span>Hard cap</span>
            <span className="w-9" />
          </div>
          {types.map((t, i) => (
            <div
              key={t.id || i}
              className="grid grid-cols-[40px_minmax(0,1fr)_90px_90px_auto] items-center gap-2"
            >
              <input
                aria-label="Colour"
                type="color"
                value={t.color}
                onChange={(e) => patch(i, { color: e.target.value })}
                className="h-9 w-10 cursor-pointer rounded border border-border bg-transparent"
              />
              <Input
                aria-label="Title"
                value={t.name}
                onChange={(e) => patch(i, { name: e.target.value })}
              />
              {capInput(i, "softHours", t.softHours, "Soft cap (hours per week)")}
              {capInput(i, "hardHours", t.hardHours, "Hard cap (hours per week)")}
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Remove ${t.name}`}
                onClick={() => setTypes((ts) => ts.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => setTypes((ts) => [...ts, { id: "", name: "", color: "#7c3aed" }])}
        >
          <Plus /> Add type
        </Button>
      </section>
      <Button
        onClick={() =>
          save.mutate(
            {
              defaultMinutes: Number(minutes),
              minNoticeDays: Number(days),
              types,
              timezone,
              workStart,
              workEnd,
              workDays,
            },
            {
              onSuccess: () => toast.success("Settings saved"),
              onError: (e) => toast.error(e.message),
            },
          )
        }
        disabled={save.isPending}
      >
        Save settings
      </Button>
    </div>
  );
}
