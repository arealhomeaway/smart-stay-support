/** One arrival list (Ops Fix 2): Today, Coming up and Done today, with the time left on each row. */
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { arrivalProgress, arrivalDateTime, arrivalBookedLine, isSameDayBooking, arrivalSections, arrivalDueIn, arrivalDoneLabel } from '@/lib/arrival-check';
import { formatPropertyLabel } from '@/lib/property-label';
import { arrivalListOptions, type ArrivalListRow } from '@/lib/arrival-workspace';

export function useRoutineArrivals(demoMode: boolean, demoReady = true) {
  return useQuery({
    ...arrivalListOptions(demoMode), enabled: demoReady,
  });
}

function Rows({rows, now}: {rows: ArrivalListRow[]; now: Date}) {
  return <div className="relative overflow-x-auto">
    <table className="w-full min-w-[720px] text-left text-sm">
      <thead className="bg-muted/50 text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Property</th><th className="px-4 py-3 font-medium">Check-in</th><th className="px-4 py-3 font-medium">Due</th><th className="px-4 py-3 font-medium">Booking</th><th className="px-4 py-3 font-medium">Progress</th><th className="px-5 py-3"><span className="sr-only">Open</span></th></tr></thead>
      <tbody>{rows.map(r => {
        const due = arrivalDueIn(r.deadline_at, now);
        return <tr key={r.id} className="border-t border-border" data-arrival-row={r.id}>
          <td className="px-5 py-3 font-semibold">{r.properties?.address_line1 ? formatPropertyLabel(r.properties).primary : r.home_label}</td>
          <td className="whitespace-nowrap px-4 py-3">{arrivalDateTime(r.check_in_at, now)}</td>
          <td className={`whitespace-nowrap px-4 py-3 ${r.status === 'open' && due.late ? 'font-semibold text-destructive' : ''}`}>{r.status === 'open' ? due.text : ''}</td>
          <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-2">{isSameDayBooking(r.booked_at,r.arrival_on) && <Badge variant="outline" className="border-warning/30 text-warning">Same-day</Badge>}<span className="whitespace-nowrap text-xs text-muted-foreground">{arrivalBookedLine(r.booked_at)}</span></div></td>
          <td className="px-4 py-3">{r.status === 'complete' ? <Badge className="border-transparent bg-success text-success-foreground">{arrivalDoneLabel(r.result)}</Badge> : r.upcoming ? <span className="text-xs text-muted-foreground">Opens on the arrival day</span> : <Badge variant="outline" className={r.recheck_flag ? 'border-warning/30 text-warning' : 'text-muted-foreground'}>{`${r.recheck_flag ? 'Recheck · ' : ''}${arrivalProgress(r.steps as Record<string, unknown>).label}`}</Badge>}</td>
          <td className="px-5 py-3 text-right">{r.ticket_id && !r.upcoming && <Button asChild variant="outline" size="sm" className="min-h-11"><Link to="/routines/$ticketId" params={{ticketId: r.ticket_id}}>Open</Link></Button>}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function ArrivalChecksSection({demoMode, demoReady = true}: {demoMode: boolean; demoReady?: boolean}) {
  const q = useRoutineArrivals(demoMode, demoReady);
  const now = new Date();
  const s = arrivalSections(q.data ?? [], now);
  const group = (title: string, rows: ArrivalListRow[], empty: string, id: string) => <div data-testid={id}>
    <h3 className="border-t border-border bg-muted/30 px-5 py-2 text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">{rows.length}</span></h3>
    {rows.length ? <Rows rows={rows} now={now}/> : <p className="px-5 py-4 text-sm text-muted-foreground">{empty}</p>}
  </div>;
  return <section className="min-w-0 max-w-full overflow-hidden rounded-lg border border-border bg-card" aria-labelledby="arrival-list-title">
    <div className="space-y-1 p-4 sm:p-5">
      <h2 id="arrival-list-title" className="text-base font-semibold">Arrival checks</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">One per check-in. Finish each one before it is due.</p>
    </div>
    {q.isPending ? <p className="p-5 text-sm text-muted-foreground">Loading arrival checks...</p> : q.error ? <div role="alert" className="p-5 text-sm text-destructive">Arrival checks could not load. <Button variant="link" onClick={() => void q.refetch()}>Try again</Button></div> : <div data-testid="arrival-checks">
      {group('Today', s.today, 'No arrival checks left for today.', 'arrival-today')}
      {group('Coming up', s.upcoming, 'No check-ins in the next 3 days.', 'arrival-upcoming')}
      {s.done.length > 0 && group('Done today', s.done, '', 'arrival-done')}
    </div>}
  </section>;
}
