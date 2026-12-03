import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState, SectionCard } from "@/components/ui/page";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRole } from "@/hooks/useRole";
import { centralToday } from "@/lib/central-today";
import {
  EXTENSION_OUTCOME_LABEL,
  EXTENSION_OUTCOMES,
  extensionDueState,
  extensionGroup,
  extensionStatusLabel,
  type ExtensionCheckInRow,
  type ExtensionOutcome,
} from "@/lib/extension-check-ins";
import {
  closeExtensionCheckIn,
  loadExtensionCheckIns,
  recordExtensionCheckIn,
} from "@/lib/extension-check-ins.functions";
import { ownerRezBookingUrl } from "@/lib/ownerrez-links";
import { formatPropertyLabel } from "@/lib/property-label";

const GROUPS = [
  ["todo", "To do"],
  ["waiting", "Waiting"],
  ["decided", "Decided"],
  ["closed", "Closed"],
] as const;
type Group = (typeof GROUPS)[number][0];

const fmt = (value: string) => new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const fmtTime = (value: string) => new Date(value).toLocaleString("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago",
});

function tone(row: ExtensionCheckInRow, today: string) {
  const state = extensionDueState(row, today);
  if (state === "late") return "danger" as const;
  if (state === "due") return "warning" as const;
  if (state === "waiting") return "info" as const;
  if (state === "decided" || state === "closed") return "success" as const;
  return "outline" as const;
}

export function ExtensionCheckInsSection() {
  const today = centralToday();
  const role = useRole();
  const queryClient = useQueryClient();
  const load = useServerFn(loadExtensionCheckIns);
  const record = useServerFn(recordExtensionCheckIn);
  const close = useServerFn(closeExtensionCheckIn);
  const q = useQuery({ queryKey: ["extension-check-ins"], queryFn: () => load() });
  const rows = useMemo(() => q.data?.rows ?? [], [q.data?.rows]);
  const [group, setGroup] = useState<Group>("todo");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ExtensionOutcome | "">("");
  const [note, setNote] = useState("");
  const [extensionUntil, setExtensionUntil] = useState("");
  const [blockEndOn, setBlockEndOn] = useState("");
  const [confirmClose, setConfirmClose] = useState(false);
  const selected = rows.find((row) => row.blockId === selectedId) ?? null;
  const visible = rows.filter((row) => extensionGroup(row) === group);
  const dueCount = rows.filter((row) => extensionGroup(row) === "todo" && ["due", "late"].includes(extensionDueState(row, today))).length;

  const resetForm = () => {
    setOutcome("");
    setNote("");
    setExtensionUntil("");
    setBlockEndOn("");
    setConfirmClose(false);
  };
  const openRow = (row: ExtensionCheckInRow) => {
    resetForm();
    setSelectedId(row.blockId);
  };
  const recordMutation = useMutation({
    mutationFn: record,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["extension-check-ins"] });
      toast.success("Extension check-in saved.");
      resetForm();
    },
  });
  const closeMutation = useMutation({
    mutationFn: close,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["extension-check-ins"] });
      toast.success("Extension check-in closed.");
      resetForm();
    },
  });

  const save = () => {
    if (!selected || !outcome) return;
    recordMutation.mutate({ data: {
      blockId: selected.blockId,
      outcome,
      note,
      extensionUntil: extensionUntil || null,
      blockEndOn: blockEndOn || null,
      expectedUpdatedAt: selected.updatedAt,
    } });
  };
  const closeSelected = () => {
    if (!selected) return;
    closeMutation.mutate({ data: { blockId: selected.blockId, note, expectedUpdatedAt: selected.updatedAt } });
  };

  return (
    <SectionCard
      title={`Extension check-ins${dueCount ? ` (${dueCount})` : ""}`}
      description="Long stays with an extension hold in OwnerRez."
      bodyClassName="p-0"
    >
      {q.isLoading ? <p className="px-5 py-4 text-sm text-muted-foreground">Loading…</p>
        : q.isError ? <p className="px-5 py-4 text-sm text-destructive">Could not load extension check-ins. Try again soon.</p>
        : !q.data?.available ? <div className="px-5 py-4"><EmptyState title="Extension check-ins are not available yet." /></div>
        : <>
          <div className="flex gap-1 overflow-x-auto border-b px-3 py-2" role="tablist" aria-label="Extension check-in views">
            {GROUPS.map(([key, label]) => {
              const count = rows.filter((row) => extensionGroup(row) === key).length;
              return <button
                key={key}
                type="button"
                role="tab"
                aria-selected={group === key}
                onClick={() => setGroup(key)}
                className={`min-h-11 shrink-0 rounded-md px-3 text-sm font-medium ${group === key ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >{label} ({count})</button>;
            })}
          </div>
          {visible.length === 0 ? <div className="px-5 py-4"><EmptyState title={`Nothing in ${GROUPS.find(([key]) => key === group)?.[1].toLowerCase()}.`} /></div>
            : <ul className="divide-y">
              {visible.map((row) => {
                const home = formatPropertyLabel(row.home).primary;
                const bookingUrl = ownerRezBookingUrl(row.bookingId);
                const blockUrl = ownerRezBookingUrl(row.blockId);
                return <li key={row.blockId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                  <button type="button" onClick={() => openRow(row)} className="min-h-11 min-w-0 flex-1 rounded-md text-left sm:flex sm:items-center sm:gap-3">
                    <span className="block min-w-0 sm:flex-1">
                      <span className="block truncate font-medium">{home}</span>
                      <span className="block text-sm text-muted-foreground">
                        {row.guestFirstName ? `${row.guestFirstName} · ` : ""}Checkout {fmt(row.checkoutOn)} · {row.nights} night hold · ends {fmt(row.blockEnd)}
                      </span>
                      {row.updatedBy && row.updatedAt ? <span className="mt-0.5 block text-xs text-muted-foreground">Updated by {row.updatedBy} · {fmtTime(row.updatedAt)} Central</span> : null}
                    </span>
                    <Badge variant={tone(row, today)} className="mt-2 inline-flex sm:mt-0">{extensionStatusLabel(row, today)}</Badge>
                  </button>
                  <div className="flex min-h-11 items-center gap-3 pl-1 sm:pl-0">
                    {bookingUrl ? <a href={bookingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">Booking <ExternalLink aria-hidden="true" /></a> : null}
                    {blockUrl ? <a href={blockUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm text-primary underline-offset-4 hover:underline">Block <ExternalLink aria-hidden="true" /></a> : null}
                  </div>
                </li>;
              })}
            </ul>}
        </>}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) { setSelectedId(null); resetForm(); } }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selected ? <>
            <DialogHeader>
              <DialogTitle>{formatPropertyLabel(selected.home).primary}</DialogTitle>
              <DialogDescription>
                {selected.guestFirstName ? `${selected.guestFirstName} · ` : ""}Checkout {fmt(selected.checkoutOn)} · hold ends {fmt(selected.blockEnd)}
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="font-medium">{selected.blockTitle}</p>
              <p className="mt-1 text-muted-foreground">Check-in date {fmt(selected.checkInDueOn)} · {selected.nights} nights held</p>
              {selected.extensionUntil ? <p className="mt-1">Extended through {fmt(selected.extensionUntil)}</p> : null}
            </div>

            {!role.readOnly && selected.status !== "closed" ? <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="extension-outcome" className="text-sm font-medium">What happened?</label>
                <Select value={outcome} onValueChange={(value) => setOutcome(value as ExtensionOutcome)}>
                  <SelectTrigger id="extension-outcome" className="h-11"><SelectValue placeholder="Choose an update" /></SelectTrigger>
                  <SelectContent>
                    {EXTENSION_OUTCOMES.map((value) => <SelectItem key={value} value={value} className="min-h-11">{EXTENSION_OUTCOME_LABEL[value]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {outcome === "extended" ? <div className="space-y-2">
                <label htmlFor="extension-until" className="text-sm font-medium">New departure date</label>
                <Input id="extension-until" type="date" className="h-11" value={extensionUntil} onChange={(event) => setExtensionUntil(event.target.value)} />
              </div> : null}
              {outcome === "block_shortened" ? <div className="space-y-2">
                <label htmlFor="block-end" className="text-sm font-medium">New block end date</label>
                <Input id="block-end" type="date" className="h-11" value={blockEndOn} onChange={(event) => setBlockEndOn(event.target.value)} />
              </div> : null}
              <div className="space-y-2">
                <label htmlFor="extension-note" className="text-sm font-medium">Update comments</label>
                <Textarea id="extension-note" value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} placeholder="Add the guest answer, follow-up detail or next step." />
              </div>
              {recordMutation.isError ? <p className="text-sm text-destructive">{recordMutation.error.message}</p> : null}
              <Button className="h-11 w-full" disabled={!outcome || recordMutation.isPending || closeMutation.isPending} onClick={save}>
                {recordMutation.isPending ? "Saving…" : "Save update"}
              </Button>
            </div> : null}

            {q.data?.canClose && !role.readOnly && selected.status !== "closed" ? <div className="border-t pt-4">
              {!confirmClose ? <Button variant="outline" className="h-11" onClick={() => setConfirmClose(true)}>Close check-in</Button>
                : <div className="space-y-3 rounded-lg border p-3">
                  <p className="text-sm">Close this check-in and keep its full history?</p>
                  {closeMutation.isError ? <p className="text-sm text-destructive">{closeMutation.error.message}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="h-11" onClick={() => setConfirmClose(false)}>Cancel</Button>
                    <Button className="h-11" disabled={closeMutation.isPending || recordMutation.isPending} onClick={closeSelected}>{closeMutation.isPending ? "Closing…" : "Close check-in"}</Button>
                  </div>
                </div>}
            </div> : null}

            <div className="space-y-3 border-t pt-4">
              <h3 className="font-medium">History</h3>
              {selected.events.length === 0 ? <p className="text-sm text-muted-foreground">No updates saved yet.</p>
                : <ol className="space-y-3">
                  {selected.events.map((event) => <li key={event.id} className="border-l-2 pl-3 text-sm">
                    <p className="font-medium">{event.kind === "closed" ? "Closed" : EXTENSION_OUTCOME_LABEL[event.kind]}</p>
                    {event.note ? <p className="mt-1 whitespace-pre-wrap">{event.note}</p> : null}
                    {event.extensionUntil ? <p className="mt-1">Extended through {fmt(event.extensionUntil)}</p> : null}
                    {event.blockEndOn ? <p className="mt-1">Block ends {fmt(event.blockEndOn)}</p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">{event.authorName} · {fmtTime(event.createdAt)} Central</p>
                  </li>)}
                </ol>}
            </div>
            <DialogFooter />
          </> : null}
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
