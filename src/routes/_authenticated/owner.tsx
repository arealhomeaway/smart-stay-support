import { createFileRoute, Link } from "@tanstack/react-router";
import { OwnerChatPanel } from "@/components/owner/OwnerChat";
import { ownerChatPanel } from "@/lib/owner-chat-panel";
import { HomePhoto } from "@/components/property/HomePhoto";
import { ownerPace } from "@/lib/ao-engine";
import { paceSentence } from "@/lib/ao-ui";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Clock,
  Download,
  Home as HomeIcon,
  Paperclip,
} from "lucide-react";
import { participationEvidenceUrlFn } from "@/lib/owner-evidence.functions";
import { EmptyState, LoadingPage, SectionCard } from "@/components/ui/page";
import { StatusBadge } from "@/components/ui/status";
import { Celebrate } from "@/components/ui/feedback";
import { useRole } from "@/hooks/useRole";
import { usCalendarDate, usDate, usDateTime } from "@/lib/dates";
import { homeClosingArrived, hoursBlockedMessage, ownerHoursEligibility } from "@/lib/owner-hours-eligibility";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { programAttribution } from "@/lib/co-owners.functions";
import { answeredByLabel, buildAttribution, loggedByLabel } from "@/lib/co-owner-attribution";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { answerOwnerReview, ownerHome, ownerHomePreview } from "@/lib/owner-portal.functions";
import { OWNER_GOAL_DISPLAY, OWNER_RECOMMENDED_HOURS } from "@/lib/owner-participation";
import { LogTimeContext, LogTimeDialog, useOpenLogTime, type LogTimeAnchor, type LoggedEntry } from "@/components/owner/LogTimeDialog";
import { OwnerOpportunityBoard, useOutsideLines } from "@/components/owner/OwnerOpportunityBoard";
import { canSendToActiveOwner } from "@/lib/ao-engine";
import { isOwnerQueue, type OwnerQueue } from "@/lib/owner-opportunity-filters";
import { captureReviewedOpportunity, captureReviewedResponse } from "@/lib/owner-reviewed-update";
import { ownerTicketResponseGuidance } from "@/lib/owner-ticket-intent";
import { StrReportPanel } from "@/components/owner/StrReportPanel";
import { OwnerTaskDialog } from "@/components/owner/OwnerTaskDialog";
import { DownloadPhotosButton } from "@/components/property/MarketingPhotosButtons";
import { ownerOnboardingActions } from "@/lib/owner-onboarding.functions";
import type { OwnerOnboardingAction, OwnerOnboardingFile } from "@/lib/owner-onboarding.server";
import { ownerReviewPresentation } from "@/lib/owner-review-presentation";
import type { OwnerTicketRequest } from "@/lib/owner-ticket-authority";
import { ArhaContacts } from "@/components/owner/ArhaContacts";
import { AfterDayNinety } from "@/components/owner/AfterDayNinety";
import { JAMES, contactsFor, contactPhaseFor } from "@/lib/arha-contacts";
import { ownerContacts } from "@/lib/owner-contacts.functions";
import { OwnerFilesPanel, useOwnerDocuments } from "@/components/OwnerFilesPanel";
import { OnboardingProgress } from "@/components/owner/OnboardingProgress";
import { ownerReportFile } from "@/lib/owner-report.functions";
import { hoursSplit } from "@/lib/owner-portal-look";
import { OwnerHoursList } from "@/components/owner/OwnerHoursList";
import { saveOwnerReportFile } from "@/lib/owner-report-download";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useOwnerPreview } from "@/lib/owner-preview";
import { useDemo } from "@/components/DemoProvider";
import { ownerProgramDisplay } from "@/lib/owner-program-display";
import { OwnerWorkForm } from "@/components/owner/OwnerWorkForm";
import { OwnerPortalMenu } from "@/components/owner/OwnerPortalMenu";

export const Route = createFileRoute("/_authenticated/owner")({
  // Homeowners with more than one home switch between them here, so the chosen
  // home lives in the URL and stays shareable and bookmarkable.
  validateSearch: (
    search: Record<string, unknown>,
  ): { home?: string; view?: "documents" | "team" | "opportunities"; opportunity?: string; queue?: OwnerQueue } => ({
    ...(isOwnerQueue(search["queue"]) ? { queue: search["queue"] } : {}),
    ...(typeof search["home"] === "string" ? { home: search["home"] as string } : {}),
    ...(search["view"] === "documents" || search["view"] === "team" || search["view"] === "opportunities" ? { view: search["view"] } : {}),
    ...(typeof search["opportunity"] === "string" ? { opportunity: search["opportunity"] as string } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Your home: Resolve" },
      {
        name: "description",
        content: "Your participation, your homes, and what needs your attention, in one place.",
      },
      { property: "og:title", content: "Your home: Resolve Active Owner" },
      { property: "og:description", content: "Your ARHA homes, participation and Opportunities in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OwnerHub,
});

type Review = {
  owner_update_revision?: number | null;
  id: string;
  phase: string;
  auto_ticket?: boolean;
  owner_request?: OwnerTicketRequest;
  responded_at?: string | null;
  owner_response?: string | null;
  updated_at?: string;
  title: string;
  recommendation: string | null;
  business_question: string | null;
  respond_by: string | null;
  status: string;
  owner_action_type: string | null;
  ticket_id: string | null;
  propertyIds: string[];
};

/** Company suffixes: an entity name is never used to greet a person. */
const ENTITY_WORDS = /\b(llc|l\.l\.c|inc|incorporated|corp|co|company|ltd|limited|trust|holdings|properties|partners|group|enterprises|solutions|rentals|realty|investments|lp|llp)\b/i;

/**
 * The homeowner's own first name. The owner record is often an entity
 * ("VP Housing Solutions LLC"), whose first word reads as initials, so the
 * signed-in person's own name wins whenever we have it.
 */
function firstName(...candidates: (string | null | undefined)[]) {
  for (const candidate of candidates) {
    const name = (candidate ?? "").trim();
    if (!name || ENTITY_WORDS.test(name)) continue;
    const first = name.split(/\s+/)[0] ?? "";
    // Two-letter all-caps reads as initials, not a name.
    if (first.length < 2 || /^[A-Z]+$/.test(first)) continue;
    return first;
  }
  return "there";
}

function OwnerHub() {
  const { user } = Route.useRouteContext();
  const { ownerPreview } = useOwnerPreview();
  const { demoMode } = useDemo();
  const load = useServerFn(ownerHome);
  const loadPreview = useServerFn(ownerHomePreview);
  // In demo mode the homeowner portal always opens the demo home, so staff can
  // walk the homeowner experience instead of hitting the "no home linked" wall.
  const previewing = Boolean(ownerPreview) || demoMode;
  const { isStaff: isStaffViewer } = useRole();

  const home = useQuery({
    queryKey: [
      "owner-home",
      user.id,
      previewing ? "preview" : "owner",
      ownerPreview?.programId ?? (demoMode ? "demo" : null),
    ],
    queryFn: () =>
      previewing
        ? loadPreview({
            data: { programId: ownerPreview?.programId ?? null, demo: !ownerPreview && demoMode },
          })
        : load(),
  });

  if (home.isLoading) return <LoadingPage tiles={4} />;
  if (!home.data || !home.data.linked) {
    // Staff land here by clicking around; tell them where their own view is
    // rather than leaving them on a homeowner's empty screen.
    if (isStaffViewer) {
      return (
        <EmptyState
          title="You are looking at the homeowner portal."
          hint="This screen only fills in for a homeowner whose account is linked to a home. The program-wide view for staff is Active Owner program oversight."
          icon={<HomeIcon className="size-8" />}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link to="/owner-oversight">Open program oversight</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/owner-programs">Program admin</Link>
              </Button>
            </div>
          }
        />
      );
    }
    return (
      <EmptyState
        title="No home is linked to your account yet."
        hint="Once ARHA links your account to a property, your participation, homes and reports appear here."
        icon={<HomeIcon className="size-8" />}
      />
    );
  }

  return (
    <OwnerHubBody
      key={`${user.id}:${home.data.program.id}:${previewing}`}
      data={home.data}
      preview={previewing}
    />
  );
}

function OwnerHubBody({
  data,
  preview,
}: {
  data: Extract<Awaited<ReturnType<typeof loadHome>>, { linked: true }>;
  preview: boolean;
}) {
  const { user } = Route.useRouteContext();
  const signedInName =
    typeof user.user_metadata?.["full_name"] === "string"
      ? (user.user_metadata["full_name"] as string)
      : null;
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["owner-home"] });
    void qc.invalidateQueries({ queryKey: ["owner-report"] });
    void qc.invalidateQueries({ queryKey: ["owner-work-history"] });
  };

  const { program, properties, reviews, badges, alerts, tickets, snapshot } = data;
  const { yearTotals = [] } = data as unknown as { yearTotals?: { year: string; minutes: number }[] };
  // Tagged to a home vs general, from her own saved entries (the server never sent these totals).
  const { taggedMinutes: propertySpecificMinutes, generalMinutes } = hoursSplit(
    data.entries.map((e) => ({ minutes: e.minutes, activity: e.activity, superseded: Boolean(e.superseded), propertyIds: e.propertyIds })),
  );
  const hrs = (m: number) => Math.round((m / 60) * 10) / 10;

  const { home: homeParam } = Route.useSearch();
  const selectedHomeId =
    homeParam && properties.some((p) => p.propertyId === homeParam) ? homeParam : null;
  // A home-specific view keeps program-wide items: they still affect this home.
  const inScope = (review: Review) =>
    !selectedHomeId || review.propertyIds.length === 0 || review.propertyIds.includes(selectedHomeId);

  const openReviews = (reviews as Review[])
    .filter((r) => ownerReviewPresentation(r).attention)
    .filter(inScope);
  const heroPhoto = (selectedHomeId ? properties.find((p) => p.propertyId === selectedHomeId)?.photoUrl : null) ?? properties.find((p) => p.photoUrl)?.photoUrl ?? null;


  // The Welcome Packet's six milestones, positioned from signals ARHA already
  // tracks on each enrolled home.
  const included = properties.filter((p) => p.inclusionStatus === "included");
  const journeyHomes = (included.length ? included : properties).map((p) => ({
    name: p.name,
    closingConfirmed: p.closingConfirmed ?? null,
    onboardingStatus: p.onboardingStatus ?? null,
    launchStatus: p.launchStatus ?? null,
  }));
  const loadContacts = useServerFn(ownerContacts);
  const contactsQuery = useQuery({
    queryKey: ["owner-contacts", program.id, selectedHomeId, preview],
    queryFn: () => loadContacts({ data: { programId: program.id, propertyId: selectedHomeId, preview } }),
  });
  useEffect(() => {
    if (contactsQuery.error) console.error("Homeowner team contact lookup failed", contactsQuery.error);
  }, [contactsQuery.error]);
  const handedOff =
    journeyHomes.length > 0 &&
    journeyHomes.every((h) =>
      ["ready", "launching", "launched", "live"].includes((h.launchStatus ?? "").toLowerCase()),
    );
  const contacts =
    contactsQuery.data ??
    contactsFor(
      contactPhaseFor({
        completedAt: program.completedAt ?? null,
        status: program.status,
        handedOff,
      }),
    );
  const programDisplay = ownerProgramDisplay(program.startedOn);
  const closeoutVisible = programDisplay.showCountdown && (Boolean(program.completedAt) || snapshot.daysLeft <= 30);

  // Enrollment opens hour entry; the server preserves owner and program-state checks.
  const hoursState = ownerHoursEligibility(program, properties);
  const canLogHours = !preview && hoursState.eligible;
  const logHoursBlockedReason = canLogHours ? null : hoursBlockedMessage(hoursState, (d) => usCalendarDate(d));

  // The onboarding task behind an attention item carries the instructions,
  // links and shared files the homeowner needs to actually work it.
  const loadOnboarding = useServerFn(ownerOnboardingActions);
  const onboardingQuery = useQuery({
    queryKey: ["owner-onboarding", preview ? program.id : null, preview],
    queryFn: () => loadOnboarding({ data: { programId: preview ? program.id : null, preview } }),
  });
  const actionByReview = useMemo(() => {
    const map = new Map<string, OwnerOnboardingAction>();
    const all = [...(onboardingQuery.data?.pending ?? []), ...(onboardingQuery.data?.decided ?? [])];
    for (const action of all) {
      if (action.participation?.reviewId) map.set(action.participation.reviewId, action);
    }
    return map;
  }, [onboardingQuery.data]);

  // "Log hours" records whatever the homeowner did on their own initiative:
  // a meeting, a phone call, research or an errand for their home.
  const [heroLogOpen, setHeroLogOpen] = useState(false);
  const [heroLogActivity, setHeroLogActivity] = useState("");
  const [heroLogAnchor, setHeroLogAnchor] = useState<LogTimeAnchor | null>(null);
  const [logKey, setLogKey] = useState(0);
  const [logAfter, setLogAfter] = useState<(() => void) | null>(null);
  const [logHomes, setLogHomes] = useState<string[]>([]);
  // The page's single Log time window; every button opens this one.
  const openLogTime = (opts?: { anchor?: LogTimeAnchor | null; activity?: string; propertyId?: string | null; onDone?: () => void }) => {
    setHeroLogAnchor(opts?.anchor ?? null);
    setLogHomes(opts?.propertyId ? [opts.propertyId] : []);
    setHeroLogActivity(opts?.activity ?? "");
    setLogAfter(() => opts?.onDone ?? null);
    setLogKey((k) => k + 1);
    setHeroLogOpen(true);
  };
  const ownerPhase: "onboarding" | "ongoing" =
    program.status === "ready_for_onboarding" ||
    program.status === "draft" ||
    openReviews.some((r) => r.phase === "onboarding")
      ? "onboarding"
      : "ongoing";
  const openManualLog = (activity: string, propertyId: string | null = null) => openLogTime({ activity, propertyId });

  const percent = snapshot.percentOfTarget;
  const targetReached =
    snapshot.state === "target_reached" || snapshot.state === "program_completed";

  const homeName = (id: string | null | undefined) =>
    properties.find((p) => p.propertyId === id)?.name ?? null;
  const docs = useOwnerDocuments();
  const inHome = (ids: (string | null | undefined)[]) =>
    !selectedHomeId || ids.includes(selectedHomeId);
  const propertyLabel = (ids: (string | null | undefined)[]) => {
    const names = ids.map(homeName).filter(Boolean) as string[];
    return names.length ? names.join(" · ") : properties.length > 1 ? "All your homes" : properties[0]?.name ?? "";
  };

  // Shared homes: who logged each entry and who answered. Single-owner programs see no change.
  const loadAttribution = useServerFn(programAttribution);
  const attributionQuery = useQuery({
    queryKey: ["owner-attribution", program.id],
    queryFn: () => loadAttribution({ data: { programId: program.id } }),
  });
  const attribution = useMemo(() => buildAttribution(attributionQuery.data?.rows ?? []), [attributionQuery.data]);
  const respondedLabel = (reviewId: string) => {
    if (attribution.answers.get(reviewId) === user.id) return "You responded";
    return answeredByLabel(attribution, reviewId) ?? "You responded";
  };

  // Recent activity: what happened, always labelled with the home it belongs to.
  const activity = useMemo(() => {
    type Item = { id: string; at: string; sortAt?: string; property: string; label: string; entryId?: string; files?: number };
    const items: Item[] = [
      ...data.entries
        .filter((e) => !e.superseded && inHome(e.propertyIds))
        .map((e) => ({
          id: `entry-${e.id}`,
          at: e.entry_date,
          // A just-saved entry is listed first even when its work date is earlier.
          sortAt: e.created_at ?? e.entry_date,
          property: propertyLabel(e.propertyIds),
          label: [
            `Logged ${Math.round((e.minutes / 60) * 100) / 100} hours: ${e.activity}`,
            loggedByLabel(attribution, e.owner_user_id),
          ].filter(Boolean).join(" · "),
          entryId: e.id,
          files: attachmentCount(e),
        })),
      ...(docs.data?.files ?? [])
        .filter((f) => f.uploaded_by_name === "You" && inHome([f.property_id]))
        .map((f) => ({
          id: `file-${f.id}`,
          at: f.uploaded_at ?? f.created_at,
          property: propertyLabel([f.property_id]),
          label: `Uploaded ${f.title}`,
        })),
      ...tickets
        .filter((t) => t.status === "closed" && inHome([t.property_id]))
        .map((t) => ({
          id: `ticket-${t.id}`,
          at: t.reported_at,
          property: propertyLabel([t.property_id]),
          label: `Completed: ${t.title}`,
        })),
      ...(reviews as Review[])
        .filter((r) => r.responded_at && (r.propertyIds.length === 0 || inHome(r.propertyIds)))
        .map((r) => ({
          id: `review-${r.id}`,
          at: r.responded_at as string,
          property: propertyLabel(r.propertyIds),
          label: `${respondedLabel(r.id)}: ${r.title}`,
        })),
    ];
    return items.sort((a, b) => ((a.sortAt ?? a.at) < (b.sortAt ?? b.at) ? 1 : -1)).slice(0, 15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.entries, docs.data, tickets, reviews, selectedHomeId, properties, attribution]);

  const ownerHomes = properties.map((p) => ({ propertyId: p.propertyId, name: p.name, address: (p as { address?: string | null }).address ?? null }));
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  // Every owner item opens in its own side panel, with the onboarding Task, files and photos behind it.
  const programLive = canSendToActiveOwner(program.status);
  const outsideLines = useOutsideLines(program.id, programLive);
  const renderReview = (r: { id: string }, open: boolean, onOpenChange: (next: boolean) => void) => {
    const review = (reviews as Review[]).find((x) => x.id === r.id);
    if (!review) return null;
    return (
      <ReviewPanel
        open={open}
        onOpenChange={onOpenChange}
        review={review}
        properties={properties}
        programId={program.id}
        onDone={invalidate}
        readOnly={preview}
        action={actionByReview.get(review.id) ?? null}
        sharedFiles={onboardingQuery.data?.cardFiles?.[review.id] ?? []}
        photoPropertyId={onboardingQuery.data?.photoCards?.[review.id] ?? null}
        canLogHours={canLogHours}
        logHoursBlockedReason={logHoursBlockedReason}
        outsideLine={outsideLines.get(`review:${review.id}`) ?? null}
      />
    );
  };
  // Build 17 finding 7: a notification link names the item (?opportunity=), new and old alike; it
  // opens the Opportunities view with that item open, never the dashboard plan.
  const view = search.view ?? (search.opportunity ? "opportunities" : "home");

  // Approved mockup item 6: the top bar "Chat with ARHA" opens one conversation per home.
  const chatHomes = useMemo(() => properties.map((p) => ({ propertyId: p.propertyId, name: p.name })), [properties]);
  useEffect(() => {
    ownerChatPanel.register(chatHomes, !preview);
  }, [chatHomes, preview]);
  useEffect(() => () => ownerChatPanel.unregister(), []);
  const hourEntries = useMemo(
    () => data.entries.map((e) => ({ minutes: e.minutes, activity: e.activity, review_id: (e as { review_id?: string | null }).review_id ?? null, superseded: Boolean(e.superseded), propertyIds: e.propertyIds, entry_date: e.entry_date, review_status: e.review_status, reviewed_at: e.reviewed_at })),
    [data.entries],
  );
  const goOpportunities = () => void navigate({ search: (prev) => { const { queue: _q, ...rest } = prev; return { ...rest, view: "opportunities" as const }; } });
  const seeComing = () => {
    goOpportunities();
    // The Opportunities page renders after its data loads: wait for the section, then scroll to it.
    let tries = 0;
    const find = () => {
      const el = document.getElementById("coming-soon");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (tries++ < 40) window.setTimeout(find, 150);
    };
    window.setTimeout(find, 150);
  };

  return (
    <LogTimeContext.Provider value={preview ? null : openLogTime}>
    <div className={view === "home" || view === "opportunities" ? "mx-auto max-w-[1120px] space-y-9 text-portal-ink" : "space-y-6"}>
      <OwnerPortalMenu {...(selectedHomeId ? { home: selectedHomeId } : {})} />
      <OwnerChatPanel />
      {preview ? (
        <StatusBadge tone="review">Preview only: staff view, read-only</StatusBadge>
      ) : null}

      {view === "home" ? (
        <WelcomeCard
          photo={heroPhoto}
          homeLabel={selectedHomeId ? homeName(selectedHomeId) ?? "Your home" : properties[0]?.name ?? "Your home"}
          firstName={firstName(signedInName, program.ownerName)}
          canLog={!preview && canLogHours}
          onLog={() => openManualLog("")}
          onAll={goOpportunities}
          onMessage={() => ownerChatPanel.open(selectedHomeId)}
          hours={Number(snapshot.reportedHours) || 0}
          percent={percent}
          futureStart={programDisplay.futureStart ? usCalendarDate(programDisplay.futureStart) : null}
          endsOn={snapshot.endsOn ?? null}
          endLabel={snapshot.endsOn ? usDate(snapshot.endsOn) : "December 31"}
          reports={preview ? null : <ReportDownloads />}
          breakdown={
            <ul className="mt-2 space-y-0.5 text-xs text-portal-muted" aria-label="Participation breakdown">
              {yearTotals.map((y) => <li key={y.year}>{y.year} work year: {hrs(y.minutes)} hrs</li>)}
              <li>Tagged to a home: {hrs(propertySpecificMinutes)} hrs · General: {hrs(generalMinutes)} hrs</li>
              {properties.filter((p) => p.inclusionStatus === "included").length > 1 ? <li>Your homes for the same year share one total; each activity counts once.</li> : null}
              <li>Progress toward more than 100 hours, not a tax qualification result.</li>
            </ul>
          }
        />
      ) : view === "opportunities" ? (
        <div className="space-y-1">
          <h1 className="font-display text-[32px] leading-tight text-portal-ink">Opportunities</h1>
          <p className="text-portal-muted">Everything here is open for you right now. Pick what interests you and log your hours as you go.</p>
        </div>
      ) : null}

      {heroLogOpen ? <Dialog open onOpenChange={setHeroLogOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Add work</DialogTitle></DialogHeader><OwnerWorkForm programId={program.id} propertyId={logHomes[0] ?? selectedHomeId ?? properties[0]?.propertyId ?? null} readOnly={preview} onSaved={() => { setHeroLogOpen(false); logAfter?.(); invalidate(); }} /></DialogContent></Dialog> : null}

      {!preview && logHoursBlockedReason ? (
        <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm" role="status">
          <p className="font-medium">Logging hours is not open yet</p>
          <p className="mt-1 text-muted-foreground">{logHoursBlockedReason}</p>
        </div>
      ) : null}
      {!preview && hoursState.eligible && !properties.some((p) => p.inclusionStatus === "included" && p.closingDate) ? (
        <p className="text-sm text-muted-foreground">Your hours are saved and visible. They will be grouped by closing year once a closing date is recorded.</p>
      ) : null}

      {targetReached ? (
        <Celebrate title="You've reached more than 100 hours of reported participation.">
          Thank you for the time you've put in. Your final report will be ready when your program closes on
          December 31.
        </Celebrate>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-4">
        {properties.length > 1 && view !== "opportunities" ? (
          <div className="flex items-center gap-2">
            <Label htmlFor="owner-home-filter" className="text-sm text-portal-muted">Viewing:</Label>
            <Select
              value={selectedHomeId ?? "all"}
              onValueChange={(v) =>
                void navigate({ search: (prev) => { const { home: _h, ...rest } = prev; return v === "all" ? rest : { ...rest, home: v }; } })
              }
            >
              <SelectTrigger id="owner-home-filter" className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Homes</SelectItem>
                {properties.map((p) => (
                  <SelectItem key={p.propertyId} value={p.propertyId}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      {view === "documents" ? (
        <OwnerFilesPanel homes={ownerHomes} selectedHomeId={selectedHomeId} readOnly={preview} />
      ) : view === "opportunities" ? (
        <OwnerOpportunityBoard
          variant="full"
          programId={program.id}
          homes={ownerHomes}
          reviews={reviews as Review[]}
          readOnly={preview}
          preview={preview}
          homeTab={homeParam ?? null}
          onHomeTab={(tab: string) => void navigate({ search: (prev) => { const { opportunity: _o, ...rest } = prev; return { ...rest, home: tab }; } })}
          focusId={search.opportunity ?? null}
          onCloseDetail={() => void navigate({ search: (prev) => { const { opportunity: _o, ...rest } = prev; return rest; }, replace: true })}
          renderReview={renderReview}
          programLive={programLive}
          startBlocked={programDisplay.canStart ? null : programDisplay.futureStart ? `You can start this once your program begins on ${usCalendarDate(programDisplay.futureStart)}.` : "You can start this once your program begins."}
          blockedReason={preview ? null : logHoursBlockedReason}
          hourEntries={hourEntries}
          {...(preview || logHoursBlockedReason ? {} : { onLogHours: openManualLog })}
        />
      ) : view === "team" ? (
        <ArhaContacts
          contacts={contacts}
          supports={selectedHomeId ? homeName(selectedHomeId) ?? "This home" : properties.length > 1 ? `All your homes: ${properties.map((p) => p.name).join(", ")}` : properties[0]?.name ?? null}
          loadError={contactsQuery.isError}
          onRetry={() => void contactsQuery.refetch()}
        />
      ) : (
        <>
      <div id="owner-decisions" className="scroll-mt-24">
        <OwnerOpportunityBoard
          variant="home"
          programId={program.id}
          homes={ownerHomes}
          reviews={reviews as Review[]}
          readOnly={preview}
          preview={preview}
          homeTab={selectedHomeId}
          focusId={search.opportunity ?? null}
          onViewAll={goOpportunities}
          onSeeComing={seeComing}
          renderReview={renderReview}
          programLive={programLive}
          startBlocked={programDisplay.canStart ? null : programDisplay.futureStart ? `You can start this once your program begins on ${usCalendarDate(programDisplay.futureStart)}.` : "You can start this once your program begins."}
          hourEntries={hourEntries}
          blockedReason={preview ? null : logHoursBlockedReason}
          {...(preview || logHoursBlockedReason ? {} : { onLogHours: openManualLog })}
        />
      </div>

      <OwnerHoursList
        entries={data.entries.filter((e) => inHome(e.propertyIds)) as never}
        homeLabel={(ids) => propertyLabel(ids)}
        programId={program.id}
        userId={user.id}
        readOnly={preview}
        onSaved={invalidate}
        cardTitle={(rid) => (rid ? (reviews as Review[]).find((r) => r.id === rid)?.title ?? null : null)}
      />

      <OnboardingProgress
        readOnly={preview}
        programId={preview ? program.id : null}
        homeId={selectedHomeId}
        phaseFor={(id) => {
          const p = properties.find((x) => x.propertyId === id);
          return p ? titleCase(p.onboardingStatus) : null;
        }}
      />

      {closeoutVisible && (
        <AfterDayNinety
          daysLeft={Math.max(0, snapshot.daysLeft)}
          completed={Boolean(program.completedAt)}
          primaryContact={contacts.primary ?? JAMES}
        />
      )}

      <SectionCard title="Recent activity">
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="numeric text-xs text-muted-foreground">
                    {usCalendarDate(a.at.slice(0, 10))} · <span className="font-medium text-foreground">{a.property}</span>
                  </p>
                  <p className="mt-0.5">{a.label}</p>
                </div>
                {a.entryId && a.files ? (
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: a.files }, (_, i) => (
                      <EvidenceLink key={`${a.id}-${i}`} entryId={a.entryId!} index={i} label={a.files! > 1 ? `File ${i + 1}` : "View attachment"} />
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <StrReportPanel />
        </>
      )}
    </div>
    </LogTimeContext.Provider>
  );
}

/**
 * Approved mockup item 2a: the welcome card with the home photo, greeting, the three actions and the
 * participation box. Same numbers and on-track sentence as before (ownerPace / paceSentence).
 */
function WelcomeCard({
  photo, homeLabel, firstName: name, canLog, onLog, onAll, onMessage, hours, percent, futureStart, endsOn, endLabel, reports, breakdown,
}: {
  photo: string | null;
  homeLabel: string;
  firstName: string;
  canLog: boolean;
  onLog: () => void;
  onAll: () => void;
  onMessage: () => void;
  hours: number;
  percent: number;
  futureStart: string | null;
  endsOn: string | null;
  endLabel: string;
  reports: ReactNode;
  breakdown: ReactNode;
}) {
  const end = endsOn ? new Date(`${endsOn.slice(0, 10)}T23:59:59`) : null;
  const pace = end && !Number.isNaN(end.getTime()) && !futureStart ? ownerPace(hours, new Date(), end, OWNER_RECOMMENDED_HOURS) : null;
  const outline = "min-h-11 border-portal-primary text-portal-primary hover:bg-portal-primary/10 hover:text-portal-primary";
  return (
    <section className="grid gap-6 rounded-2xl border border-portal-border bg-card p-6 md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)_300px]" aria-label="Welcome">
      <HomePhoto url={photo} alt={homeLabel} className="h-[150px] w-[200px] rounded-xl" />
      <div className="min-w-0 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-portal-muted">Active Owner</p>
        <h1 className="font-display text-[34px] leading-tight text-portal-ink">Welcome back, {name}</h1>
        <p className="text-portal-muted">Pick any opportunity below, log your hours, and we'll take care of the rest.</p>
        <div className="flex flex-wrap gap-2 pt-2">
          {canLog ? (
            <Button className="min-h-11 bg-portal-primary text-portal-primary-foreground hover:bg-portal-primary/90" onClick={onLog}>
              <Clock className="size-4" aria-hidden="true" /> Add work
            </Button>
          ) : null}
          <Button variant="outline" className={outline} onClick={onAll}>See all opportunities</Button>
          <Button variant="outline" className={outline} onClick={onMessage}>Message your team</Button>
        </div>
      </div>
      <div className="rounded-[14px] border border-portal-border p-4 md:col-span-2 lg:col-span-1" aria-label="Your participation">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-portal-muted">Your participation</p>
        <p className="numeric mt-2 text-2xl font-semibold text-portal-ink">{hours} hrs logged</p>
        <p className="mt-1 text-sm text-portal-muted">{OWNER_GOAL_DISPLAY}</p>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-portal-border" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
          <div className="h-full rounded-full bg-portal-gold" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
        </div>
        {futureStart ? (
          <p className="mt-2 text-sm text-portal-muted">Your program starts {futureStart}</p>
        ) : pace ? (
          <div className="mt-2 text-sm" data-testid="owner-pace">
            <p className="text-portal-ink">{paceSentence(pace.weeklyNeeded, endLabel)}</p>
            <p className="font-medium text-portal-ink">{pace.label}</p>
          </div>
        ) : null}
        {breakdown}
        {reports}
      </div>
    </section>
  );
}

/** PDF / CSV of the homeowner's own hours — kept, without a dashboard card. */
function ReportDownloads() {
  const fetchFile = useServerFn(ownerReportFile);
  const [busy, setBusy] = useState<"pdf" | "csv" | null>(null);
  const download = async (format: "pdf" | "csv") => {
    setBusy(format);
    try {
      saveOwnerReportFile(await fetchFile({ data: { format } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the report");
    } finally {
      setBusy(null);
    }
  };
  return (
    <p className="mt-2 flex gap-3 text-xs">
      <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" disabled={busy !== null} onClick={() => void download("pdf")}>
        <Download className="size-3.5" aria-hidden="true" /> Report (PDF)
      </button>
      <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" disabled={busy !== null} onClick={() => void download("csv")}>
        <Download className="size-3.5" aria-hidden="true" /> CSV
      </button>
    </p>
  );
}


type OwnerHome = {
  id: string;
  propertyId: string;
  name: string;
  address: string;
  photoUrl: string | null;
  closingDate: string | null;
  closingConfirmed: boolean;
  addedOn: string;
  inclusionStatus: string;
  onboardingStatus: string;
  launchStatus: string;
  lastOwnerActivityAt: string | null;
  requiredTasks: number;
  completedTasks: number;
  outstandingDecisions: number;
  overdueDecisions: number;
};

function titleCase(value: string) {
  const text = (value ?? "").replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Not set";
}

/**
 * One owner item in the homeowner's side panel: everything the team sent and
 * every action they can take on it. The Opportunities page opens it.
 */
function ReviewPanel({
  open,
  onOpenChange,
  review,
  properties,
  programId,
  onDone,
  readOnly,
  action = null,
  canLogHours = true,
  logHoursBlockedReason = null,
  sharedFiles = [],
  photoPropertyId = null,
  outsideLine = null,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  review: Review;
  properties: { propertyId: string; name: string }[];
  programId: string;
  onDone: () => void;
  readOnly: boolean;
  /** The onboarding task behind this item, when there is one. */
  action?: OwnerOnboardingAction | null;
  canLogHours?: boolean;
  logHoursBlockedReason?: string | null;
  /** Files staff shared on the card's linked onboarding step. */
  sharedFiles?: OwnerOnboardingFile[];
  /** Set for cards that use the home's marketing photos. */
  photoPropertyId?: string | null;
  /** Item 2: a Task done outside Resolve; shown instead of the request text. */
  outsideLine?: string | null;
}) {
  const setOpen = onOpenChange;
  const [logOpen, setLogOpen] = useState(false);
  const openShared = useOpenLogTime();
  const [reviewed, setReviewed] = useState<ReturnType<typeof captureReviewedOpportunity> | null>(
    null,
  );
  const presentation = ownerReviewPresentation(review);
  const canRespond =
    !readOnly &&
    ["awaiting_owner", "returned"].includes(review.status) &&
    Boolean(review.updated_at);
  // The panel mounts when it opens: capture the reviewed version once, as opening did before.
  const [responseContext] = useState(() => captureReviewedResponse(review));
  const setResponseOpen = (next: boolean) => setOpen(next);
  const answer = useServerFn(answerOwnerReview);

  const respond = useMutation({
    mutationFn: (response: string) =>
      answer({
        data: {
          reviewId: responseContext?.id ?? review.id,
          expectedUpdatedAt: responseContext?.expectedUpdatedAt ?? "",
          ownerUpdateRevision: responseContext?.ownerUpdateRevision ?? null,
          decision: "acknowledged",
          response,
        },
      }),
    onSuccess: () => {
      toast.success("Thanks: your response was recorded.");
      setOpen(false);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const names = properties
    .filter((p) => review.propertyIds.includes(p.propertyId))
    .map((p) => p.name)
    .join(", ");
  const timeLoggable = canLogHours && !readOnly && review.status !== "closed";

  return (
    <>
      <OwnerTaskDialog
        open={open}
        onOpenChange={setResponseOpen}
        details={{
          title: responseContext?.title ?? review.title,
          statusLabel: presentation.label,
          source: review.auto_ticket ? "Operations Team" : "Onboarding Team",
          homes: names,
          sentAt: (review as { available_from?: string | null }).available_from ?? review.updated_at ?? null,
          respondBy: review.respond_by,
          question: outsideLine ?? review.business_question ?? responseContext?.description ?? null,
          recommendation: outsideLine ? null : review.recommendation,
          guidance: review.auto_ticket
            ? ownerTicketResponseGuidance(responseContext?.requestCategory)
            : null,
          priorResponse: review.owner_response ?? null,
          finished: review.status === "answered" || review.status === "closed",
        }}
        workForm={<OwnerWorkForm programId={programId} source="review" cardId={review.id} propertyId={review.propertyIds[0] ?? null} title={review.title} readOnly={readOnly} onSaved={onDone} {...(action?.publicationId ? { approvalId: action.approvalId, publicationId: action.publicationId, decisionChoices: [{value:"approved",label:"Approve"},{value:"declined",label:"Request changes"}] } : {})} />}
        action={action}
        sharedFiles={sharedFiles}
        reviewId={review.id}
        readOnly={readOnly}
        canRespond={canRespond}
        responding={respond.isPending}
        onRespond={(value) => respond.mutate(value)}
        canLogTime={timeLoggable}
        logTimeBlockedReason={logHoursBlockedReason}
        onLogTime={() => {
          const anchor = captureReviewedOpportunity(review);
          if (openShared) {
            setOpen(false);
            openShared({ anchor, onDone });
            return;
          }
          setReviewed(anchor);
          setLogOpen(true);
        }}
        onDecided={onDone}
        extra={photoPropertyId && !readOnly ? <DownloadPhotosButton propertyId={photoPropertyId} /> : null}
      />

      {!openShared && (
        <LogTimeDialog
          open={logOpen}
          onOpenChange={setLogOpen}
          programId={programId}
          anchor={reviewed}
          onDone={onDone}
        />
      )}
    </>
  );
}

/** How many files a homeowner attached to one logged entry. */
function attachmentCount(entry: { attachment_path?: string | null; attachment_paths?: unknown }) {
  const many = Array.isArray(entry.attachment_paths) ? entry.attachment_paths.length : 0;
  if (many > 0) return many;
  return entry.attachment_path ? 1 : 0;
}

/** Opens one file a homeowner attached to a logged entry. */
function EvidenceLink({
  entryId,
  index = 0,
  label = "View attachment",
}: {
  entryId: string;
  index?: number;
  label?: string;
}) {
  const getUrl = useServerFn(participationEvidenceUrlFn);
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { url } = await getUrl({ data: { entryId, download: false, index } });
          window.open(url, "_blank", "noopener");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not open the file");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Paperclip className="size-4" /> {label}
    </Button>
  );
}

async function loadHome() {
  return {} as Awaited<ReturnType<typeof ownerHome>>;
}
