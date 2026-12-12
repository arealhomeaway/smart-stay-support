import { EmailTestChip } from "@/components/EmailTestChip";
import { ticketHash, ticketNumber } from "@/lib/ticket-number";
import { guestClockView, guestIsWaiting } from "@/lib/ticket-deadline";
import { useFeatureFlags } from "@/lib/feature-flags";
import { isEmailTestTicket, seesEmailTestRecords, ticketShownInLens } from "@/lib/email-intake";
import { formatPropertyLabel } from "@/lib/property-label";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { humanizeHistoryText } from "@/lib/ticket-lifecycle";
import { finalReviewRequirement } from "@/lib/final-review";
import { setTicketStatusFn } from "@/lib/ticket-lifecycle.functions";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { breezewayOutboundState } from "@/lib/breezeway-outbound.functions";
import { ticketStage, repairIsPossible, repairIsComplete, breezewayRepairSignal, BREEZEWAY_CHECK_STEP } from "@/lib/ticket-stage";
import { ticketBreezewayOrdersFn } from "@/lib/breezeway-bridge.functions";
import { useGuestReadyStandards } from "@/hooks/useGuestReadyStandards";
import { breezewayRequirementsLink, canChangeLockedDue, isBreezewayReviewType, standardFor } from "@/lib/guest-ready-standards";
import { scopedClosureEvidence } from "@/lib/closure-evidence";
import { closureEvidenceSatisfied, requiresPhotoOrFile } from "@/lib/evidence-requirements";
import { listAttachmentsFn } from "@/lib/attachments.functions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hiddenSectionCount, ticketSections } from "@/lib/ticket-sections";
import { StatusBadge, ticketTone, type StatusTone } from "@/components/ui/status";
import { ActivityList, type ActivityKind } from "@/components/ui/activity";
import { Celebrate } from "@/components/ui/feedback";
import { PropertyPhoto } from "@/components/PropertyPhoto";
import { usDate, usDateTime } from "@/lib/dates";
import {
  AlertTriangle,
  BellRing,
  Building2,
  Camera,
  CheckCircle2,
  ExternalLink,
  Circle,
  PauseCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AttachmentsPanel } from "@/components/AttachmentsPanel";
import { ExpensesCard } from "@/components/finance/ExpensesCard";
import { commitmentStatus } from "@/lib/work-orders";
import { GuidanceCard } from "@/components/GuidanceCard";
import { CurrentActionCard } from "@/components/CurrentActionCard";
import { GuidedTicketPanel, type GuidedTicket } from "@/components/tickets/GuidedTicketPanel";
import { requestFindVendorFocus } from "@/lib/find-vendor-focus";
import { GuestFeedbackFollowUpPanel } from "@/components/feedback/GuestFeedbackFollowUpPanel";
import { ArrivalCheckPanel } from "@/components/tickets/ArrivalCheckPanel";
import { isArrivalCheckTicket } from "@/lib/arrival-check";
import { OccupancyGuestPanel } from "@/components/tickets/OccupancyGuestPanel";
import { ticketGuestComm } from "@/lib/guest-impact";

import { OutlookSourceCard } from "@/components/OutlookSourceCard";
import { TicketOwnerBox } from "@/components/work-entry/TicketOwnerBox";
import { SentToOwner } from '@/components/operations/SentToOwner';
import { PropertyHistoryList, type PropertyHistoryRow } from "@/components/work-entry/PropertyHistoryList";
import { historyCategoryKey as categoryKeyFor } from "@/lib/property-history";
import { MAINTENANCE_CATEGORIES, insuranceFlagged, insuranceRiskLabel, labelOf, ownerSectionRelevant } from "@/lib/work-entry";
import { TicketOwnerUpdatePanel } from "@/components/TicketOwnerUpdatePanel";
import { OwnerParticipationOffer } from "@/components/OwnerParticipationOffer";
import { HandoffPanel } from "@/components/HandoffPanel";
import { FinalReviewPanel } from "@/components/FinalReviewPanel";
import { EscalationPanel } from "@/components/EscalationPanel";
import { SpecialHandlingNotice } from "@/components/SpecialHandlingNotice";
import { MatterOwnershipPanel } from "@/components/MatterOwnershipPanel";
import { MentionTextarea, useMentionPeople } from "@/components/tickets/MentionTextarea";
import { mentionsInText } from "@/lib/mentions";
import { TicketPriorityPanel } from "@/components/TicketPriorityPanel";
import { TicketDueDate } from "@/components/tickets/TicketDueDate";
import { EmailComposer } from "@/components/EmailComposer";

import { VendorRatingPanel } from "@/components/VendorRatingPanel";
import { ReservationContextPanel } from "@/components/ReservationContextPanel";
import { ClaimRelatedPrompt, TicketClaimPanel } from "@/components/claims/TicketClaimPanel";
import { TicketRecoveryPanel } from "@/components/recovery/TicketRecoveryPanel";
import { ChecklistStepCard, type ChecklistFacts } from "@/components/tickets/ChecklistStepCard";
import { isActiveGuest } from "@/lib/ticket-checklists";
import { DoThisNow, OccupancyChip, StepTracker, TicketHeaderLine, useHeaderOccupancy } from "@/components/tickets/TicketTopBits";
import { doThisNowDueAt, dueInLabel, recoveryOpen, ticketTracker, type RecoveryLike } from "@/lib/ticket-cleanup";
import {
  TicketWorkOrderPanel,
  useTicketWorkOrders,
} from "@/components/workorders/TicketWorkOrderPanel";
import { useRole } from "@/hooks/useRole";
import { useDemo } from "@/components/DemoProvider";
import { ticketDemoMismatch } from "@/lib/demo-mode";
import { QueueRail, RecordHeaderNav, useRecordOrigin } from "@/components/nav/NavContext";
import { PropertyContextDrawer } from "@/components/PropertyContextDrawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { VisitLogPanel } from "@/components/VisitLogPanel";
import { ticketNextAction } from "@/lib/ticket-next-action";
import { ticketCurrentAction } from "@/lib/ticket-current-action";
import { ensureTicketActionStarted } from "@/lib/ticket-action-start";
import { classifyTicketText } from "@/lib/ticket-classify";
import { Chip } from "@/components/ui/page";
import { PersonChip } from "@/components/PersonAvatar";
import { stateChip } from "@/lib/semantic";
import { Badge } from "@/components/ui/badge";
import { IMPORT_HOLD_LABELS, isImportHeld, type ImportHold } from "@/lib/import-hold";
import { activityAuthorLabel, claimStepsAvailable, cleanNotionText, hidesQuietAction, notionBadge, parseNotionBlock, quietImportLine, showsAssignee, visibleClocks } from "@/lib/notion-ticket-display";
import { NotionImportBlock } from "@/components/tickets/NotionImportBlock";
import { ReopenTicketDialog } from "@/components/tickets/ReopenTicketDialog";
import { NextStepCard } from "@/components/tickets/NextStepCard";
import { CloseReopenButtons } from "@/components/tickets/CloseReopenButtons";
import { nextStepView, skipKindFor } from "@/lib/ticket-next-step";
import { CLOSE_REOPEN_COPY, closeReopenState } from "@/lib/ticket-close-reopen";
import { REOPEN_COPY, reopenPathFor, type ReopenTicketLike } from "@/lib/ticket-reopen";
import { ArchiveTicketButton, ArchivedTicketBanner } from "@/components/scorecard/TicketArchive";
import { CorrectiveCommitments } from "@/components/scorecard/CorrectiveCommitments";
import { canArchiveTicket, canRestoreTicket, isGuestIssueTicket } from "@/lib/scorecard-capture";
import { TICKET_UNAVAILABLE, ticketAvailability } from "@/lib/ticket-availability";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CATEGORIES,
  OUTCOME_TYPES,
  STATUSES,
  WAITING_ON,
  isClosed,
  labelFor,
  priorityMeta,
  priorityTone,
  relativeTime,
  slaState,
  statusTone,
  ticketAssigneeName,
} from "@/lib/tickets";

import { ReportedIssuesPanel } from "@/components/tickets/ReportedIssuesPanel";
import { reportedIssueIds } from "@/lib/reported-issue-group";

export const Route = createFileRoute("/_authenticated/tickets/$ticketId")({
  head: () => ({
    meta: [
      { title: "Ticket detail: Resolve Operations" },
      {
        name: "description",
        content:
          "Acknowledge, work the playbook, and close with the evidence the work type requires.",
      },
      { property: "og:title", content: "Ticket detail: Resolve Operations" },
      {
        property: "og:description",
        content: "Acknowledge, work the playbook, and close it properly.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (raw: Record<string, unknown>): { from?: string; issues?: string } => ({
    ...(typeof raw["from"] === "string" && raw["from"] ? { from: raw["from"] } : {}),
    ...(typeof raw["issues"] === "string" && raw["issues"] ? { issues: raw["issues"] } : {}),
  }),
  component: TicketDetailPage,
  errorComponent: () => <p className="text-muted-foreground">This ticket could not be loaded.</p>,
  notFoundComponent: () => <p className="text-muted-foreground">{TICKET_UNAVAILABLE}</p>,
});

function TicketDetailPage() {
  const { ticketId } = Route.useParams();
  const search = Route.useSearch();
  const ids = reportedIssueIds(search.issues, ticketId);
  return ids.length > 1 ? <ReportedIssuesPanel ticketIds={ids} /> : <TicketWorkspace ticketId={ticketId} />;
}

/**
 * The one Ticket workspace. Rendered full-page by this route and inside the
 * shell's Ticket drawer (onClose set) — never a second implementation.
 */
export function TicketWorkspace({ ticketId, onClose }: { ticketId: string; onClose?: () => void }) {
  const inDrawer = Boolean(onClose);
  const qc = useQueryClient();
  const role = useRole();
  const flags = useFeatureFlags();
  const navigate = useNavigate();
  const { demoMode, demoReady } = useDemo();
  const seesTests = seesEmailTestRecords(role.roles, role.seats);
  const [note, setNote] = useState("");
  const [notePicked, setNotePicked] = useState<string[]>([]);
  const mentionPeople = useMentionPeople();
  const [resolution, setResolution] = useState("");
  const [outcome, setOutcome] = useState("resolved");
  const [evidence, setEvidence] = useState("");
  const [guestConfirmed, setGuestConfirmed] = useState(false);
  const [finalComms, setFinalComms] = useState(false);
  // Closure stays compact until the coordinator is actually closing the ticket.
  const [closeOpen, setCloseOpen] = useState(false);
  // Close ticket in the header: show the closure checks whatever stage the work is at.
  const [closeRequested, setCloseRequested] = useState(false);
  const [guidedLeads, setGuidedLeadsFlag] = useState(false);
  const [guidedLeadTitle, setGuidedLeadTitle] = useState<string | null>(null);
  const [guidedLeadStep, setGuidedLeadStep] = useState<string | null>(null);
  const setGuidedLeads = useCallback((leads: boolean, title?: string | null, step?: string | null) => {
    setGuidedLeadsFlag(leads);
    setGuidedLeadTitle(leads ? (title ?? null) : null);
    setGuidedLeadStep(leads ? (step ?? null) : null);
  }, []);
  // Guided checklist: refund form opener and the repair/vendor tools toggle.
  const [refundSignal, setRefundSignal] = useState(0);
  const [checklistTools, setChecklistTools] = useState(false);
  const [waitOn, setWaitOn] = useState("vendor");
  const [waitReason, setWaitReason] = useState("");
  const [waitReview, setWaitReview] = useState("");
  // Where this ticket was opened from, so Back restores that workspace.
  const { origin, token } = useRecordOrigin("ticket");
  const [propertyOpen, setPropertyOpen] = useState(false);
  const [showCelebrate, setShowCelebrate] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  // Owned here, not inside TicketWorkOrderPanel: creating a Work Order
  // changes this ticket's derived stage immediately, and a different
  // TicketWorkOrderPanel instance renders per stage — state kept in the
  // panel itself would be destroyed the instant it was set.
  const [openWorkOrderId, setOpenWorkOrderIdRaw] = useState<string | null>(null);
  // Creating or opening a Work Order is real engagement with the ticket —
  // one of the two anchor points (with log(), below) that back-fill
  // "Start working" on the first meaningful action instead of requiring a
  // dedicated click. Opening the drawer never waits on this.
  const setOpenWorkOrderId = (id: string | null) => {
    setOpenWorkOrderIdRaw(id);
    if (id) {
      void ensureTicketActionStarted(ticketId).then((started) => {
        if (started) void refresh();
      });
    }
  };

  const { data, isLoading, isError } = useQuery({
    // Keyed and filtered by demoMode exactly like every list/queue view, so
    // toggling demo mode off a currently-open ticket re-fetches and comes
    // back not-found rather than continuing to render a demo record under
    // real permissions (or a real record under the demo lens).
    // Register E1 (a): an email test ticket also opens in the real lens for the people who
    // run the test plan; for everyone else it stays out of reach.
    queryKey: ["ticket", ticketId, demoMode, seesTests],
    // Wait for roles, so a test ticket never reads as unavailable to the test plan roles.
    enabled: !role.isLoading,
    queryFn: async () => {
      const [ticket, steps, activity] = await Promise.all([
        supabase
          .from("tickets")
          .select(
            "*, properties(id, name, nickname, address_line1, city, market, access_notes, notes, ownerrez_property_id, primary_photo_url, unit, state, postal_code), work_types(name, category, response_minutes, action_start_minutes, completion_target, required_closure_evidence, guest_communication_required)",
          )
          .eq("id", ticketId)
          .maybeSingle(),
        supabase.from("ticket_steps").select("*").eq("ticket_id", ticketId).order("position"),
        supabase
          .from("ticket_activity")
          .select("*")
          .eq("ticket_id", ticketId)
          .order("event_at", { ascending: false }),
      ]);
      if (ticket.error) throw ticket.error;
      if (!ticket.data || !ticketShownInLens(ticket.data, demoMode, seesTests))
        return { ticket: null, steps: [], activity: [] };
      const authorIds = [
        ...new Set((activity.data ?? []).map((a) => a.author_id).filter(Boolean)),
      ] as string[];
      const authors = authorIds.length
        ? ((await supabase.from("profiles").select("id, full_name, email").in("id", authorIds))
            .data ?? [])
        : [];
      const authorMap = new Map(authors.map((a) => [a.id, a]));
      return {
        ticket: ticket.data,
        // Guided checklist answers live in the checklist card, not the routine step list.
        steps: (steps.data ?? []).filter((r) => (r as { step_key?: string | null }).step_key == null),
        activity: (activity.data ?? []).map((a) => ({
          ...a,
          author: a.author_id ? (authorMap.get(a.author_id) ?? null) : null,
        })),
      };
    },
  });
  // A link to a ticket that is not there under this lens: is it under the other lens
  // (demo versus real), or removed? Removed shows a plain message, never an error.
  const notHere = !isLoading && (isError || Boolean(data && !data.ticket));
  const { data: otherLens, isLoading: otherLensLoading } = useQuery({
    queryKey: ["ticket-other-lens", ticketId, demoMode],
    enabled: notHere && !isError,
    queryFn: async () => {
      const r = await supabase.from("tickets").select("id, is_demo, external_source").eq("id", ticketId).maybeSingle();
      // An email test ticket outside the test plan reads as no longer available.
      return Boolean(r.data && Boolean(r.data.is_demo) !== demoMode && !isEmailTestTicket(r.data));
    },
  });
  const availability = ticketAvailability({
    found: Boolean(data?.ticket) && !isError,
    foundInOtherLens: otherLens === true,
    archived: Boolean((data?.ticket as { archived_at?: string | null } | null | undefined)?.archived_at),
    canRestore: canRestoreTicket(role),
  });

  // One incident, several lanes. Resolve knows which lanes are actually live,
  // so the ones that are not stay out of the way instead of shouting.
  const { data: branches } = useQuery({
    queryKey: ["ticket-branches", ticketId],
    queryFn: async () => {
      const [claims, recoveries, orders] = await Promise.all([
        supabase.from("claims").select("id, stage").eq("ticket_id", ticketId),
        supabase.from("guest_recovery").select("id, stage, approval_status, delivered_amount").eq("ticket_id", ticketId),
        supabase
          .from("work_orders")
          .select("approved_amount, quote_amount")
          .eq("ticket_id", ticketId),
      ]);
      return {
        claim: (claims.data ?? []).length > 0,
        recovery: (recoveries.data ?? []).length > 0,
        // Display only: is a refund, credit or claim still being worked?
        makeRightOpen:
          ((recoveries.data ?? []) as RecoveryLike[]).some(recoveryOpen) ||
          ((claims.data ?? []) as { stage: string }[]).some((c) => c.stage !== "closed" && c.stage !== "recovered"),
        // Same repair figure the server uses for its Final Review rule.
        repairAmount: (orders.data ?? []).reduce(
          (max, o) => Math.max(max, Number(o.approved_amount ?? o.quote_amount ?? 0)),
          0,
        ),
      };
    },
  });

  const propertyId = data?.ticket?.property_id;
  const occupancy = useHeaderOccupancy(propertyId);
  // Guided checklist pinned at creation (null on tickets opened before it, or with the category off).
  const pinnedChecklistId =
    (data?.ticket as { checklist_playbook_id?: string | null } | undefined)?.checklist_playbook_id ?? null;
  const checklistExtra = useQuery({
    queryKey: ["checklist-facts", propertyId],
    enabled: Boolean(propertyId && pinnedChecklistId),
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [prop, clean] = await Promise.all([
        supabase.from("properties").select("access").eq("id", propertyId as string).maybeSingle(),
        supabase
          .from("cleaner_task_snapshots")
          .select("scheduled_date")
          .eq("property_id", propertyId as string)
          .gte("scheduled_date", today)
          .is("finished_at", null)
          .order("scheduled_date")
          .limit(1),
      ]);
      const access = (prop.data?.access ?? null) as { lock_brand?: string | null } | null;
      return { lockSystem: access?.lock_brand ?? null, nextClean: (clean.data?.[0]?.scheduled_date as string | undefined) ?? null };
    },
  });
  const { data: history } = useQuery({
    queryKey: ["property-history", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, ref, title, status, reported_at, category, maintenance_category")
        .eq("property_id", propertyId!)
        .neq("id", ticketId)
        .eq("is_demo", false)
        .is("archived_at", null)
        .order("reported_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

  // Repair state at page level so the workspace knows which stage it is in.
  // Same query key as the repair panel, so there is one fetch and one truth.
  const repairStateFn = useServerFn(breezewayOutboundState);
  const setStatusFn = useServerFn(setTicketStatusFn);
  const { data: repairState } = useQuery({
    queryKey: ["breezeway-outbound", "ticket", ticketId],
    queryFn: () => repairStateFn({ data: { sourceType: "ticket", sourceId: ticketId } }),
  });

  const ownerId = data?.ticket?.current_action_owner ?? null;
  const { data: assignee } = useQuery({
    queryKey: ["ticket-assignee", ownerId],
    enabled: Boolean(ownerId),
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", ownerId!)
        .maybeSingle();
      return data;
    },
  });

  // Real files on this ticket. A photo requirement is satisfied by an actual
  // stored upload, never by a sentence in the evidence box.
  const listAttachments = useServerFn(listAttachmentsFn);
  const { data: attachments } = useQuery({
    queryKey: ["attachments", "ticket", ticketId],
    queryFn: () => listAttachments({ data: { entityType: "ticket" as const, entityId: ticketId } }),
  });

  // Field repair can be raised as a Breezeway task or as an internal work
  // order. Either one means a repair exists, and either one completing means
  // the ticket stops asking whether a repair is needed. The same query (same
  // key) the Work Order panel and drawer use, so closing a Work Order there
  // invalidates what this page reads too — no separate, differently-shaped
  // cache to fall out of sync.
  const { data: workOrders } = useTicketWorkOrders(ticketId);
  // Linked Breezeway work orders (same key as the Repair card), so a finished one moves the
  // ticket to Verify the outcome (Build 16 A3).
  const bzOrdersFn = useServerFn(ticketBreezewayOrdersFn);
  const { data: bzOrders } = useQuery({
    queryKey: ["ticket-breezeway-orders", ticketId],
    queryFn: () => bzOrdersFn({ data: { ticketId } }),
  });
  const [showAllDetails, setShowAllDetails] = useState(false);
  // Guest-ready standards (change 1): the lock note and review tickets' main Breezeway button.
  const guestReady = useGuestReadyStandards();

  // Waiting is a saved state, not a form: reopening the ticket shows exactly
  // what was parked, on what, and when it comes back.
  const savedWaitOn = data?.ticket?.waiting_on ?? null;
  const savedWaitReason = data?.ticket?.waiting_reason ?? null;
  const savedWaitReview = data?.ticket?.next_review_at ?? null;
  useEffect(() => {
    if (savedWaitOn) setWaitOn(savedWaitOn);
    if (savedWaitReason) setWaitReason(savedWaitReason);
    if (savedWaitReview) {
      // <input type="datetime-local"> wants local wall time, not an ISO stamp.
      const d = new Date(savedWaitReview);
      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      setWaitReview(local.toISOString().slice(0, 16));
    }
  }, [savedWaitOn, savedWaitReason, savedWaitReview]);

  useEffect(() => {
    if (!data?.ticket) return;
    const t = data.ticket;
    const closedNow = t.status === "resolved" || t.status === "closed";
    if (!closedNow) return;
    const key = `celebrate-ticket-${ticketId}`;
    if (typeof window !== "undefined" && !window.sessionStorage.getItem(key)) {
      window.sessionStorage.setItem(key, "1");
      setShowCelebrate(true);
    }
  }, [data, ticketId]);

  // Demo mode was toggled off (or on) while this exact ticket was open, or
  // this ticket's id was reached directly and simply doesn't match the
  // current lens — either way, it must not keep rendering under the wrong
  // permissions. Leave to a safe, named destination rather than erroring.
  //
  // Two guards, deliberately redundant:
  //  - A query keyed on demoMode (above) catches a direct/fresh load of a
  //    mismatched ticket — it never has data to show in the first place.
  //  - This one compares the ticket already sitting in memory against the
  //    current demoMode directly, with no dependency on a network round
  //    trip finishing. Toggling demo mode while a ticket is already open
  //    must not leave the previous fetch's content on screen for however
  //    long the requery takes — this effect (and the render guard below)
  //    do not wait for it.
  const loadedTicketIsDemo = data?.ticket?.is_demo ?? null;
  const demoMismatch =
    ticketDemoMismatch(loadedTicketIsDemo, demoMode) &&
    !(data?.ticket && ticketShownInLens(data.ticket, demoMode, seesTests));
  useEffect(() => {
    if (!demoReady || isLoading || !data) return;
    // A removed ticket shows its plain message instead (no toast, no redirect).
    if (!data.ticket && (otherLensLoading || otherLens !== true)) return;
    // Fires when the filtered query already came back empty (a mismatched
    // ticket reached fresh), or when a ticket already in memory no longer
    // matches demoMode (toggled while this exact ticket stayed open).
    if (data.ticket && !demoMismatch) return;
    toast.error(
      demoMode
        ? "That ticket isn't a demo record. It isn't available here."
        : "That ticket isn't available outside demo mode.",
    );
    if (onClose) onClose();
    else navigate({ to: "/tickets", replace: true });
  }, [onClose, demoReady, isLoading, data, demoMode, demoMismatch, navigate, otherLens, otherLensLoading]);

  // Shown only once the answer is known: never while the ticket or the other lens is loading.
  const availabilitySettled =
    !isLoading && !role.isLoading && Boolean(data || isError) && !(notHere && !isError && otherLensLoading);
  if (availability === "unavailable" && availabilitySettled)
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-lg border border-border p-8 text-center" data-testid="ticket-unavailable">
        <p className="font-display text-lg font-semibold">{TICKET_UNAVAILABLE}</p>
        {onClose ? (
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            Close
          </Button>
        ) : (
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/tickets">Back to tickets</Link>
          </Button>
        )}
      </div>
    );

  if (isLoading || !data || !data.ticket || demoMismatch)
    return <Skeleton className="h-96 w-full" />;

  const { ticket, steps, activity } = data;
  const workType = ticket.work_types;
  const bzRequirements = isBreezewayReviewType(workType?.name ?? null)
    ? breezewayRequirementsLink(((bzOrders as { linked?: { reportLink?: string | null; taskPage?: string | null }[] } | undefined)?.linked) ?? [])
    : null;
  const historyCategoryKey = categoryKeyFor(ticket as { maintenance_category?: string | null; category?: string | null });
  const historyCategoryLabel = historyCategoryKey
    ? historyCategoryKey.field === "maintenance_category"
      ? labelOf(MAINTENANCE_CATEGORIES, historyCategoryKey.value)
      : labelFor(CATEGORIES, historyCategoryKey.value)
    : "";
  // Occupancy / guest-impact rules live once, in src/lib/guest-impact.ts.
  const guestComm = ticketGuestComm(
    {
      ...ticket,
      guest_update_at:
        ticket.guest_update_at ??
        data.activity.find((a) => a.event_type === "guest_update")?.event_at ??
        null,
    },
    workType?.name ?? null,
  );
  const requiredOpen = steps.filter((s) => s.required && !s.completed);
  const done = steps.filter((s) => s.completed).length;
  const closed = isClosed(ticket.status);
  const reopenPath = reopenPathFor(
    ticket as unknown as ReopenTicketLike,
    role.can("work_orders_internal") && !role.readOnly,
  );
  const checklistActiveGuest = isActiveGuest({
    inHome: occupancy.state === "in_home" || Boolean(ticket.guest_in_residence),
    nextArrival: occupancy.nextArrival ?? null,
  });
  const resv = ticket as { reservation_guest_name?: string | null; reservation_arrival?: string | null; reservation_departure?: string | null };
  const checklistFacts: ChecklistFacts = {
    guest: occupancy.state === "in_home" ? [occupancy.guestName, occupancy.until ? `in home until ${usDate(occupancy.until)}` : "in home"].filter(Boolean).join(", ") : null,
    lockSystem: checklistExtra.data?.lockSystem ?? null,
    reservation: resv.reservation_arrival ? `${resv.reservation_guest_name ?? "Guest"}, ${usDate(resv.reservation_arrival)} to ${resv.reservation_departure ? usDate(resv.reservation_departure) : "?"}` : null,
    lastStay: resv.reservation_departure ? `${resv.reservation_guest_name ?? "Guest"}, left ${usDate(resv.reservation_departure)}` : null,
    nextClean: checklistExtra.data?.nextClean ?? null,
    nextArrival: occupancy.nextArrival ?? null,
  };
  const meta = priorityMeta(ticket.priority);
  // An untouched Notion import shows no clocks, minutes or escalation (register N4, T7).
  // One deadline (Nov 25): reply and start clocks only where a guest is waiting.
  const sla = guestClockView(ticket, visibleClocks(ticket, slaState(ticket)));
  const quietLine = quietImportLine(ticket);
  // The requirement, scoped to this scenario: a porch railing never has to
  // certify every smoke and CO device in the home.
  const requiredEvidence = scopedClosureEvidence(workType?.required_closure_evidence, {
    category: ticket.category,
    workTypeName: workType?.name ?? null,
    text: [ticket.title, ticket.description].filter(Boolean).join(" · "),
  });
  const attachmentRows = (attachments?.files ?? []) as {
    upload_status?: string | null;
    size_bytes?: number | null;
  }[];
  const qualifyingFiles = attachmentRows.filter(
    (f) =>
      (f.upload_status === "stored" || f.upload_status === "uploaded") &&
      Number(f.size_bytes ?? 0) > 0,
  ).length;
  const evidenceNeedsFile = requiresPhotoOrFile(requiredEvidence);
  const evidenceSatisfied = closureEvidenceSatisfied({
    requirement: requiredEvidence,
    text: evidence.trim() || ticket.closure_evidence,
    fileCount: qualifyingFiles,
  });
  // A guest message can only be required when there is a guest to write to.
  const guestPresent = Boolean(
    ticket.guest_in_residence ||
    ticket.guest_name ||
    ticket.guest_contact ||
    ticket.reservation_confirmation ||
    ticket.reservation_guest_name,
  );
  const guestCommsRequired = (workType?.guest_communication_required ?? false) && guestPresent;
  // Readiness is a read of the same gates the close action enforces — no new
  // rules. Anything Resolve already recorded counts as done automatically.
  // These are evaluated by Resolve, never ticked off by hand: each row states
  // whether it is satisfied, needs the coordinator, or is waiting on someone.
  const closureChecklist: {
    label: string;
    done: boolean;
    state: "complete" | "needs_you" | "waiting";
    waitingOn?: string;
    hint?: string;
    action?: string;
    /** Shown even with the close form open; brings the matching control into view. */
    target?: string;
  }[] = [
    ...requiredOpen.map((s) => ({
      label: s.instruction,
      done: false,
      state: "needs_you" as const,
      hint: "A required step on this ticket is still open.",
    })),
    {
      label: "Closing summary",
      done: resolution.trim().length > 0 || Boolean(ticket.resolution_notes),
      state:
        resolution.trim().length > 0 || Boolean(ticket.resolution_notes)
          ? ("complete" as const)
          : ("needs_you" as const),
      hint: "Add what was wrong and what was done.",
      action: "Add summary",
    },
    ...(requiredEvidence
      ? [
          {
            label: requiredEvidence,
            done: evidenceSatisfied,
            state: evidenceSatisfied ? ("complete" as const) : ("needs_you" as const),
            hint: evidenceNeedsFile
              ? `Upload the photo or file this work needs${qualifyingFiles > 0 ? "" : "· nothing is attached yet"}.`
              : "Add the confirmation this work needs.",
            action: "Add evidence",
          },
        ]
      : []),
    ...(guestCommsRequired
      ? [
          {
            label: "Final message to the guest",
            done: finalComms,
            state: finalComms ? ("complete" as const) : ("needs_you" as const),
            hint: "Confirm the closing message when you close.",
            action: "Confirm",
          },
        ]
      : []),
    ...(guestComm.activeCadence
      ? [
          {
            label: "Guest confirmation",
            // A confirmation already recorded on the ticket counts — never ask again.
            done: guestConfirmed || Boolean(ticket.guest_confirmed),
            state: guestConfirmed || ticket.guest_confirmed ? ("complete" as const) : ("needs_you" as const),
            hint: "Turn on Guest confirmed below once the guest tells you it is fixed.",
            action: "Confirm",
            target: "[data-guest-confirmed-toggle]",
          },
        ]
      : []),
  ];
  const closureReady = closureChecklist.every((c) => c.done);
  const remaining = closureChecklist.filter((c) => !c.done).length;

  // Evidence appears when the work actually calls for it — never as an empty
  // upload box on an ordinary ticket.
  const needsEvidence = Boolean(
    requiredEvidence ||
    steps.some((s) => s.photo_required) ||
    branches?.claim ||
    ticket.vendor_name,
  );
  // Derived, never stored: the one thing to do next.
  const nextAction = ticketNextAction({
    status: ticket.status,
    resolved_at: ticket.resolved_at,
    next_review_at: ticket.next_review_at,
    waiting_reason: ticket.waiting_reason,
    acknowledged_at: ticket.acknowledged_at,
    action_started_at: ticket.action_started_at,
    waiting_on: ticket.waiting_on,
    guest_in_residence: ticket.guest_in_residence,
    guest_comm_state: guestComm.commState,
    vendor_name: ticket.vendor_name,
    vendor_status: ticket.vendor_status,
    requiredOpenSteps: requiredOpen.length,
    missingClosureEvidence: Boolean(requiredEvidence) && !evidenceSatisfied,
  });

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
    await qc.invalidateQueries({ queryKey: ["tickets"] });
    await qc.invalidateQueries({ queryKey: ["dashboard"] });
  }

  /**
   * The one place every Ticket action routes through before writing its own
   * effect. "Start working" is no longer a separate click: the first call
   * to log() on a fresh ticket backfills acknowledged_at, action_started_at,
   * ownership and status through ensureTicketActionStarted before recording
   * the action itself, so the audit trail still reads "Acknowledged" →
   * "Work started" → whatever the coordinator actually did.
   */
  async function log(kind: string, body: string, eventType = kind, mentions?: string[]) {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    await ensureTicketActionStarted(ticketId);
    await supabase.from("ticket_activity").insert({
      ticket_id: ticketId,
      author_id: userData.user.id,
      kind,
      event_type: eventType,
      body,
      // Recorded mentions; the database alerts them, the owner and the people involved.
      ...(mentions && mentions.length ? { mentions } : {}),
    });
  }

  /**
   * Every status write in this file goes through the one server-side
   * validator. The browser no longer decides what a legal transition is; it
   * only asks, and shows the refusal when the answer is no.
   */
  async function applyStatus(
    status: string,
    patch: Record<string, unknown> = {},
  ): Promise<false | string> {
    try {
      const result = await setStatusFn({ data: { ticketId, status, patch } });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      // The status the server actually landed on (resolved may auto-close).
      return String(result.status ?? status);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That change could not be saved.");
      return false;
    }
  }

  async function setWaiting() {
    if (!waitReason.trim()) {
      toast.error("Say what you are waiting for.");
      return;
    }
    if (!waitReview) {
      toast.error("Set a review date so this doesn't disappear.");
      return;
    }
    const review = new Date(waitReview);
    if (Number.isNaN(review.getTime()) || review.getTime() <= Date.now()) {
      toast.error("The review time has to be in the future. That is when this comes back to you.");
      return;
    }
    const ok = await applyStatus("waiting", {
      waiting_on: waitOn,
      waiting_reason: waitReason.trim(),
      next_review_at: new Date(waitReview).toISOString(),
    });
    if (!ok) return;
    await log(
      "waiting",
      `Waiting on ${labelFor(WAITING_ON, waitOn)}: ${waitReason.trim()} · review ${usDateTime(waitReview)}`,
      "waiting_set",
    );
    await refresh();
    toast.success("Marked as waiting, with a review date.");
  }

  async function clearWaiting() {
    const ok = await applyStatus("in_progress", {
      waiting_on: null,
      waiting_reason: null,
      next_review_at: null,
    });
    if (!ok) return;
    await log("waiting", "No longer waiting: back in progress.", "waiting_cleared");
    setWaitReason("");
    setWaitReview("");
    await refresh();
  }

  async function toggleStep(stepId: string, instruction: string, completed: boolean) {
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("ticket_steps")
      .update({
        completed,
        completed_at: completed ? new Date().toISOString() : null,
        completed_by: completed ? (userData.user?.id ?? null) : null,
      })
      .eq("id", stepId);
    if (error) {
      toast.error(error.message);
      return;
    }
    await log(
      "step",
      `${completed ? "Completed" : "Reopened"} step: ${instruction}`,
      "step_completed",
    );
    await refresh();
  }

  async function changeStatus(status: string) {
    if (!(await applyStatus(status))) return;
    await log("status", `Status changed to ${labelFor(STATUSES, status)}.`, "status_changed");
    await refresh();
    toast.success("Status updated.");
  }

  /** Archive replaces delete: the ticket leaves lists and counts, its history stays. */
  async function afterArchive() {
    await refresh();
    if (onClose) onClose();
    else void navigate({ to: "/tickets" });
  }

  async function addNote() {
    if (!note.trim()) return;
    await log("note", note.trim(), "note", mentionsInText(note, notePicked, mentionPeople.data ?? []));
    setNote("");
    setNotePicked([]);
    await refresh();
    toast.success("Note added.");
  }

  async function resolveTicket() {
    // A supervisor exception is the only way past a closure gate, and it is recorded.
    const waived = Boolean(ticket.closure_exception_reason);
    // The summary already on file counts. Work sent back for changes keeps the
    // summary it was written with, so nobody has to retype it to close again.
    const summary = (resolution.trim() || String(ticket.resolution_notes ?? "").trim()).trim();
    if (requiredOpen.length > 0 && !waived) {
      toast.error(`${requiredOpen.length} required step(s) still open.`);
      return;
    }
    if (!summary) {
      toast.error("Add a resolution summary. What was wrong and what was done.");
      return;
    }
    if (requiredEvidence && !evidenceSatisfied && !waived) {
      toast.error(
        evidenceNeedsFile
          ? "Attach the photo or file this work requires. A description is not enough."
          : "Add the closure evidence this work requires.",
      );
      return;
    }
    if (guestCommsRequired && !finalComms && !waived) {
      toast.error("Confirm the final message went to the guest.");
      return;
    }
    const confirmed = guestConfirmed || Boolean(ticket.guest_confirmed);
    if (guestComm.activeCadence && !confirmed && !waived) {
      toast.error("Confirm the guest verified the fix before resolving.");
      return;
    }

    const ok = await applyStatus("resolved", {
      outcome_type: outcome,
      resolution_notes: summary,
      closure_evidence: evidence.trim() || null,
      final_communication_sent: finalComms,
      guest_confirmed: confirmed,
      late_reason: visibleClocks(ticket, slaState(ticket)).breached ? "SLA target missed" : null,
      // Finishing the work again puts it back in front of a reviewer; an
      // earlier "changes needed" answer is history, not a standing decision.
      closure_qa_result: "not_reviewed",
    });

    if (!ok) return;
    const heldForReview = ok !== "closed";
    await log(
      "resolved",
      heldForReview
        ? `Resolved as ${labelFor(OUTCOME_TYPES, outcome)}. Closure review is next. ${summary}`
        : `Resolved and closed as ${labelFor(OUTCOME_TYPES, outcome)}. No review required. ${summary}`,
      "resolved",
    );

    setResolution("");
    setEvidence("");
    await refresh();
    toast.success(
      heldForReview
        ? "Resolved: it moves to closure review before it is closed."
        : "Closed: no review is required for this ticket.",
    );
  }

  async function reopen() {
    const ok = await applyStatus("in_progress", {
      resolved_at: null,
      reopen_count: (ticket.reopen_count ?? 0) + 1,
      last_reopened_at: new Date().toISOString(),
    });
    if (!ok) return;
    await log("reopened", "Reopened: the issue was not fully resolved.", "reopened");
    await refresh();
    toast.success("Reopened.");
  }

  /** The guest has told us it is genuinely fixed. */
  async function markVerified(workOnly = false) {
    // Build 16 A3: the Check the finished work step is done once the outcome is recorded.
    const clearStep = (data?.ticket as { next_action?: string | null } | undefined)?.next_action === BREEZEWAY_CHECK_STEP;
    const { error } = await supabase
      .from("tickets")
      .update({ guest_confirmed: true, ...(clearStep ? { next_action: null, next_action_due_at: null } : {}) })
      .eq("id", ticketId);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (workOnly) await log("repair", "Checked the finished work in Breezeway.", "breezeway_work_checked");
    else await log("guest", "Guest confirmed the issue is resolved.", "guest_confirmed");
    await refresh();
    toast.success(workOnly ? "Recorded: the finished work is checked." : "Recorded: the guest confirmed it.");
  }

  /**
   * The repair closed, but it didn't actually fix the issue. Sends the
   * ticket back to the repair stage — never straight to closure — so a new
   * Work Order can be opened; the previous one's history stays on the
   * record untouched.
   */
  async function stillNeedsRepair() {
    const { error } = await supabase
      .from("tickets")
      // Column ships with migration 20260910180000; generated types lag until it is applied.
      .update({
        repair_reported_incomplete_at: new Date().toISOString(),
      } as never)
      .eq("id", ticketId);
    if (error) {
      toast.error(error.message);
      return;
    }
    await log(
      "repair",
      "Guest says the repair did not fix the issue. Reopened for a new Work Order.",
      "repair_reported_incomplete",
    );
    await refresh();
    toast.success("Reopened: open a new Work Order when ready.");
  }

  /* ---------------- where this ticket is in the work ---------------- */
  const repairLinks = (repairState?.links ?? []) as { status: string }[];
  const orders = (workOrders ?? []) as {
    id: string;
    phase: string | null;
    closed_at: string | null;
  }[];
  const liveOrders = orders.filter((o) => o.phase !== "cancelled");
  const bzRepair = breezewayRepairSignal(bzOrders?.linked);
  const repairExists = repairLinks.length > 0 || liveOrders.length > 0 || bzRepair.exists;
  // "Repair complete" never blindly closes the Ticket — it only advances the
  // displayed Current Work stage (below, via ticketStage()) to "verify" then
  // "closure", which still requires guest confirmation, evidence and Final
  // Review exactly as any other Ticket does. See repairIsComplete() for why
  // it's closed_at only, not vendor_completed_at. `repairLinks` (Breezeway-
  // outbound task links) never signals completion here: their status enum
  // (creating/created/synced/error/needs_review/abandoned) has no
  // "completed" value — Breezeway is an execution channel off the Work
  // Order, not a second source of truth for this ticket.
  const repairComplete =
    repairIsComplete({
      vendorStatus: ticket.vendor_status,
      liveOrders,
    }) ||
    (liveOrders.length === 0 && bzRepair.finished);
  // A finished Breezeway work order is checked by the team before the ticket moves on, guest or
  // not (Build 16 A3); "The finished work is checked" records it on the same field.
  const breezewayCheck = liveOrders.length === 0 && bzRepair.finished;
  const verified = breezewayCheck
    ? Boolean(ticket.guest_confirmed)
    : !guestComm.activeCadence || Boolean(ticket.guest_confirmed);
  const rawStage = ticketStage({
    status: ticket.status,
    closed,
    repairExists,
    repairComplete,
    verified,
    requiredOpenSteps: requiredOpen.length,
    repairPossible: repairIsPossible(ticket.category, workType?.name),
    repairReportedIncomplete: Boolean(
      (ticket as { repair_reported_incomplete_at?: string | null }).repair_reported_incomplete_at,
    ),
  });
  // The coordinator can say "this needs no repair" and go straight to finishing.
  const stage = !closed && closeRequested ? "closure" : rawStage === "repair" && closeOpen ? "closure" : rawStage;
  const sections = ticketSections({
    stage,
    entryKind: (ticket as { entry_kind?: string | null }).entry_kind,
    estimatedCost: (ticket as { estimated_cost?: number | null }).estimated_cost,
    workOrderCount: (workOrders ?? []).length,
    vendorName: ticket.vendor_name,
    closed,
  });
  // One active upload path: while an evidence requirement is live the uploader
  // lives in Current Work, and the Evidence tab shows history only.
  const evidenceRequirementActive =
    !closed &&
    ((stage === "verify" && needsEvidence) || (Boolean(requiredEvidence) && !evidenceSatisfied));

  const assigneeName = ticketAssigneeName(ownerId, assignee);
  const propertyName = formatPropertyLabel(ticket.properties).primary;
  const activeBranch = { claim: Boolean(branches?.claim), recovery: Boolean(branches?.recovery) };
  // Whether resolving this ticket will close it outright or send it to a
  // supervisor first — the action's label must say which one actually happens.
  const willNeedFinalReview = finalReviewRequirement({
    priority: ticket.priority,
    category: ticket.category,
    guest_in_residence: ticket.guest_in_residence,
    guest_impact: ticket.guest_impact,
    escalated: Boolean(ticket.escalated_at),
    escalation_level: ticket.escalation_level,
    reopen_count: ticket.reopen_count,
    hasClaim: activeBranch.claim,
    hasRecovery: activeBranch.recovery,
    repairAmount: branches?.repairAmount ?? 0,
    ownerSensitive: Boolean((ticket as Record<string, unknown>)["owner_notified"] || (ticket as Record<string, unknown>)["owner_approval_required"]),
  }).required;
  const resolveActionLabel = willNeedFinalReview ? "Send for review" : "Close ticket";

  // The one Current Action: what to do now, what has to be written down, and
  // what happens the moment it is completed. Derived, never stored.
  // Acknowledge / Start are the one next action; hide the repair prompt until they are done.
  const currentAction = ticketCurrentAction({
    status: ticket.status,
    resolved_at: ticket.resolved_at,
    acknowledged_at: ticket.acknowledged_at,
    action_started_at: ticket.action_started_at,
    waiting_on: ticket.waiting_on,
    waiting_reason: ticket.waiting_reason,
    next_review_at: ticket.next_review_at,
    guest_in_residence: ticket.guest_in_residence,
    guest_confirmed: ticket.guest_confirmed,
    guest_comm_state: guestComm.commState,
    vendor_name: ticket.vendor_name,
    vendor_status: ticket.vendor_status,
    repairActive: repairExists && !repairComplete,
    repairPossible: repairIsPossible(ticket.category, workType?.name) && !repairExists,
    requiredOpenSteps: requiredOpen.length,
    missingClosureEvidence: Boolean(requiredEvidence) && !evidenceSatisfied,
    guestWaiting: guestIsWaiting(ticket),
  });
  const headerAddress =
    [ticket.properties?.address_line1, ticket.properties?.city].filter(Boolean).join(", ") || propertyName || null;
  // Display only: which of Logged / Tell the guest / Fix it / Make it right this ticket is on.
  const tracker = ticketTracker({
    closed: closed || ticket.record_type === "completed_interaction",
    guestInvolved: guestComm.commState !== "not_required",
    commState: guestComm.commState,
    stage,
    status: ticket.status,
    acknowledged: Boolean(ticket.acknowledged_at),
    makeRightOpen:
      Boolean(branches?.makeRightOpen) ||
      (Boolean((ticket as { guest_recovery_needed?: boolean | null }).guest_recovery_needed) && !activeBranch.recovery),
  });
  // The one next step with its due time (register T5, T13): a written step wins.
  const nextStep =
    closed || quietLine
      ? null
      : nextStepView({
          customStep: (ticket as { next_action?: string | null }).next_action ?? null,
          customDueAt: (ticket as { next_action_due_at?: string | null }).next_action_due_at ?? null,
          derivedLabel: (guidedLeads && guidedLeadTitle) || (currentAction?.title ?? null),
          // A parked ticket's next step is due when it comes back to you.
          derivedDueAt: ticket.status === "waiting" ? (ticket.next_review_at ?? null) : doThisNowDueAt({
            commState: guestComm.commState,
            commDueAt: guestComm.commDueAt,
            acknowledged_at: ticket.acknowledged_at,
            action_started_at: ticket.action_started_at,
            response_due_at: guestIsWaiting(ticket) ? (ticket as { response_due_at?: string | null }).response_due_at ?? null : null,
            action_due_at: guestIsWaiting(ticket) ? (ticket as { action_due_at?: string | null }).action_due_at ?? null : null,
            next_guest_update_at: ticket.next_guest_update_at ?? null,
          }),
        });
  // The next step line carries the due time itself, so the corner label stays empty then.
  const doNowDue = closed || quietLine || nextStep
    ? null
    : dueInLabel(
        doThisNowDueAt({
          commState: guestComm.commState,
          commDueAt: guestComm.commDueAt,
          acknowledged_at: ticket.acknowledged_at,
          action_started_at: ticket.action_started_at,
          response_due_at: guestIsWaiting(ticket) ? (ticket as { response_due_at?: string | null }).response_due_at ?? null : null,
          action_due_at: guestIsWaiting(ticket) ? (ticket as { action_due_at?: string | null }).action_due_at ?? null : null,
          next_guest_update_at: ticket.next_guest_update_at ?? null,
        }),
      );
  const firstActionLeads = !closeRequested && (currentAction?.id === "acknowledge" || currentAction?.id === "start_work");
  const canWorkTickets = role.can("work_orders_internal") && !role.readOnly && !role.onboardingOnly;
  const closeReopen = closeReopenState({
    status: ticket.status,
    archived: Boolean(ticket["archived_at"]),
    recordType: ticket.record_type ?? null,
    canWorkTickets,
    onboardingOnly: Boolean(role.onboardingOnly),
    reopenPath,
  });

  // One plain-language sentence: what is happening and what comes next. No stat wall.
  const nextStepLine = closed
    ? ticket.status === "resolved"
      ? "Resolved: waiting on closure review."
      : "Closed and filed."
    : stage === "waiting"
      ? `Waiting on ${labelFor(WAITING_ON, ticket.waiting_on).toLowerCase()}.`
      : stage === "repair_active"
        ? "Field team has it. Watch for completion, then verify."
        : stage === "verify"
          ? "Repair reported complete: confirm with the guest."
          : stage === "steps"
            ? (nextAction?.label ?? "Work the remaining steps.")
            : stage === "repair"
              ? (ticket as { repair_reported_incomplete_at?: string | null })
                  .repair_reported_incomplete_at
                ? "Guest says it's not fixed. Open a new Work Order."
                : "Decide whether this needs a field repair."
              : stage === "closure"
                ? closureReady
                  ? "Everything required is satisfied. Ready to close."
                  : `${remaining} thing${remaining === 1 ? "" : "s"} left before this can close.`
                : "In progress.";

  function priorityTone2(priority: string | null | undefined): StatusTone {
    if (priority === "p1") return "escalated";
    if (priority === "p2") return "waiting";
    return "context";
  }

  const guidance = !closed && (
    <details className="group rounded-lg border border-border bg-card px-3 py-2">
      <summary className="cursor-pointer text-sm text-muted-foreground">
        Why this action? View guidance
      </summary>
      <div className="pt-3">
        <GuidanceCard
          subjectType="ticket"
          subjectId={ticket.id}
          context={{
            objectType: "ticket",
            workTypeName: workType?.name ?? null,
            category: ticket.category ?? null,
            text: [ticket.title, ticket.description].filter(Boolean).join(" · "),
            situationId:
              classifyTicketText([ticket.title, ticket.description].filter(Boolean).join(". "))
                ?.situation.id ?? null,
            priority: (ticket.priority as "p1" | "p2" | "p3" | null) ?? null,
            escalationFlags: sla.escalation ? ["p1_escalated"] : [],
            propertySpecialHandling: [
              ticket.properties?.access_notes,
              ticket.properties?.notes,
            ].filter((v): v is string => Boolean(v && v.trim())),
          }}
          why={[
            meta.summary,
            ...(sla.escalation
              ? [
                  `P1 ticket escalated to ${sla.escalation.who} · ${sla.escalation.minutes} minutes with no action started.`,
                ]
              : []),
            ...(requiredOpen.length > 0
              ? [`${requiredOpen.length} required playbook step(s) still open.`]
              : []),
          ]}
          escalations={
            sla.escalation
              ? [`Already escalated: ${sla.escalation.who} owns the next check-in.`]
              : []
          }
          requiredEvidence={
            requiredEvidence ? [requiredEvidence] : []
          }
          specialHandling={[ticket.properties?.access_notes, ticket.properties?.notes].filter(
            (v): v is string => Boolean(v && v.trim()),
          )}
          vendorEngaged={Boolean(ticket.vendor_name)}
        />
      </div>
    </details>
  );

  // Breezeway dispatch is hidden from the Coordinator flow while live Breezeway
  // dispatch is disabled; Work Orders are the repair path.

  const closureBlock = (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">
          {closureReady ? "Ready to close" : "Before this ticket can close"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {closureReady
            ? "Everything Resolve requires on this ticket is satisfied."
            : `Resolve checks these automatically. ${remaining} still outstanding.`}
        </p>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border text-sm">
        {closureChecklist.map((c, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{c.label}</p>
              {!c.done && c.hint && <p className="text-xs text-muted-foreground">{c.hint}</p>}
            </div>
            {c.state === "complete" ? (
              <StatusBadge tone="resolved">Complete</StatusBadge>
            ) : c.state === "waiting" ? (
              <StatusBadge tone="waiting">{c.waitingOn ?? "Waiting"}</StatusBadge>
            ) : (
              <StatusBadge tone="escalated">Needs you</StatusBadge>
            )}
            {c.state === "needs_you" && c.action && (!closeOpen || c.target) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCloseOpen(true);
                  if (c.target) {
                    setTimeout(() => document.querySelector(c.target!)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
                  }
                }}
              >
                {c.action}
              </Button>
            )}
          </li>
        ))}
      </ul>

      {closeRequested && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          onClick={() => {
            setCloseRequested(false);
            setCloseOpen(false);
          }}
        >
          {CLOSE_REOPEN_COPY.notYet}
        </Button>
      )}
      {!closeOpen ? (
        <Button onClick={() => setCloseOpen(true)} size="lg">
          {closureReady ? resolveActionLabel : "Work through what is missing"}
        </Button>
      ) : (
        <div className="space-y-4 border-t border-border pt-4">
          <div className="space-y-2">
            <Label>Outcome</Label>
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OUTCOME_TYPES.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="closing-summary">What was wrong and what was done</Label>
            <Textarea id="closing-summary" rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
          </div>

          {requiredEvidence && (
            <div className="space-y-2">
              <Label>{requiredEvidence}</Label>
              <Textarea
                rows={2}
                placeholder="Describe or link the evidence (photo, invoice, serial number, vendor confirmation)."
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
              />
              <AttachmentsPanel entityType="ticket" entityId={ticketId} title="Add photos" />
              {evidenceNeedsFile && qualifyingFiles === 0 && (
                <p className="text-sm text-danger">
                  A photo or file is required here. A written description on its own will not close
                  this ticket.
                </p>
              )}
            </div>
          )}

          {guestCommsRequired && (
            <ToggleRow
              title="Final message sent to the guest"
              hint="This work type requires closing the loop in writing."
              checked={finalComms}
              onChange={setFinalComms}
            />
          )}

          {guestComm.activeCadence && !ticket.guest_confirmed && (
            <div data-guest-confirmed-toggle>
            <ToggleRow
              title="Guest confirmed the issue is fully resolved"
              hint="Get it in writing before you check this."
              checked={guestConfirmed || Boolean(ticket.guest_confirmed)}
              onChange={setGuestConfirmed}
            />
            </div>
          )}

          <Button onClick={resolveTicket} size="lg">
            <CheckCircle2 className="size-4" /> {resolveActionLabel}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex items-start gap-6">
      {!inDrawer && <QueueRail
        origin={origin}
        token={token}
        currentId={ticketId}
        to="/tickets/$ticketId"
        paramKey="ticketId"
      />}
      <div className="min-w-0 flex-1 space-y-5">
        {inDrawer ? null : <RecordHeaderNav
          origin={origin}
          token={token}
          current={`Ticket ${ticketHash(ticket)}`}
          recordId={ticketId}
          to="/tickets/$ticketId"
          paramKey="ticketId"
        />}

        {/* ---------------- A. identity & state ---------------- */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="flex min-w-0 gap-3">
            {ticket.property_id && (
              <button type="button" onClick={() => setPropertyOpen(true)} className="shrink-0">
                <PropertyPhoto
                  url={ticket.properties?.primary_photo_url}
                  name={propertyName}
                  className="size-12"
                />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold sm:text-3xl">{ticket.title}</h1>
              <TicketHeaderLine address={headerAddress} occupancy={occupancy} ticketRef={ticketNumber(ticket)} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {isEmailTestTicket(ticket) ? <EmailTestChip /> : null}
                {/* Guided tours (Nov 16): the urgency step points here. */}
                <span className="inline-flex" data-tour="ticket-urgency">
                  <StatusBadge tone={priorityTone2(ticket.priority)}>{meta.short}</StatusBadge>
                </span>
                {/* Due date (Nov 18): shown once the staged Due date change is applied. */}
                {"due_on" in ticket ? (
                  <TicketDueDate
                    ticketId={String(ticket.id)}
                    dueOn={((ticket as { due_on?: string | null }).due_on ?? null)}
                    status={String(ticket.status)}
                    canEdit={!role.readOnly && !closed && !ticket["archived_at"]}
                    locked={Boolean((ticket as { due_locked?: boolean | null }).due_locked)}
                    lockNote={standardFor(guestReady.data?.rows ?? [], { workTypeName: workType?.name ?? null, workTypeId: (ticket as { work_type_id?: string | null }).work_type_id ?? null, priority: ticket.priority })?.lockNote ?? null}
                    canChangeLocked={canChangeLockedDue(role.roles, role.access.seats)}
                    onChanged={refresh}
                  />
                ) : null}
                <OccupancyChip occupancy={occupancy} />
              </div>
            </div>
          </div>
          <MoreActions
            ticket={ticket}
            closed={closed}
            role={role}
            branches={activeBranch}
            onChanged={refresh}
            onStatus={changeStatus}
            onArchived={afterArchive}
          />
        </div>
        {bzRequirements ? (
          <Button asChild size="lg" className="mb-2 min-h-11" data-testid="open-breezeway-requirements">
            <a href={bzRequirements} target="_blank" rel="noreferrer noopener">
              <ExternalLink className="size-4" aria-hidden="true" /> Open Breezeway requirements
            </a>
          </Button>
        ) : null}
        <CloseReopenButtons
          state={closeReopen}
          onClose={() => {
            setCloseRequested(true);
            setCloseOpen(true);
            setTimeout(() => document.querySelector("[data-current-work]")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
          }}
          onReopen={() => {
            if (reopenPath === "resolved") void reopen();
            else if (reopenPath === "closed") setReopenOpen(true);
          }}
        />
        {reopenPath === "closed" && (
          <ReopenTicketDialog
            ticketId={String(ticket.id)}
            open={reopenOpen}
            onOpenChange={setReopenOpen}
            onReopened={async () => {
              await refresh();
            }}
          />
        )}

        {ticket["archived_at"] ? (
          <ArchivedTicketBanner
            ticketId={String(ticket["id"])}
            archivedAt={String(ticket["archived_at"])}
            reason={(ticket["archive_reason"] as string | null) ?? null}
            canRestore={canRestoreTicket(role)}
            onDone={refresh}
          />
        ) : null}

        <NotionImportBlock
          ticket={ticket as unknown as Parameters<typeof NotionImportBlock>[0]["ticket"]}
          canWorkTickets={role.can("work_orders_internal") && !role.readOnly}
          onChanged={refresh}
        />

        {isGuestIssueTicket({
          category: ticket.category as string | null,
          linked_feedback_id: (ticket["linked_feedback_id"] as string | null) ?? null,
          work_type_category: ((ticket["work_types"] as { category?: string | null } | null)?.category) ?? null,
        }) && <CorrectiveCommitments ticketId={String(ticket["id"])} closed={closed} />}


        <div className="space-y-5">
          <div className="space-y-4">
            <StepTracker tracker={tracker} />
            <DoThisNow due={doNowDue}>
              {nextStep && (
                <NextStepCard
                  ticketId={ticketId}
                  view={nextStep}
                  canEdit={canWorkTickets}
                  skip={skipKindFor({ custom: nextStep.custom, guidedStep: guidedLeads ? guidedLeadStep : null })}
                  onChanged={refresh}
                />
              )}
              {quietLine && <p className="text-sm text-muted-foreground">{quietLine}</p>}
              {sla.escalation && (
          <div className="flex items-start gap-3 rounded-lg border border-danger/40 bg-danger/10 p-4">
            <BellRing className="mt-0.5 size-5 shrink-0 text-danger" />
            <div>
              <p className="font-medium text-danger">P1 ticket escalated: {sla.escalation.who}</p>
              <p className="text-sm text-muted-foreground">
                {sla.escalation.minutes} minutes since this came in with no action started.
              </p>
            </div>
          </div>
        )}


              {/* Build 12 (register BN10): the arrival check steps. */}
              {isArrivalCheckTicket(ticket) && <ArrivalCheckPanel ticketId={ticket.id} propertyId={ticket.property_id ?? null} readOnly={role.readOnly} />}
              {typeof ticket["linked_feedback_id"] === "string" && <Button asChild variant="outline" className="min-h-11"><Link to="/routines/guest-review/$reviewId" params={{ reviewId: ticket["linked_feedback_id"] }}>Open guest review</Link></Button>}
              {(ticket as { guest_feedback_id?: string | null }).guest_feedback_id && (
                <div className="mt-2">
                  <GuestFeedbackFollowUpPanel
                    feedbackId={(ticket as { guest_feedback_id: string }).guest_feedback_id}
                    readOnly={role.readOnly}
                  />
                </div>
              )}
              {pinnedChecklistId && (
                <div className="mt-1">
                  <ChecklistStepCard
                    ticketId={ticketId}
                    playbookId={pinnedChecklistId}
                    activeGuest={checklistActiveGuest}
                    facts={checklistFacts}
                    readOnly={role.readOnly || closed}
                    canEditDone={canWorkTickets && !closed && !ticket["archived_at"]}
                    log={log}
                    onChanged={refresh}
                    onAction={(action) => {
                      const scrollTo = (sel: string) => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "start" });
                      if (action === "refund") { setRefundSignal((n) => n + 1); scrollTo("[data-testid=make-it-right]"); }
                      else if (action === "claim") scrollTo("[data-ticket-claim]");
                      else if (action === "fix_flow" || action === "work_order") { setChecklistTools(true); setTimeout(() => scrollTo("[data-checklist-tools]"), 50); }
                      else if (action === "close") setCloseOpen(true);
                      else if (action === "escalate") { setWaitOn("supervisor"); toast.message("Use Waiting on someone? to send this to the Supervisor with a reason."); }
                      else if (action === "follow_up") void navigate({ to: "/tickets/new", search: { from: `ticket:${ticketId}` } as never });
                      else if (action === "purchase") void navigate({ to: "/finance" });
                      else if (action === "calendar_block") toast.message("Block the dates in OwnerRez, then let the owner know.");
                    }}
                  />
                  {!checklistTools && (
                    <Button variant="ghost" size="sm" className="mt-2 text-muted-foreground" onClick={() => setChecklistTools(true)}>
                      Show vendor and work order tools
                    </Button>
                  )}
                </div>
              )}
              <div className="mt-2" data-checklist-tools hidden={Boolean(pinnedChecklistId) && !checklistTools}>
                <GuidedTicketPanel
                  ticket={{
                    ...(ticket as unknown as GuidedTicket),
                    // Guest updates recorded before the guided fields existed still count.
                    guest_update_at:
                      ticket.guest_update_at ??
                      data.activity.find((a) => a.event_type === "guest_update")?.event_at ??
                      null,
                    active_stay: guestComm.activeCadence,
                  }}
                  onLeadChange={setGuidedLeads}
                  vendorFollowUp={
                    liveOrders
                      .filter((o) => !o.closed_at)
                      .map((o) => commitmentStatus(o as never).action)
                      .find(Boolean) ?? null
                  }
                  onVendorChosenForWorkOrder={
                    role.can("work_orders_internal") && liveOrders.some((o) => !o.closed_at)
                      ? async (vendor) => {
                          const wo = liveOrders.find((o) => !o.closed_at)!;
                          const { data: existing } = await supabase.from("work_order_vendor_candidates").select("id")
                            .eq("work_order_id", wo.id).eq("vendor_org_id", vendor.id).in("status", ["candidate", "contacted", "accepted"]).limit(1);
                          if (!existing?.length) {
                            const { error } = await supabase.from("work_order_vendor_candidates").insert({
                              work_order_id: wo.id, vendor_org_id: vendor.id, vendor_name: vendor.name, choice: "primary", is_demo: ticket.is_demo ?? false,
                            });
                            if (error) throw error;
                          }
                          requestFindVendorFocus(wo.id);
                          setOpenWorkOrderId(wo.id);
                        }
                      : undefined
                  }
                  openWorkOrderPanel={
                    role.can("work_orders_internal") ? (
                      <TicketWorkOrderPanel
                        ticket={ticket}
                        propertyName={propertyName}
                        openWorkOrderId={openWorkOrderId}
                        onOpenWorkOrderIdChange={setOpenWorkOrderId}
                      />
                    ) : null
                  }
                  closed={closed}
                  market={(ticket.properties as { market?: string | null } | null)?.market ?? null}
                  openWorkOrders={liveOrders.filter((o) => !o.closed_at).length}
                  completeWorkOrders={liveOrders.filter((o) => o.closed_at).length}
                  requiredOpenSteps={requiredOpen.length}
                  missingEvidence={Boolean(requiredEvidence) && !evidenceSatisfied}
                  readOnly={role.readOnly}
                  log={log}
                  onChanged={refresh}
                  workOrderPanel={(vendor) =>
                    role.can("work_orders_internal") ? (
                      <TicketWorkOrderPanel
                        ticket={{ ...ticket, selected_vendor: vendor }}
                        propertyName={propertyName}
                        openWorkOrderId={openWorkOrderId}
                        onOpenWorkOrderIdChange={setOpenWorkOrderId}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">Ask a coordinator with Work Order access to open it.</p>
                    )
                  }
                >
                  {currentAction && !(stage === "verify" && currentAction.id === "guest_update") && !hidesQuietAction(ticket, currentAction.id) ? (
                <div className="mt-2">
                  <CurrentActionCard
                    ticketId={ticketId}
                    action={currentAction}
                    readOnly={role.readOnly}
                    onDone={refresh}
                    onHandoff={(target: string) => {
                      if (target === "closure") setCloseOpen(true);
                      document
                        .getElementById("current-work-detail")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  />
                </div>
                  ) : null}
                </GuidedTicketPanel>
              </div>

              <div id="current-work-detail" />
              {(guidedLeads && !closeRequested) || firstActionLeads ? null : (<>

              {stage === "waiting" && (
                <div className="mt-2 space-y-3">
                  <h2 className="flex items-center gap-2 text-xl font-semibold">
                    <PauseCircle className="size-5" /> Waiting on{" "}
                    {labelFor(WAITING_ON, ticket.waiting_on).toLowerCase()}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {ticket.waiting_reason}
                    {ticket.next_review_at
                      ? ` · comes back to you ${usDateTime(ticket.next_review_at)}`
                      : ""}
                  </p>
                  {ticket.next_review_at && guestIsWaiting(ticket) && (
                    <p className="text-sm text-muted-foreground" data-testid="waiting-paused">
                      The response timer is paused until then.
                    </p>
                  )}
                  <Button size="lg" className="min-h-11" onClick={clearWaiting}>
                    Pick it back up
                  </Button>
                </div>
              )}

              {stage === "repair_active" && (
                <div className="mt-2 space-y-3">
                  <h2 className="text-xl font-semibold">Waiting on the repair</h2>
                  <p className="text-sm text-muted-foreground">
                    The field team has this. Watch for completion, then verify it.
                  </p>
                  {role.can("work_orders_internal") ? (
                    <TicketWorkOrderPanel
                      ticket={ticket}
                      propertyName={propertyName}
                      openWorkOrderId={openWorkOrderId}
                      onOpenWorkOrderIdChange={setOpenWorkOrderId}
                    />
                  ) : null}
                </div>
              )}

              {stage === "verify" && (
                <div className="mt-2 space-y-3">
                  <h2 className="text-xl font-semibold">Verify the outcome</h2>
                  <p className="text-sm text-muted-foreground">
                    {breezewayCheck && !guestComm.activeCadence
                      ? "Breezeway says the work is finished. Check the finished work."
                      : "The repair is reported complete. Contact the guest and confirm it is genuinely fixed."}
                  </p>
                  {role.can("work_orders_internal") ? (
                    <TicketWorkOrderPanel
                      ticket={ticket}
                      propertyName={propertyName}
                      openWorkOrderId={openWorkOrderId}
                      onOpenWorkOrderIdChange={setOpenWorkOrderId}
                    />
                  ) : null}
                  {needsEvidence && (
                    <AttachmentsPanel
                      entityType="ticket"
                      entityId={ticketId}
                      title="Add completion evidence"
                    />
                  )}
                  <div className="flex flex-wrap gap-2">
                    {breezewayCheck && !guestComm.activeCadence ? (
                      <Button size="lg" onClick={() => void markVerified(true)}>
                        The finished work is checked
                      </Button>
                    ) : (
                      <Button size="lg" onClick={() => void markVerified()}>
                        Guest confirmed it is fixed
                      </Button>
                    )}
                    <Button size="lg" variant="outline" onClick={stillNeedsRepair}>
                      Still needs repair
                    </Button>
                  </div>
                </div>
              )}

              {stage === "steps" && (
                <div className="mt-2 space-y-3">
                  <h2 className="text-xl font-semibold">{nextAction?.label ?? "Work the steps"}</h2>
                  <p className="text-sm text-muted-foreground">
                    {done} of {steps.length} done · {requiredOpen.length} required step
                    {requiredOpen.length === 1 ? "" : "s"} left
                  </p>
                  <div className="space-y-2">
                    {steps.map((s) => (
                      <div
                        key={s.id}
                        className={`flex gap-3 rounded-lg border bg-card p-3 ${
                          s.completed ? "border-success/30 bg-success/5" : "border-border"
                        }`}
                      >
                        <Checkbox
                          checked={s.completed}
                          onCheckedChange={(v) => toggleStep(s.id, s.instruction, v === true)}
                          className="mt-1"
                        />
                        <div className="min-w-0 space-y-1">
                          <p
                            className={`text-sm font-medium ${s.completed ? "text-muted-foreground line-through" : ""}`}
                          >
                            {s.instruction}
                          </p>
                          {s.detail && <p className="text-sm text-muted-foreground">{s.detail}</p>}
                          <div className="flex flex-wrap gap-2 pt-1">
                            {s.required && (
                              <Badge variant="outline" className="text-xs">
                                Required
                              </Badge>
                            )}
                            {s.photo_required && (
                              <Badge variant="outline" className="gap-1 text-xs">
                                <Camera className="size-3" /> Photo proof
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {steps.some((s) => s.photo_required && !s.completed) && (
                    <AttachmentsPanel
                      entityType="ticket"
                      entityId={ticketId}
                      title="Add the photo this step needs"
                    />
                  )}
                </div>
              )}

              {stage === "repair" && (
                <div className="mt-2 space-y-3">
                  <h2 className="text-xl font-semibold">Does this need a field repair?</h2>
                  <p className="text-sm text-muted-foreground">
                    {flags.enabled("internal_work_orders")
                      ? "Opening a Work Order is how Resolve tracks the repair. Cost, approval and vendor. Sending it to a field team is a later, optional step."
                      : "Repairs are tracked in Breezeway. Link the Breezeway work order so this ticket shows its status."}
                  </p>
                  {role.can("work_orders_internal") ? (
                    <>
                      <TicketWorkOrderPanel
                        ticket={ticket}
                        propertyName={propertyName}
                        openWorkOrderId={openWorkOrderId}
                        onOpenWorkOrderIdChange={setOpenWorkOrderId}
                      />
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">Ask a coordinator with Work Order access to open it.</p>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setCloseOpen(true)}>
                    No repair needed: finish this ticket
                  </Button>
                </div>
              )}

              {stage === "closure" && <div className="mt-2">{closureBlock}</div>}

              {stage === "closed" && (
                <div className="mt-2 space-y-3">
                  {showCelebrate ? (
                    <Celebrate
                      title={
                        ticket.status === "resolved" ? "Work is finished" : "This ticket is closed"
                      }
                    >
                      {ticket.resolution_notes ?? "Nice work."}
                    </Celebrate>
                  ) : (
                    <>
                      <h2 className="text-xl font-semibold">
                        {ticket.status === "resolved"
                          ? "Work is finished"
                          : "This ticket is closed"}
                      </h2>
                      {ticket.resolution_notes && (
                        <p className="text-sm text-muted-foreground">{ticket.resolution_notes}</p>
                      )}
                    </>
                  )}
                  {ticket.status === "resolved" && (
                    <FinalReviewPanel
                      ticketId={String(ticket["id"])}
                      result={ticket["closure_qa_result"] as string | null}
                      note={ticket["final_review_note"] as string | null}
                      facts={{
                        priority: ticket["priority"] as string,
                        category: ticket["category"] as string,
                        guest_in_residence: ticket["guest_in_residence"] as boolean,
                        guest_impact: ticket["guest_impact"] as string,
                        escalated: Boolean(ticket["escalated_at"]),
                        escalation_level: ticket["escalation_level"] as string,
                        reopen_count: ticket["reopen_count"] as number,
                        hasClaim: activeBranch.claim,
                        hasRecovery: activeBranch.recovery,
                        repairAmount: branches?.repairAmount ?? 0,
                        ownerSensitive: Boolean(
                          (ticket as Record<string, unknown>)["owner_notified"] || (ticket as Record<string, unknown>)["owner_approval_required"],
                        ),
                      }}
                    />
                  )}
                  {/* Reopen lives only in the header (register T12); the older button here is gone. */}
                </div>
              )}

              {/* Special Handling belongs with the decision, never as page furniture. */}
              {(stage === "repair" || stage === "repair_active" || stage === "steps") && (
                <div className="mt-4">
                  <SpecialHandlingNotice propertyId={ticket.property_id} moment="maintenance" />
                </div>
              )}

              </>)}
              {!closed && stage !== "waiting" && (
                <div className="mt-3">
                  <WaitingControl
                    waitOn={waitOn}
                    setWaitOn={setWaitOn}
                    waitReason={waitReason}
                    setWaitReason={setWaitReason}
                    waitReview={waitReview}
                    setWaitReview={setWaitReview}
                    onPark={setWaiting}
                  />
                </div>
              )}
            </DoThisNow>

            {guidance}

            {(ticket as { entry_kind?: string | null }).entry_kind !== "activity" && ticket.record_type !== "completed_interaction" && (
              <TicketRecoveryPanel ticket={ticket} openSignal={refundSignal} />
            )}
            {claimStepsAvailable(activeBranch.claim, ticket) ? (
              <div data-ticket-claim><TicketClaimPanel ticket={ticket} /></div>
            ) : (
              (ticket as { entry_kind?: string | null }).entry_kind !== "activity" &&
              ticket.record_type !== "completed_interaction" && <ClaimRelatedPrompt ticket={ticket} />
            )}

            <section aria-label="Details" className="space-y-2">
              <h2 className="eyebrow text-muted-foreground">Details</h2>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-activity">
                <summary className="cursor-pointer py-1 font-medium">Activity</summary>
                <div className="space-y-4 pt-3">

            <div className="space-y-2">
              <MentionTextarea
                rows={3}
                placeholder="Add an update: who you called, what the vendor found, what the guest said…"
                value={note}
                onChange={setNote}
                picked={notePicked}
                onPickedChange={setNotePicked}
              />
              <Button onClick={addNote} size="sm" variant="secondary" className="min-h-11">
                Add an update
              </Button>
            </div>
            <div className="max-h-96 overflow-y-auto border-t border-border pt-2">
              <ActivityList
                events={activity.map((a) => ({
                  id: a.id,
                  kind: activityKindFor(a.kind, a.event_type, a.body),
                  label: (
                    <>
                      {humanizeHistoryText(cleanNotionText(a.body))}{" "}
                      <span className="text-muted-foreground"> · {activityAuthorLabel(a as { external_author_name?: string | null; author?: { full_name?: string | null; email?: string | null } | null })}
                      </span>
                    </>
                  ),
                  when: relativeTime(a.event_at ?? a.created_at),
                }))}
                emptyLabel="No activity yet."
              />
            </div>
          
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-occupancy">
                <summary className="cursor-pointer py-1 font-medium">Occupancy and guest impact</summary>
                <div className="space-y-4 pt-3">
<OccupancyGuestPanel
              ticket={ticket as Parameters<typeof OccupancyGuestPanel>[0]["ticket"]}
              workTypeName={workType?.name ?? null}
              readOnly={role.readOnly}
              onChanged={refresh}
            />
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-owner">
                <summary className="cursor-pointer py-1 font-medium">Owner</summary>
                <div className="space-y-4 pt-3">
<TicketOwnerBox
              ticketId={ticketId}
              onWorkOrders={() => (document.querySelector('[data-ticket-work-orders]') ?? document.querySelector('[data-current-work]'))?.scrollIntoView({behavior:'smooth'})}
              ticket={ticket as Parameters<typeof TicketOwnerBox>[0]["ticket"]}
              workOrderCosts={((workOrders ?? []) as { quote_amount?: number | null; approved_amount?: number | null; actual_cost?: number | null }[]).flatMap((o) => [o.quote_amount, o.approved_amount, o.actual_cost])}
            />
{role.isStaff && ticket.property_id ? <SentToOwner propertyId={ticket.property_id} ticketId={ticketId} onWorkOrders={()=>(document.querySelector('[data-ticket-work-orders]')??document.querySelector('[data-current-work]'))?.scrollIntoView({behavior:'smooth'})}/> : null}
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-about">
                <summary className="cursor-pointer py-1 font-medium">About this ticket</summary>
                <div className="space-y-4 pt-3">
                <div className="flex flex-wrap items-center gap-2" data-testid="ticket-about-chips">
                  {ticket.record_type === "completed_interaction" && <StatusBadge tone="context">Completed interaction</StatusBadge>}
                  <StatusBadge tone={ticketTone(ticket.status)}>{labelFor(STATUSES, ticket.status)}</StatusBadge>
                  {(ticket as { work_types?: { name?: string | null } | null }).work_types?.name && (
                    <span className="text-sm text-muted-foreground" data-testid="about-work-type">
                      Work type: {(ticket as { work_types: { name: string } }).work_types.name}
                    </span>
                  )}
                  {guestComm.impact === "yes" && <StatusBadge tone="brand">Affects active stay</StatusBadge>}
                  {notionBadge(ticket) && <StatusBadge tone="context">{notionBadge(ticket)}</StatusBadge>}
                  {isImportHeld(ticket as unknown as { import_hold?: string | null }) && (
                    <StatusBadge tone="waiting">{IMPORT_HOLD_LABELS[(ticket as unknown as { import_hold: ImportHold }).import_hold]}</StatusBadge>
                  )}
                  {ticket.property_id && (
                    <button type="button" onClick={() => setPropertyOpen(true)} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-sm font-medium transition-colors hover:bg-secondary">
                      <Building2 className="size-3.5" aria-hidden="true" />
                      {propertyName}
                    </button>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{nextStepLine}</p>
<Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Context</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {!closed && ticket.record_type !== "completed_interaction" && (
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Response
                    </p>
                    <div className="flex flex-wrap gap-x-3">
                      {quietLine ? <span className="text-muted-foreground">{quietLine}</span> : null}
                      <ClockText state={sla.response} />
                      <ClockText state={sla.action} />
                    </div>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">Assigned to</span>
                  {showsAssignee(ticket) ? (
                    <PersonChip userId={ownerId} name={assigneeName} size="xs" />
                  ) : (
                    <span className="text-muted-foreground">No assignee</span>
                  )}
                </div>
                <Field label="Priority" value={meta.short} />
                {ticket.entry_kind && (
                  <Field
                    label="Recorded as"
                    value={ticket.entry_kind === "maintenance" ? `Maintenance${ticket.maintenance_category ? ` · ${labelOf(MAINTENANCE_CATEGORIES, ticket.maintenance_category)}` : ""}` : "Ops Ticket"}
                  />
                )}
                {ticket.entry_kind === "maintenance" && ticket.estimated_cost != null && (
                  <Field label="Estimated cost" value={`$${Number(ticket.estimated_cost).toLocaleString("en-US")}`} />
                )}
                {insuranceFlagged(ticket.insurance_risk) && (
                  <Chip className={stateChip(ticket.insurance_risk === "yes" ? "blocked" : "waiting")}>
                    {insuranceRiskLabel(ticket.insurance_risk)} · supervisor visibility
                  </Chip>
                )}
                <Field
                  label="Type"
                  value={workType?.name ?? labelFor(CATEGORIES, ticket.category)}
                />
                <Field label="Received" value={relativeTime(ticket.reported_at)} />
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted-foreground">Property</span>
                  <button
                    type="button"
                    onClick={() => setPropertyOpen(true)}
                    className="truncate text-right font-medium text-primary hover:underline"
                  >
                    {propertyName}
                  </button>
                </div>
              </CardContent>
            </Card>
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-more">
                <summary className="cursor-pointer py-1 font-medium">Reservation, costs and vendor</summary>
                <div className="space-y-4 pt-3">

            {hiddenSectionCount(sections) > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm">
                <span className="text-muted-foreground">
                  {showAllDetails
                    ? "Showing every section, including ones this ticket does not need yet."
                    : "Costs and vendor sections appear when this ticket needs them."}
                </span>
                <Button variant="outline" size="sm" onClick={() => setShowAllDetails((v) => !v)}>
                  {showAllDetails ? "Show only what this ticket needs" : "Show all details"}
                </Button>
              </div>
            )}
            {role.isStaff && (showAllDetails || sections.costs) && <ExpensesCard propertyId={ticket.property_id} linkType="ticket" targetId={ticketId} />}
            {role.can("work_orders_internal") &&
              (!ticket.entry_kind ||
                ownerSectionRelevant(ticket, ((workOrders ?? []) as { quote_amount?: number | null; approved_amount?: number | null }[]).flatMap((o) => [o.quote_amount, o.approved_amount])).relevant) && (
              <TicketOwnerUpdatePanel key={ticket.id} ticketId={ticket.id} />
            )}
            <div className="space-y-3 text-sm">
              <Field
                label="Address"
                value={
                  [ticket.properties?.address_line1, ticket.properties?.city]
                    .filter(Boolean)
                    .join(", ") || "None"
                }
              />
              <Field label="Acknowledged" value={relativeTime(ticket.acknowledged_at)} />
              <Field label="Action started" value={relativeTime(ticket.action_started_at)} />
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-muted-foreground">Vendor</span>
                <span className="flex items-center gap-2 text-right font-medium">
                  {ticket.vendor_name ?? "Not set"}
                  {ticket.vendor_name && ticket.vendor_status && (
                    <StatusBadge tone={vendorStatusTone(ticket.vendor_status)}>
                      {labelFor(
                        [
                          { value: "dispatched", label: "Dispatched" },
                          { value: "in_progress", label: "In progress" },
                          { value: "completed", label: "Completed" },
                        ],
                        ticket.vendor_status,
                      )}
                    </StatusBadge>
                  )}
                </span>
              </div>
              {ticket.priority_override_reason && (
                <Field label="Priority override" value={ticket.priority_override_reason} />
              )}
              {ticket.description && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    Description
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">
                    {ticket.external_source === "notion" ? parseNotionBlock(ticket.description).body : ticket.description}
                  </p>
                </div>
              )}
              {ticket.closure_evidence && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Evidence</p>
                  <p className="mt-1 whitespace-pre-wrap">{ticket.closure_evidence}</p>
                </div>
              )}
            </div>

            <details open={showAllDetails || undefined} className="group rounded-lg border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer font-medium text-muted-foreground">
                More about this ticket
              </summary>
              <div className="mt-3 space-y-4 border-t border-border pt-3">
                <OutlookSourceCard entityType="ticket" entityId={ticketId} />
                <details className="rounded-lg border border-border px-3 py-2 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">
                    Reservation snapshot from when this ticket opened
                  </summary>
                  <div className="pt-3">
                    <ReservationContextPanel
                      ticket={ticket}
                      ownerRezPropertyId={ticket.properties?.ownerrez_property_id ?? null}
                    />
                  </div>
                </details>
                {ticket.vendor_user_id && ticket.vendor_status === "completed" && (
                  <VendorRatingPanel ticketId={ticket.id} priority={ticket.priority ?? null} />
                )}
                {ticket.vendor_user_id && <VisitLogPanel ticketId={ticket.id} />}
                {/* Shown as the primary action in Current Work during repair,
                    repair_active and verify above; here it's reference only,
                    once all of those stages have passed. */}
                {role.can("work_orders_internal") &&
                  (showAllDetails || sections.vendor) &&
                  stage !== "repair" &&
                  stage !== "repair_active" &&
                  stage !== "verify" && (
                    <TicketWorkOrderPanel
                      ticket={ticket}
                      propertyName={propertyName}
                      openWorkOrderId={openWorkOrderId}
                      onOpenWorkOrderIdChange={setOpenWorkOrderId}
                    />
                  )}
              </div>
            </details>
          
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-history">
                <summary className="cursor-pointer py-1 font-medium">Property history</summary>
                <div className="space-y-4 pt-3">

            <PropertyHistoryList
              history={(history ?? []) as PropertyHistoryRow[]}
              categoryKey={historyCategoryKey}
              categoryLabel={historyCategoryLabel}
            />
          
                </div>
              </details>
              <details className="group rounded-lg border border-border bg-card px-3 py-2" data-testid="details-evidence">
                <summary className="cursor-pointer py-1 font-medium">Evidence</summary>
                <div className="space-y-4 pt-3">

            <AttachmentsPanel
              entityType="ticket"
              entityId={ticketId}
              title="Evidence on file"
              readOnly={evidenceRequirementActive}
              {...(evidenceRequirementActive
                ? {
                    description:
                      "An upload is required for the current step. Add it in Current Work so Resolve credits the requirement.",
                  }
                : {})}
            />
          
                </div>
              </details>
            </section>
          </div>
        </div>


        <PropertyContextDrawer
          propertyId={ticket.property_id}
          open={propertyOpen}
          onOpenChange={setPropertyOpen}
          originToken={token}
        />
      </div>
    </div>
  );
}

/**
 * Everything that is not the current work: assignment, handoff, the lanes that
 * are not open yet, and supervisor corrections. One home, out of the way.
 */
function MoreActions({
  ticket,
  closed,
  role,
  branches,
  onChanged,
  onStatus,
  onArchived,
}: {
  ticket: Record<string, unknown> & { id: string; status: string; record_type?: string | null };
  closed: boolean;
  role: ReturnType<typeof useRole>;
  branches: { claim: boolean; recovery: boolean };
  onChanged: () => Promise<void> | void;
  onStatus: (status: string) => void;
  onArchived: () => Promise<void> | void;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          More
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>More actions</SheetTitle>
          <SheetDescription>
            Assignment, reassignment, escalation and the lanes that are not open.
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-8">
          <div className="rounded-lg border border-border/60 p-4">
            <h3 className="font-medium">Email someone about this</h3>
            <p className="mb-3 mt-1 text-sm text-muted-foreground">
              Guest, homeowner or vendor, from the shared inbox, with the details filled in.
            </p>
            <EmailComposer context="ticket" recordId={String(ticket["id"])} />
          </div>
          <TicketPriorityPanel
            ticketId={String(ticket["id"])}
            priority={(ticket["priority"] as string | null) ?? null}
            suggestedPriority={(ticket["suggested_priority"] as string | null) ?? null}
            overrideReason={(ticket["priority_override_reason"] as string | null) ?? null}
            canChange={role.isSupervisor && !role.readOnly}
            disabled={closed}
            onChanged={() => void onChanged()}
          />
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          <MatterOwnershipPanel ticket={ticket as any} closed={closed} onChanged={onChanged} />

          {!closed && (
            <div className="rounded-lg border border-border/60 p-4">
              <h3 className="font-medium">Stuck on a decision?</h3>
              <p className="mb-3 mt-1 text-sm text-muted-foreground">
                Escalating asks for a decision. You keep the ticket unless the person answering
                takes it.
              </p>
              <EscalationPanel ticketId={String(ticket["id"])} />
            </div>
          )}
          {ticket.record_type !== "completed_interaction" && (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <HandoffPanel ticket={ticket as any} closed={closed} onChanged={onChanged} />
          )}

          {/* Only shows when this property belongs to an Active Owner program. */}
          <OwnerParticipationOffer source="operations" sourceId={String(ticket["id"])} />
          {!branches.claim && (
            <IncidentBranch
              open={false}
              label="Recover the cost"
              hint="Damage, deposit or a channel claim on the same incident."
            >
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              <TicketClaimPanel ticket={ticket as any} />
            </IncidentBranch>
          )}
          {role.isSupervisor && (
            <div className="space-y-1.5 border-t border-border pt-4">
              <Label className="text-xs text-muted-foreground">Status (supervisor)</Label>
              <Select value={ticket.status} onValueChange={onStatus} disabled={closed}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {closed && (
                // Reopening has one home: Reopen ticket at the top of the ticket (Build 9 E2).
                <p className="text-xs text-muted-foreground">
                  This ticket is closed. Use Reopen ticket at the top to put it back into work.
                </p>
              )}
            </div>
          )}
          {canArchiveTicket({ isSupervisor: role.isSupervisor, supervisorRole: false }) && !ticket["archived_at"] && (
            <div className="space-y-2 border-t border-border pt-4">
              <Label className="text-xs text-muted-foreground">Archive</Label>
              <ArchiveTicketButton
                ticketId={String(ticket["id"])}
                ticketRef={ticketNumber({ ref: typeof ticket["ref"] === "number" || typeof ticket["ref"] === "string" ? ticket["ref"] : null, created_at: typeof ticket["created_at"] === "string" ? ticket["created_at"] : null })}
                onDone={() => void onArchived()}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Response timing as one quiet line of context, coloured only when it matters. */
function ClockText({ state }: { state: ReturnType<typeof slaState>["response"] }) {
  if (!state) return null;
  const tone = state.breached
    ? "text-danger font-medium"
    : state.met
      ? "text-success"
      : "text-muted-foreground";
  return <span className={tone}>{state.label}</span>;
}

/** Parking a ticket is focused work — it opens over the ticket, never in it. */
function WaitingControl({
  waitOn,
  setWaitOn,
  waitReason,
  setWaitReason,
  waitReview,
  setWaitReview,
  onPark,
}: {
  waitOn: string;
  setWaitOn: (v: string) => void;
  waitReason: string;
  setWaitReason: (v: string) => void;
  waitReview: string;
  setWaitReview: (v: string) => void;
  onPark: () => void;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <PauseCircle className="size-4" /> Waiting on someone?
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Park this and remind me</SheetTitle>
          <SheetDescription>It comes back to you at the time you set.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-6">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Who are we waiting on?</Label>
            <Select value={waitOn} onValueChange={setWaitOn}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAITING_ON.map((w) => (
                  <SelectItem key={w.value} value={w.value}>
                    {w.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">What are we waiting for?</Label>
            <Input
              placeholder="e.g. vendor confirming a Thursday window"
              value={waitReason}
              onChange={(e) => setWaitReason(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bring it back to me</Label>
            <Input
              type="datetime-local"
              value={waitReview}
              onChange={(e) => setWaitReview(e.target.value)}
            />
          </div>
          <Button variant="secondary" onClick={onPark} className="w-full">
            Park this and remind me
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ToggleRow({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border p-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch aria-label={title} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One incident, several lanes                                         */
/* ------------------------------------------------------------------ */

/**
 * Which lane a piece of history belongs to, read from what was recorded.
 * The order of the incident never changes — only the label beside it.
 */
type Lane = "repair" | "claim" | "guest";

function laneOf(kind: string | null, eventType: string | null, body: string | null): Lane {
  const text = `${kind ?? ""} ${eventType ?? ""} ${body ?? ""}`.toLowerCase();
  if (text.includes("claim") || text.includes("deposit") || text.includes("aircover"))
    return "claim";
  if (
    text.includes("guest") ||
    text.includes("recovery") ||
    text.includes("refund") ||
    text.includes("credit") ||
    text.includes("compensat")
  )
    return "guest";
  return "repair";
}

/** Which Activity List icon/colour a logged event gets. */
function activityKindFor(
  kind: string | null,
  eventType: string | null,
  body: string | null,
): ActivityKind {
  if (kind === "note") return "note";
  if (
    kind === "resolved" ||
    (eventType === "status_changed" && body?.toLowerCase().includes("closed"))
  )
    return "completed";
  if (kind === "waiting") return "waiting";
  const text = `${kind ?? ""} ${eventType ?? ""}`.toLowerCase();
  if (text.includes("escalat")) return "escalation";
  const lane = laneOf(kind, eventType, body);
  if (lane === "claim") return "approval";
  if (lane === "guest") return "owner";
  return "repair";
}

/** Plain-language vendor status → the shared status vocabulary. */
function vendorStatusTone(status: string | null | undefined): StatusTone {
  if (status === "completed") return "resolved";
  if (status === "dispatched") return "waiting";
  return "progress";
}

/** An inactive lane is one quiet line until somebody opens it. */
function IncidentBranch({
  open,
  label,
  hint,
  children,
}: {
  open: boolean;
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  if (open) return <>{children}</>;
  // The lane is not in play yet: starting it is focused work that opens over
  // the ticket, never a long form pushed into the ticket's vertical flow.
  return (
    <>
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className="w-full rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:bg-secondary/60"
      >
        <span className="text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </button>
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
            <SheetDescription>{hint}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">{children}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
