import { linkTicketBreezewayOrderFn } from "@/lib/breezeway-bridge.functions";
import { formatPropertyLabel, matchesPropertySearch } from "@/lib/property-label";
import { useGuestReadyStandards } from "@/hooks/useGuestReadyStandards";
import { dueForNewTicket, standardFor } from "@/lib/guest-ready-standards";
import { centralToday, dueDateLabel } from "@/lib/ticket-due-date";
import { Checkbox } from "@/components/ui/checkbox";
import {
  guestInResidenceFor,
  isPostStayFeedback,
  suggestActiveStayImpact,
  suggestGuestComm,
  type IssueRelation,
  type Occupancy,
} from "@/lib/guest-impact";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { captureTicketReservation, getPropertyStay } from "@/lib/ownerrez.functions";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Lock, Mic, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BreezewayAssigneePicker } from "@/components/operations/BreezewayAssigneePicker";
import { OperationsPriority } from "@/components/operations/TeamBQueue";
import { useTemplateInstructions } from "@/components/onboarding/useTemplateInstructions";
import { breezewayCreationOptions, createBreezewayOutboundTask } from "@/lib/breezeway-outbound.functions";
import { saveGuestReviewAction } from "@/lib/record-routine.functions";
import { reviewTicketDescription } from "@/lib/guest-review-steps";
import { newTicketProblem, teamBTicketDue, teamBType } from "@/lib/team-b-new-ticket";
import { NEW_TICKET_TYPES, newTicketType, startingTicketType, type NewTicketSearch } from "@/lib/new-ticket-types";
import { useFeatureFlags } from "@/lib/feature-flags";
import { CHECKLIST_CATEGORIES, categoryUsesChecklist, isActiveGuest, parseChecklistRow, templatePriority } from "@/lib/ticket-checklists";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/hooks/useRole";
import { useDemo } from "@/components/DemoProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { slaDueDates } from "@/lib/tickets";
import {
  NOT_SURE_PROBLEM,
  REPAIR_WORDS,
  repeatLine,
  understandRecordWork,
  urgencyWords,
  whoWillDoIt,
} from "@/lib/record-work";
import { useActivityUpload } from "@/components/work-entry/useActivityUpload";
import { BackControl } from "@/components/nav/NavContext";
import { resolveOrigin } from "@/lib/nav-context";

export type { NewTicketSearch };

/** What the caller needs to open the new ticket in the right place. */
export type CreatedTicketInfo = { teamBTab?: string; sendWorkOrder?: boolean };

type WorkTypeRow = {
  id: string;
  name: string;
  category: string;
  bucket: string | null;
  default_priority: string;
  functional_role_code: string | null;
  playbook_id: string | null;
  response_minutes: number | null;
  action_start_minutes: number | null;
  pending_approval?: boolean | null;
};

type RepeatInfo = { line: string; flagged: boolean } | null;

type Saved = {
  kind: "ticket";
  ticketId?: string;
  problem: string;
  home: string;
  who?: string;
  repeat: RepeatInfo;
};

type SpeechCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

/**
 * Ops Fix 3: the one New ticket form for both teams. Property, ticket type, description, then
 * Create ticket. One touch was removed from the form (Emily, Dec 15); past entries stay in the
 * property history. The /new-ticket page and the shell side panel both render it.
 * The type picks an existing work type, so priority, response times, playbook steps, the
 * OwnerRez stay lookup and routing are the existing rules; Team B types keep team-b-new-ticket.ts.
 */
export function NewTicketForm({
  context,
  onCreated,
  inPanel = false,
}: {
  context: NewTicketSearch;
  /** Open ticket (or an existing linked ticket). */
  onCreated: (ticketId: string, info?: CreatedTicketInfo) => void;
  /** Rendered in the shell side panel: the panel's Close is the way back. */
  inPanel?: boolean;
}) {
  const { can, readOnly, isLoading: rolesLoading } = useRole();
  // In the demo environment a new ticket is a demo ticket: it lands in the
  // demo queues, never in the real counts, and reaches no guest or vendor.
  const { demoMode } = useDemo();
  const flags = useFeatureFlags();
  const qc = useQueryClient();
  const upload = useActivityUpload();

  const [propertyId, setPropertyId] = useState(context.property ?? "");
  const [propertyQuery, setPropertyQuery] = useState("");
  const [description, setDescription] = useState(context.description ?? "");
  const [typeKey, setTypeKey] = useState<string>(() => startingTicketType(context));
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState<null | "ticket" | "escalate">(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [createdTicketId, setCreatedTicketId] = useState<string | null>(null);
  // Send Breezeway work order now: the same inline send the Team B form had.
  const [sendWorkOrder, setSendWorkOrder] = useState(false);
  const [vendorId, setVendorId] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [templateId, setTemplateId] = useState("none");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [now0] = useState(() => new Date());
  const { userId: viewerId } = useRole();
  const optionsFn = useServerFn(breezewayCreationOptions);
  const sendFn = useServerFn(createBreezewayOutboundTask);
  const reviewAction = useServerFn(saveGuestReviewAction);
  const type = newTicketType(typeKey);
  const tb = type?.teamB ? teamBType(type.teamB) : null;
  const tbDue = useMemo(() => (tb ? teamBTicketDue(tb.key, now0) : null), [tb, now0]);
  const [scheduledDate, setScheduledDate] = useState("");
  const instructions = useTemplateInstructions(templateId === "none" ? null : Number(templateId), sendWorkOrder);
  const sendOptions = useQuery({
    queryKey: ["breezeway-create-options"],
    queryFn: () => optionsFn({ data: undefined as never }),
    enabled: sendWorkOrder,
    staleTime: 10 * 60_000,
  });
  const vendors = sendOptions.data?.vendors ?? [];
  const guestReady = useGuestReadyStandards();
  const [escalated, setEscalated] = useState(false);
  const [listening, setListening] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const speechRef = useRef<InstanceType<SpeechCtor> | null>(null);
  const [speechCtor, setSpeechCtor] = useState<SpeechCtor | null>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    setSpeechCtor(() => w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null);
  }, []);

  const { data: properties } = useQuery({
    queryKey: ["properties", demoMode, context.property ?? null],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("properties")
        .select("id, name, nickname, listing_alias, address_line1, unit, city, state, postal_code, ownerrez_property_id, lifecycle_status, is_demo, archived_at")
        .or(`is_demo.eq.${demoMode}${context.property ? `,id.eq.${context.property}` : ""}`)
        .limit(1000);
      if (error) throw error;
      // Only homes live in Operations (not archived, not still in Onboarding), plus the home the form was opened for.
      return (data ?? [])
        .filter((p) => p.id === context.property || (!p.archived_at && p.lifecycle_status !== "onboarding"))
        .sort((a, b) => formatPropertyLabel(a).primary.localeCompare(formatPropertyLabel(b).primary));
    },
  });

  // OwnerRez tells us who is actually in the home right now (T9: in the home = affected).
  const fetchStay = useServerFn(getPropertyStay);
  const { data: stay } = useQuery({
    queryKey: ["ownerrez-stay", propertyId],
    queryFn: () => fetchStay({ data: { propertyId } }),
    enabled: Boolean(propertyId),
    retry: false,
  });
  const stayData = stay?.ok && stay.propertyId === propertyId ? stay.data : null;

  // Ops Fix 2: a review follow-up arrives with its Breezeway work order filled in.
  const { data: followUpOrder } = useQuery({
    queryKey: ["follow-up-work-order", context.workOrder],
    enabled: Boolean(context.workOrder),
    queryFn: async () => {
      const { data, error } = await supabase.from("breezeway_work_orders")
        .select("id, name, breezeway_task_id, property_id").eq("id", context.workOrder!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!followUpOrder) return;
    if (followUpOrder.property_id) setPropertyId((p) => p || followUpOrder.property_id!);
    setDescription((d) => d || `Follow-up on Breezeway work order: ${followUpOrder.name ?? followUpOrder.breezeway_task_id}\n`);
  }, [followUpOrder]);
  const linkOrder = useServerFn(linkTicketBreezewayOrderFn);

  // A guest review hands in its home and wording; its ticket links back through the review action.
  const reviewContext = useQuery({
    queryKey: ["new-ticket-review", context.review, demoMode],
    enabled: Boolean(context.review),
    queryFn: async () => {
      const r = await supabase.from("guest_feedback").select("id, property_id, summary, is_demo, feedback_type")
        .eq("id", context.review!).eq("is_demo", demoMode).eq("feedback_type", "external_review").single();
      if (r.error) throw new Error("The guest review could not load.");
      return r.data;
    },
  });
  useEffect(() => {
    if (!reviewContext.data) return;
    setPropertyId(reviewContext.data.property_id ?? "");
    setDescription(reviewTicketDescription(reviewContext.data.summary ?? ""));
    setTypeKey("standard");
  }, [reviewContext.data]);
  const fromReview = Boolean(context.review);

  // A lead only carries context: the home it is already linked to.
  const { data: leadContext } = useQuery({
    queryKey: ["lead-ticket-context", context.lead],
    enabled: Boolean(context.lead),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id, contact_name, lead_properties(property_id)")
        .eq("id", context.lead!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    const linked = leadContext?.lead_properties?.[0]?.property_id;
    if (linked) setPropertyId((p) => p || linked);
  }, [leadContext]);

  const { data: workTypes } = useQuery({
    queryKey: ["work-types"],
    queryFn: async () => {
      const { data, error } = await supabase.from("work_types").select("*").eq("active", true).order("sort_order");
      if (error) throw error;
      return data as unknown as WorkTypeRow[];
    },
  });
  const problemTypes = useMemo(() => (workTypes ?? []).filter((w) => !w.pending_approval), [workTypes]);

  const { data: playbooks } = useQuery({
    queryKey: ["playbooks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("playbooks")
        .select("id, title, category")
        .eq("active", true)
        .in("status", ["approved", "active"])
        .is("checklist", null)
        .order("title");
      if (error) throw error;
      return data;
    },
  });

  // The ticket type picks the existing work type; Other leaves it to the description.
  const checklistGuestActive = isActiveGuest({
    inHome: (stayData?.occupancy_status ?? "vacant") === "occupied",
    nextArrival: (stayData as { next_arrival?: string | null } | null)?.next_arrival ?? null,
  });
  const typeWorkTypeName = type ? type.workType(checklistGuestActive) : null;
  const chosenWorkTypeId = typeWorkTypeName ? problemTypes.find((w) => w.name === typeWorkTypeName)?.id ?? null : null;
  const understood = useMemo(
    () =>
      understandRecordWork({
        text: description,
        catalog: problemTypes,
        chosenWorkTypeId,
        occupancy: stayData?.occupancy_status ?? null,
      }),
    [description, problemTypes, chosenWorkTypeId, stayData?.occupancy_status],
  );
  const workType = understood.workType;

  // Guided checklist (unchanged rule): the type names its category; Other reads it from the situation.
  const situationCategory = useMemo(() => {
    const c = CHECKLIST_CATEGORIES.find((c) => c.flag && c.situation(checklistGuestActive) === understood.situation?.id);
    return c?.id ?? null;
  }, [checklistGuestActive, understood.situation?.id]);
  const activeCategory = tb
    ? null
    : type?.checklist
      ? categoryUsesChecklist(type.checklist, flags.enabled) ? type.checklist : null
      : understood.entryKind === "maintenance"
      ? categoryUsesChecklist("maintenance", flags.enabled) ? "maintenance" : null
      : situationCategory && categoryUsesChecklist(situationCategory, flags.enabled) ? situationCategory : null;
  const liveChecklist = useQuery({
    queryKey: ["live-ticket-checklist", activeCategory],
    enabled: Boolean(activeCategory),
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => any })
        .from("playbooks")
        .select("id, title, version, checklist, checklist_category, sop_url")
        .eq("checklist_category", activeCategory)
        .eq("status", "approved")
        .not("checklist", "is", null)
        .maybeSingle();
      if (error) throw error;
      return data ? parseChecklistRow(data) : null;
    },
  });
  const checklistStart = activeCategory ? templatePriority(liveChecklist.data, checklistGuestActive) : null;
  const priority = tb ? tb.priority : checklistStart ?? understood.priority;

  // Who will do it: the routing by time result for this problem type, as a role.
  const { data: route } = useQuery({
    queryKey: ["record-work-route", workType?.id ?? null],
    enabled: Boolean(propertyId) && description.trim().length > 0,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { rpc: (n: string, a: object) => Promise<{ data: any; error: any }> })
        .rpc("record_work_route_preview", { _work_type_id: workType?.id ?? null });
      if (error) throw error;
      return (Array.isArray(data) ? data[0] : data) as { who_kind: string; role_name: string | null } | null;
    },
  });
  const who = whoWillDoIt(route, Boolean(workType));

  // Priority and due date fill in from Guest-ready standards before saving (the database sets the saved date).
  const standard = standardFor(guestReady.data?.rows ?? [], { workTypeName: workType?.name ?? null, workTypeId: workType?.id ?? null, priority });
  const duePreview = dueForNewTicket(guestReady.data?.saved ? standard : null, priority, centralToday());
  const home = (properties ?? []).find((p) => p.id === propertyId);
  const homeLabel = home ? formatPropertyLabel(home).primary : "";
  const typeReady = Boolean(type) && (!typeWorkTypeName || Boolean(chosenWorkTypeId));
  const ready = Boolean(propertyId) && Boolean(type) && description.trim().length > 0 && !readOnly;
  const showUnderstood = ready && description.trim().length >= 3;
  useEffect(() => { setScheduledDate(tbDue?.dueOn ?? centralToday()); }, [tbDue?.dueOn]);

  async function readRepeat(): Promise<RepeatInfo> {
    if (!workType || !propertyId) return null;
    const { data } = await (supabase as unknown as { rpc: (n: string, a: object) => Promise<{ data: any }> }).rpc(
      "home_problem_repeat",
      { _property_id: propertyId, _work_type_id: workType.id },
    );
    const r = Array.isArray(data) ? data[0] : data;
    if (!r) return null;
    return { line: repeatLine(workType.name, r.times_in_window, r.window_days), flagged: Boolean(r.flagged) };
  }

  function resetForAnother() {
    setDescription("");
    setFiles([]);
    setSaved(null);
    setCreatedTicketId(null);
    setEscalated(false);
    setSendWorkOrder(false);
  }

  /** One ordinary ticket through the existing creation and routing. Returns its id. */
  async function createTicket(): Promise<string | null> {
    if (createdTicketId) return createdTicketId;
    if (typeWorkTypeName && !chosenWorkTypeId) throw new Error("This ticket type is not set up. Ask an Admin.");
    if (fromReview && (!reviewContext.data?.property_id || reviewContext.isError)) throw new Error("The guest review must load before creating its ticket.");
    const title = description.trim().split("\n")[0]!.slice(0, 140);
    const sourceReference = context.lead
      ? `resolve:lead:${context.lead}`
      : context.project
        ? `resolve:onboarding:${context.project}`
        : context.from === "property_hub" && context.property
          ? `resolve:property_hub:${context.property}`
          : context.from
            ? `resolve:${context.from}`
            : null;
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id ?? null;
    const now = new Date();
    const { response_due_at, action_due_at } = slaDueDates(priority, now, workType);
    const entryKind = understood.entryKind;
    const playbookId = workType?.playbook_id && playbooks?.some((p) => p.id === workType.playbook_id) ? workType.playbook_id : null;

    // A demo home only ever carries demo Tickets, whatever mode the viewer is in.
    const { data: propRow } = await supabase.from("properties").select("is_demo").eq("id", propertyId).maybeSingle();
    const impactAtEntry = (() => {
      const postStay = isPostStayFeedback(workType?.name);
      const occupancy: Occupancy = stayData ? (stayData.occupancy_status === "vacant" ? "vacant" : "in_home") : "unknown";
      const guestAffected = understood.guestImpact !== "none";
      const relation: IssueRelation | null = postStay ? "prior" : occupancy === "in_home" && guestAffected ? "current" : null;
      const impact = suggestActiveStayImpact({
        occupancy,
        relation,
        postStay,
        guestAffectedNow: guestAffected,
        guestImpact: understood.guestImpact,
      });
      return { postStay, relation, impact, comm: suggestGuestComm(impact) };
    })();
    // Guest in residence only when the home is occupied or a guest is affected (src/lib/guest-impact.ts).
    const guestInResidence = guestInResidenceFor({ occupancy: understood.occupancy, guestImpact: understood.guestImpact });

    const insertOrdinary = async () => {
    const { data: ticket, error } = await supabase
      .from("tickets")
      .insert({
        is_demo: demoMode || Boolean(propRow?.is_demo),
        record_type: "active_task",
        title,
        description: description.trim(),
        property_id: propertyId,
        work_type_id: workType?.id ?? null,
        // The stored Ops or Maintenance label, set from Repair needed at the home.
        entry_kind: entryKind,
        ...(activeCategory && liveChecklist.data
          ? ({ checklist_playbook_id: liveChecklist.data.id, checklist_category: activeCategory } as {})
          : {}),
        linked_feedback_id: context.feedback ?? null,
        departure_review_id: context.departureReview ?? null,
        maintenance_category: entryKind === "maintenance" ? understood.maintenanceCategory : null,
        insurance_risk: understood.insurance ? "unsure" : null,
        estimated_cost: null,
        functional_role_code: workType?.functional_role_code ?? null,
        cross_team: false,
        category: workType?.category ?? "other",
        bucket: workType?.bucket ?? null,
        guest_impact: understood.guestImpact,
        occupancy_status: understood.occupancy,
        suggested_priority: priority,
        priority,
        priority_override_reason: null,
        source_channel: "guest_message",
        source_reference: sourceReference,
        // Post-stay feedback belongs to a past stay — never stamp the current booking on it.
        ownerrez_booking_id: stayData && !impactAtEntry.postStay ? stayData.booking_id : null,
        active_stay_impact: impactAtEntry.impact,
        guest_comm_required: impactAtEntry.comm,
        issue_reservation_relation: impactAtEntry.relation,
        guest_name: stayData?.guest_name ?? null,
        guest_contact: null,
        guest_in_residence: guestInResidence,
        playbook_id: playbookId,
        reported_at: now.toISOString(),
        response_due_at,
        action_due_at,
        acknowledged_at: now.toISOString(),
        action_started_at: null,
        due_at: action_due_at,
        created_by: userId,
        record_owner: userId,
        accountable_owner: userId,
        // current_action_owner / assigned_to are set by the tickets_auto_assign
        // database trigger (routing by the time), never here.
        status: "open",
        outcome_type: null,
        resolution_notes: null,
        resolved_at: null,
      })
      .select("id, assigned_to")
      .single();
    if (error && error.code === "23505" && context.feedback) {
      // Linked work already exists for this feedback — open it, never duplicate.
      const { data: existing } = await supabase
        .from("tickets")
        .select("id")
        .eq("linked_feedback_id", context.feedback)
        .eq("entry_kind", entryKind)
        .is("archived_at", null)
        .maybeSingle();
      if (existing) {
        toast.info("Linked work already exists. Opening it.");
        onCreated(existing.id);
        return null;
      }
    }
    if (error) throw error;
    return ticket;
    };
    // Team B types keep their own saved rules (team-b-new-ticket.ts): owned by the creator, no routing.
    const insertTeamB = async () => {
      if (!tb || !tbDue || !workType || !userId) throw new Error("Ticket not created. Try again.");
      const at = now.toISOString();
      const ins = await supabase.from("tickets").insert({
        is_demo: demoMode || Boolean(propRow?.is_demo), record_type: "active_task", title: description.trim(), description: description.trim(),
        property_id: propertyId, work_type_id: workType.id, entry_kind: "maintenance", category: workType.category ?? "other",
        bucket: workType.bucket ?? null, functional_role_code: workType.functional_role_code ?? null, playbook_id: workType.playbook_id ?? null,
        maintenance_category: tb.category, priority: tb.priority, suggested_priority: tb.priority, source_channel: "internal",
        source_reference: sourceReference, linked_feedback_id: context.feedback ?? null, departure_review_id: context.departureReview ?? null,
        reported_at: at, acknowledged_at: at,
        due_on: tbDue.dueOn, due_locked: tbDue.locked, ...(tbDue.dueAt ? { due_at: tbDue.dueAt } : {}),
        created_by: userId, record_owner: userId, accountable_owner: userId,
        assigned_to: userId, current_action_owner: userId, assignment_source: "creator", status: "open",
      } as never).select("id, assigned_to").single();
      if (ins.error) throw new Error(ins.error.code === "23505" ? "A ticket already links to this review." : "Ticket not created. Try again.");
      const made = ins.data as { id: string; assigned_to: string | null };
      const history = await supabase.from("ticket_activity").insert({ ticket_id: made.id, author_id: userId, kind: "created", event_type: "created", body: "Ticket created." });
      if (history.error) toast.error("Ticket created. The ticket history could not be saved.");
      return made;
    };
    const insertFromReview = async () => {
      const linked = await reviewAction({ data: { reviewId: context.review!, operation: "guest_review_ticket", propertyId, description: description.trim() } });
      if (!linked.ticket_id) throw new Error("The review did not return its ticket.");
      void qc.invalidateQueries({ queryKey: ["guest-review", context.review] });
      void qc.invalidateQueries({ queryKey: ["operations-guest-reviews"] });
      return { id: linked.ticket_id as string, assigned_to: userId };
    };
    const ordinary = !fromReview && !tb;
    const ticket = fromReview ? await insertFromReview() : tb ? await insertTeamB() : await insertOrdinary();
    if (!ticket) return null;
    setCreatedTicketId(ticket.id);

    // Freeze OwnerRez stay context onto the ticket. Best effort.
    if (ordinary) void captureTicketReservation({ data: { ticketId: ticket.id } }).catch(() => {});

    if (context.lead) {
      const { error: linkError } = await supabase
        .from("lead_tickets")
        .insert({ lead_id: context.lead, ticket_id: ticket.id, linked_by: userId });
      if (linkError) toast.error("Ticket saved, but linking it to the lead failed.");
    }
    if (context.workOrder) {
      try { await linkOrder({ data: { ticketId: ticket.id, workOrderId: context.workOrder } }); }
      catch { toast.error("Ticket saved, but linking the Breezeway work order failed."); }
    }
    if (context.from?.startsWith("routine:")) {
      const { error: routineLinkError } = await supabase
        .from("routine_controls")
        .update({ follow_up_ticket_id: ticket.id })
        .eq("id", context.from.slice("routine:".length));
      if (routineLinkError) toast.error("Ticket saved, but linking it to the routine failed.");
    }
    if (ordinary && playbookId) {
      const { data: steps, error: stepsError } = await supabase
        .from("playbook_steps")
        .select("position, instruction, detail, required, photo_required")
        .eq("playbook_id", playbookId)
        .order("position");
      if (stepsError) throw stepsError;
      if (steps?.length) {
        const { error: insertError } = await supabase.from("ticket_steps").insert(steps.map((s) => ({ ...s, ticket_id: ticket.id })));
        if (insertError) throw insertError;
      }
    }
    if (ordinary && userId) {
      await supabase.from("ticket_activity").insert({
        ticket_id: ticket.id,
        author_id: userId,
        kind: "created",
        event_type: "created",
        channel: "guest_message",
        body: `Ticket created from New ticket. Problem: ${understood.problem}. Repair needed at the home: ${REPAIR_WORDS[understood.repair]}. How urgent: ${urgencyWords(priority)}. ${understood.reason}`,
      });
    }
    if (files.length) {
      try {
        await upload(ticket.id, files, undefined, { entityType: "ticket", note: "Photo from New ticket" });
      } catch {
        toast.error("Ticket saved, but a photo did not upload. Add it on the ticket.");
      }
    }
    setCreatedTicketId(ticket.id);
    const repeat = await readRepeat();
    setSaved({
      kind: "ticket",
      ticketId: ticket.id,
      problem: understood.problem,
      home: homeLabel,
      who: tb || fromReview ? "You" : ticket.assigned_to ? who : "A supervisor will sort it",
      repeat,
    });
    void qc.invalidateQueries({ queryKey: ["tickets"] });
    void qc.invalidateQueries({ queryKey: ["operations-queue-tickets"] });
    if (repeat?.flagged) toast.warning(repeat.line);
    return ticket.id;
  }

  /** Send Breezeway work order now: one real order for the new ticket, through the existing outbound gates. */
  async function sendOrder(ticketId: string): Promise<boolean> {
    const vendor = vendors.find((row) => row.id === vendorId);
    const result = await sendFn({ data: {
      sourceType: "ticket", sourceId: ticketId, requestKey,
      title: description.trim().split("\n")[0]!.slice(0, 140),
      description: templateId === "none" ? description.trim() : instructions.text,
      department: "maintenance", priority: priority === "p1" ? "urgent" : "normal",
      scheduledDate, scheduledTime: null,
      templateId: templateId === "none" ? null : Number(templateId),
      assigneeIds, vendorOrgId: vendor ? vendor.id : null,
    } });
    if (!result.ok) {
      if ("retryable" in result && result.retryable) setRequestKey(crypto.randomUUID());
      toast.error(`Ticket created. ${result.message}`);
      return false;
    }
    toast.success(result.historySaved === false
      ? "Ticket created and work order sent. The ticket history could not be saved."
      : "Ticket created and work order sent to Breezeway");
    return true;
  }

  async function onCreate() {
    if (!ready || saving) return;
    const problem = newTicketProblem({ propertyId, description, sendWorkOrder, vendorId: vendorId || (assigneeIds.length ? "breezeway" : ""), scheduledDate });
    if (problem) { toast.error(problem); return; }
    if (sendWorkOrder && vendorId && !vendors.some((row) => row.id === vendorId)) { toast.error("Choose a vendor for the work order"); return; }
    if (sendWorkOrder && templateId !== "none" && instructions.loading) return;
    setSaving("ticket");
    try {
      const id = await createTicket();
      if (!id) return;
      let sent = true;
      if (sendWorkOrder && assigneeIds.length) sent = await sendOrder(id);
      else toast.success("Ticket created");
      onCreated(id, { ...(tb ? { teamBTab: tb.tab } : {}), ...(sendWorkOrder && !sent ? { sendWorkOrder: true } : {}) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save this ticket.");
    } finally {
      setSaving(null);
    }
  }

  async function onEscalate() {
    if (!ready || saving) return;
    setSaving("escalate");
    try {
      const id = await createTicket();
      if (!id) return;
      const { error } = await (supabase as unknown as { rpc: (n: string, a: object) => Promise<{ error: any }> }).rpc(
        "record_work_escalate",
        { _ticket_id: id },
      );
      if (error) throw new Error(error.message);
      setEscalated(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not escalate this ticket.");
    } finally {
      setSaving(null);
    }
  }

  function toggleSpeak() {
    if (!speechCtor) return;
    if (listening) {
      speechRef.current?.stop();
      return;
    }
    const rec = new speechCtor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (said) setDescription((d) => (d.trim() ? `${d.trim()} ${said}` : said));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    speechRef.current = rec;
    setListening(true);
    rec.start();
  }

  // The capability is enforced in the database too; this stops someone
  // reaching the form by typing the URL.
  if (!rolesLoading && (readOnly || !can("ticket_create"))) {
    return (
      <div className="mx-auto max-w-lg space-y-3 py-16 text-center">
        <h1 className="text-2xl font-semibold">Creating tickets is not part of your access</h1>
        <p className="text-muted-foreground">Ask a supervisor if you need to open tickets in Resolve.</p>
      </div>
    );
  }

  const insuranceBox = understood.insurance && showUnderstood && !escalated && (
    <div role="alert" className="space-y-3 rounded-xl border-2 border-destructive bg-destructive/10 p-4">
      <p className="text-[15px] font-semibold text-destructive">
        This could be an insurance claim. Escalate this ticket before taking action.
      </p>
      <Button
        type="button"
        variant="destructive"
        className="min-h-11 px-5"
        disabled={!ready || saving !== null}
        onClick={() => void onEscalate()}
      >
        {saving === "escalate" ? "Escalating" : "Escalate now"}
      </Button>
    </div>
  );
  const escalatedBox = escalated && (
    <div role="status" className="rounded-xl border-2 border-warning bg-warning/15 p-4 text-sm">
      <strong>Escalated.</strong> A supervisor has been told. Wait for their answer before you act.
    </div>
  );

  const people = sendOptions.data?.assignees ?? [];
  const templates = sendOptions.data?.templates ?? [];
  const dueLine = tb && tbDue
    ? `${dueDateLabel(tbDue.dueOn, now0)}${tb.dueHour ? " 4:00 PM" : ""}`
    : duePreview.dueOn ? dueDateLabel(duePreview.dueOn) : "Not set";
  const dueLocked = tb ? Boolean(tbDue?.locked) : duePreview.locked;

  return (
    // Bottom room on phones so the ? Help button never covers the last line (Build 16 D).
    <div className="mx-auto max-w-2xl space-y-5 pb-24 sm:pb-0">
      {!inPanel && <BackControl origin={resolveOrigin(context.origin, "ticket")} />}
      <header>
        <p className="mb-1 text-xs font-semibold text-muted-foreground">Create once, track and hand off in Resolve</p>
        <h1 className="text-2xl font-bold">New ticket</h1>
      </header>
      {fromReview && <Badge className="border-transparent bg-success/15 text-success">From a guest review. The ticket links back to it.</Badge>}

      {saved ? (
        <div className="space-y-4">
          {insuranceBox}
          {escalatedBox}
          <div role="status" className="space-y-1 rounded-xl border border-primary/30 bg-primary/5 p-5 text-sm">
            <p className="text-lg font-semibold">Ticket created.</p>
            <p>
              {saved.problem === NOT_SURE_PROBLEM ? "Problem not clear yet" : saved.problem} at {saved.home}.
            </p>
            {saved.kind === "ticket" && <p>Sent to: {saved.who}.</p>}
            {saved.repeat && (
              <p className={saved.repeat.flagged ? "font-bold text-warning-ink" : undefined} data-repeat={saved.repeat.flagged ? "flagged" : "count"}>
                {saved.repeat.line}
              </p>
            )}
          </div>
          {saved.kind === "ticket" && saved.ticketId && (
            <Button type="button" className="min-h-11 w-full font-semibold" onClick={() => onCreated(saved.ticketId!, tb ? { teamBTab: tb.tab } : undefined)}>
              Open ticket
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-11 w-full font-semibold" onClick={resetForAnother}>
            New ticket at this property
          </Button>
        </div>
      ) : (
        <section className="space-y-5 rounded-xl border border-border bg-card p-5">
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Property</Label>
            <Select value={propertyId} onValueChange={setPropertyId} disabled={fromReview}>
              <SelectTrigger className="h-11 text-[15px]" aria-label="Property">
                <SelectValue placeholder="Choose a property" />
              </SelectTrigger>
              <SelectContent>
                <div className="p-2">
                  <Input
                    className="h-11"
                    placeholder="Search by address"
                    aria-label="Search by address"
                    value={propertyQuery}
                    onChange={(e) => setPropertyQuery(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
                {(properties ?? [])
                  .filter((p) => p.id === propertyId || matchesPropertySearch(p, propertyQuery))
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id} className="min-h-11">
                      {formatPropertyLabel(p).primary}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-semibold">Ticket type</Label>
            <Select value={typeKey} onValueChange={setTypeKey} disabled={fromReview}>
              <SelectTrigger className="h-11 text-[15px]" aria-label="Ticket type">
                <SelectValue placeholder="Choose a ticket type" />
              </SelectTrigger>
              <SelectContent>
                {NEW_TICKET_TYPES.map((t) => (
                  <SelectItem key={t.key} value={t.key} className="min-h-11">
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {type && !typeReady && workTypes && <p role="alert" className="text-sm text-destructive">This ticket type is not set up. Ask an Admin.</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="rw-description" className="text-sm font-semibold">
              Description
            </Label>
            <Textarea
              id="rw-description"
              rows={2}
              className="min-h-16 text-[15px]"
              placeholder="The refrigerator is not cold."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Skip the address. It fills in from the property.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={() => fileRef.current?.click()}>
                <Camera className="size-4" aria-hidden="true" /> Add photo
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={!speechCtor}
                aria-pressed={listening}
                onClick={toggleSpeak}
              >
                <Mic className="size-4" aria-hidden="true" /> {listening ? "Stop" : "Speak"}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                aria-label="Add photo"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  setFiles((f) => [...f, ...picked]);
                  e.target.value = "";
                }}
              />
            </div>
            {files.length > 0 && (
              <ul className="space-y-1 text-sm">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{f.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {type && (
            <div className="flex flex-wrap items-center gap-2 text-sm" aria-label="Summary" data-testid="new-ticket-summary">
              <OperationsPriority priority={priority} />
              <span data-testid="rw-due-preview">Due: {dueLine}</span>
              {dueLocked ? (
                <Badge variant="outline" className="border-transparent bg-ops-warning text-ops-warning-foreground"><Lock className="mr-1 size-3" />Locked by guest-ready standard</Badge>
              ) : (
                <Badge variant="outline">Team can change the date</Badge>
              )}
              <span className="text-muted-foreground">{tb || fromReview ? "Goes to the Team B queue, yours to work" : showUnderstood ? `Goes to: ${who}` : ""}</span>
            </div>
          )}

          {insuranceBox}
          {escalatedBox}

          <div className="space-y-4">
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <Checkbox checked={sendWorkOrder} onCheckedChange={(v) => setSendWorkOrder(v === true)} aria-label="Send Breezeway work order now" />
              Send Breezeway work order now
            </label>
            {sendWorkOrder && (
              <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <BreezewayAssigneePicker vendors={vendors} people={people} loading={sendOptions.isLoading}
                    value={{ vendorOrgId: vendorId, assigneeIds }}
                    onChange={(next) => { setVendorId(next.vendorOrgId); setAssigneeIds(next.assigneeIds); }} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nt-template">Template</Label>
                  <select id="nt-template" className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                    <option value="none">No template</option>
                    {templates.map((template) => <option key={template.id} value={String(template.id)}>{template.name}</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nt-work-date">Date (required)</Label>
                  <Input id="nt-work-date" type="date" className="min-h-11" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
                </div>
                {instructions.hint ? <p className="text-xs text-muted-foreground sm:col-span-2">{instructions.hint}</p> : null}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={!ready || !typeReady || saving !== null || (sendWorkOrder && instructions.loading)}
              onClick={() => void onCreate()}
            >
              {saving === "ticket" ? (sendWorkOrder ? "Creating and sending..." : "Creating...") : "Create ticket"}
            </Button>
          </div>

        </section>
      )}
    </div>
  );
}
