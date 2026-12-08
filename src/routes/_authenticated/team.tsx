import { createFileRoute } from "@tanstack/react-router";
import { RequireCapability } from "@/components/RequireCapability";
import { OperationsCoverage } from "@/components/operations/OperationsCoverage";
import { TeamInvitePanel } from "@/components/TeamInvitePanel";
import { UsersTab } from "@/components/team/UsersTab";
import { useRole } from "@/hooks/useRole";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({
    meta: [
      { title: "Team & coverage | Resolve Operations" },
      { name: "description", content: "Who is working, who is on call, and who is out." },
      { property: "og:title", content: "Team & coverage | Resolve Operations" },
      { property: "og:description", content: "Who is working, who is on call, and who is out." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // Every staff account can see the Schedule. Changing it is checked by the
  // schedule itself (Operations leadership), the Users tab by role below.
  component: () => (
    <RequireCapability capability="team_schedule_view" title="Team & coverage">
      <TeamPage />
    </RequireCapability>
  ),
  errorComponent: () => <p className="text-muted-foreground">The team schedule could not be loaded.</p>,
});

function TeamPage() {
  const {isAdmin,can,readOnly}=useRole();
  const opsInvite=!isAdmin&&!readOnly&&can('ops_user_invite');
  const onboardingInvite=!isAdmin&&!readOnly&&!opsInvite&&can('onboarding_user_invite');
  return <div className="space-y-6"><OperationsCoverage />
    {(isAdmin||opsInvite||onboardingInvite)&&<details className="border-t border-border pt-4"><summary className="min-h-11 cursor-pointer text-sm font-semibold">Manage people</summary>
      {isAdmin&&<UsersTab/>}
      {opsInvite&&<TeamInvitePanel allowedRoles={["tech", "manager"]}/>}
      {onboardingInvite&&<TeamInvitePanel allowedRoles={["onboarding"]} />}
    </details>}
  </div>;
}
