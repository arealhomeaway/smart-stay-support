import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { SectionCard } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type {
  MappingCatalogGroup,
  MappingRequirement,
  RequirementMapping,
} from "@/lib/breezeway-review-mappings";
import {
  listRequirementMappings,
  saveRequirementMapping,
} from "@/lib/breezeway-review-mappings.functions";

export function BreezewayRequirementMappingPanel() {
  const load = useServerFn(listRequirementMappings);
  const query = useQuery({ queryKey: ["breezeway-requirement-mappings"], queryFn: () => load() });
  const data = query.data;
  return (
    <SectionCard
      title="Breezeway checklist mapping"
      description="Choose the Home Profile field and homeowner visibility for each captured checklist answer."
    >
      {data?.message ? (
        <p
          role="status"
          className="mb-4 rounded-md border border-warning/45 bg-warning/10 p-3 text-sm"
        >
          {data.message}
        </p>
      ) : null}
      {query.isLoading ? <Skeleton className="h-48 w-full" /> : null}
      {query.error ? (
        <p role="alert" className="text-sm text-danger">
          Checklist mappings could not be loaded.
        </p>
      ) : null}
      <div className="divide-y rounded-md border">
        {(data?.requirements ?? []).map((requirement) => (
          <MappingRow
            key={fingerprintKey(requirement)}
            requirement={requirement}
            catalog={data?.catalog ?? []}
          />
        ))}
        {data?.available && data.requirements.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No captured checklist answers yet.</p>
        ) : null}
      </div>
    </SectionCard>
  );
}

function fingerprintKey(requirement: MappingRequirement) {
  return [
    requirement.templateKey,
    requirement.sectionName,
    requirement.actionText,
    requirement.requirementType,
    requirement.occurrence,
  ].join("\u0001");
}

function MappingRow({
  requirement,
  catalog,
}: {
  requirement: MappingRequirement & { mapping: RequirementMapping | null };
  catalog: MappingCatalogGroup[];
}) {
  const fieldId = useId();
  const saveFn = useServerFn(saveRequirementMapping);
  const queryClient = useQueryClient();
  const [destination, setDestination] = useState(requirement.mapping?.destinationItemKey ?? "");
  const [ownerVisible, setOwnerVisible] = useState(requirement.mapping?.ownerVisible ?? false);
  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          fingerprint: {
            templateKey: requirement.templateKey,
            sectionName: requirement.sectionName,
            actionText: requirement.actionText,
            requirementType: requirement.requirementType,
            occurrence: requirement.occurrence,
          },
          destinationItemKey: destination,
          ownerVisible,
          expectedVersion: requirement.mapping?.version ?? 0,
        },
      }),
    onSuccess: () => {
      toast.success("Checklist mapping saved.");
      void queryClient.invalidateQueries({ queryKey: ["breezeway-requirement-mappings"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "The mapping could not be saved."),
  });
  const dirty =
    destination !== (requirement.mapping?.destinationItemKey ?? "") ||
    ownerVisible !== (requirement.mapping?.ownerVisible ?? false);

  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_auto_auto] lg:items-end">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">
          {requirement.templateKey} · {requirement.sectionName}
        </p>
        <p className="mt-1 font-medium">{requirement.actionText}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {requirement.requirementType} · {requirement.answerCount} captured{" "}
          {requirement.answerCount === 1 ? "answer" : "answers"}
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={fieldId}>Home Profile field</Label>
        <Select value={destination} onValueChange={setDestination}>
          <SelectTrigger id={fieldId} className="min-h-11">
            <SelectValue placeholder="Choose a field" />
          </SelectTrigger>
          <SelectContent>
            {catalog.flatMap((group) =>
              group.items.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {group.title} · {item.label}
                </SelectItem>
              )),
            )}
          </SelectContent>
        </Select>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Switch checked={ownerVisible} onCheckedChange={setOwnerVisible} />
        Homeowner visible
      </label>
      <Button
        className="min-h-11"
        disabled={!destination || !dirty || save.isPending}
        onClick={() => save.mutate()}
      >
        <Save className="mr-2 size-4" />
        {save.isPending ? "Saving…" : "Save"}
      </Button>
    </div>
  );
}
