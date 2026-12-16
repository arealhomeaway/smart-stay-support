import type {
  ProfileChange,
  RequirementFingerprint,
  RequirementMapping,
} from "./breezeway-review-mappings";

export type ReviewScope = "onboarding" | "operations";
export type ReviewStatus = "pending" | "approved" | "sent_back";

export type ReviewFilters = {
  scope: "all" | ReviewScope;
  propertyId: string;
  vendor: string;
  attention: "all" | "yes" | "no";
  status: "all" | ReviewStatus;
  page: number;
};

export const DEFAULT_REVIEW_FILTERS: ReviewFilters = {
  scope: "all",
  propertyId: "",
  vendor: "",
  attention: "all",
  status: "pending",
  page: 1,
};

export function normalizeReviewFilters(
  raw: Partial<Record<keyof ReviewFilters, unknown>>,
): ReviewFilters {
  const scope = raw.scope === "onboarding" || raw.scope === "operations" ? raw.scope : "all";
  const status = ["pending", "approved", "sent_back"].includes(String(raw.status))
    ? (raw.status as ReviewStatus)
    : raw.status === "all"
      ? "all"
      : "pending";
  const attention = raw.attention === "yes" || raw.attention === "no" ? raw.attention : "all";
  const parsedPage =
    typeof raw.page === "number"
      ? raw.page
      : typeof raw.page === "string" && raw.page.trim()
        ? Number(raw.page)
        : 1;
  const page = Number.isFinite(parsedPage)
    ? Math.max(1, Math.min(100000, Math.trunc(parsedPage)))
    : 1;
  return {
    scope,
    propertyId: typeof raw.propertyId === "string" ? raw.propertyId : "",
    vendor: typeof raw.vendor === "string" ? raw.vendor.slice(0, 200) : "",
    attention,
    status,
    page,
  };
}

export type ReviewQueueRow = {
  reviewId: string;
  workOrderId: string;
  taskId: number;
  taskName: string;
  department: string;
  scope: ReviewScope;
  propertyId: string;
  propertyName: string;
  status: ReviewStatus;
  needsAttention: boolean;
  assignees: string[];
  scheduledDate: string | null;
  finishedAt: string | null;
  capturedAt: string;
  answerCount: number;
};

export type ReviewQueue = {
  available: boolean;
  rows: ReviewQueueRow[];
  total: number;
  canSeeBoth: boolean;
  allowedScopes: ReviewScope[];
  properties: { id: string; name: string }[];
  message?: string;
};

export type ReviewValue =
  null | boolean | number | string | ReviewValue[] | { [key: string]: ReviewValue };
export type ReviewPhoto = { id: string; position: number; url: string; reportEligible: boolean };
export type ReviewAnswer = {
  id: string;
  position: number;
  fingerprint: RequirementFingerprint;
  homeElementName: string | null;
  responsePresent: boolean;
  responseText: string | null;
  notePresent: boolean;
  noteText: string | null;
  photoRequired: boolean;
  photos: ReviewPhoto[];
  mapping: RequirementMapping | null;
  ownerSafeText: string | null;
  write: (ProfileChange & { oldValue: ReviewValue }) | null;
  writeError: string | null;
};

export type ReviewDetail = {
  available: boolean;
  reviewId: string;
  workOrderId: string;
  taskId: number;
  taskName: string;
  description: string | null;
  status: ReviewStatus;
  scope: ReviewScope;
  propertyId: string;
  propertyName: string;
  propertyUpdatedAt: string;
  scheduledDate: string | null;
  finishedAt: string | null;
  workOrderStatus: string | null;
  needsAttention: boolean;
  assignees: string[];
  breezewayUrl: string;
  answers: ReviewAnswer[];
  onboardingHolds: { taskId: string; title: string; status: string; reason: string | null }[];
  activeAttempt: {
    id: string;
    action: "approve" | "send_back";
    status: string;
    createdBy: string;
  } | null;
  message?: string;
};

export type ReviewActionResult = {
  ok: boolean;
  pending?: boolean;
  message: string;
  completedTasks?: number;
  held?: { taskId?: string; title?: string; reason?: string }[];
};

export function schemaUnavailable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message =
    error instanceof Error ? error.message : "message" in error ? String(error.message) : "";
  return (
    ["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(code) ||
    /could not find the function|does not exist/i.test(message)
  );
}
