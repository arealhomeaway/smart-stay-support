import type { OutputField } from "@/lib/ao-ui";

export type OwnerWorkOrder = {
  id: string; property_id: string; linked_ticket_id: string | null; status: string;
  scheduled_date: string | null; created_at: string | null; finished_at: string | null;
};
export type OwnerSharedTicketDocument = { document_id: string; name: string; property_id: string; ticket_id: string };
export type OwnerWorkRead = { orders: OwnerWorkOrder[]; ticketDocuments: OwnerSharedTicketDocument[] };
export type OwnerStayRecord = {
  property_id: string; ownerrez_booking_id: string; arrival_on: string; departure_on: string;
  match_state: string | null; match_confidence: string | null; clean_status: string | null; clean_finished_at: string | null;
  reviewed_at: string | null; review_outcome: string | null; shared_documents: { document_id: string; name: string }[];
  maintenance_ticket_refs: number[]; review_plan_card_id: string | null; review_output_fields: OutputField[];
};

/** Linked Ticket/work-order pairs appear once; standalone mirrors stay visible. */
export function ownerWorkRows<T extends { id: string }>(tickets: T[], orders: OwnerWorkOrder[]) {
  const ticketRows = tickets.map((ticket) => ({ kind: "ticket" as const, ticket, orders: orders.filter((order) => order.linked_ticket_id === ticket.id) }));
  const linked = new Set(tickets.map((ticket) => ticket.id));
  const standalone = orders.filter((order) => !order.linked_ticket_id || !linked.has(order.linked_ticket_id));
  return { ticketRows, standalone };
}

export function ownerWorkStatus(status: string): string {
  const value = status.toLowerCase();
  if (["closed", "resolved"].includes(value)) return "Completed";
  if (["waiting", "awaiting_guest"].includes(value)) return "Waiting";
  if (["dispatched", "in_progress"].includes(value)) return "In progress";
  return "Open";
}

export function mirrorWorkStatus(status: string): string {
  const value = status.toLowerCase();
  if (["finished", "approved", "closed"].includes(value)) return "Work marked complete";
  if (value === "deleted") return "Removed";
  if (value === "in progress") return "In progress";
  return "Scheduled or open";
}
