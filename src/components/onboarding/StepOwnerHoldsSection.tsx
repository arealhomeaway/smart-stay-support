/** Help Ticket #36: optional "Holds these steps" on an owner touchpoint. Empty = owner work never blocks. */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { readStepOwnerHolds, saveStepOwnerHolds } from "@/lib/owner-holds.functions";

export function StepOwnerHoldsSection({ templateId, stepId, steps }: { templateId: string; stepId: string; steps: { id: string; title: string; stage: string }[] }) {
  const qc = useQueryClient();
  const read = useServerFn(readStepOwnerHolds);
  const save = useServerFn(saveStepOwnerHolds);
  const key = ["step-owner-holds", templateId];
  const q = useQuery({ queryKey: key, queryFn: () => read({ data: { templateId } }) });
  const stored = q.data?.byStep[stepId] ?? [];
  const [held, setHeld] = useState<string[]>(stored);
  useEffect(() => setHeld(q.data?.byStep[stepId] ?? []), [q.data, stepId]);
  const m = useMutation({
    mutationFn: () => save({ data: { stepId, heldStepIds: held } }),
    onSuccess: () => { toast.success("Holds saved."); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ["owner-holds"] }); },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  if (!q.data?.ready) return null;
  const changed = held.length !== stored.length || held.some((x) => !stored.includes(x));
  return (
    <div className="mt-2 space-y-2 rounded-md border border-border p-3">
      <Label>Holds these steps</Label>
      <p className="text-xs text-muted-foreground">Optional. Until the owner finishes this, the steps you pick show Waiting on owner.</p>
      <div className="max-h-48 space-y-1 overflow-y-auto">
        {steps.filter((o) => o.id !== stepId).map((o) => (
          <label key={o.id} className="flex min-h-11 min-w-0 items-center gap-2 text-sm">
            <Checkbox className="shrink-0" checked={held.includes(o.id)} onCheckedChange={(v) => setHeld((cur) => (v ? [...cur, o.id] : cur.filter((x) => x !== o.id)))} />
            <span className="w-0 min-w-0 flex-1 truncate">{o.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{o.stage}</span>
          </label>
        ))}
      </div>
      <Button type="button" size="sm" variant="secondary" className="min-h-11" disabled={!changed || m.isPending} onClick={() => m.mutate()}>Save holds</Button>
    </div>
  );
}
