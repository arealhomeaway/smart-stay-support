import { createFileRoute } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { BreezewayReviewQueue } from "@/components/BreezewayReviewQueue";
import { useShellPageLabel } from "@/components/nav/ShellNav";
import { normalizeReviewFilters, type ReviewFilters } from "@/lib/breezeway-review";
import { breezewayReviewQueue } from "@/lib/breezeway-review.functions";

type ReviewSearch = ReviewFilters & { review?: string | undefined };

function validateReviewSearch(search: Record<string, unknown>): ReviewSearch {
  const filters = normalizeReviewFilters(search);
  const review =
    typeof search["review"] === "string" && /^[0-9a-f-]{36}$/i.test(search["review"])
      ? search["review"]
      : undefined;
  return { ...filters, ...(review ? { review } : {}) };
}

export const Route = createFileRoute("/_authenticated/breezeway-review")({
  validateSearch: validateReviewSearch,
  loaderDeps: ({ search }) => ({
    scope: search.scope,
    propertyId: search.propertyId,
    vendor: search.vendor,
    attention: search.attention,
    status: search.status,
    page: search.page,
  }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData({
      queryKey: ["breezeway-review", deps],
      queryFn: () => breezewayReviewQueue({ data: deps }),
    }),
  head: () => ({
    meta: [
      { title: "Breezeway review: Resolve" },
      { name: "description", content: "Review completed Breezeway work by department." },
      { property: "og:title", content: "Breezeway review: Resolve" },
      { property: "og:description", content: "Review completed Breezeway work by department." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BreezewayReviewPage,
  errorComponent: ({ error }: ErrorComponentProps) => (
    <p role="alert" className="text-sm text-danger">
      {error instanceof Error ? error.message : "Breezeway review could not be loaded."}
    </p>
  ),
  notFoundComponent: () => <p className="text-muted-foreground">That review was not found.</p>,
});

function BreezewayReviewPage() {
  useShellPageLabel("Breezeway review");
  const search = Route.useSearch();
  const { review, ...filters } = search;
  return <BreezewayReviewQueue filters={filters} {...(review ? { reviewId: review } : {})} />;
}
