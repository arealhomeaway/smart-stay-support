import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { EmptyState, LoadingRows } from "@/components/ui/page";
import { usDate } from "@/lib/dates";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OpportunityDetail, useOwnerCollaboration } from "@/components/onboarding/OwnerCollaboration";
import { completionRowOpens } from "@/lib/onboarding-task-kinds";
import { MultiFileUpload } from "@/components/MultiFileUpload";
import { createAttachmentUploader } from "@/lib/attachment-upload-client";
import { beginUploadFn, completeUploadFn } from "@/lib/attachments.functions";
import { isMissingDbObject } from "@/lib/ao-ui";

export type CompletionRow = {
  work_item_id: string;
  property_id: string;
  property_name: string | null;
  title: string;
  owner_name: string;
  completed_at: string | null;
  responsible_id: string | null;
  responsible_name: string | null;
  assignment_exception: boolean;
  evidence_count: number;
  latest_feedback: string | null;
  latest_feedback_at: string | null;
  review_status: "needs_review" | "follow_up_needed" | "reviewed";
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  latest_internal_note: string | null;
  follow_up_task_id: string | null;
  new_owner_activity: boolean;
  source_task_id: string | null;
};

export const REVIEW_LABEL: Record<CompletionRow["review_status"], string> = {
  needs_review: "Needs review",
  follow_up_needed: "Follow-up needed",
  reviewed: "Reviewed",
};

export function useOwnerCompletions(demoMode: boolean, propertyId?: string) {
  return useQuery({
    queryKey: ["owner-completions", demoMode, propertyId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("owner_completions_for_review", {
        _demo: demoMode,
        ...(propertyId ? { _property: propertyId } : {}),
      });
      if (error) throw error;
      return (data ?? []) as CompletionRow[];
    },
  });
}

/** Rows that need staff attention: not yet reviewed, follow-up open, or new owner activity since review. */
export function needsAttention(r: CompletionRow) {
  return r.review_status !== "reviewed" || r.new_owner_activity;
}

export function OwnerCompletionsReview({ demoMode, propertyId }: { demoMode: boolean; propertyId?: string }) {
  const q = useOwnerCompletions(demoMode, propertyId);
  const [filter, setFilter] = useState<"open" | "all">("open");
  if (q.isLoading) return <LoadingRows />;
  if (q.error) return <p className="text-sm text-destructive">Owner completions could not be loaded.</p>;
  const all = q.data ?? [];
  const rows = filter === "open" ? all.filter(needsAttention) : all;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button size="sm" variant={filter === "open" ? "default" : "outline"} onClick={() => setFilter("open")}>
          To review ({all.filter(needsAttention).length})
        </Button>
        <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")}>
          All completions ({all.length})
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Staff follow-through only. The owner's completion stays recorded and participation counts immediately; ARHA does not approve owner hours or participation, and review never blocks handoff.
      </p>
      {rows.length === 0 ? (
        <EmptyState title="Nothing to review" hint="Owner-completed Opportunities appear here." />
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <CompletionCard key={r.work_item_id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function CompletionCard({ row: r }: { row: CompletionRow }) {
  const [viewing, setViewing] = useState(false);
  return (
    <li className="rounded-lg border border-border p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="font-medium">{r.title}</p>
          <p className="text-muted-foreground">
            <Link to="/onboarding/$propertyId" params={{ propertyId: r.property_id }} search={{ tab: "work" } as never} className="hover:underline">
              {r.property_name ?? "Home"}
            </Link>
            {" · "}{r.owner_name} completed {r.completed_at ? usDate(r.completed_at) : "Not set"}
          </p>
          <p className="text-xs text-muted-foreground">
            Responsible: {r.assignment_exception ? <span className="text-destructive">No Primary PM: Onboarding Director to assign</span> : r.responsible_name ?? "Not set"}
            {" · "}Evidence: {r.evidence_count} item{r.evidence_count === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">{REVIEW_LABEL[r.review_status]}</span>
          {r.new_owner_activity ? <span className="text-xs font-medium text-primary">New owner activity since review</span> : null}
        </div>
      </div>
      <p className="mt-2 rounded bg-muted/50 p-2 text-xs">
        <span className="font-medium">Latest owner feedback: </span>
        {r.latest_feedback ? `“${r.latest_feedback}”` : "None given."}
        {r.latest_feedback_at ? <span className="text-muted-foreground"> · {usDate(r.latest_feedback_at)}</span> : null}
      </p>
      {r.reviewed_at ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Last review: {REVIEW_LABEL[r.review_status]} by {r.reviewed_by_name ?? "staff"} on {usDate(r.reviewed_at)}
          {r.latest_internal_note ? ` · Internal note: ${r.latest_internal_note}` : ""}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {/* Fixes 11, 12 (Nov 12): one place to work it. A row with a Task opens the Task drawer at
            its owner conversation, where the review is recorded; any other row opens the evidence view. */}
        {completionRowOpens(r) === "task" ? (
          <Link
            to="/onboarding/$propertyId"
            params={{ propertyId: r.property_id }}
            search={{ tab: "plan", task: r.source_task_id, at: "conversation" } as never}
            className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline"
          >
            Open the Task
          </Link>
        ) : (
          <button type="button" className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline" onClick={() => setViewing(true)}>
            Open evidence and thread
          </button>
        )}
      </div>
      <EvidenceDialog open={viewing} onClose={() => setViewing(false)} row={r} />
    </li>
  );
}

type ResponseFile = { document_id: string; name: string };

/** The staff review of one owner completion: internal note, follow-up Task, owner feedback and shared files. */
export function CompletionReviewForm({ row: r }: { row: CompletionRow }) {
  const qc = useQueryClient();
  const begin = useServerFn(beginUploadFn);
  const complete = useServerFn(completeUploadFn);
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState("");
  const [taskId, setTaskId] = useState("");
  const [files, setFiles] = useState<ResponseFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const uploadIntent = useRef((file: File, key: string) => ({
    entityType: "property" as const,
    entityId: r.property_id,
    uploadKey: key,
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    visibility: "owner_shared" as const,
    category: null,
  }));
  uploadIntent.current = (file: File, key: string) => ({
    entityType: "property" as const,
    entityId: r.property_id,
    uploadKey: key,
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    visibility: "owner_shared" as const,
    category: null,
  });
  const [uploadOne] = useState(() => createAttachmentUploader(begin, complete, (file, key) => uploadIntent.current(file, key)));
  const upload = async (file: File, progress: (pct: number) => void, key: string): Promise<ResponseFile> => ({
    document_id: await uploadOne(file, progress, key),
    name: file.name,
  });
  const tasks = useQuery({
    queryKey: ["onb-tasks-lite", r.property_id],
    queryFn: async () => {
      const { data } = await supabase.from("onboarding_tasks").select("id, title").eq("property_id", r.property_id).is("archived_at", null).order("title");
      return data ?? [];
    },
  });
  const save = useMutation({
    mutationFn: async (status: CompletionRow["review_status"]) => {
      const base = {
        _id: r.work_item_id,
        _status: status,
        _internal_note: note || undefined,
        _follow_up_task_id: taskId || undefined,
        _owner_feedback: feedback || undefined,
      };
      const result = files.length
        ? await supabase.rpc("record_owner_completion_review", { ...base, _document_ids: files.map((f) => f.document_id) } as never)
        : await supabase.rpc("record_owner_completion_review", base as never);
      if (result.error) {
        if (files.length && isMissingDbObject(result.error)) throw new Error("Sharing response files is not set up yet. Your review text is still here.");
        throw result.error;
      }
    },
    onSuccess: () => {
      toast.success("Review recorded.");
      setNote(""); setFeedback(""); setTaskId(""); setFiles([]); setUploadKey((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ["owner-completions"] });
      void qc.invalidateQueries({ queryKey: ["owner-conversation"] });
      void qc.invalidateQueries({ queryKey: ["owner-collaboration"] });
      void qc.invalidateQueries({ queryKey: ["owner-opportunities"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const needsFeedback = files.length > 0 && !feedback.trim();
  const disabled = save.isPending || uploading || needsFeedback;
  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor={`note-${r.work_item_id}`}>Internal note (staff only, never shown to the owner)</Label>
        <Textarea id={`note-${r.work_item_id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div>
        <Label htmlFor={`task-${r.work_item_id}`}>Follow-up Task (only if action is needed)</Label>
        <select id={`task-${r.work_item_id}`} className="h-11 w-full rounded-md border border-input bg-background px-2" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
          <option value="">No linked Task</option>
          {(tasks.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </div>
      <div>
        <Label htmlFor={`fb-${r.work_item_id}`}>Feedback to the owner (optional. The owner will see this)</Label>
        <Textarea id={`fb-${r.work_item_id}`} rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label>Photos or files for the owner (optional)</Label>
        <MultiFileUpload key={uploadKey} autoStart upload={upload} disabled={save.isPending || files.length >= 10} onBusyChange={setUploading} onResults={(added) => {
          setFiles((current) => [...current, ...added.filter((f) => !current.some((x) => x.document_id === f.document_id))]);
        }} />
        {files.length ? (
          <ul className="space-y-1" aria-label="Files to share">
            {files.map((f) => (
              <li key={f.document_id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-1 text-sm">
                <span className="break-all">{f.name}</span>
                <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={save.isPending} onClick={() => setFiles((current) => current.filter((x) => x.document_id !== f.document_id))}>Remove</Button>
              </li>
            ))}
          </ul>
        ) : null}
        {needsFeedback ? <p className="text-xs text-muted-foreground">Write feedback to send with these files.</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="min-h-11" disabled={disabled} onClick={() => save.mutate("reviewed")}>Mark reviewed</Button>
        <Button size="sm" className="min-h-11" variant="outline" disabled={disabled} onClick={() => save.mutate("follow_up_needed")}>Follow-up needed</Button>
        {r.review_status !== "needs_review" ? (
          <Button size="sm" className="min-h-11" variant="ghost" disabled={disabled} onClick={() => save.mutate("needs_review")}>Return to needs review</Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Fixes 11, 12 (Nov 12): inside the Task drawer, next to the owner conversation. Each owner
 * completion that came from this Task shows its conversation and evidence and its Record review.
 */
export function TaskOwnerCompletions({ taskId, propertyId, demoMode }: { taskId: string; propertyId: string; demoMode: boolean }) {
  const q = useOwnerCompletions(demoMode, propertyId);
  const collab = useOwnerCollaboration(propertyId);
  const rows = (q.data ?? []).filter((r) => r.source_task_id === taskId);
  if (!rows.length) return null;
  return (
    <section className="space-y-3 rounded-lg border border-border p-4" aria-label="Homeowner completed this">
      {rows.map((r) => {
        const o = collab.data?.opportunities.find((x) => x.id === r.work_item_id) ?? null;
        return (
          <div key={r.work_item_id} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{r.title}</p>
              <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">{REVIEW_LABEL[r.review_status]}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {r.owner_name} completed {r.completed_at ? usDate(r.completed_at) : "Not set"}
              {r.latest_feedback ? ` · “${r.latest_feedback}”` : ""}
            </p>
            {o ? <OpportunityDetail o={o} files={collab.data?.files ?? []} /> : null}
            <div className="space-y-2 border-t border-border pt-3">
              <p className="eyebrow">Record review</p>
              <CompletionReviewForm row={r} />
            </div>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Read-only view of one owner Opportunity: conversation and attachments.
 * Opening it never reopens the Opportunity, changes hours or records a review;
 * closing it leaves the review list exactly where it was.
 */
function EvidenceDialog({ open, onClose, row }: { open: boolean; onClose: () => void; row: CompletionRow }) {
  const { property_id: propertyId, work_item_id: workItemId, title } = row;
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Owner conversation and evidence. Viewing does not change the Opportunity or your review.</DialogDescription>
        </DialogHeader>
        {open ? <EvidenceBody propertyId={propertyId} workItemId={workItemId} /> : null}
        {/* A row with no Task is reviewed here, below its evidence. */}
        {open ? (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="eyebrow">Record review</p>
            <CompletionReviewForm row={row} />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EvidenceBody({ propertyId, workItemId }: { propertyId: string; workItemId: string }) {
  const q = useOwnerCollaboration(propertyId);
  if (q.isLoading) return <LoadingRows />;
  if (q.error) return <p className="text-sm text-destructive">This Opportunity could not be loaded.</p>;
  const o = q.data?.opportunities.find((x) => x.id === workItemId);
  if (!o) return <p className="text-sm text-muted-foreground">This Opportunity is not available to you.</p>;
  const files = q.data?.files ?? [];
  return (
    <div className="space-y-2">
      {files.some((f) => f.workItemId === o.id) ? null : <p className="text-xs text-muted-foreground">No files attached.</p>}
      <OpportunityDetail o={o} files={files} readOnly />
    </div>
  );
}
