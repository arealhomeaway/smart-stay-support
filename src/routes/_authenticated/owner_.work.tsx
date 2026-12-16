import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader, EmptyState, LoadError } from "@/components/ui/page";
import { OwnerPortalMenu } from "@/components/owner/OwnerPortalMenu";
import { OwnerItemConversation } from "@/components/owner/OwnerItemConversation";
import { SavedWorkFile } from "@/components/owner/OwnerWorkForm";
import { useOwnerRecordHome } from "@/components/owner/useOwnerRecordHome";
import { ownerHomeWorkOrders } from "@/lib/owner-home-records.functions";
import { ownerWorkRows, ownerWorkStatus, type OwnerWorkRead as BaseOwnerWorkRead } from "@/lib/owner-home-records";
import { OwnerWorkOrderSummary, type OwnerPortalWorkOrder } from "@/lib/owner-work-history";
import { shortDate } from "@/lib/owner-opportunity-board";
import { ticketHash } from "@/lib/ticket-number";

type OwnerWorkRead = Omit<BaseOwnerWorkRead, "orders"> & { orders: OwnerPortalWorkOrder[] };

export const Route = createFileRoute("/_authenticated/owner_/work")({
  validateSearch: (search: Record<string, unknown>): { home?: string } => ({ ...(typeof search["home"] === "string" ? { home: search["home"] } : {}) }),
  head: () => ({ meta: [
    { title: "Work at your home: Resolve Active Owner" },
    { name: "description", content: "Maintenance, inspection and cleaning work for your enrolled homes." },
    { property: "og:title", content: "Work at your home: Resolve Active Owner" },
    { property: "og:description", content: "Follow home work and reviewed outcomes shared by the team." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: OwnerWorkPage,
});

function OwnerWorkPage() {
  const { home } = Route.useSearch();
  const { data, preview, properties, selectedHome, propertyIds, query } = useOwnerRecordHome(home);
  const read = useServerFn(ownerHomeWorkOrders);
  const records = useQuery({
    queryKey: ["owner-home-work", data?.program.id, propertyIds, preview],
    queryFn: () => {
      if (!data) throw new Error("No home is linked to this account.");
      return read({ data: { programId: data.program.id, propertyIds, preview } }) as Promise<OwnerWorkRead>;
    },
    enabled: Boolean(data && propertyIds.length), retry: false,
  });
  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading your home records...</p>;
  if (!data) return <EmptyState title="No home is linked to your account yet." hint="Once ARHA links your account, maintenance records appear here." />;
  const tickets = data.tickets.filter((ticket) => ticket.category === "maintenance" && propertyIds.includes(ticket.property_id ?? ""));
  const orders = records.data?.orders ?? [];
  const rows = ownerWorkRows(tickets, orders);
  const documents = records.data?.ticketDocuments ?? [];
  const homeName = (id: string | null) => properties.find((property) => property.propertyId === id)?.name ?? "Your home";
  return (
    <div className="mx-auto max-w-[1120px] space-y-6 text-portal-ink">
      <OwnerPortalMenu {...(selectedHome ? { home: selectedHome } : {})} />
      <PageHeader title="Work at your home" description="Home work, with reviewed outcomes when the team has published them." />
      {preview ? <p className="text-sm text-portal-muted">Preview only: staff view, read-only.</p> : null}
      {records.isError ? <LoadError what="Work records" onRetry={() => void records.refetch()} /> : null}
      {records.isLoading ? <p className="text-sm text-portal-muted">Loading work records...</p> : null}
      {!records.isLoading && !records.isError && !rows.ticketRows.length && !rows.standalone.length ? <p className="text-sm text-portal-muted">No work records for this home yet.</p> : null}
      <div className="space-y-4">
        {rows.ticketRows.map(({ ticket, orders: linked }) => {
          const review = data.reviews.find((item) => item.ticket_id === ticket.id);
          const open = !["closed", "resolved"].includes(ticket.status);
          const docs = documents.filter((file) => file.ticket_id === ticket.id);
          return (
            <article key={ticket.id} className="space-y-3 rounded-[14px] border border-portal-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="text-xs text-portal-muted">{homeName(ticket.property_id)} · Ticket {ticketHash(ticket)}</p><h2 className="font-semibold">{review?.title ?? "Maintenance request"}</h2></div>
                <p className="text-sm text-portal-muted">{ownerWorkStatus(ticket.status)}</p>
              </div>
              <p className="text-sm text-portal-muted">Reported {shortDate(ticket.reported_at)}</p>
              <p className="whitespace-pre-wrap text-sm">{open ? "We're working on this, details coming soon." : ticket.description ?? "Work is marked complete. Details coming soon."}</p>
              {linked.map((order) => (
                <div key={order.id} className="rounded-md border border-portal-border p-3 text-sm">
                  <p className="mb-2 font-medium">Related work order</p>
                  <OwnerWorkOrderSummary order={order} />
                </div>
              ))}
              {docs.length ? <div><p className="text-sm font-medium">Shared photos and files</p>{docs.map((file) => <SavedWorkFile key={file.document_id} file={file} />)}</div> : null}
              {review ? <details className="rounded-md border border-portal-border p-3"><summary className="min-h-11 cursor-pointer text-sm font-medium">Conversation with ARHA</summary><div className="pt-3"><OwnerItemConversation reviewId={review.id} side="owner" readOnly={preview} /></div></details> : null}
            </article>
          );
        })}
        {rows.standalone.map((order) => (
          <article key={order.id} className="space-y-2 rounded-[14px] border border-portal-border bg-card p-5">
            <p className="text-xs text-portal-muted">{homeName(order.property_id)} · Work order</p>
            <OwnerWorkOrderSummary order={order} />
          </article>
        ))}
      </div>
    </div>
  );
}
