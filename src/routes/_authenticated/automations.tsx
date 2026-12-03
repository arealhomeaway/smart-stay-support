import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RequireCapability } from "@/components/RequireCapability";
import { PageHeader, SectionCard } from "@/components/ui/page";
import { StatusBadge, type StatusTone } from "@/components/ui/status";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRole } from "@/hooks/useRole";
import { usDateTime } from "@/lib/dates";
import {
  AREA_ORDER, AUTOMATIONS, automationStatus, isProtectedSwitch, lastRun, runsThisWeek, toggleKey,
  type AutomationEntry, type AutomationStatus, type JobHealth,
} from "@/lib/automations-catalog";
import { getAutomationsOverview, setAutomationSwitch } from "@/lib/automations.functions";

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => ({ meta: [{ title: "Logic and Automations: Resolve" }, { name: "description", content: "Every automation across Operations and Onboarding." }] }),
  component: () => (
    <RequireCapability capability="automations_view" title="Logic and Automations is for Admin, Directors and the Operations Supervisor">
      <AutomationsPage />
    </RequireCapability>
  ),
  errorComponent: () => <p className="text-muted-foreground">Automations could not be loaded.</p>,
  notFoundComponent: () => <p className="text-muted-foreground">Not found.</p>,
});

const TONE: Record<AutomationStatus, StatusTone> = { On: "resolved", Off: "closed", Broken: "escalated", "Built in": "context" };

function AutomationsPage() {
  const load = useServerFn(getAutomationsOverview);
  const save = useServerFn(setAutomationSwitch);
  const qc = useQueryClient();
  const { can } = useRole();
  const canEdit = can("automations_edit");
  const [open, setOpen] = useState<AutomationEntry | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["automations-overview"], queryFn: () => load() });
  const flags = useMemo(() => new Map((data?.flags ?? []).map((f) => [f.key, f.enabled])), [data]);
  const flagRows = useMemo(() => new Map((data?.flags ?? []).map((f) => [f.key, f])), [data]);
  const jobs = useMemo(() => new Map((data?.jobs ?? []).map((j) => [j.job_name, j])), [data]);
  const mutation = useMutation({
    mutationFn: (v: { key: string; enabled: boolean }) => save({ data: v }),
    onSuccess: (r) => {
      if (!r.ok) toast.error(r.message);
      else toast.success(r.enabled ? "Turned on" : "Turned off");
      void qc.invalidateQueries({ queryKey: ["automations-overview"] });
      void qc.invalidateQueries({ queryKey: ["feature-flags"] });
    },
  });
  const switchesReady = data?.healthState === "ok";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Admin tools" title="Logic and Automations"
        description={canEdit ? "Everything that runs on its own, by area." : "What's running, by area."} />
      {data?.healthState === "pending" ? (
        <p className="rounded-md border border-warning/45 bg-warning/10 p-3 text-sm">Last runs and switches here turn on once the update is approved.</p>
      ) : null}
      {data?.healthState === "error" ? <p className="text-sm text-danger">Last runs could not be loaded.</p> : null}
      {isLoading ? <Skeleton className="h-64 w-full" /> : AREA_ORDER.map((area) => {
        const rows = AUTOMATIONS.filter((a) => a.area === area);
        const groups = [...new Set(rows.map((r) => r.group))];
        const body = groups.map((g) => (
          <div key={g} className="mb-5 last:mb-0">
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{g}</h3>
            <div className="divide-y rounded-md border">
              <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,3fr)_6rem_9rem_7rem_4rem] gap-3 px-3 py-2 text-xs font-medium text-muted-foreground md:grid">
                <span>Name</span><span>What it does</span><span>Status</span><span>Last run</span><span>This week</span><span>On</span>
              </div>
              {rows.filter((r) => r.group === g).map((r) => (
                <Row key={r.id} entry={r} status={automationStatus(r, flags, jobs)} jobs={jobs}
                  canToggle={canEdit && switchesReady && toggleKey(r) !== null} flags={flags}
                  busy={mutation.isPending} onOpen={() => setOpen(r)}
                  onToggle={(enabled) => { const k = toggleKey(r); if (k) mutation.mutate({ key: k, enabled }); }} />
              ))}
            </div>
          </div>
        ));
        return area === "Page settings" ? (
          <details key={area} className="surface p-4">
            <summary className="min-h-11 cursor-pointer content-center font-semibold">Page settings</summary>
            <div className="mt-3">{body}</div>
          </details>
        ) : <SectionCard key={area} title={area}>{body}</SectionCard>;
      })}
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {open ? <Detail entry={open} jobs={jobs} flagRow={flagRows.get(toggleKeyOrSwitch(open) ?? "")} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

const toggleKeyOrSwitch = (e: AutomationEntry) => (e.source.kind === "switch" ? e.source.key : e.switchKey) ?? null;

function Row({ entry, status, jobs, flags, canToggle, busy, onOpen, onToggle }: {
  entry: AutomationEntry; status: AutomationStatus; jobs: Map<string, JobHealth>; flags: Map<string, boolean>;
  canToggle: boolean; busy: boolean; onOpen: () => void; onToggle: (v: boolean) => void;
}) {
  const last = lastRun(entry, jobs);
  const week = runsThisWeek(entry, jobs);
  const key = toggleKeyOrSwitch(entry);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_6rem_9rem_7rem_4rem]">
      <button type="button" onClick={onOpen} className="min-h-11 min-w-0 text-left font-medium hover:underline">
        {entry.name}
        <span className="mt-1 block text-sm font-normal text-muted-foreground md:hidden">{entry.does}</span>
      </button>
      <span className="hidden text-sm text-muted-foreground md:block">{entry.does}</span>
      <span className="justify-self-end md:justify-self-start"><StatusBadge tone={TONE[status]}>{status}</StatusBadge></span>
      <span className="col-span-2 text-sm text-muted-foreground md:col-span-1">{last ? usDateTime(last) : entry.source.kind === "job" ? "No run yet" : "When it happens"}</span>
      <span className="text-sm text-muted-foreground">{week ? `${week.runs} runs${week.failures ? `, ${week.failures} failed` : ""}` : ""}</span>
      <span className="justify-self-end md:justify-self-start">
        {key ? <Switch aria-label={`${entry.name} on or off`} checked={flags.get(key) === true} disabled={!canToggle || busy} onCheckedChange={onToggle} /> : null}
      </span>
    </div>
  );
}

function Detail({ entry, jobs, flagRow }: { entry: AutomationEntry; jobs: Map<string, JobHealth>; flagRow: { updated_at: string } | undefined }) {
  const key = toggleKeyOrSwitch(entry);
  const jobRows = entry.source.kind === "job" ? entry.source.names.map((n) => jobs.get(n)).filter((j): j is JobHealth => !!j) : [];
  return (
    <div className="space-y-5">
      <SheetHeader><SheetTitle>{entry.name}</SheetTitle></SheetHeader>
      <p className="text-sm text-muted-foreground">{entry.does}</p>
      <dl className="space-y-3 text-sm">
        <div><dt className="font-semibold">When</dt><dd>{entry.when}</dd></div>
        {key ? <div><dt className="font-semibold">If</dt><dd>Its switch is on</dd></div> : null}
        <div><dt className="font-semibold">Then</dt><dd>{entry.then}</dd></div>
      </dl>
      {key && isProtectedSwitch(key) ? <p className="text-sm">Turned on or off only by Admin after a test, on its own page.</p> : null}
      {jobRows.length ? (
        <div className="space-y-2">
          <h3 className="font-semibold">Runs</h3>
          {jobRows.map((j) => (
            <div key={j.job_name} className="rounded-md border p-3 text-sm">
              <p>{j.last_start ? `Last run ${usDateTime(j.last_start)}` : "No run yet"}{j.last_status === "failed" ? ": failed" : ""}</p>
              <p className="text-muted-foreground">{j.runs_7d} runs this week{j.failures_7d ? `, ${j.failures_7d} failed` : ""}</p>
            </div>
          ))}
        </div>
      ) : null}
      {flagRow ? <p className="text-sm text-muted-foreground">Switch last changed {usDateTime(flagRow.updated_at)}. Every change is in Audit History.</p> : null}
    </div>
  );
}
