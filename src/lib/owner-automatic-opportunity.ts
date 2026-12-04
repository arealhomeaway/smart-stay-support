import type { ReviewRow } from "./owner-participation.server";
import type { OwnerTicket } from "./owner-ticket-projection.server";
import { ownerTicketRequest } from "./owner-ticket-authority";
import { opportunityDecisionPath } from "./owner-opportunity";
import { ownerReviewProjection } from "./owner-review-projection";
import { CATEGORIES } from "./tickets";
import { WORKING_ON_IT, showWorkingOnIt, workingOnItLine } from "./owner-update-draft";

/** Current authority is read from canonical work; durable participation history stays on the review. */
export function automaticOpportunityView(review: ReviewRow, ticket?: OwnerTicket): ReviewRow {
  const projected = ownerReviewProjection(review);
  if (!review.auto_ticket) return projected;
  const linked =
    ticket &&
    ticket.id === review.ticket_id &&
    ticket.property_id &&
    review.propertyIds.includes(ticket.property_id)
      ? ticket
      : undefined;
  const request = linked?.request ?? ownerTicketRequest([]);
  if (linked && showWorkingOnIt({ ownerUpdateRevision: linked.owner_update_revision, requestCategory: request.category })) {
    const issue = CATEGORIES.find((c) => c.value === linked.category)?.label ?? "Property work";
    return {
      ...projected,
      owner_request: { ...request, category: "information_only", ownerActionRequired: false, why: WORKING_ON_IT },
      owner_update_revision: null,
      title: linked.title,
      owner_action_type: "information_only",
      decision_path: opportunityDecisionPath("information_only"),
      business_question: WORKING_ON_IT,
      recommendation: workingOnItLine(issue, linked.reported_at),
      staff_context: null,
    };
  }
  return {
    ...projected,
    owner_request: request,
    owner_update_revision: linked?.owner_update_revision ?? null,
    title: linked?.title ?? "Recorded property work",
    owner_action_type: request.category,
    decision_path: opportunityDecisionPath(request.category),
    business_question: request.why,
    recommendation: `${request.label}. ${request.why} ${linked?.description ?? "Current property work details are unavailable."} ${linked?.costs?.summary ?? ""}`,
    staff_context: null,
  };
}
