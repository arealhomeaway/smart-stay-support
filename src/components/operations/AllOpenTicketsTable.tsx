import { ticketHash } from "@/lib/ticket-number";
/**
 * Oversight "All open tickets" (change 4, item 2): every open ticket across both teams,
 * with checkboxes and three bulk actions. All writes go through the shared bulk update,
 * which adds an update to each ticket touched with who did it and the reason.
 */
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TicketTable, TablePill, type TicketTableColumn } from "@/components/queue/TicketTable";
import { priorityMeta } from "@/lib/tickets";
import { statusPillLabel } from "@/lib/ticket-table";
import { dueDateLabel } from "@/lib/ticket-due-date";
import { currentOwnerId } from "@/lib/matters";
import { displayName, useStaffDirectory } from "@/hooks/useTeam";
import { formatPropertyLabel } from "@/lib/property-label";
import { rollUpReported, teamBTab } from "@/lib/team-b-view";
import { bulkUpdateTicketsFn } from "@/lib/queue-bulk.functions";
import { BULK_LIMIT } from "@/lib/queue-bulk";
import { selectedTicketIds, movableTicketIds, type OpenRow } from "@/lib/oversight-bulk";

type Action = "due" | "assign" | "close" | "";

export function AllOpenTicketsTable({ tickets }: { tickets: OpenRow[] }) {
  const qc = useQueryClient();
  const { data: staff } = useStaffDirectory();
  const rows = useMemo(() => {
    const reported = tickets.filter((t) => teamBTab(t as never) === "reported");
    const other = tickets.filter((t) => teamBTab(t as never) !== "reported");
    return [...other, ...rollUpReported(reported as never)] as OpenRow[];
  }, [tickets]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<Action>("");
  const [dueOn, setDueOn] = useState("");
  const [assignee, setAssignee] = useState("");
  const [busy, setBusy] = useState(false);

  const chosen = rows.filter((r) => picked.has(r.id));
  const ids = selectedTicketIds(chosen);
  const movable = movableTicketIds(chosen);
  const allOn = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const ready = action === "due" ? Boolean(dueOn) && movable.ids.length > 0
    : action === "assign" ? Boolean(assignee) : action === "close";

  const run = async () => {
    if (!action) return;
    setBusy(true);
    let updated = 0; const skipped: string[] = [];
    try {
      const targetIds = action === "due" ? movable.ids : ids;
      for (let i = 0; i < targetIds.length; i += BULK_LIMIT) {
        const r = await bulkUpdateTicketsFn({ data: {
          ticketIds: targetIds.slice(i, i + BULK_LIMIT), action,
          ...(action === "due" ? { dueOn } : {}),
          ...(action === "assign" ? { assigneeId: assignee } : {}),
        } });
        updated += r.updated;
        skipped.push(...r.skipped.map((s) => `${s.ref ? `${ticketHash(s)}: ` : ""}${s.why}`));
      }
      toast.success(action === "close" ? `${updated} tickets closed` : `${updated} tickets updated${action === "due" && movable.skipped ? ` · ${movable.skipped} SLA-locked tickets skipped` : ""}`, { duration:3000 });
      if (skipped.length) toast.error(`Not changed: ${skipped.slice(0, 3).join("; ")}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ""}`);
      setPicked(new Set()); setAction(""); setDueOn(""); setAssignee("");
      await qc.invalidateQueries({ queryKey: ["oversight"] });
      await qc.invalidateQueries({ queryKey: ["team-queue"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That change could not be saved.");
    } finally { setBusy(false); }
  };

  const columns: TicketTableColumn<OpenRow>[] = [
    {key:"description",header:"Description",track:"minmax(260px,1.6fr)",cell:r=><div className="min-w-0 space-y-1"><Link to="/tickets/$ticketId" params={{ticketId:r.id}} search={r.rollup?{issues:r.rollup.map(t=>t.id).join(",")}: {}} className="block font-medium hover:underline">{r.ref&&!r.rollup?`${ticketHash(r)} `:""}{r.title??"Ticket"}</Link><TablePill className={r.external_source==="breezeway"||r.source_channel==="breezeway"?"border-transparent bg-ops-source text-ops-source-foreground":"border-transparent bg-ops-manual text-ops-manual-foreground"}>{r.external_source==="breezeway"||r.source_channel==="breezeway"?"Breezeway":"Manual"}</TablePill></div>},
    {key:"property",header:"Property",track:"minmax(170px,1fr)",cell:r=>r.properties?formatPropertyLabel(r.properties as never).full:""},
    {key:"priority",header:"Priority",track:"72px",cell:r=><TablePill className={r.priority==="p1"?"border-transparent bg-ops-urgent text-ops-urgent-foreground":r.priority==="p2"?"border-transparent bg-ops-info text-ops-info-foreground":"border-transparent bg-ops-neutral text-ops-neutral-foreground"}>{priorityMeta(r.priority??"p3").short}</TablePill>},
    {key:"type",header:"Ticket type",track:"150px",cell:r=>r.work_types?.name??"Maintenance"},
    {key:"owner",header:"Owner",track:"140px",cell:r=>{const id=currentOwnerId(r);return id?displayName((staff??[]).find(p=>p.id===id)??null):<span className="text-muted-foreground">Unclaimed</span>;}},
    {key:"status",header:"Status",track:"150px",cell:r=><TablePill>{statusPillLabel(r)}</TablePill>},
    {key:"due",header:"Due",track:"150px",cell:r=><span className="inline-flex items-center gap-1.5 text-xs">{r.due_on?dueDateLabel(r.due_on,new Date()):"Not set"}{r.due_locked?<Lock className="size-3 shrink-0" aria-label="Locked"/>:null}</span>},
  ];
  const pickCell=(r:OpenRow)=><label className="inline-flex min-h-11 min-w-11 items-center justify-center"><input type="checkbox" className="size-5" aria-label={`Select ${r.title??"ticket"}`} checked={picked.has(r.id)} onChange={()=>toggle(r.id)}/></label>;
  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">All open tickets</h2><p className="mt-1 text-sm text-muted-foreground">{ids.length} selected</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={action==="due"?"default":"outline"} className="min-h-11" disabled={!ids.length||busy} onClick={()=>{setAction("due");toast.info(`Date picker opens for ${movable.ids.length} tickets. ${movable.skipped} SLA-locked tickets skipped.`);}}>Move due date</Button>
          <Button variant={action==="assign"?"default":"outline"} className="min-h-11" disabled={!ids.length||busy} onClick={()=>setAction("assign")}>Reassign</Button>
          <Button variant="default" className="min-h-11" disabled={!ids.length||busy} onClick={()=>setAction("close")}>Close selected</Button>
        </div>
      </header>
      {action?<div className="flex flex-wrap items-center gap-2">
        {action==="due"?<><Input type="date" className="min-h-11 w-44" aria-label="New due date" value={dueOn} onChange={e=>setDueOn(e.target.value)}/><p className="text-xs text-muted-foreground">{movable.skipped} SLA-locked tickets skipped.</p></>:null}
        {action==="assign"?<><p className="text-sm">Pick a person to reassign {ids.length} tickets</p><Select value={assignee} onValueChange={setAssignee}><SelectTrigger className="min-h-11 w-56" aria-label="Choose a person"><SelectValue placeholder="Choose a person"/></SelectTrigger><SelectContent>{(staff??[]).map(p=><SelectItem key={p.id} value={p.id}>{displayName(p)}</SelectItem>)}</SelectContent></Select></>:null}
        <Button className="min-h-11" disabled={!ready||busy} onClick={()=>void run()}>{busy?"Saving...":"Apply"}</Button>
        <Button variant="ghost" className="min-h-11" disabled={busy} onClick={()=>{setPicked(new Set());setAction("");}}>Clear</Button>
      </div>:null}
      <TicketTable flat columns={columns} groups={[{key:"all",label:"All open tickets",header:null,rows,empty:"Nothing here for this filter."}]} rowKey={r=>r.id} renderRow={(_r,props,children)=><div {...props}>{children}</div>} lead={{header:"Select ticket",headerControl:<label className="inline-flex min-h-11 min-w-11 items-center justify-center"><input type="checkbox" aria-label="Select all" className="size-5" checked={allOn} onChange={()=>setPicked(allOn?new Set():new Set(rows.map(r=>r.id)))}/></label>,track:"48px",cell:pickCell}} minWidth={1190} label="All open tickets" testId="oversight-open-tickets"/>
    </section>
  );
}
