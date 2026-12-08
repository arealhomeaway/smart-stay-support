import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, EmptyState, LoadError } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OwnerPortalMenu } from "@/components/owner/OwnerPortalMenu";
import { OwnerWorkForm, SavedWorkFile } from "@/components/owner/OwnerWorkForm";
import { useOwnerRecordHome } from "@/components/owner/useOwnerRecordHome";
import { ownerStayRecords } from "@/lib/owner-home-records.functions";
import type { OwnerStayRecord } from "@/lib/owner-home-records";
import { parseOutputFields } from "@/lib/ao-ui";
import { shortDate } from "@/lib/owner-opportunity-board";
import { centralToday } from "@/lib/central-today";

export const Route = createFileRoute("/_authenticated/owner_/stays")({
  validateSearch: (search: Record<string, unknown>): { home?: string } => ({ ...(typeof search["home"] === "string" ? { home: search["home"] } : {}) }),
  head: () => ({ meta: [
    { title: "Stay records: Resolve Active Owner" },
    { name: "description", content: "Real stays, cleaning completion and staff review records for your enrolled homes." },
    { property: "og:title", content: "Stay records: Resolve Active Owner" },
    { property: "og:description", content: "Review each stay and its confirmed cleaning record." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: OwnerStaysPage,
});

function OwnerStaysPage() {
  const { home } = Route.useSearch();
  const { data, preview, properties, selectedHome, propertyIds, query } = useOwnerRecordHome(home);
  const read = useServerFn(ownerStayRecords);
  const qc = useQueryClient();
  const [reviewStay, setReviewStay] = useState<OwnerStayRecord | null>(null);
  const records = useQuery({
    queryKey: ["owner-stay-records", data?.program.id, propertyIds, preview],
    queryFn: () => {
      if (!data) throw new Error("No home is linked to this account.");
      return read({ data: { programId: data.program.id, propertyIds, preview } }) as Promise<OwnerStayRecord[]>;
    },
    enabled: Boolean(data && propertyIds.length), retry: false,
  });
  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading your stay records...</p>;
  if (!data) return <EmptyState title="No home is linked to your account yet." hint="Once ARHA links your account, stay records appear here." />;
  const homeName = (id: string) => properties.find((property) => property.propertyId === id)?.name ?? "Your home";
  return (
    <div className="mx-auto max-w-[1120px] space-y-6 text-portal-ink">
      <OwnerPortalMenu {...(selectedHome ? { home: selectedHome } : {})} />
      <PageHeader title="Stay records" description="Each real stay, its matched cleaning record and the separate ARHA review." />
      {preview ? <p className="text-sm text-portal-muted">Preview only: staff view, read-only.</p> : null}
      {records.isError ? <LoadError what="Stay records" onRetry={() => void records.refetch()} /> : null}
      {records.isLoading ? <p className="text-sm text-portal-muted">Loading stay records...</p> : null}
      {!records.isLoading && !records.isError && !records.data?.length ? <p className="text-sm text-portal-muted">No stays are recorded for this home yet.</p> : null}
      <div className="space-y-4">
        {(records.data ?? []).map((stay) => {
          const cleanFinished = Boolean(stay.clean_finished_at) || ["finished", "approved", "closed"].includes((stay.clean_status ?? "").toLowerCase());
          return (
            <article key={`${stay.property_id}:${stay.ownerrez_booking_id}`} className="space-y-3 rounded-[14px] border border-portal-border bg-card p-5">
              <div><p className="text-xs text-portal-muted">{homeName(stay.property_id)}</p><h2 className="font-semibold">{shortDate(stay.arrival_on)} to {shortDate(stay.departure_on)}</h2></div>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p><span className="font-medium">Cleaning: </span>{stay.match_state === "matched" ? cleanFinished ? "Cleaner marked the clean complete" : `Clean linked · ${stay.clean_status ?? "Status unavailable"}` : "No confirmed cleaning record yet"}</p>
                <p><span className="font-medium">ARHA review: </span>{stay.reviewed_at ? `Reviewed ${shortDate(stay.reviewed_at)}` : "Not reviewed yet"}</p>
              </div>
              {stay.review_outcome ? <p className="text-sm text-portal-muted">Review outcome: {stay.review_outcome.replaceAll("_", " ")}</p> : null}
              {stay.maintenance_ticket_refs.length ? <p className="text-sm text-portal-muted">Maintenance linked: {stay.maintenance_ticket_refs.map((ref) => `Ticket #${ref}`).join(", ")}</p> : null}
              {stay.shared_documents.length ? <div><p className="text-sm font-medium">Shared photos and files</p>{stay.shared_documents.map((file) => <SavedWorkFile key={file.document_id} file={file} />)}</div> : null}
              {stay.review_plan_card_id && stay.departure_on <= centralToday() ? <Button variant="outline" className="min-h-11" onClick={() => setReviewStay(stay)}>Review this stay</Button> : null}
            </article>
          );
        })}
      </div>
      {reviewStay?.review_plan_card_id ? <Dialog open onOpenChange={(open) => { if (!open) setReviewStay(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>After-stay home review</DialogTitle></DialogHeader><OwnerWorkForm
        programId={data.program.id} source="plan" cardId={reviewStay.review_plan_card_id} propertyId={reviewStay.property_id}
        title="After-stay home review" fields={parseOutputFields(reviewStay.review_output_fields)} repeatRule="stay_manual_close" cardCode="A14"
        sourceOptions={[{ key: reviewStay.ownerrez_booking_id, label: `${shortDate(reviewStay.arrival_on)} to ${shortDate(reviewStay.departure_on)}`, date: reviewStay.departure_on }]}
        readOnly={preview} onSaved={() => { setReviewStay(null); void qc.invalidateQueries({ queryKey: ["owner-work-history"] }); }}
      /></DialogContent></Dialog> : null}
    </div>
  );
}
