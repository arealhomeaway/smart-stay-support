/**
 * External dispatch — Breezeway is a secondary, optional channel off the
 * canonical Resolve Work Order (rendered above this panel, on the ticket),
 * never the primary repair path or the primary frontline action.
 *
 * Before it is sent this is a single button that opens a focused sheet.
 * After it is sent the inputs collapse and the ticket shows a short dispatch
 * summary instead: who has it, what Breezeway says, when it is scheduled,
 * the latest update and what the coordinator does next.
 *
 * Resolve stays the source of truth. Breezeway never changes anything here,
 * and a fresh request key per composed request makes a double-click or a
 * retry incapable of producing two Work Orders.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { dispatchBasicsProblem } from "@/lib/pilot-dispatch";
import { CalendarClock, Search, Send, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { AttachmentsPanel } from "@/components/AttachmentsPanel";
import { TaskWorkspace, FocusedAction } from "@/components/ui/workspace";
import { SpecialHandlingNotice } from "@/components/SpecialHandlingNotice";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BREEZEWAY_DEPARTMENTS,
  BREEZEWAY_PRIORITIES,
  OUTBOUND_STATUS_LABEL,
} from "@/lib/breezeway-outbound";
import {
  breezewayCreationOptions,
  breezewayOutboundState,
  createBreezewayOutboundTask,
} from "@/lib/breezeway-outbound.functions";
import { usDate, usDateTime } from "@/lib/dates";
import { useTemplateInstructions } from "@/components/onboarding/useTemplateInstructions";

type Props = {
  sourceType: "ticket" | "onboarding_task";
  sourceId: string;
  defaultTitle: string;
  defaultDescription?: string | null;
  /** Live Special Handling is read straight from the property, never copied. */
  propertyId?: string | null;
  /** Spending / owner-approval result, computed by the policy engine upstream. */
  authorityNote?: string | null;
  /** Operations Queue presentation: one eligible Resolve vendor and the template's own text. */
  vendorMode?: boolean;
  compact?: boolean;
  triggerLabel?: string;
  initialOpen?: boolean;
  readOnly?: boolean;
  onSent?: (link: import("@/lib/breezeway-outbound").BreezewayOutboundLink) => void;
};

const STATUS_LABEL: Record<string, string> = OUTBOUND_STATUS_LABEL;

function statusVariant(status: string) {
  if (status === "error" || status === "abandoned") return "destructive" as const;
  if (status === "needs_review") return "secondary" as const;
  if (status === "creating") return "outline" as const;
  return "default" as const;
}

/** What the coordinator does next, in plain words, from the link's own state. */
function repairNextAction(link: {
  status: string;
  assigneeNames: string[];
  scheduledDate: string | null;
}) {
  if (link.status === "needs_review")
    return "Do not send this again. An admin checks Breezeway and clears it from Integrations.";
  if (link.status === "error") return "The send failed. Compose the repair again.";
  if (!link.assigneeNames.length)
    return "Nobody is assigned in Breezeway yet. Chase an assignment.";
  if (!link.scheduledDate)
    return "No date is committed yet. Get a window and park this as waiting.";
  return "Watch for completion, then verify the evidence before you close.";
}

export function BreezewayTaskPanel({
  sourceType,
  sourceId,
  defaultTitle,
  defaultDescription,
  propertyId,
  authorityNote,
  vendorMode = false,
  compact = false,
  triggerLabel,
  initialOpen = false,
  readOnly = false,
  onSent,
}: Props) {
  const qc = useQueryClient();
  const stateFn = useServerFn(breezewayOutboundState);
  const optionsFn = useServerFn(breezewayCreationOptions);
  const createFn = useServerFn(createBreezewayOutboundTask);

  const [open, setOpen] = useState(initialOpen);
  const [title, setTitle] = useState(defaultTitle);
  const [ticketDescription, setTicketDescription] = useState(defaultDescription ?? "");
  const [department, setDepartment] = useState<string>("maintenance");
  const [templateId, setTemplateId] = useState<string>("none");
  // Onboarding Tasks: the instructions follow the chosen template's own text until edited, and the
  // Task's step guidance is never sent. Tickets keep their own description as before.
  const onboarding = sourceType === "onboarding_task";
  const followsTemplate = onboarding || vendorMode;
  const instructions = useTemplateInstructions(templateId === "none" ? null : Number(templateId), followsTemplate);
  const usesTemplateText = followsTemplate && templateId !== "none";
  const description = onboarding ? instructions.text : usesTemplateText ? instructions.text : ticketDescription;
  const setDescription = onboarding || usesTemplateText ? instructions.setText : setTicketDescription;
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [vendorOrgId, setVendorOrgId] = useState("");
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [priority, setPriority] = useState<string>("normal");
  const [scheduledDate, setScheduledDate] = useState("");
  // Vendors commit to a window, not a day. The time is stored with the task so
  // the checkpoint and the "past the committed date" read agree.
  const [scheduledTime, setScheduledTime] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setTitle(defaultTitle);
  }, [defaultTitle]);

  const queryKey = useMemo(
    () => ["breezeway-outbound", sourceType, sourceId],
    [sourceType, sourceId],
  );

  const state = useQuery({
    queryKey,
    queryFn: () => stateFn({ data: { sourceType, sourceId } }),
  });

  // Breezeway's own directories — never a hardcoded list, so a renamed template
  // or a deactivated worker disappears here too.
  const options = useQuery({
    queryKey: ["breezeway-create-options"],
    queryFn: () => optionsFn({ data: undefined as never }),
    staleTime: 10 * 60_000,
    enabled: open,
  });
  const templates = options.data?.templates ?? [];
  const assignees = options.data?.assignees ?? [];
  const vendors = options.data?.vendors ?? [];
  const visibleTemplates = useMemo(
    () => templates.filter((t) => !t.department || !department || t.department === department),
    [templates, department],
  );
  const matchingAssignees = useMemo(() => {
    const q = assigneeSearch.trim().toLowerCase();
    if (!q) return assignees.slice(0, 12);
    return assignees
      .filter((p) => `${p.name} ${p.email ?? ""}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [assignees, assigneeSearch]);

  const send = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          sourceType,
          sourceId,
          requestKey,
          title,
          description: description || null,
          department,
          priority,
          scheduledDate: scheduledDate || null,
          scheduledTime: scheduledTime || null,
          templateId: templateId === "none" ? null : Number(templateId),
          assigneeIds,
          vendorOrgId: vendorMode ? vendorOrgId || null : null,
          resolveEvidenceNote: evidenceNote || null,
        },
      }),
    onSuccess: (result) => {
      setConfirmOpen(false);
      if (result && "ok" in result && !result.ok) {
        toast.error(result.message);
        if ("retryable" in result && result.retryable) setRequestKey(crypto.randomUUID());
      } else {
        toast.success(result.historySaved === false
          ? "Work order created in Breezeway. The ticket history could not be saved."
          : vendorMode ? "Work order created in Breezeway" : "Dispatched to Breezeway.");
        onSent?.(result.link);
        setRequestKey(crypto.randomUUID());
        setAssigneeIds([]);
        setVendorOrgId("");
        setEvidenceNote("");
        setScheduledDate("");
        setScheduledTime("");
        setOpen(false);
      }
      void qc.invalidateQueries({ queryKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (state.isLoading || !state.data) return null;

  const { eligibility, links } = state.data;
  const unresolved = links.find((l) => l.status === "creating" || l.status === "needs_review");
  if (!eligibility.enabled && links.length === 0) return null;

  const latest = links[0] ?? null;
  const canSend = eligibility.eligible && !unresolved && !readOnly;

  return (
    <Card className={compact ? "border-0 shadow-none" : undefined}>
      {!compact && <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Send className="size-4" /> External dispatch
        </CardTitle>
        <CardDescription>
          {latest
            ? "With Breezeway for field scheduling. Resolve keeps the Work Order; Breezeway does the field work."
            : eligibility.eligible
              ? "Optional: sends this ticket's Work Order to Breezeway for field-team scheduling."
              : `Dispatch to Breezeway is unavailable for this property. ${eligibility.reason ?? ""}`}
        </CardDescription>
      </CardHeader>}
      <CardContent className={compact ? "space-y-4 p-0 text-sm" : "space-y-4 text-sm"}>
        {/* After creation the inputs are gone: a short summary replaces them. */}
        {latest && (
          <div className="space-y-2 rounded-lg border border-border bg-secondary/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusVariant(latest.status)}>
                {STATUS_LABEL[latest.status] ?? latest.status}
              </Badge>
              <span className="font-medium">{latest.title}</span>
              {latest.breezewayTaskId ? (
                <span className="font-mono text-xs text-muted-foreground">
                  #{latest.breezewayTaskId}
                </span>
              ) : null}
            </div>
            <p className="flex items-center gap-2 text-muted-foreground">
              <UserCheck className="size-4 shrink-0" />
              {latest.assigneeNames.length ? latest.assigneeNames.join(", ") : "Not assigned yet"}
            </p>
            <p className="flex items-center gap-2 text-muted-foreground">
              <CalendarClock className="size-4 shrink-0" />
              {latest.scheduledDate
                ? `Scheduled ${usDate(latest.scheduledDate)}${latest.scheduledTime ? ` at ${latest.scheduledTime.slice(0, 5)}` : ""}`
                : "No date committed"}
            </p>
            <p className="text-xs text-muted-foreground">
              Latest update{" "}
              {usDateTime(latest.lastWebhookAt ?? latest.lastSyncedAt ?? latest.createdAt)}
              {latest.errorMessage ? ` · ${latest.errorMessage}` : ""}
              {latest.reviewNote ? ` · ${latest.reviewNote}` : ""}
            </p>
            <p className="rounded-md bg-background/70 p-2 text-sm">
              <span className="font-medium">Next: </span>
              {repairNextAction(latest)}
            </p>
          </div>
        )}

        {links.length > 1 && (
          <details className="rounded-lg border border-border px-3 py-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Earlier repair requests ({links.length - 1})
            </summary>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {links.slice(1).map((link) => (
                <li key={link.id}>
                  {STATUS_LABEL[link.status] ?? link.status} · {link.title} ·{" "}
                  {usDate(link.createdAt)}
                </li>
              ))}
            </ul>
          </details>
        )}

        {canSend && (
          <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
            <Send className="size-4" />{" "}
            {triggerLabel ?? (latest ? "Dispatch to Breezeway again" : "Dispatch to Breezeway")}
          </Button>
        )}

        {eligibility.eligible && unresolved ? (
          <p className="text-xs text-warning-foreground">
            An earlier request for this record is still open. Sending is paused until it is
            resolved, so a duplicate Work Order cannot be created.
          </p>
        ) : null}
      </CardContent>

      <TaskWorkspace
        open={open}
        onOpenChange={setOpen}
        title="Dispatch to Breezeway"
        subtitle="Optional: sends this ticket's Work Order externally for field scheduling. You keep the ticket either way."
      >
        <div className="space-y-5 text-sm">
          <SpecialHandlingNotice propertyId={propertyId} moment="maintenance" />

          {authorityNote ? (
            <p className="rounded-lg border border-border bg-secondary/40 p-3 text-sm">
              {authorityNote}
            </p>
          ) : null}

          <div className="grid gap-1.5">
            <Label htmlFor="bz-title">What needs fixing</Label>
            <Input id="bz-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Textarea
              id="bz-desc"
              rows={3}
              placeholder="Scope: what is wrong, what you already checked, what done looks like"
              value={description}
              disabled={(followsTemplate && instructions.loading) || (vendorMode && usesTemplateText)}
              onChange={(e) => setDescription(e.target.value)}
            />
            {followsTemplate && instructions.hint ? <p className="text-xs text-muted-foreground">{instructions.hint}</p> : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Trade</Label>
              <Select value={department} onValueChange={setDepartment}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BREEZEWAY_DEPARTMENTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Urgency</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BREEZEWAY_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bz-date">Date (required)</Label>
              <Input
                id="bz-date"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bz-time">Committed time (optional)</Label>
              <Input
                id="bz-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                disabled={!scheduledDate}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Checklist template</Label>
              <Select value={templateId} onValueChange={setTemplateId}>
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No template</SelectItem>
                  {visibleTemplates.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {vendorMode ? (
            <div className="grid gap-1.5">
              <Label>Vendor</Label>
              <Select value={vendorOrgId} onValueChange={(id) => {
                setVendorOrgId(id);
                const vendor = vendors.find((row) => row.id === id);
                setAssigneeIds(vendor ? [vendor.personId] : []);
              }}>
                <SelectTrigger><SelectValue placeholder="Choose a vendor" /></SelectTrigger>
                <SelectContent>
                  {vendors.map((vendor) => <SelectItem key={vendor.id} value={vendor.id}>{vendor.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {!options.isLoading && vendors.length === 0 ? <p className="text-xs text-muted-foreground">No eligible Breezeway vendors are available.</p> : null}
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label>Who is doing the work</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="Search Breezeway people and vendors"
                  value={assigneeSearch}
                  onChange={(e) => setAssigneeSearch(e.target.value)}
                />
              </div>
              <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-border p-1">
                {options.isLoading && <p className="p-2 text-xs text-muted-foreground">Loading people…</p>}
                {!options.isLoading && matchingAssignees.length === 0 && <p className="p-2 text-xs text-muted-foreground">No match. Choose at least one person before sending.</p>}
                {matchingAssignees.map((person) => {
                  const checked = assigneeIds.includes(person.id);
                  return (
                    <label key={person.id} className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-secondary ${checked ? "bg-secondary" : ""}`}>
                      <input type="checkbox" checked={checked} onChange={() => setAssigneeIds((prev) => checked ? prev.filter((id) => id !== person.id) : [...prev, person.id])} />
                      <span>{person.name}</span>
                      {person.email ? <span className="ml-auto truncate text-xs text-muted-foreground">{person.email}</span> : null}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Evidence is attached once, here, in the same flow. Breezeway-native
                task photos continue to mirror back onto this record. */}
          <div className="space-y-2">
            <AttachmentsPanel
              entityType={sourceType === "ticket" ? "ticket" : "onboarding_task"}
              entityId={sourceId}
              title="Photos for the field team"
            />
            <Textarea
              rows={2}
              placeholder="Anything the photos do not show"
              value={evidenceNote}
              onChange={(e) => setEvidenceNote(e.target.value)}
            />
          </div>

          <Button
            className="w-full"
            size="lg"
            disabled={send.isPending || !title.trim() || (followsTemplate && instructions.loading) || Boolean(dispatchBasicsProblem({ scheduledDate, assigneeIds, sourceType }))}
            onClick={() => setConfirmOpen(true)}
          >
            <Send className="size-4" />
            {send.isPending ? "Sending…" : "Dispatch to Breezeway"}
          </Button>
          {dispatchBasicsProblem({ scheduledDate, assigneeIds, sourceType }) ? (
            <p className="text-xs text-muted-foreground">{dispatchBasicsProblem({ scheduledDate, assigneeIds, sourceType })}</p>
          ) : null}
          {sourceType === "onboarding_task" && assigneeIds.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              A date is required. Who does the work can be left blank and assigned after closing.
            </p>
          ) : null}
        </div>
      </TaskWorkspace>

      <FocusedAction
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Dispatch to Breezeway now?"
        description="This uses the Work Order already open on this ticket, or opens one if none exists yet, and sends it to Breezeway for field-team scheduling. It can't be recalled once sent."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button disabled={send.isPending || (followsTemplate && instructions.loading) || Boolean(dispatchBasicsProblem({ scheduledDate, assigneeIds, sourceType }))} onClick={() => send.mutate()}>
              {send.isPending ? "Sending…" : "Send it"}
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Work</dt>
          <dd className="font-medium">{title || "Not set"}</dd>
          <dt className="text-muted-foreground">Trade</dt>
          <dd>{department}</dd>
          <dt className="text-muted-foreground">Urgency</dt>
          <dd>{priority}</dd>
          <dt className="text-muted-foreground">Assigned to</dt>
          <dd>
            {vendorMode
              ? vendors.find((vendor) => vendor.id === vendorOrgId)?.name ?? "Choose a vendor"
              : assigneeIds.length
                ? assignees.filter((p) => assigneeIds.includes(p.id)).map((p) => p.name).join(", ")
                : "Not assigned yet: sent unassigned"}
          </dd>
          {scheduledDate ? (
            <>
              <dt className="text-muted-foreground">Scheduled</dt>
              <dd>
                {scheduledDate}
                {scheduledTime ? ` at ${scheduledTime}` : ""}
              </dd>
            </>
          ) : null}
        </dl>
      </FocusedAction>
    </Card>
  );
}
