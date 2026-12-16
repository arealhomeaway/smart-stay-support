import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { formatPropertyLabel, PROPERTY_LABEL_SELECT } from "./property-label";
import { ownerSafeAnswer } from "./breezeway-requirements";
import {
  profileChangeFor,
  sameFingerprint,
  type RequirementFingerprint,
} from "./breezeway-review-mappings";
import {
  schemaUnavailable,
  type ReviewActionResult,
  type ReviewAnswer,
  type ReviewDetail,
  type ReviewFilters,
  type ReviewQueue,
} from "./breezeway-review";

export type ReviewContext = { supabase: SupabaseClient<Database>; userId: string };
type Loose = {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: any; error: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const loose = (db: unknown) => db as Loose;
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return loose(supabaseAdmin);
}

async function scopes(context: ReviewContext): Promise<string[]> {
  const result = await loose(context.supabase).rpc("breezeway_review_scopes", {});
  if (result.error) throw result.error;
  return Array.isArray(result.data) ? result.data.map(String) : [];
}

const unavailableQueue = (): ReviewQueue => ({
  available: false,
  rows: [],
  total: 0,
  canSeeBoth: false,
  allowedScopes: [],
  properties: [],
  message: "Breezeway review will be available after the approved update.",
});
const unavailableDetail = (reviewId: string): ReviewDetail => ({
  available: false,
  reviewId,
  workOrderId: "",
  taskId: 0,
  taskName: "",
  description: null,
  status: "pending",
  scope: "operations",
  propertyId: "",
  propertyName: "",
  propertyUpdatedAt: "",
  scheduledDate: null,
  finishedAt: null,
  workOrderStatus: null,
  needsAttention: false,
  assignees: [],
  breezewayUrl: "",
  answers: [],
  onboardingHolds: [],
  activeAttempt: null,
  message: "Breezeway review will be available after the approved update.",
});

export async function listReviewQueue(
  context: ReviewContext,
  filters: ReviewFilters,
): Promise<ReviewQueue> {
  try {
    const result = await loose(context.supabase).rpc("breezeway_review_queue", {
      _filters: filters,
    });
    if (result.error) throw result.error;
    const queue = result.data as Omit<ReviewQueue, "available">;
    const ids = [
      ...new Set([
        ...queue.rows.map((row) => row.propertyId),
        ...queue.properties.map((property) => property.id),
      ]),
    ];
    if (!ids.length) return { available: true, ...queue };
    const propertiesResult = await context.supabase
      .from("properties")
      .select(`id, ${PROPERTY_LABEL_SELECT}`)
      .in("id", ids);
    if (propertiesResult.error) throw propertiesResult.error;
    const labels = new Map(
      (propertiesResult.data ?? []).map((property) => [
        property.id,
        formatPropertyLabel(property).primary,
      ]),
    );
    return {
      available: true,
      ...queue,
      rows: queue.rows.map((row) => ({
        ...row,
        propertyName: labels.get(row.propertyId) ?? row.propertyName,
      })),
      properties: queue.properties.map((property) => ({
        ...property,
        name: labels.get(property.id) ?? property.name,
      })),
    };
  } catch (error) {
    if (schemaUnavailable(error)) return unavailableQueue();
    throw error;
  }
}

function oldValue(
  property: Row,
  change: ReturnType<typeof profileChangeFor>,
): import("./breezeway-review").ReviewValue {
  if (change.target === "column") return property[change.column] ?? null;
  let value: unknown = property[change.column];
  for (const part of change.path) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    value = (value as Record<string, unknown>)[part];
  }
  return (value ?? null) as import("./breezeway-review").ReviewValue;
}

function fingerprint(answer: Row, templateKey: string): RequirementFingerprint {
  return {
    templateKey,
    sectionName: String(answer.section_name),
    actionText: String(answer.action_text),
    requirementType: String(answer.requirement_type),
    occurrence: Number(answer.occurrence),
  };
}

export async function getReviewDetail(
  context: ReviewContext,
  input: { reviewId: string },
): Promise<ReviewDetail> {
  try {
    const allowed = await scopes(context);
    const db = await admin();
    const reviewResult = await db
      .from("breezeway_work_order_reviews")
      .select("*")
      .eq("id", input.reviewId)
      .maybeSingle();
    if (reviewResult.error) throw reviewResult.error;
    const review = reviewResult.data as Row | null;
    if (!review || !allowed.includes(String(review.department_scope)))
      throw new Error("That review is not available to you.");
    const [
      orderResult,
      propertyResult,
      captureResult,
      answersResult,
      mappingsResult,
      attemptResult,
    ] = await Promise.all([
      db.from("breezeway_work_orders").select("*").eq("id", review.work_order_id).maybeSingle(),
      db.from("properties").select("*").eq("id", review.property_id).maybeSingle(),
      db
        .from("breezeway_requirement_captures")
        .select("*")
        .eq("id", review.capture_id)
        .maybeSingle(),
      db
        .from("breezeway_requirement_answers")
        .select("*")
        .eq("capture_id", review.capture_id)
        .order("position", { ascending: true }),
      db.from("breezeway_requirement_mappings").select("*").eq("current", true),
      db
        .from("breezeway_review_attempts")
        .select("*")
        .eq("review_id", review.id)
        .in("status", ["reserved", "external_succeeded", "uncertain", "needs_review"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    for (const result of [
      orderResult,
      propertyResult,
      captureResult,
      answersResult,
      mappingsResult,
      attemptResult,
    ])
      if (result.error) throw result.error;
    const order = orderResult.data as Row;
    const property = propertyResult.data as Row;
    const capture = captureResult.data as Row;
    const rawAnswers = (answersResult.data ?? []) as Row[];
    const answerIds = rawAnswers.map((answer) => String(answer.id));
    const photosResult = answerIds.length
      ? await db
          .from("breezeway_requirement_photos")
          .select("*")
          .in("answer_id", answerIds)
          .order("position", { ascending: true })
      : { data: [], error: null };
    if (photosResult.error) throw photosResult.error;
    const mappings = ((mappingsResult.data ?? []) as Row[]).filter(
      (mapping) => mapping.template_key === capture.template_key,
    );
    const photos = (photosResult.data ?? []) as Row[];
    const answers: ReviewAnswer[] = rawAnswers.map((answer) => {
      const print = fingerprint(answer, String(capture.template_key));
      const mappingRow = mappings.find((mapping) =>
        sameFingerprint(print, fingerprint(mapping, String(mapping.template_key))),
      );
      const mapping = mappingRow
        ? {
            id: String(mappingRow.id),
            lineageId: String(mappingRow.lineage_id),
            version: Number(mappingRow.version),
            fingerprint: print,
            destinationItemKey: String(mappingRow.destination_item_key),
            ownerVisible: mappingRow.owner_visible === true,
            current: true,
          }
        : null;
      let write: ReviewAnswer["write"] = null;
      let writeError: string | null = null;
      if (mapping && answer.response_present) {
        try {
          const change = profileChangeFor(
            mapping.destinationItemKey,
            answer.response_text as string | null,
          );
          write = { ...change, oldValue: oldValue(property, change) };
        } catch (error) {
          writeError =
            error instanceof Error ? error.message : "That answer cannot be saved to this field.";
        }
      }
      const safeResponse =
        answer.response_present && typeof answer.response_text === "string"
          ? ownerSafeAnswer(answer.response_text)
          : null;
      const safeAction = ownerSafeAnswer(String(answer.action_text));
      return {
        id: String(answer.id),
        position: Number(answer.position),
        fingerprint: print,
        homeElementName: answer.home_element_name as string | null,
        responsePresent: answer.response_present === true,
        responseText: answer.response_text as string | null,
        notePresent: answer.note_present === true,
        noteText: answer.note_text as string | null,
        photoRequired: answer.photo_required === true,
        photos: photos
          .filter((photo) => photo.answer_id === answer.id)
          .map((photo) => ({
            id: String(photo.id),
            position: Number(photo.position),
            url: String(photo.url),
            reportEligible: photo.report_eligible === true,
          })),
        mapping,
        ownerSafeText:
          mapping?.ownerVisible && safeResponse && safeAction
            ? `${safeAction}: ${safeResponse}`
            : null,
        write,
        writeError,
      };
    });
    const attempt = attemptResult.data as Row | null;
    const linksResult = await db
      .from("onboarding_task_breezeway_links")
      .select("task_id,review_reopen_reason,onboarding_tasks(title,status)")
      .eq("breezeway_task_id", order.breezeway_task_id)
      .eq("requires_breezeway_review", true);
    if (linksResult.error) throw linksResult.error;
    const onboardingHolds = ((linksResult.data ?? []) as Row[]).map((link) => ({
      taskId: String(link.task_id),
      title: String(link.onboarding_tasks?.title ?? "Onboarding Task"),
      status: String(link.onboarding_tasks?.status ?? "open"),
      reason: link.review_reopen_reason as string | null,
    }));
    return {
      available: true,
      reviewId: String(review.id),
      workOrderId: String(order.id),
      taskId: Number(order.breezeway_task_id),
      taskName: String(order.name ?? "Breezeway work"),
      description: order.description as string | null,
      status: review.status,
      scope: review.department_scope,
      propertyId: String(property.id),
      propertyName: formatPropertyLabel(property).primary,
      propertyUpdatedAt: String(property.updated_at),
      scheduledDate: order.scheduled_date as string | null,
      finishedAt: order.finished_at as string | null,
      workOrderStatus: order.status as string | null,
      needsAttention: order.needs_attention === true,
      assignees: Array.isArray(order.assignees)
        ? order.assignees.map((person: Row) => String(person?.name ?? "")).filter(Boolean)
        : [],
      breezewayUrl: `https://app.breezeway.io/task/${Number(order.breezeway_task_id)}`,
      answers,
      onboardingHolds,
      activeAttempt: attempt
        ? {
            id: String(attempt.id),
            action: attempt.action,
            status: String(attempt.status),
            createdBy: String(attempt.created_by),
          }
        : null,
    };
  } catch (error) {
    if (schemaUnavailable(error)) return unavailableDetail(input.reviewId);
    throw error;
  }
}

function genericWorkType(detail: ReviewDetail) {
  return detail.scope === "onboarding" ? "Onboarding work" : "Work at your home";
}

export function approvalSelection(
  detail: ReviewDetail,
  approvedIds: string[],
  answerIds: string[],
  photoIds: string[],
) {
  const approvedAnswers = new Set(approvedIds);
  const selectedAnswers = new Set(answerIds);
  const selectedPhotos = new Set(photoIds);
  if (!approvedAnswers.size) throw new Error("Approve at least one checklist answer first.");
  for (const id of [...approvedAnswers, ...selectedAnswers, ...selectedPhotos]) {
    if (
      !detail.answers.some(
        (answer) => answer.id === id || answer.photos.some((photo) => photo.id === id),
      )
    )
      throw new Error("A selected answer is no longer available. Refresh the review.");
  }
  const publishedAnswers: string[] = [];
  const publishedPhotos: string[] = [];
  for (const answer of detail.answers) {
    if (selectedAnswers.has(answer.id)) {
      if (!approvedAnswers.has(answer.id))
        throw new Error("An owner answer was not approved. Refresh the review.");
      if (!answer.mapping?.ownerVisible || !answer.ownerSafeText)
        throw new Error("An owner answer is no longer eligible. Refresh the review.");
      publishedAnswers.push(answer.ownerSafeText);
    }
    for (const photo of answer.photos) {
      if (!selectedPhotos.has(photo.id)) continue;
      if (!approvedAnswers.has(answer.id) || !photo.reportEligible || !answer.mapping?.ownerVisible)
        throw new Error("An owner photo is no longer eligible. Refresh the review.");
      publishedPhotos.push(photo.url);
    }
  }
  const writes = detail.answers
    .filter((answer) => approvedAnswers.has(answer.id))
    .map((answer) => {
      if (answer.writeError) throw new Error(answer.writeError);
      return answer.write;
    })
    .filter((write): write is NonNullable<ReviewAnswer["write"]> => Boolean(write));
  const destinations = new Set<string>();
  for (const write of writes) {
    if (destinations.has(write.key))
      throw new Error(
        "Two checklist answers target the same property field. Review the mappings before approving.",
      );
    destinations.add(write.key);
  }
  return {
    propertyUpdatedAt: detail.propertyUpdatedAt,
    writes: writes.map(({ oldValue: _oldValue, ...write }) => write),
    mappingVersions: detail.answers
      .filter((answer) => approvedAnswers.has(answer.id))
      .flatMap((answer) =>
        answer.mapping
          ? [
              {
                id: answer.mapping.id,
                version: answer.mapping.version,
                destinationItemKey: answer.mapping.destinationItemKey,
              },
            ]
          : [],
      ),
    publication: {
      taskName: ownerSafeAnswer(detail.taskName)?.slice(0, 300) ?? genericWorkType(detail),
      answers: publishedAnswers,
      photos: publishedPhotos,
    },
  };
}

async function reserve(
  context: ReviewContext,
  reviewId: string,
  action: "approve" | "send_back",
  selection: Row,
) {
  const result = await (
    await admin()
  ).rpc("reserve_breezeway_review_action", {
    _actor_id: context.userId,
    _review_id: reviewId,
    _action: action,
    _selection: selection,
  });
  if (result.error) throw result.error;
  return result.data as { attemptId: string; workOrderId: string; taskId: number };
}

async function settle(
  context: ReviewContext,
  attemptId: string,
  status: "external_succeeded" | "uncertain" | "failed" | "needs_review",
  error?: string,
) {
  const result = await (
    await admin()
  ).rpc("settle_breezeway_review_attempt", {
    _attempt_id: attemptId,
    _actor_id: context.userId,
    _status: status,
    _error: error ?? null,
  });
  if (result.error) throw result.error;
}

async function finalize(context: ReviewContext, attemptId: string): Promise<ReviewActionResult> {
  const result = await (
    await admin()
  ).rpc("finalize_breezeway_review", { _attempt_id: attemptId, _actor_id: context.userId });
  if (result.error) throw result.error;
  const data = result.data as Row;
  return {
    ok: true,
    message:
      data.action === "send_back"
        ? "Sent back in Breezeway and saved in Resolve."
        : "Approved in Breezeway and saved in Resolve.",
    completedTasks: Number(data.completedTasks ?? 0),
    held: Array.isArray(data.held) ? data.held : [],
  };
}

async function currentOrder(taskId: number) {
  const { refreshWorkOrder } = await import("./breezeway-workorders.server");
  return refreshWorkOrder(taskId);
}

function approved(status: string | null) {
  return status?.trim().toLowerCase() === "approved";
}

function reopened(status: string | null, stage: string | null) {
  const value = (stage ?? status ?? "").toLowerCase();
  return ["created", "committed", "started", "paused", "resumed", "in progress", "open"].includes(
    value,
  );
}

async function hasSendBackComment(workOrderId: string, comment: string) {
  const mod = await import("./breezeway-workorders.server");
  await mod.syncWorkOrderComments(workOrderId);
  return (await mod.listWorkOrderComments(workOrderId)).some(
    (row) => row.body.trim().endsWith(comment.trim()) && row.deliveryState !== "failed",
  );
}

async function authorLabel(context: ReviewContext) {
  const result = await context.supabase
    .from("profiles")
    .select("full_name")
    .eq("id", context.userId)
    .maybeSingle();
  return result.data?.full_name ?? "ARHA";
}

/** Re-reads an uncertain attempt before any retry. Never blindly repeats an external write. */
async function reconcileActive(
  context: ReviewContext,
  detail: ReviewDetail,
): Promise<ReviewActionResult | null> {
  const active = detail.activeAttempt;
  if (!active) return null;
  if (active.createdBy !== context.userId)
    return {
      ok: false,
      pending: true,
      message: "Another reviewer has an action waiting. Refresh before continuing.",
    };
  if (active.status === "needs_review") {
    await settle(
      context,
      active.id,
      "failed",
      "The previous Resolve save did not finish; a fresh review attempt is required.",
    );
    return null;
  }
  const order = await currentOrder(detail.taskId);
  if (!order)
    return {
      ok: false,
      pending: true,
      message: "Breezeway could not be checked. No action was repeated.",
    };
  if (active.action === "approve") {
    if (approved(order.status)) {
      await settle(context, active.id, "external_succeeded");
      return finalize(context, active.id);
    }
    if (active.status === "external_succeeded")
      return {
        ok: false,
        pending: true,
        message: "Breezeway approval is waiting to be confirmed. Nothing was repeated.",
      };
    await settle(context, active.id, "failed", "Breezeway re-read did not show approval.");
    return null;
  }
  const comment = String((active as unknown as { comment?: string }).comment ?? "");
  const attempt = await (
    await admin()
  )
    .from("breezeway_review_attempts")
    .select("selection")
    .eq("id", active.id)
    .maybeSingle();
  const savedComment = String(attempt.data?.selection?.comment ?? comment);
  const isReopened = reopened(order.status, order.stage);
  const commented = isReopened ? await hasSendBackComment(detail.workOrderId, savedComment) : false;
  if (isReopened && !commented) {
    const mod = await import("./breezeway-workorders.server");
    const posted = await mod.replyToWorkOrder(
      detail.workOrderId,
      savedComment,
      await authorLabel(context),
      context.userId,
    );
    if (!posted.ok)
      return {
        ok: false,
        pending: true,
        message: "The work reopened, but the comment needs to be checked before retrying.",
      };
  }
  if (isReopened) {
    await settle(context, active.id, "external_succeeded");
    return finalize(context, active.id);
  }
  await settle(context, active.id, "failed", "Breezeway re-read did not show the work reopened.");
  return null;
}

export async function approveReview(
  context: ReviewContext,
  input: {
    reviewId: string;
    approvedAnswerIds: string[];
    selectedOwnerAnswerIds: string[];
    selectedOwnerPhotoIds: string[];
  },
): Promise<ReviewActionResult> {
  const detail = await getReviewDetail(context, input);
  if (!detail.available)
    return { ok: false, message: detail.message ?? "Review storage is unavailable." };
  const reconciled = await reconcileActive(context, detail);
  if (reconciled) return reconciled;
  let selection: ReturnType<typeof approvalSelection>;
  try {
    selection = approvalSelection(
      detail,
      input.approvedAnswerIds,
      input.selectedOwnerAnswerIds,
      input.selectedOwnerPhotoIds,
    );
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Review the selected answers before approving.",
    };
  }
  const attempt = await reserve(context, detail.reviewId, "approve", selection);
  const mod = await import("./breezeway-workorders.server");
  let order = await mod.getWorkOrder(detail.workOrderId);
  try {
    if (!approved(order?.status ?? null)) {
      if ((order?.status ?? "").toLowerCase() !== "closed") {
        const closed = await mod.closeWorkOrder(detail.workOrderId);
        if (!closed.ok) throw new Error(closed.message ?? "Breezeway did not close the work.");
      }
      const result = await mod.approveWorkOrder(detail.workOrderId);
      if (!result.ok) throw new Error(result.message ?? "Breezeway did not approve the work.");
    }
  } catch (error) {
    order = await currentOrder(detail.taskId);
    if (!approved(order?.status ?? null)) {
      await settle(
        context,
        attempt.attemptId,
        "uncertain",
        error instanceof Error ? error.message : "Approval was not confirmed.",
      );
      return {
        ok: false,
        pending: true,
        message:
          "Breezeway did not confirm approval. Refresh before trying again; nothing was repeated.",
      };
    }
  }
  await settle(context, attempt.attemptId, "external_succeeded");
  try {
    return await finalize(context, attempt.attemptId);
  } catch (error) {
    await settle(
      context,
      attempt.attemptId,
      "needs_review",
      error instanceof Error ? error.message : "Resolve did not finish saving.",
    );
    return {
      ok: false,
      pending: true,
      message:
        "Breezeway approved it. Resolve still needs to finish saving; refresh before continuing.",
    };
  }
}

export async function sendBackReview(
  context: ReviewContext,
  input: { reviewId: string; comment: string },
): Promise<ReviewActionResult> {
  const detail = await getReviewDetail(context, { reviewId: input.reviewId });
  if (!detail.available)
    return { ok: false, message: detail.message ?? "Review storage is unavailable." };
  const reconciled = await reconcileActive(context, detail);
  if (reconciled) return reconciled;
  const comment = input.comment.trim();
  const attempt = await reserve(context, detail.reviewId, "send_back", {
    comment,
    propertyUpdatedAt: detail.propertyUpdatedAt,
  });
  const mod = await import("./breezeway-workorders.server");
  let order = await mod.getWorkOrder(detail.workOrderId);
  if (!reopened(order?.status ?? null, order?.stage ?? null)) {
    const result = await mod.reopenWorkOrder(detail.workOrderId);
    if (!result.ok) {
      order = await currentOrder(detail.taskId);
      if (!reopened(order?.status ?? null, order?.stage ?? null)) {
        await settle(
          context,
          attempt.attemptId,
          "uncertain",
          result.message ?? "Reopen was not confirmed.",
        );
        return {
          ok: false,
          pending: true,
          message: "Breezeway did not confirm the reopen. Refresh before trying again.",
        };
      }
    }
  }
  if (!(await hasSendBackComment(detail.workOrderId, comment))) {
    const posted = await mod.replyToWorkOrder(
      detail.workOrderId,
      comment,
      await authorLabel(context),
      context.userId,
    );
    if (!posted.ok) {
      await settle(
        context,
        attempt.attemptId,
        "uncertain",
        posted.message ?? "Comment was not confirmed.",
      );
      return {
        ok: false,
        pending: true,
        message:
          "The work reopened, but the comment was not confirmed. Refresh before trying again.",
      };
    }
  }
  await settle(context, attempt.attemptId, "external_succeeded");
  try {
    return await finalize(context, attempt.attemptId);
  } catch (error) {
    await settle(
      context,
      attempt.attemptId,
      "needs_review",
      error instanceof Error ? error.message : "Resolve did not finish saving.",
    );
    return {
      ok: false,
      pending: true,
      message:
        "Breezeway accepted the send-back. Resolve still needs to finish saving; refresh before continuing.",
    };
  }
}

export async function acknowledgeReview(
  context: ReviewContext,
  input: { reviewId: string },
): Promise<ReviewActionResult> {
  const detail = await getReviewDetail(context, input);
  if (!detail.available)
    return { ok: false, message: detail.message ?? "Review storage is unavailable." };
  const mod = await import("./breezeway-workorders.server");
  const acknowledged = await mod.acknowledgeWorkOrder(detail.workOrderId);
  if (!acknowledged.ok)
    return { ok: false, message: acknowledged.message ?? "Could not mark this read." };
  const result = await loose(context.supabase).rpc("mark_breezeway_review_read", {
    _review_id: detail.reviewId,
  });
  if (result.error) throw result.error;
  return { ok: true, message: "Marked read. Nothing was approved or shared." };
}

export async function refreshReviewAnswers(
  context: ReviewContext,
  input: { reviewId: string },
): Promise<ReviewActionResult> {
  const detail = await getReviewDetail(context, input);
  if (!detail.available)
    return { ok: false, message: detail.message ?? "Review storage is unavailable." };
  const order = await currentOrder(detail.taskId);
  if (!order)
    return {
      ok: false,
      pending: true,
      message: "Breezeway could not be refreshed. Nothing was repeated.",
    };
  if (
    ["finished", "approved", "closed", "completed", "complete"].includes(
      (order.stage ?? order.status ?? "").toLowerCase(),
    )
  ) {
    const { captureCompletedTaskRequirements } = await import("./breezeway-requirements.server");
    await captureCompletedTaskRequirements(detail.taskId, context.userId);
  }
  const fresh = await getReviewDetail(context, input);
  const reconciled = await reconcileActive(context, fresh);
  if (reconciled) return reconciled;
  return { ok: true, message: "Refreshed from Breezeway." };
}
