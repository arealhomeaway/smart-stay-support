/**
 * Property page Part 1: the Needs attention box (1.2, on Overview only since the fix), the Overview cards (1.3), the no-plan
 * card (1.9) and the Admin's Status to stage map (1.4). Overview only shows; nothing is edited.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NOTION_STATUSES, type Stepper } from "@/lib/onboarding-board";
import {
  PAGE_STAGE_NAMES,
  foldChips,
  rowDue,
  type AttentionChip,
  type OwnerTag,
  type PageTask,
} from "@/lib/onboarding-home-page";
import { readStatusStageMapFn, saveStatusStageMapFn } from "@/lib/onboarding-home-page.functions";
import { TAG_CLASS } from "./TasksTab";
import { cn } from "@/lib/utils";

/** Fix 3: at the top of Overview only. The first 3 chips, then "+N more" / "Less". */
export function NeedsAttentionStrip({ chips, onJump }: { chips: AttentionChip[]; onJump: (c: AttentionChip) => void }) {
  const [open, setOpen] = useState(false);
  if (chips.length === 0) return null;
  const fold = foldChips(chips, open);
  const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border border-amber/40 bg-background px-3 text-sm font-medium hover:bg-amber/10";
  return (
    <section className="space-y-2 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3" aria-label="Needs attention on this home">
      <h2 className="text-sm font-semibold">Needs attention on this home</h2>
      <div className="flex flex-wrap gap-2">
        {fold.shown.map((c) => (
          <button key={c.key} type="button" onClick={() => onJump(c)} className={chip}>
            {c.label}
          </button>
        ))}
        {fold.more > 0 ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn(chip, "border-dashed text-muted-foreground")}>
            {open ? "Less" : `+${fold.more} more`}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Card({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="surface flex flex-col gap-3 p-4" aria-label={title}>
      <h2 className="font-semibold">{title}</h2>
      <div className="flex-1 space-y-3 text-sm">{children}</div>
      {footer}
    </section>
  );
}

export function OverviewCards(p: {
  stepper: Stepper;
  stage: number;
  handoffOn: string | null;
  nextThree: PageTask[];
  today: string;
  team: { role: string; tag: OwnerTag; name: string | null; outside?: boolean }[];
  owner: { waitingOnUs: number; waitingOnThem: number; hours: number | null; plan: boolean | null; activeOwner: boolean };
  onOpenTasks: () => void;
  onOpenTask: (id: string) => void;
  onOpenDetails: () => void;
  onOpenOwner: () => void;
  shortDate: (iso: string) => string;
  /** #41: the existing LOA status and PMA Status, with their due dates. */
  agreements?: { loaLabel: string | null; loaSignBy: string | null; loaLate: boolean; pmaStatus: string | null; pmaDueBy: string | null; pmaLate: boolean };
}) {
  const link = "inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline";
  const a = p.agreements;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {a ? (
        <Card title="Agreements" footer={<button type="button" className={link} onClick={p.onOpenDetails}>Open details ›</button>}>
          <ul className="space-y-2 text-sm">
            <li>
              <p className="font-medium">Utilities LOA: {a.loaLabel ?? "Not set"}</p>
              {a.loaSignBy ? <p className={a.loaLate ? "text-destructive" : "text-muted-foreground"}>Sign by {p.shortDate(a.loaSignBy)}{a.loaLate ? " · Late" : ""}</p> : null}
            </li>
            <li>
              <p className="font-medium">PMA status: {a.pmaStatus ?? "Not set"}</p>
              {a.pmaDueBy ? <p className={a.pmaLate ? "text-destructive" : "text-muted-foreground"}>Due by {p.shortDate(a.pmaDueBy)}{a.pmaLate ? " · Late" : ""}</p> : null}
            </li>
          </ul>
        </Card>
      ) : null}
      <Card
        title="Progress"
        footer={
          <button type="button" className={link} onClick={p.onOpenTasks}>
            Open Tasks ›
          </button>
        }
      >
        <div className="flex gap-1" aria-label={`Stage ${p.stage} of 6`}>
          {p.stepper.steps.map((s) => (
            <span key={s.stage} title={`${PAGE_STAGE_NAMES[s.index]}: ${s.note}`} className="block h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${s.percent}%` }} />
            </span>
          ))}
        </div>
        <p className="numeric text-muted-foreground">
          Stage {p.stage} of 6 · {p.stepper.done} of {p.stepper.total} Tasks done
          {p.handoffOn ? ` · handoff ${p.shortDate(p.handoffOn)}` : ""}
        </p>
        <div>
          <p className="eyebrow">Your next 3</p>
          {p.nextThree.length ? (
            <ul className="mt-1 space-y-1">
              {p.nextThree.map((t) => {
                const due = rowDue(t, p.today);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => p.onOpenTask(t.id)} className="flex min-h-11 w-full items-center gap-2 text-left hover:underline">
                      <span className="min-w-0 flex-1 truncate">{t.title}</span>
                      <span className={cn("numeric text-xs", due.late ? "font-medium text-late" : "text-muted-foreground")}>{due.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-muted-foreground">Nothing open for you here.</p>
          )}
        </div>
      </Card>
      <Card
        title="Team"
        footer={
          <button type="button" className={link} onClick={p.onOpenDetails}>
            Change in Home details ›
          </button>
        }
      >
        <ul className="space-y-2">
          {p.team.map((m) => (
            <li key={m.role} className="flex flex-wrap items-center gap-2">
              <span className={cn("inline-flex min-h-7 items-center rounded-full px-2.5 text-xs font-medium", TAG_CLASS[m.tag].tag)}>{m.role}</span>
              {m.name ? (
                <span className={m.outside ? "text-muted-foreground" : "font-medium"}>
                  {m.name}
                  {m.outside ? " (outside)" : ""}
                </span>
              ) : (
                <span className="font-medium text-late">Not assigned</span>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title="Owner"
        footer={
          <button type="button" className={link} onClick={p.onOpenOwner}>
            Open Owner ›
          </button>
        }
      >
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-muted-foreground">Waiting on us</dt>
            <dd className={cn("numeric text-2xl font-semibold", p.owner.waitingOnUs > 0 && "text-late")}>{p.owner.waitingOnUs}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Waiting on them</dt>
            <dd className="numeric text-2xl font-semibold">{p.owner.waitingOnThem}</dd>
          </div>
          {p.owner.activeOwner ? (
            <div>
              <dt className="text-xs text-muted-foreground">Hours this year</dt>
              <dd className="numeric font-medium">{p.owner.hours === null ? "Not set" : p.owner.hours.toFixed(1)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-muted-foreground">Homeowner plan</dt>
            <dd className="font-medium">{p.owner.plan === null ? "Not set" : p.owner.plan ? "On" : "Off"}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}

export function NoPlanCard({ canStart, start }: { canStart: boolean; start: React.ReactNode }) {
  return (
    <section className="surface space-y-3 p-5" aria-label="No onboarding plan">
      <p className="font-semibold">This home has no onboarding plan yet.</p>
      {canStart ? start : <p className="text-sm text-muted-foreground">Ask the Director of Onboarding to start the plan.</p>}
    </section>
  );
}

/** 1.4: which stage each Status means. Everyone reads it; only an Admin saves (logged). */
export function useStatusStageMap() {
  const read = useServerFn(readStatusStageMapFn);
  return useQuery({ queryKey: ["onboarding-status-stage-map"], queryFn: () => read(), staleTime: 5 * 60_000 });
}

export function StatusStageMapEditor({ isAdmin }: { isAdmin: boolean }) {
  const q = useStatusStageMap();
  const save = useServerFn(saveStatusStageMapFn);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, number | null> | null>(null);
  useEffect(() => {
    if (q.data && !draft) setDraft({ ...q.data.map });
  }, [q.data, draft]);
  const m = useMutation({
    mutationFn: () => save({ data: { map: draft ?? {} } }),
    onSuccess: () => {
      toast.success("Saved.");
      void qc.invalidateQueries({ queryKey: ["onboarding-status-stage-map"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!isAdmin || !draft) return null;
  return (
    <details className="surface p-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Which stage each Status means (every home)</summary>
      <ul className="mt-3 divide-y divide-border">
        {NOTION_STATUSES.map((s) => (
          <li key={s} className="flex min-h-11 flex-wrap items-center gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1">{s}</span>
            <select
              aria-label={`Stage for ${s}`}
              className="h-11 w-56 rounded-md border border-input bg-background px-3 text-sm"
              value={draft[s] == null ? "none" : String(draft[s])}
              onChange={(e) => setDraft({ ...draft, [s]: e.target.value === "none" ? null : Number(e.target.value) })}
            >
              <option value="none">No stage</option>
              {PAGE_STAGE_NAMES.map((n, i) => (
                <option key={n} value={i + 1}>
                  {i + 1}. {n}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <Button className="mt-3 min-h-11" disabled={m.isPending} onClick={() => m.mutate()}>
        Save
      </Button>
    </details>
  );
}
