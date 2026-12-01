/** #45: the required Exhibit D choice on its step, and the Option 2 fee reminder on the matrix step. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { EXHIBIT_D_OPTIONS, matrixReminder } from "@/lib/exhibit-d";
import { readExhibitDFn, setExhibitDFn } from "@/lib/exhibit-d.functions";

export function useExhibitD(propertyId: string | undefined) {
  const read = useServerFn(readExhibitDFn);
  return useQuery({ queryKey: ["exhibit-d", propertyId ?? "none"], queryFn: () => read({ data: { propertyId: propertyId! } }), enabled: Boolean(propertyId) });
}

export function ExhibitDChoice({ propertyId, canEdit }: { propertyId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useExhibitD(propertyId);
  const saveFn = useServerFn(setExhibitDFn);
  const [pick, setPick] = useState<string>("");
  const saved = q.data?.option ?? null;
  const save = useMutation({
    mutationFn: (option: "1" | "2" | "3") => saveFn({ data: { propertyId, option } }),
    onSuccess: async (r) => {
      toast.success(r.voided ? `Saved. ${r.voided} utility setup ${r.voided === 1 ? "step" : "steps"} voided.` : "Saved.");
      await Promise.all([qc.invalidateQueries({ queryKey: ["exhibit-d", propertyId] }), qc.invalidateQueries()]);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.data && !q.data.ready) return null;
  const value = pick || saved || "";
  return (
    <section className="space-y-2 rounded-md border border-border p-3" aria-label="Exhibit D">
      <Label className="text-sm font-medium">Exhibit D choice (required)</Label>
      <RadioGroup value={value} onValueChange={setPick} disabled={!canEdit || save.isPending}>
        {EXHIBIT_D_OPTIONS.map((o) => (
          <label key={o.value} className="flex min-h-11 items-center gap-2 text-sm">
            <RadioGroupItem value={o.value} /> {o.label}
          </label>
        ))}
      </RadioGroup>
      {pick === "3" && saved !== "3" ? <p className="text-xs text-muted-foreground">Saving voids this home's utility setup steps. The utility matrix step stays.</p> : null}
      {canEdit ? (
        <Button size="sm" className="min-h-11" disabled={!pick || pick === saved || save.isPending} onClick={() => save.mutate(pick as "1" | "2" | "3")}>
          Save choice
        </Button>
      ) : null}
    </section>
  );
}

export function ExhibitDMatrixReminder({ propertyId }: { propertyId: string }) {
  const q = useExhibitD(propertyId);
  const text = matrixReminder(q.data?.option);
  return text ? <p className="rounded-md border border-border bg-muted/40 p-3 text-sm font-medium">{text}</p> : null;
}
