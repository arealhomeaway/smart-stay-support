import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/ui/page";
import { loadAfterStayBlocks } from "@/lib/after-stay-block.functions";

const STATE = {
  arrival_conflict: { text: "Next guest arrives too soon", tone: "destructive" as const },
  needs_block: { text: "Needs block", tone: "destructive" as const },
  short_block: { text: "Block too short", tone: "secondary" as const },
  in_place: { text: "Block in place", tone: "outline" as const },
};
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function AfterStayBlocksSection() {
  const load = useServerFn(loadAfterStayBlocks);
  const q = useQuery({ queryKey: ["after-stay-blocks"], queryFn: () => load() });
  const rows = q.data ?? [];
  const open = rows.filter((r) => r.state !== "in_place").length;
  return (
    <SectionCard title={`After-stay blocks${open ? ` (${open})` : ""}`} description="Long stays checking out in the next 30 days. Place the block in OwnerRez when the guest is not extending.">
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
        : q.isError ? <p className="text-sm text-destructive">Could not load bookings. Try again soon.</p>
        : rows.length === 0 ? <p className="text-sm text-muted-foreground">No long stays need a block.</p>
        : <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.bookingId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 sm:flex sm:items-center">
              <div className="min-w-0 sm:flex-1">
                <p className="truncate font-medium">{r.home}</p>
                <p className="text-sm text-muted-foreground">
                  Checkout {fmt(r.departure)} · {r.nights} nights{r.hasPets ? " · pets" : ""} · {r.requiredDays} day block{r.blockedDays ? ` · ${r.blockedDays} blocked` : ""}
                  {r.nextArrival ? ` · next arrival ${fmt(r.nextArrival)}` : ""}
                </p>
                {r.state === "arrival_conflict" && <p className="text-sm">Ask the Operations Supervisor before blocking.</p>}
              </div>
              <Badge variant={STATE[r.state].tone} className="shrink-0 self-start">{STATE[r.state].text}</Badge>
            </li>))}
        </ul>}
    </SectionCard>
  );
}
