import { StatusBadge } from "@/components/ui/status";
import { cleaningFigures, cleaningStatus } from "@/lib/cleaning-comparison";
import { usDate } from "@/lib/dates";
import type { OversightRow } from "@/lib/owner-oversight";

/** Staff only: cleaning hours beside homeowner hours, one line per home. */
export function HomeCleaningHours({
  homes,
  homeownerHours,
}: {
  homes: OversightRow["properties"];
  homeownerHours: number;
}) {
  if (homes.length === 0) return null;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        Homeowner and cleaning hours by home
      </p>
      <ul className="mt-1 divide-y divide-border">
        {homes.map((home) => {
          const f = cleaningFigures(home.cleaning);
          const status = cleaningStatus(home.cleaning);
          const unnamed = home.cleaning?.unnamedCleans ?? 0;
          return (
            <li
              key={home.id}
              className="grid grid-cols-2 gap-x-3 gap-y-2 py-2 text-sm sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1.1fr)] sm:items-start"
            >
              <p className="col-span-2 min-w-0 font-medium sm:col-span-1">{home.name}</p>
              <Figure
                label="Homeowner"
                value={homeownerHours}
                note={homes.length > 1 ? "Shared across homes" : undefined}
              />
              {f ? (
                <>
                  <Figure
                    label="All cleaners"
                    value={f.all}
                    note={
                      home.cleaning?.trackedFrom
                        ? `Since ${usDate(home.cleaning.trackedFrom)}`
                        : undefined
                    }
                  />
                  <Figure label="Highest single cleaner" value={f.highest} />
                  <div className="min-w-0">
                    <StatusBadge tone={status === "Not confirmed yet" ? "review" : "closed"}>
                      {status}
                    </StatusBadge>
                    {unnamed > 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {unnamed} {unnamed === 1 ? "cleaning has" : "cleanings have"} no named
                        cleaner and {unnamed === 1 ? "is" : "are"} not in these hours
                      </p>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground sm:col-span-3">{status}</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: number;
  note?: string | undefined;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{value} hrs</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}
