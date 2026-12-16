import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, ExternalLink, RefreshCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { BreezewayWorkOrderReviewSummary } from "@/components/BreezewayWorkOrderPanel";
import { PageHeader, SectionCard } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRole } from "@/hooks/useRole";
import { centralDateTime, usCalendarDate } from "@/lib/dates";
import type { BreezewayWorkOrder } from "@/lib/breezeway-workorders";
import type {
  ReviewActionResult,
  ReviewAnswer,
  ReviewDetail,
  ReviewFilters,
  ReviewQueueRow,
  ReviewScope,
} from "@/lib/breezeway-review";
import {
  breezewayReviewAcknowledge,
  breezewayReviewApprove,
  breezewayReviewDetail,
  breezewayReviewQueue,
  breezewayReviewRefresh,
  breezewayReviewSendBack,
} from "@/lib/breezeway-review.functions";

const STATUS_LABELS = {
  pending: "Needs review",
  approved: "Approved",
  sent_back: "Sent back",
} as const;
const SCOPE_LABELS: Record<ReviewScope, string> = {
  onboarding: "Onboarding",
  operations: "Operations",
};

function resultNotice(result: ReviewActionResult) {
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function BreezewayReviewQueue({
  filters,
  reviewId,
}: {
  filters: ReviewFilters;
  reviewId?: string;
}) {
  const navigate = useNavigate({ from: "/breezeway-review" });
  const queueFn = useServerFn(breezewayReviewQueue);
  const { data } = useSuspenseQuery({
    queryKey: ["breezeway-review", filters],
    queryFn: () => queueFn({ data: filters }),
  });
  const queryClient = useQueryClient();
  const { readOnly } = useRole();
  const detailFn = useServerFn(breezewayReviewDetail);
  const detailQuery = useQuery({
    queryKey: ["breezeway-review-detail", reviewId],
    queryFn: () => detailFn({ data: { reviewId: reviewId! } }),
    enabled: Boolean(reviewId),
  });

  function changeFilter(patch: Partial<ReviewFilters>) {
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, ...patch, page: patch.page ?? 1 }),
    });
  }
  function openReview(id?: string) {
    void navigate({ to: ".", search: (previous) => ({ ...previous, review: id }) });
  }
  function changed() {
    void queryClient.invalidateQueries({ queryKey: ["breezeway-review"] });
    void queryClient.invalidateQueries({ queryKey: ["breezeway-review-detail", reviewId] });
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / 25));
  const scopes = data?.allowedScopes ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Breezeway"
        title="Breezeway review"
        description="Completed Breezeway work that needs your review."
      />
      <SectionCard
        title="Review queue"
        description={
          data?.available ? `${data.total} ${data.total === 1 ? "review" : "reviews"}` : undefined
        }
      >
        {data?.message ? (
          <p
            role="alert"
            className="mb-4 rounded-md border border-warning/45 bg-warning/10 p-3 text-sm"
          >
            {data.message}
          </p>
        ) : null}
        <fieldset
          disabled={!data?.available}
          className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="space-y-1.5">
            <Label htmlFor="review-scope">Department</Label>
            <Select
              value={filters.scope}
              onValueChange={(scope) => changeFilter({ scope: scope as ReviewFilters["scope"] })}
            >
              <SelectTrigger id="review-scope" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data?.canSeeBoth ? <SelectItem value="all">Both departments</SelectItem> : null}
                {scopes.map((scope) => (
                  <SelectItem key={scope} value={scope}>
                    {SCOPE_LABELS[scope]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-property">Property</Label>
            <Select
              value={filters.propertyId || "all"}
              onValueChange={(propertyId) =>
                changeFilter({ propertyId: propertyId === "all" ? "" : propertyId })
              }
            >
              <SelectTrigger id="review-property" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All properties</SelectItem>
                {(data?.properties ?? []).map((property) => (
                  <SelectItem key={property.id} value={property.id}>
                    {property.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-vendor">Vendor</Label>
            <Input
              id="review-vendor"
              className="min-h-11"
              value={filters.vendor}
              onChange={(event) => changeFilter({ vendor: event.target.value })}
              placeholder="Vendor name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-attention">Activity</Label>
            <Select
              value={filters.attention}
              onValueChange={(attention) =>
                changeFilter({ attention: attention as ReviewFilters["attention"] })
              }
            >
              <SelectTrigger id="review-attention" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All activity</SelectItem>
                <SelectItem value="yes">New activity</SelectItem>
                <SelectItem value="no">No new activity</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-status">Review</Label>
            <Select
              value={filters.status}
              onValueChange={(status) =>
                changeFilter({ status: status as ReviewFilters["status"] })
              }
            >
              <SelectTrigger id="review-status" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Needs review</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="sent_back">Sent back</SelectItem>
                <SelectItem value="all">All reviews</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </fieldset>

        {data?.available ? (
          <>
            <div className="divide-y rounded-md border">
              {(data?.rows ?? []).map((row) => (
                <QueueRow key={row.reviewId} row={row} onOpen={() => openReview(row.reviewId)} />
              ))}
              {data && data.rows.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No Breezeway work matches these filters.
                </p>
              ) : null}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button
                variant="outline"
                className="min-h-11"
                disabled={filters.page <= 1}
                onClick={() => changeFilter({ page: filters.page - 1 })}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {filters.page} of {totalPages}
              </span>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={filters.page >= totalPages}
                onClick={() => changeFilter({ page: filters.page + 1 })}
              >
                Next
              </Button>
            </div>
          </>
        ) : null}
      </SectionCard>

      <Sheet
        open={Boolean(reviewId)}
        onOpenChange={(open) => {
          if (!open) openReview();
        }}
      >
        <SheetContent className="w-full overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
          <SheetHeader>
            <SheetTitle>Breezeway work review</SheetTitle>
            <SheetDescription>
              Checklist answers, comments, photos and home details.
            </SheetDescription>
          </SheetHeader>
          {detailQuery.isLoading ? <Skeleton className="mt-6 h-96 w-full" /> : null}
          {detailQuery.error ? (
            <p role="alert" className="mt-6 text-sm text-danger">
              This review could not be loaded.
            </p>
          ) : null}
          {detailQuery.data ? (
            <ReviewDetailView
              key={`${detailQuery.data.reviewId}-${detailQuery.data.propertyUpdatedAt}-${detailQuery.data.status}`}
              detail={detailQuery.data}
              readOnly={readOnly}
              onChanged={changed}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function QueueRow({ row, onOpen }: { row: ReviewQueueRow; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="grid w-full min-h-11 grid-cols-[minmax(0,1fr)_auto] gap-3 p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{row.taskName}</p>
          {row.needsAttention ? <Badge variant="destructive">New activity</Badge> : null}
        </div>
        <p className="truncate text-sm text-muted-foreground">
          {row.propertyName} · {row.assignees.join(", ") || "No vendor listed"}
        </p>
        <p className="text-xs text-muted-foreground">
          {usCalendarDate(row.scheduledDate)} · {row.answerCount} checklist{" "}
          {row.answerCount === 1 ? "answer" : "answers"}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <Badge variant="outline">{row.scope === "onboarding" ? "Onboarding" : "Operations"}</Badge>
        <Badge variant={row.status === "pending" ? "secondary" : "outline"}>
          {STATUS_LABELS[row.status]}
        </Badge>
      </div>
    </button>
  );
}

function ReviewDetailView({
  detail,
  readOnly,
  onChanged,
}: {
  detail: ReviewDetail;
  readOnly: boolean;
  onChanged: () => void;
}) {
  const [approved, setApproved] = useState<Set<string>>(
    () =>
      new Set(
        detail.answers
          .filter((answer) => answer.responsePresent || answer.notePresent)
          .map((answer) => answer.id),
      ),
  );
  const [ownerAnswers, setOwnerAnswers] = useState<Set<string>>(new Set());
  const [ownerPhotos, setOwnerPhotos] = useState<Set<string>>(new Set());
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [held, setHeld] = useState<ReviewActionResult["held"]>([]);
  const approveFn = useServerFn(breezewayReviewApprove);
  const sendBackFn = useServerFn(breezewayReviewSendBack);
  const refreshFn = useServerFn(breezewayReviewRefresh);
  const acknowledgeFn = useServerFn(breezewayReviewAcknowledge);
  const locked = readOnly || detail.status !== "pending" || Boolean(detail.activeAttempt);
  const order = useMemo<BreezewayWorkOrder>(
    () => ({
      id: detail.workOrderId,
      breezewayTaskId: detail.taskId,
      propertyId: detail.propertyId,
      propertyName: detail.propertyName,
      breezewayHomeId: "",
      name: detail.taskName,
      description: detail.description,
      department: detail.scope === "onboarding" ? "Onboarding" : "Operations",
      priority: null,
      status: detail.workOrderStatus,
      stage: null,
      scheduledDate: detail.scheduledDate,
      scheduledTime: null,
      assignees: detail.assignees.map((name) => ({ name, status: null })),
      photoCount: 0,
      commentCount: 0,
      linkedTicketId: null,
      needsAttention: detail.needsAttention,
      breezewayCreatedAt: null,
      breezewayUpdatedAt: null,
      lastSyncedAt: detail.finishedAt ?? detail.propertyUpdatedAt,
      source: "breezeway",
    }),
    [detail],
  );

  const approve = useMutation({
    mutationFn: () =>
      approveFn({
        data: {
          reviewId: detail.reviewId,
          approvedAnswerIds: [...approved],
          selectedOwnerAnswerIds: [...ownerAnswers],
          selectedOwnerPhotoIds: [...ownerPhotos],
        },
      }),
    onSuccess: (result) => {
      resultNotice(result);
      setNotice(result.message);
      setHeld(result.held ?? []);
      onChanged();
    },
    onError: () => toast.error("The review could not be approved."),
  });
  const sendBack = useMutation({
    mutationFn: () => sendBackFn({ data: { reviewId: detail.reviewId, comment } }),
    onSuccess: (result) => {
      resultNotice(result);
      setNotice(result.message);
      onChanged();
    },
    onError: () => toast.error("The work could not be sent back."),
  });
  const refresh = useMutation({
    mutationFn: () => refreshFn({ data: { reviewId: detail.reviewId } }),
    onSuccess: (result) => {
      resultNotice(result);
      setNotice(result.message);
      onChanged();
    },
    onError: () => toast.error("Breezeway answers could not be refreshed."),
  });
  const acknowledge = useMutation({
    mutationFn: () => acknowledgeFn({ data: { reviewId: detail.reviewId } }),
    onSuccess: (result) => {
      resultNotice(result);
      onChanged();
    },
    onError: () => toast.error("The activity could not be marked read."),
  });
  const busy =
    approve.isPending || sendBack.isPending || refresh.isPending || acknowledge.isPending;

  function toggle(set: Set<string>, id: string, update: (next: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  }

  return (
    <div className="mt-5 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={detail.status === "pending" ? "secondary" : "outline"}>
          {STATUS_LABELS[detail.status]}
        </Badge>
        <Badge variant="outline">{SCOPE_LABELS[detail.scope]}</Badge>
        <a
          href={detail.breezewayUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4"
        >
          Open in Breezeway <ExternalLink className="size-3" />
        </a>
      </div>
      <p className="text-sm text-muted-foreground">
        {usCalendarDate(detail.scheduledDate)}
        {detail.finishedAt ? ` · Finished ${centralDateTime(detail.finishedAt)}` : ""}
      </p>
      {notice ? (
        <p role="status" className="rounded-md border p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {detail.activeAttempt ? (
        <p role="status" className="rounded-md border border-warning/45 bg-warning/10 p-3 text-sm">
          The last review action needs to be checked. Refresh this review before trying again.
        </p>
      ) : null}
      {(held?.length ?? 0) > 0 ? (
        <div role="alert" className="rounded-md border border-warning/45 bg-warning/10 p-3 text-sm">
          <p className="font-medium">Some Tasks are still open.</p>
          {held?.map((item) => (
            <p key={item.taskId} className="mt-1">
              {item.title ?? item.taskId}: {item.reason ?? "The Task could not be completed."}
            </p>
          ))}
        </div>
      ) : null}
      {detail.onboardingHolds.length > 0 ? (
        <SectionCard title="Linked onboarding Tasks">
          <div className="space-y-2">
            {detail.onboardingHolds.map((task) => (
              <div key={task.taskId} className="rounded-md border p-3 text-sm">
                <p className="font-medium">{task.title}</p>
                <p className="text-muted-foreground">
                  {task.status === "complete" ? "Complete" : "Waiting for Breezeway review"}
                </p>
                {task.reason ? <p className="mt-1">Sent back: {task.reason}</p> : null}
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      <BreezewayWorkOrderReviewSummary order={order} />

      <SectionCard
        title="Checklist answers"
        description={`${detail.answers.length} captured ${detail.answers.length === 1 ? "answer" : "answers"}`}
      >
        <div className="space-y-3">
          {detail.answers.map((answer) => (
            <AnswerCard
              key={answer.id}
              answer={answer}
              locked={locked || busy}
              approved={approved.has(answer.id)}
              ownerAnswer={ownerAnswers.has(answer.id)}
              ownerPhotos={ownerPhotos}
              onApproved={() => {
                toggle(approved, answer.id, setApproved);
                if (approved.has(answer.id)) {
                  const nextAnswers = new Set(ownerAnswers);
                  nextAnswers.delete(answer.id);
                  setOwnerAnswers(nextAnswers);
                  const nextPhotos = new Set(ownerPhotos);
                  for (const photo of answer.photos) nextPhotos.delete(photo.id);
                  setOwnerPhotos(nextPhotos);
                }
              }}
              onOwnerAnswer={() => toggle(ownerAnswers, answer.id, setOwnerAnswers)}
              onOwnerPhoto={(photoId) => toggle(ownerPhotos, photoId, setOwnerPhotos)}
            />
          ))}
          {detail.answers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Breezeway returned no checklist answers for this work.
            </p>
          ) : null}
        </div>
      </SectionCard>

      <div className="space-y-3 border-t pt-4">
        <Label htmlFor="send-back-comment">Send back reason</Label>
        <Textarea
          id="send-back-comment"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          disabled={locked || busy}
          placeholder="What needs to be corrected"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={locked || busy || approved.size === 0}
            onClick={() => approve.mutate()}
          >
            <Check className="mr-2 size-4" />
            {approve.isPending ? "Approving…" : "Approve work"}
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={locked || busy || comment.trim().length < 3}
            onClick={() => sendBack.mutate()}
          >
            <Send className="mr-2 size-4" />
            {sendBack.isPending ? "Sending back…" : "Send back"}
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={readOnly || busy || Boolean(detail.activeAttempt)}
            onClick={() => refresh.mutate()}
          >
            <RefreshCw className="mr-2 size-4" />
            {refresh.isPending ? "Refreshing…" : "Refresh answers"}
          </Button>
          {detail.needsAttention ? (
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={readOnly || busy}
              onClick={() => acknowledge.mutate()}
            >
              <X className="mr-2 size-4" />
              Mark read
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function AnswerCard({
  answer,
  locked,
  approved,
  ownerAnswer,
  ownerPhotos,
  onApproved,
  onOwnerAnswer,
  onOwnerPhoto,
}: {
  answer: ReviewAnswer;
  locked: boolean;
  approved: boolean;
  ownerAnswer: boolean;
  ownerPhotos: Set<string>;
  onApproved: () => void;
  onOwnerAnswer: () => void;
  onOwnerPhoto: (id: string) => void;
}) {
  const ownerEligible = Boolean(answer.mapping?.ownerVisible && answer.ownerSafeText);
  return (
    <article className="rounded-md border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {answer.fingerprint.sectionName}
          </p>
          <h3 className="mt-1 font-medium">{answer.fingerprint.actionText}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {answer.fingerprint.requirementType}
            {answer.homeElementName ? ` · ${answer.homeElementName}` : ""}
          </p>
        </div>
        <Badge variant="outline">{approved ? "Approved" : "Not approved"}</Badge>
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <div>
          <dt className="font-medium">Answer</dt>
          <dd className="whitespace-pre-wrap text-muted-foreground">
            {answer.responsePresent
              ? answer.responseText || "Answer captured with no text"
              : "No answer"}
          </dd>
        </div>
        {answer.notePresent ? (
          <div>
            <dt className="font-medium">Internal note</dt>
            <dd className="whitespace-pre-wrap text-muted-foreground">
              {answer.noteText || "Note captured with no text"}
            </dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-3 rounded-md bg-muted/40 p-3 text-sm">
        <p className="font-medium">Home Profile</p>
        {answer.mapping ? (
          <p className="mt-1 text-muted-foreground">
            {answer.mapping.destinationItemKey}
            {answer.write
              ? ` · ${displayValue(answer.write.oldValue)} to ${displayValue(answer.write.value)}`
              : ""}
          </p>
        ) : (
          <p className="mt-1 text-muted-foreground">No field mapped</p>
        )}
        {answer.writeError ? (
          <p role="alert" className="mt-1 text-danger">
            {answer.writeError}
          </p>
        ) : null}
      </div>
      {answer.photos.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {answer.photos.map((photo) => (
            <a
              key={photo.id}
              href={photo.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs underline underline-offset-4"
            >
              <img
                src={photo.url}
                alt={`Checklist photo ${photo.position + 1}`}
                className="mb-1 aspect-square w-full rounded-md object-cover"
                loading="lazy"
              />
              Photo {photo.position + 1}
            </a>
          ))}
        </div>
      ) : null}
      <div className="mt-4 space-y-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <Checkbox
            className="size-5"
            checked={approved}
            disabled={locked}
            onCheckedChange={onApproved}
          />
          Approve this answer
        </label>
        <label
          className={`flex min-h-11 items-center gap-3 text-sm ${approved && ownerEligible && !locked ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
        >
          <Checkbox
            className="size-5"
            checked={ownerAnswer}
            disabled={locked || !approved || !ownerEligible}
            onCheckedChange={onOwnerAnswer}
          />
          Show answer to the homeowner
        </label>
        {approved && ownerEligible ? (
          <p className="pl-8 text-sm text-muted-foreground">{answer.ownerSafeText}</p>
        ) : null}
        {answer.photos.map((photo) => (
          <label
            key={photo.id}
            className={`flex min-h-11 items-center gap-3 text-sm ${approved && photo.reportEligible && ownerEligible && !locked ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
          >
            <Checkbox
              className="size-5"
              checked={ownerPhotos.has(photo.id)}
              disabled={locked || !approved || !ownerEligible || !photo.reportEligible}
              onCheckedChange={() => onOwnerPhoto(photo.id)}
            />
            Show photo {photo.position + 1} to the homeowner
          </label>
        ))}
      </div>
    </article>
  );
}

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
