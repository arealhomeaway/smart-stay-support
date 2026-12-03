import { z } from "zod";
import { addDays } from "./guest-touch-base";
import type { PropertyLabelFields } from "./property-label";

/** Two weeks before the extension hold begins, which is the planned checkout day. */
export const EXTENSION_CHECK_IN_DAYS = 14;

export const EXTENSION_OUTCOMES = [
  "contacted",
  "waiting",
  "follow_up",
  "extended",
  "not_extending",
  "block_shortened",
  "checked_out",
] as const;
export type ExtensionOutcome = (typeof EXTENSION_OUTCOMES)[number];

export const EXTENSION_OUTCOME_LABEL: Record<ExtensionOutcome, string> = {
  contacted: "Guest contacted",
  waiting: "Waiting for guest response",
  follow_up: "Follow up sent",
  extended: "Extended",
  not_extending: "Will not extend",
  block_shortened: "Block shortened",
  checked_out: "Checked out",
};

export type ExtensionStatus = "open" | "contacted" | "waiting" | "extended" | "not_extending" | "checked_out" | "closed";

export type ExtensionEvent = {
  id: string;
  kind: ExtensionOutcome | "closed";
  note: string | null;
  extensionUntil: string | null;
  blockEndOn: string | null;
  authorName: string;
  createdAt: string;
};

export type ExtensionCheckInRow = {
  blockId: string;
  bookingId: string | null;
  propertyId: string;
  home: PropertyLabelFields;
  guestFirstName: string | null;
  blockTitle: string;
  blockStart: string;
  blockEnd: string;
  checkoutOn: string;
  nights: number;
  checkInDueOn: string;
  status: ExtensionStatus;
  extensionUntil: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  closedAt: string | null;
  closedBy: string | null;
  events: ExtensionEvent[];
};

export function extensionCheckInDueOn(blockStart: string): string {
  return addDays(blockStart.slice(0, 10), -EXTENSION_CHECK_IN_DAYS);
}

export type ExtensionDueState = "upcoming" | "due" | "late" | "contacted" | "waiting" | "decided" | "closed";
export function extensionDueState(row: Pick<ExtensionCheckInRow, "status" | "checkInDueOn">, today: string): ExtensionDueState {
  if (row.status === "closed") return "closed";
  if (row.status === "waiting") return "waiting";
  if (["extended", "not_extending", "checked_out"].includes(row.status)) return "decided";
  if (row.status === "contacted") return "contacted";
  if (row.checkInDueOn < today) return "late";
  return row.checkInDueOn === today ? "due" : "upcoming";
}

export function extensionGroup(row: ExtensionCheckInRow): "todo" | "waiting" | "decided" | "closed" {
  if (row.status === "closed") return "closed";
  if (row.status === "waiting") return "waiting";
  if (["extended", "not_extending", "checked_out"].includes(row.status)) return "decided";
  return "todo";
}

export function extensionStatusLabel(row: ExtensionCheckInRow, today: string): string {
  const state = extensionDueState(row, today);
  if (state === "late") return "Check-in late";
  if (state === "due") return "Check in today";
  if (state === "upcoming") return `Check in ${row.checkInDueOn}`;
  if (state === "contacted") return "Guest contacted";
  if (state === "waiting") return "Waiting for guest";
  if (state === "closed") return "Closed";
  if (row.status === "extended") return "Extended";
  if (row.status === "not_extending") return "Will not extend";
  if (row.status === "checked_out") return "Checked out";
  return "Extension hold";
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
export const extensionUpdateSchema = z.object({
  blockId: z.string().trim().min(1).max(64),
  outcome: z.enum(EXTENSION_OUTCOMES),
  note: z.string().trim().max(2000),
  extensionUntil: date.nullish(),
  blockEndOn: date.nullish(),
  expectedUpdatedAt: z.string().datetime().nullish(),
}).superRefine((value, ctx) => {
  if (value.outcome === "extended" && !value.extensionUntil) {
    ctx.addIssue({ code: "custom", path: ["extensionUntil"], message: "Choose the new departure date." });
  }
  if (value.outcome === "block_shortened" && !value.blockEndOn) {
    ctx.addIssue({ code: "custom", path: ["blockEndOn"], message: "Choose the new block end date." });
  }
});

export const extensionCloseSchema = z.object({
  blockId: z.string().trim().min(1).max(64),
  note: z.string().trim().max(2000),
  expectedUpdatedAt: z.string().datetime().nullish(),
});

export type ExtensionUpdateInput = z.infer<typeof extensionUpdateSchema>;
export type ExtensionCloseInput = z.infer<typeof extensionCloseSchema>;
