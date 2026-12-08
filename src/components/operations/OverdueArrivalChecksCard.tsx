/** Oversight: overdue arrival checks and the one-step bulk close (change 3 of 5). Leaders only. */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/page";

type Db = { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

export function OverdueArrivalChecksCard() {
  const q = useQuery({
    queryKey: ["overdue-arrival-checks"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await (supabase as unknown as Db).from("arrival_checks")
        .select("id", { count: "exact", head: true })
        .eq("status", "open").is("cleared_at", null).lt("deadline_at", new Date().toISOString());
      if (error) throw error;
      return count ?? 0;
    },
  });
  const n = q.data ?? 0;
  return (
    <SectionCard title="Overdue arrival checks">
      <div className="flex flex-wrap items-center justify-between gap-3" data-testid="overdue-arrival-checks">
        <p className="numeric text-2xl font-semibold">{q.isError ? 'Not available' : n}</p>
        <Button asChild className="min-h-11" variant="outline"><Link to="/routines">Open arrival checks</Link></Button>
      </div>
    </SectionCard>
  );
}
