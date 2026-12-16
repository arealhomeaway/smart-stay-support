import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseNewTicketSearch } from "@/lib/new-ticket-types";

/** Ops Fix 3: old address. Lands on the one New ticket form, keeping the home, lead or review passed in. */
export const Route = createFileRoute("/_authenticated/team-b/new-ticket")({
  validateSearch: parseNewTicketSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/new-ticket", search, replace: true });
  },
});
