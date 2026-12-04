import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrivalCheckPanel } from '@/components/tickets/ArrivalCheckPanel';
import { useRole } from '@/hooks/useRole';
import { useShellPageLabel } from '@/components/nav/ShellNav';
import { arrivalWorkspaceOptions } from '@/lib/arrival-workspace';
import { arrivalTime, arrivalBookedLine } from '@/lib/arrival-check';
import { Badge } from '@/components/ui/badge';

export const Route = createFileRoute('/_authenticated/routines/$ticketId')({
  loader: ({context, params}) => context.queryClient.ensureQueryData(arrivalWorkspaceOptions(params.ticketId)),
  head: () => ({meta: [
    {title: 'Arrival check · Resolve Operations'}, {name: 'description', content: 'Team A four-step arrival checklist with saved progress, last clean, lock, maintenance and check-in details.'},
    {property: 'og:title', content: 'Arrival check · Resolve Operations'}, {property: 'og:description', content: 'Prepare the home before check-in with one saved arrival checklist.'},
    {property: 'og:type', content: 'website'}, {name: 'twitter:card', content: 'summary'},
  ]}),
  component: ArrivalPage,
});
function ArrivalPage() {
  const {ticketId} = Route.useParams();
  const {data: check} = useSuspenseQuery(arrivalWorkspaceOptions(ticketId));
  const role = useRole();
  useShellPageLabel(check?.home ?? 'Arrival check');
  if (!check) return <p className="py-6 text-sm text-muted-foreground">Arrival check is not available.</p>;
  return <div className="max-w-4xl space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">Arrival check · Team A</p>
      <h1 className="break-words text-2xl font-bold">{check.home}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Check-in {arrivalTime(check.check_in_at)} · {arrivalBookedLine(check.booked_at)}</p>
    </div><Badge variant="outline" className="border-warning/30 text-warning">Due before check-in</Badge></header>
    <ArrivalCheckPanel ticketId={ticketId} propertyId={check.property_id} readOnly={role.readOnly}/>
  </div>;
}
