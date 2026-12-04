/** Team A's four routine areas; arrival checks are selected on entry. */
import { useState } from 'react';
import { createFileRoute, Outlet, useRouterState, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, MessagesSquare, Star, ClipboardCheck } from 'lucide-react';
import { RequireCapability } from '@/components/RequireCapability';
import { Button } from '@/components/ui/button';
import { ArrivalChecksSection, useRoutineArrivals } from '@/components/routines/ArrivalChecksSection';
import { AfterStayBlocksSection } from '@/components/routines/AfterStayBlocksSection';
import { ExtensionCheckInsSection } from '@/components/routines/ExtensionCheckInsSection';
import { openRecordRoutine } from '@/components/routines/RecordRoutinePanel';
import { useDemo } from '@/components/DemoProvider';
import { useFeatureFlags } from '@/lib/feature-flags';
import { SURVEY_CHECK_FLAG } from '@/lib/record-routine';
import { operationsGuestReviewsOptions } from '@/lib/operations-guest-reviews';

export const Route = createFileRoute('/_authenticated/routines')({
  validateSearch: (s: Record<string, unknown>): {view?: 'after-stay-blocks' | 'extension-check-ins'} => s['view'] === 'after-stay-blocks' || s['view'] === 'extension-check-ins' ? {view: s['view']} : {},
  head: () => ({meta: [
    {title: 'Routine Work · Resolve Operations'}, {name: 'description', content: 'Team A arrival checks, guest touchbases, guest reviews and guest surveys.'},
    {property: 'og:title', content: 'Routine Work · Resolve Operations'}, {property: 'og:description', content: 'Four routine areas with saved arrival progress and check-in context.'},
    {property: 'og:type', content: 'website'}, {name: 'twitter:card', content: 'summary'},
  ]}),
  component: RoutineRoute,
});
function RoutineRoute() {
  const pathname = useRouterState({select: s => s.location.pathname});
  return <RequireCapability capability="routines" title="Routine Work">{pathname === '/routines' ? <RoutinesPage/> : <Outlet/>}</RequireCapability>;
}
function RoutinesPage() {
  const {demoMode, demoReady} = useDemo();
  const {view} = Route.useSearch();
  const flags = useFeatureFlags();
  const navigate=useNavigate();
  const arrivals = useRoutineArrivals(demoMode, demoReady);
  const [area, setArea] = useState<'arrivals'>('arrivals');
  const reviews = useQuery({
    ...operationsGuestReviewsOptions(demoMode), enabled: demoReady,
  });
  // Existing additional routine pages keep their records and direct context; not layered on the four-card screen.
  if (view === 'after-stay-blocks') return <AfterStayBlocksSection/>;
  if (view === 'extension-check-ins') return <ExtensionCheckInsSection/>;
  const openCount = arrivals.data?.filter(r => r.status === 'open').length;
  const cards = [
    {id: 'arrivals', title: 'Arrival checks', line: arrivals.error ? 'Unavailable' : openCount === undefined ? 'Loading...' : `${openCount} open`, icon: CalendarCheck, selected: area === 'arrivals', click: () => setArea('arrivals'), disabled: false},
    {id: 'touchbase', title: 'Guest touchbase', line: 'Guest touchbase', icon: MessagesSquare, selected: false, click: () => openRecordRoutine({kind: 'guest_touch_base'}), disabled: false},
    {id: 'reviews', title: 'Guest reviews', line: reviews.error?'Unavailable':reviews.data === undefined ? 'Loading...' : `${reviews.data.filter(r=>!r.closed).length} open`, icon: Star, selected: false, click: () => void navigate({to:'/routines/guest-reviews'}), disabled: false},
    {id: 'surveys', title: 'Guest surveys', line: flags.enabled(SURVEY_CHECK_FLAG) ? 'Guest surveys' : 'Not running', icon: ClipboardCheck, selected: false, click: () => openRecordRoutine({kind: 'survey_review'}), disabled: !flags.enabled(SURVEY_CHECK_FLAG)},
  ];
  return <div className="space-y-5">
    <header><p className="mb-1 text-xs font-semibold text-muted-foreground">Team A</p><h1 className="text-2xl font-bold">Routine Work</h1></header>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Routine areas">
      {cards.map(c => <Button key={c.id} variant="outline" aria-pressed={c.selected} disabled={c.disabled} onClick={c.click} className={`h-auto min-h-24 justify-start whitespace-normal rounded-lg p-4 text-left ${c.selected ? 'border-primary ring-1 ring-primary' : 'border-border'}`}>
        <c.icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true"/><span className="min-w-0"><span className="block text-sm font-semibold">{c.title}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{c.line}</span></span>
      </Button>)}
    </div>
    <ArrivalChecksSection demoMode={demoMode} demoReady={demoReady}/>
  </div>;
}
