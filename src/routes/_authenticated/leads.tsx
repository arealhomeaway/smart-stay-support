import { createFileRoute, Outlet } from "@tanstack/react-router";
import { RequireCapability } from "@/components/RequireCapability";

export const Route = createFileRoute("/_authenticated/leads")({
  head: () => ({
    meta: [
      { title: "Tenant leads: Resolve" },
      {
        name: "description",
        content:
          "Direct booking opportunities from first enquiry to signed stay: follow-up timing, property matches, quotes and conversion, all in one queue.",
      },
      { property: "og:title", content: "Tenant leads: Resolve" },
      {
        property: "og:description",
        content:
          "ARHA's direct and non-OTA booking pipeline, with follow-up timing Resolve remembers for you.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireCapability capability="matters_assigned" title="Tenant leads">
      <LeadsLayout />
    </RequireCapability>
  ),
  errorComponent: () => <p className="text-muted-foreground">Leads could not be loaded.</p>,
});

function LeadsLayout() { return <Outlet />; }
