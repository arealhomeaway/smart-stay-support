/** Admin tools (Ops Fix 2): work order names left out of arrival check step 3. Admin and Directors edit. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SectionCard } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRole } from "@/hooks/useRole";
import { ARRIVAL_HIDDEN_NAMES_KEY, parseArrivalHiddenNames } from "@/lib/arrival-check";
import { saveArrivalHiddenNames } from "@/lib/arrival-hidden-names.functions";

export function ArrivalHiddenNamesPanel() {
  const qc = useQueryClient();
  const { can, readOnly } = useRole();
  const canEdit = can("automations_edit") && !readOnly;
  const save = useServerFn(saveArrivalHiddenNames);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["arrival-hidden-names"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("value").eq("key", ARRIVAL_HIDDEN_NAMES_KEY).maybeSingle();
      if (error) throw new Error(error.message);
      return parseArrivalHiddenNames(data?.value ?? null);
    },
  });
  const names = q.data ?? [];
  async function write(next: string[]) {
    setBusy(true);
    try {
      const r = await save({ data: { names: next } });
      if (!r.ok) { toast.error(r.message); return; }
      toast.success("Saved.");
      setDraft("");
      await qc.invalidateQueries({ queryKey: ["arrival-hidden-names"] });
    } catch { toast.error("Not saved. Try again."); }
    finally { setBusy(false); }
  }
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (names.some((n) => n.toLowerCase() === name.toLowerCase())) { toast.error("That name is already on the list."); return; }
    void write([...names, name]);
  };
  return (
    <SectionCard title="Arrival checks: work orders to hide" description="A scheduled work order whose name contains one of these is left out of the arrival check repairs step.">
      <div className="space-y-3" data-testid="arrival-hidden-names">
        {q.isPending ? <p className="text-sm text-muted-foreground">Loading...</p> : q.error ? <p role="alert" className="text-sm text-destructive">The list could not load.</p> : names.length === 0 ? <p className="text-sm text-muted-foreground">No names. Every open repair shows.</p> : (
          <ul className="flex flex-wrap gap-2">
            {names.map((n) => (
              <li key={n} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-muted/40 pl-4 pr-1 text-sm">
                {n}
                {canEdit ? <Button variant="ghost" size="icon" className="min-h-11 min-w-11 rounded-full" aria-label={`Remove ${n}`} disabled={busy} onClick={() => void write(names.filter((x) => x !== n))}><X className="size-4" /></Button> : <span className="pr-3" />}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <Input className="h-11 max-w-xs" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Pool Service" aria-label="Work order name to hide" maxLength={80} />
            <Button type="submit" className="min-h-11" disabled={busy || !draft.trim()}>Add</Button>
          </form>
        ) : <p className="text-xs text-muted-foreground">View only.</p>}
      </div>
    </SectionCard>
  );
}
