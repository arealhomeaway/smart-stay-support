import { z } from "zod";

/** Ticket statuses that mean the work is finished and the homeowner update can be drafted. */
export const DONE_TICKET_STATUSES = ["resolved", "closed"] as const;

export function workIsDone(ticketStatus: string | null | undefined, breezewayFinished: boolean) {
  return breezewayFinished || (DONE_TICKET_STATUSES as readonly string[]).includes(ticketStatus ?? "");
}

export const ownerUpdateDraftSchema = z.object({
  issue: z.string(),
  workPerformed: z.string(),
  outcome: z.string(),
});
export type OwnerUpdateDraft = z.infer<typeof ownerUpdateDraftSchema>;

/** Parse the AI answer; anything unusable becomes empty boxes the coordinator fills in. */
export function parseOwnerUpdateDraft(text: string): OwnerUpdateDraft | null {
  try {
    const parsed = ownerUpdateDraftSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    const clip = (s: string, n: number) => s.trim().slice(0, n);
    return {
      issue: clip(parsed.data.issue, 2000),
      workPerformed: clip(parsed.data.workPerformed, 3000),
      outcome: clip(parsed.data.outcome, 2000),
    };
  } catch {
    return null;
  }
}

export const WORKING_ON_IT = "We're working on this, details coming soon.";

/** While no approved update exists and nothing needs the owner's approval, the card only says we are on it. */
export function showWorkingOnIt(input: { ownerUpdateRevision: number | null | undefined; requestCategory: string }) {
  return !input.ownerUpdateRevision && input.requestCategory !== "approve_only";
}

export function workingOnItLine(issueLabel: string, reportedAt: string | null | undefined) {
  if (!reportedAt || Number.isNaN(Date.parse(reportedAt))) return `${issueLabel}. ${WORKING_ON_IT}`;
  const date = new Date(reportedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Chicago",
  });
  return `${issueLabel} · reported ${date}. ${WORKING_ON_IT}`;
}
