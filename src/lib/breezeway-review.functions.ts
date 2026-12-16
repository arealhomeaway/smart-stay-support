import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeReviewFilters } from "./breezeway-review";

const reviewId = z.object({ reviewId: z.string().uuid() }).strict();
const selection = reviewId
  .extend({
    approvedAnswerIds: z.array(z.string().uuid()).min(1).max(500),
    selectedOwnerAnswerIds: z.array(z.string().uuid()).max(500),
    selectedOwnerPhotoIds: z.array(z.string().uuid()).max(500),
  })
  .strict();

export const breezewayReviewQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    normalizeReviewFilters((input ?? {}) as Record<string, unknown>),
  )
  .handler(async ({ context, data }) => {
    const { listReviewQueue } = await import("./breezeway-review.server");
    return listReviewQueue(context, data);
  });

export const breezewayReviewDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => reviewId.parse(input))
  .handler(async ({ context, data }) => {
    const { getReviewDetail } = await import("./breezeway-review.server");
    return getReviewDetail(context, data);
  });

export const breezewayReviewRefresh = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => reviewId.parse(input))
  .handler(async ({ context, data }) => {
    const { refreshReviewAnswers } = await import("./breezeway-review.server");
    return refreshReviewAnswers(context, data);
  });

export const breezewayReviewAcknowledge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => reviewId.parse(input))
  .handler(async ({ context, data }) => {
    const { acknowledgeReview } = await import("./breezeway-review.server");
    return acknowledgeReview(context, data);
  });

export const breezewayReviewApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => selection.parse(input))
  .handler(async ({ context, data }) => {
    const { approveReview } = await import("./breezeway-review.server");
    return approveReview(context, data);
  });

export const breezewayReviewSendBack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    reviewId
      .extend({ comment: z.string().trim().min(3).max(4000) })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { sendBackReview } = await import("./breezeway-review.server");
    return sendBackReview(context, data);
  });
