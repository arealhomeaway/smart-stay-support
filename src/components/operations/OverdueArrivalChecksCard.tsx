/** Oversight: overdue arrival checks and the one-step bulk close (change 3 of 5). Leaders only. */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/components/DemoProvider";
import { SectionCard } from "@/components/ui/page";

export function OverdueArrivalChecksCard() {
  const {demoMode,demoReady}=useDemo();
  const q = useQuery({
    queryKey: ["overdue-arrival-checks",demoMode],
    enabled:demoReady,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("arrival_checks")
        .select("id, properties!inner(is_demo)", { count: "exact", head: true }).eq("properties.is_demo",demoMode)
        .eq("status", "open").is("cleared_at", null).lt("deadline_at", new Date().toISOString());
      if (error) throw error;
      return count ?? 0;
    },
  });
  const n = q.data ?? 0;
  return (
    <SectionCard title="Overdue arrival checks">
      <div className="flex flex-wrap items-center justify-between gap-3" data-testid="overdue-arrival-checks">
        <p className="numeric text-2xl font-semibold">{q.isError ? 'Not available' : !demoReady||q.isPending ? '…' : n}</p>
        <Button asChild className="min-h-11" variant="outline"><Link to="/routines">Open arrival checks</Link></Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Open checks past their deadline.</p>
    </SectionCard>
  );
}
