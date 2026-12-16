import { createFileRoute, useRouter } from "@tanstack/react-router";
import { NewTicketForm } from "@/components/work-entry/NewTicketForm";
import { parseNewTicketSearch } from "@/lib/new-ticket-types";
import { useShellPageLabel } from "@/components/nav/ShellNav";

/** Ops Fix 3: the one New ticket page. Every New ticket button and old link lands here. */
export const Route = createFileRoute("/_authenticated/new-ticket")({
  validateSearch: parseNewTicketSearch,
  head: () => ({
    meta: [
      { title: "New ticket | Resolve Operations" },
      { name: "description", content: "Choose the property and ticket type, describe it and create the ticket." },
      { property: "og:title", content: "New ticket | Resolve Operations" },
      { property: "og:description", content: "One form for every Operations ticket, for both teams." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewTicketPage,
});

function NewTicketPage() {
  useShellPageLabel("New ticket");
  const router = useRouter();
  const context = Route.useSearch();
  return (
    <NewTicketForm
      context={context}
      onCreated={(id, info) =>
        info?.teamBTab
          ? router.navigate({ to: "/team-queue", search: { team: "b", bTab: info.teamBTab, ticket: id, ...(info.sendWorkOrder ? { send: "work-order" } : {}) } })
          : router.navigate({ to: "/tickets/$ticketId", params: { ticketId: id } })
      }
    />
  );
}
