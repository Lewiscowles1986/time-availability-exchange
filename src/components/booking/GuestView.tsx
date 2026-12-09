import { toast } from "sonner";
import { CalendarDays, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Slot } from "@/mocks/db";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useSettings, useSlotActions, useSlots } from "@/lib/api";
import { buildIcs, downloadFile } from "@/lib/time";
import { SlotList, timeRange } from "./SlotList";

export function GuestView() {
  const { user, users, timezone, readOnly } = useCurrentUser();
  const { data: slots = [] } = useSlots();
  const { book } = useSlotActions();
  const host = (id: string) => users.find((u) => u.id === id);
  const mine = slots.filter((s) => s.bookedBy === user?.id);
  const others = slots.filter((s) => s.bookedBy !== user?.id);

  const ics = (s: Slot) =>
    downloadFile(`invite-${s.id}.ics`, buildIcs(s, host(s.hostId), user), "text/calendar");

  const mineRow = (s: Slot) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-primary/40 bg-accent px-4 py-3">
      <div className="min-w-0">
        <p className="font-medium">
          {timeRange(s, timezone)} · {host(s.hostId)?.name} ·{" "}
          <TypeName hostId={s.hostId} typeId={s.typeId} />
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {s.status === "cancelled"
            ? `Cancelled by host${s.cancelReason ? ` — “${s.cancelReason}”` : ""}`
            : (s.summary ?? host(s.hostId)?.position)}
        </p>
      </div>
      {s.status === "cancelled" ? (
        <Badge variant="outline">cancelled</Badge>
      ) : (
        <Button size="sm" onClick={() => ics(s)}>
          <CalendarDays /> Invite
        </Button>
      )}
    </div>
  );

  const otherRow = (s: Slot) => {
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
          {s.summary && <p className="truncate text-xs text-muted-foreground">{s.summary}</p>}
        </div>
        {open ? (
          <Button
            size="sm"
            variant="outline"
            disabled={book.isPending || readOnly}
            title={readOnly ? "Read-only: an admin is viewing this schedule" : undefined}
            onClick={() =>
              book.mutate(s.id, {
                onSuccess: (b) =>
                  toast.success("Reserved", {
                    action: { label: "Download invite", onClick: () => ics(b) },
                  }),
                onError: (e) => toast.error(e.message),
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
        <h2 className="mb-4 font-display text-xl">My appointments</h2>
        <SlotList
          slots={mine}
          tz={timezone}
          render={mineRow}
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
        <SlotList
          slots={others}
          tz={timezone}
          render={otherRow}
          empty="Nobody has offered time yet."
        />
      </section>
    </div>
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
