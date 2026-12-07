import { createFileRoute, Outlet } from "@tanstack/react-router";
import { RequireCapability } from "@/components/RequireCapability";

export const Route = createFileRoute("/_authenticated/claims")({
  head: () => ({
    meta: [
      { title: "Damage claims and recovery: Resolve" },
      {
        name: "description",
        content:
          "Track every recoverable incident from evidence and cost through submission, platform decision and reimbursement, with deadlines Resolve keeps in view.",
      },
      { property: "og:title", content: "Damage claims and recovery: Resolve" },
      {
        property: "og:description",
        content:
          "ARHA's recovery pipeline: evidence, costs, submissions and reimbursements in one queue.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireCapability capability="claims_work" title="Claims">
      <ClaimsLayout />
    </RequireCapability>
  ),
  errorComponent: () => <p className="text-muted-foreground">Claims could not be loaded.</p>,
});

function ClaimsLayout() { return <Outlet />; }
