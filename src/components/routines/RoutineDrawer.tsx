import { formatPropertyLabel } from "@/lib/property-label";
import { startRoutineReview } from "@/components/routines/start-routine-review";
/**
 * Running one routine control.
 *
 * Purpose-built per control, on shared plumbing. The person is walked through
 * the same job they already do — look at it, decide, say what you found — and
 * Resolve handles ownership, evidence, completion and the follow-up ticket.
 */
import { useTicketDrawer } from "@/components/nav/TicketDrawer";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { approveReviewedWorkOrder } from "@/lib/breezeway-workorders.functions";
import { BREEZEWAY_NOT_APPROVED } from "@/lib/routine-controls";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TaskWorkspace } from "@/components/ui/workspace";
import { SpecialHandlingNotice } from "@/components/SpecialHandlingNotice";
import {
  OUTCOME_LABELS,
  routineConfig,
  routineDueLabel,
  type RoutineOutcome,
} from "@/lib/routine-controls";
import { usDate } from "@/lib/dates";
import { RoutineSourceDetails } from "@/components/routines/RoutineSourceDetails";
import { RoutineCorrections } from "@/components/routines/RoutineCorrections";

export type RoutineRow = {
  id: string;
  kind: string;
  status: string;
  title: string;
  outcome: string | null;
  property_id: string | null;
  ticket_id: string | null;
  follow_up_ticket_id: string | null;
  guest_name: string | null;
  reservation_confirmation: string | null;
  stay_arrival: string | null;
  stay_departure: string | null;
  due_at: string | null;
  findings: string | null;
  notes: string | null;
  evidence_urls: string[] | null;
  completed_at: string | null;
  assigned_to: string | null;
  event_key?: string | null;
  properties?: { name: string | null; nickname: string | null } | null;
  /** Unsaved check from the chooser: saved only when it is completed. */
  draft?: Record<string, unknown>;
};

export function RoutineDrawer({
  row,
  open,
  onOpenChange,
}: {
  row: RoutineRow | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const drawer = useTicketDrawer();
  const config = row ? routineConfig(row.kind) : null;
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [outcome, setOutcome] = useState<RoutineOutcome | null>(null);
  const [findings, setFindings] = useState("");
  const [evidence, setEvidence] = useState("");
  const approveInBreezeway = useServerFn(approveReviewedWorkOrder);
  // Ops Fix 2: the review is already saved; Breezeway is told after, and a refusal never undoes it.
  const [notApproved, setNotApproved] = useState<{ link: string | null } | null>(null);

  useEffect(() => {
    if (!row) return;
    setChecked({});
    setOutcome((row.outcome as RoutineOutcome) ?? null);
    setFindings(row.findings ?? "");
    setEvidence((row.evidence_urls ?? []).join("\n"));
    setNotApproved(null);
  }, [row?.id, row]);

  const complete = useMutation({
    mutationFn: async () => {
      if (!row || !outcome) throw new Error("Choose what you found first.");
      const { data: auth } = await supabase.auth.getUser();
      const urls = evidence
        .split(/[\n,]/)
        .map((v) => v.trim())
        .filter(Boolean);
      const finished = {
        status: "completed",
        outcome,
        findings: findings.trim() || null,
        evidence_urls: urls,
        completed_at: new Date().toISOString(),
        completed_by: auth.user?.id ?? null,
      };
      if (row.draft) {
        const { data, error } = await supabase
          .from("routine_controls")
          .insert({ ...row.draft, ...finished } as never)
          .select("id")
          .single();
        if (error) throw error;
        return data.id as string;
      }
      const { error } = await supabase
        .from("routine_controls")
        .update(finished)
        .eq("id", row.id);
      if (error) throw error;
      return row.id;
    },
    onSuccess: async (savedId) => {
      qc.invalidateQueries({ queryKey: ["routine-controls"] });
      qc.invalidateQueries({ queryKey: ["routine-due"] });
      if (row?.kind === "maintenance_review" && outcome === "looks_good" && !row.draft) {
        let result: { ok: boolean; link: string | null; skipped?: boolean };
        try { result = await approveInBreezeway({ data: { routineId: savedId } }); }
        catch { result = { ok: false, link: null }; }
        if (!result.ok) { setNotApproved({ link: result.link }); return; }
        toast.success(result.skipped ? "Logged. Thanks." : "Saved. Approved in Breezeway.");
        onOpenChange(false);
        return;
      }
      toast.success("Logged. Thanks.");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const start = useMutation({
    mutationFn: async () => {
      if (!row || row.draft) return;
      await startRoutineReview(row);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["routine-controls"] }),
  });

  // Logging what was found must not be lost by navigating away to open the
  // ticket, and the routine has to be completed before it can carry a link
  // back to the ticket it produced.
  async function completeAndFollowUp() {
    if (!row) return;
    let savedId: string;
    try {
      savedId = await complete.mutateAsync();
    } catch {
      return;
    }
    const workOrder = row.kind === "maintenance_review" ? (row.event_key ?? "").replace(/^bz_maint:/, "") : "";
    const followUp = {
      ...(row.property_id ? { property: row.property_id } : {}),
      from: `routine:${savedId}`,
      ...(/^[0-9a-f-]{36}$/i.test(workOrder) ? { workOrder } : {}),
    };
    // Follow-up opens in the shell side panel over the routine list, so
    // closing it returns here; the full page is the fallback outside the shell.
    if (drawer) {
      onOpenChange(false);
      drawer.openNewTicket(followUp);
      return;
    }
    void navigate({ to: "/tickets/new", search: followUp });
  }

  if (!row || !config) return null;

  const done = row.status === "completed";
  const allChecked = config.steps.every((s) => checked[s.id]);
  const needsFollowUp = outcome === "needs_follow_up";
  const propertyName = formatPropertyLabel(row.properties).primary;

  return (
    <TaskWorkspace
      open={open}
      onOpenChange={onOpenChange}
      title={row.title}
      subtitle={`${propertyName ? `${propertyName} · ` : ""}${config.purpose}`}
      headerExtra={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{config.label}</Badge>
          {done ? (
            <Badge variant="outline" className="border-success/40 bg-success/10 text-success">
              Completed
            </Badge>
          ) : (
            <Badge variant="outline">{routineDueLabel(row)}</Badge>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {(row.guest_name || row.reservation_confirmation || row.stay_departure) && (
          <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm">
            {row.guest_name && (
              <p>
                <span className="text-muted-foreground">Guest: </span>
                {row.guest_name}
              </p>
            )}
            {row.reservation_confirmation && (
              <p>
                <span className="text-muted-foreground">Reservation: </span>
                {row.reservation_confirmation}
              </p>
            )}
            {row.stay_departure && (
              <p>
                <span className="text-muted-foreground">Departed: </span>
                {usDate(row.stay_departure)}
              </p>
            )}
          </div>
        )}

        <RoutineSourceDetails row={row} />

        {row.property_id && (
          <SpecialHandlingNotice
            propertyId={row.property_id}
            moment={config.kind === "cleaning_review" ? "cleaning" : "guest_access"}
          />
        )}

        {notApproved ? (
          <div role="alert" className="space-y-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm" data-testid="breezeway-not-approved">
            <p className="font-medium">{BREEZEWAY_NOT_APPROVED}</p>
            {notApproved.link && (
              <a href={notApproved.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline">
                Open in Breezeway <ExternalLink className="size-3.5" />
              </a>
            )}
            <div><Button variant="outline" className="h-11" onClick={() => onOpenChange(false)}>Close</Button></div>
          </div>
        ) : done ? (
          <div className="space-y-3 rounded-lg border border-success/30 bg-success/5 px-4 py-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-success">
              <CheckCircle2 className="size-4" />
              {OUTCOME_LABELS[(row.outcome as RoutineOutcome) ?? "looks_good"]}
            </p>
            {row.findings && <p className="whitespace-pre-line">{row.findings}</p>}
            {row.follow_up_ticket_id && (
              <Link
                to="/tickets/$ticketId"
                params={{ ticketId: row.follow_up_ticket_id }}
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Open the follow-up ticket <ExternalLink className="size-3.5" />
              </Link>
            )}
            {!row.draft && <RoutineCorrections routineId={row.id} />}
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Work through it</p>
              {config.steps.map((step) => (
                <label
                  key={step.id}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-secondary/60"
                >
                  <Checkbox
                    checked={Boolean(checked[step.id])}
                    onCheckedChange={(v) => {
                      setChecked((c) => ({ ...c, [step.id]: Boolean(v) }));
                      if (row.status === "due" && !row.draft) start.mutate();
                    }}
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{step.prompt}</span>
                    {step.hint && (
                      <span className="block text-xs text-muted-foreground">{step.hint}</span>
                    )}
                  </span>
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold">What did you find?</p>
              <div className="flex flex-wrap gap-2">
                {config.outcomes.map((o) => (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setOutcome(o)}
                    className={`h-10 rounded-lg border px-4 text-sm font-medium transition-colors ${
                      outcome === o
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border hover:bg-secondary"
                    }`}
                  >
                    {OUTCOME_LABELS[o]}
                  </button>
                ))}
              </div>
            </div>

            {needsFollowUp && (
              <div className="space-y-2">
                <Label htmlFor="routine-findings">{config.followUpPrompt}</Label>
                <Textarea
                  id="routine-findings"
                  rows={3}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder="Say it the way you would to a teammate."
                />
              </div>
            )}

            {!needsFollowUp && outcome && (
              <div className="space-y-2">
                <Label htmlFor="routine-notes">Anything worth noting? (optional)</Label>
                <Textarea
                  id="routine-notes"
                  rows={2}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                />
              </div>
            )}

            {config.evidenceLabel && (
              <div className="space-y-2">
                <Label htmlFor="routine-evidence">{config.evidenceLabel} (optional)</Label>
                <Input
                  id="routine-evidence"
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  placeholder="Paste one or more links"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              {!(needsFollowUp && row.kind === "maintenance_review") && <Button
                onClick={() => complete.mutate()}
                disabled={!outcome || complete.isPending}
                className="h-11"
              >
                {complete.isPending && <Loader2 className="size-4 animate-spin" />}
                Mark it done
              </Button>}
              {needsFollowUp && (
                <Button
                  type="button"
                  variant={row.kind === "maintenance_review" ? "default" : "outline"}
                  className="h-11"
                  disabled={complete.isPending}
                  onClick={() => void completeAndFollowUp()}
                >
                  Create a follow-up ticket
                </Button>
              )}
              {!allChecked && outcome === "looks_good" && (
                <p className="basis-full text-xs text-muted-foreground">
                  You have not ticked everything. That is fine, but say why in the note.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </TaskWorkspace>
  );
}
