import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { OwnerWorkForm, SavedWorkFile } from '@/components/owner/OwnerWorkForm';
import { DeleteHoursButton } from '@/components/owner/DeleteHoursButton';
import { LinkedText } from '@/components/owner/LinkedText';
import { archiveOwnerDuplicateTimeEntry, readOwnerWorkHistory } from '@/lib/owner-work-history.functions';
import { duplicateHistoryIds, duplicateRemovalIds, historyTotals, historyYearTotals, type WorkHistoryRow } from '@/lib/owner-work-history';
import { shortDate } from '@/lib/owner-opportunity-board';
import { linkCount, linkCountLabel } from '@/lib/owner-links';
import { participationEvidenceUrlFn } from '@/lib/owner-evidence.functions';
import { toast } from 'sonner';

export function OwnerWorkHistory({programId,propertyId=null,userId=null,readOnly=true,goalYears}:{programId:string;propertyId?:string|null;userId?:string|null;readOnly?:boolean;goalYears?:string[]}) {
 const read=useServerFn(readOwnerWorkHistory);
 const archive=useServerFn(archiveOwnerDuplicateTimeEntry);
 const q=useQuery({queryKey:['owner-work-history',programId],queryFn:()=>read({data:{programId}})});
 // Dec 14: show the current version only; earlier versions stay on file.
 const rows=(q.data??[]).filter(r=>!r.superseded);
 const totals=historyTotals(rows,goalYears);
 const yearTotals=historyYearTotals(rows);
 const duplicates=duplicateHistoryIds(rows);
 const removable=duplicateRemovalIds(rows);
 const [editing,setEditing]=useState<WorkHistoryRow|null>(null);
 const [adding,setAdding]=useState(false);
 const [kept,setKept]=useState<Set<string>>(new Set());
 const [archiveCandidate,setArchiveCandidate]=useState<WorkHistoryRow|null>(null);
 const [archiving,setArchiving]=useState(false);

 const removeDuplicate=async()=>{
  if(!archiveCandidate?.entryId)return;
  setArchiving(true);
  try{
   await archive({data:{entryId:archiveCandidate.entryId}});
   await q.refetch();
   setArchiveCandidate(null);
   toast.success('Duplicate removed. The first entry is still saved.');
  }catch{
   toast.error('This duplicate could not be removed. Please try again, and if it happens again, message your ARHA contact.');
  }finally{setArchiving(false);}
 };

 return <section className="space-y-4" aria-label="My history">
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">My history</h2>{!readOnly?<Button className="min-h-11" onClick={()=>setAdding(true)}>Add work</Button>:null}</div>
  <div className="grid grid-cols-3 gap-3 border-y py-4">{[[goalYears?.length===1?`${goalYears[0]} goal hours`:'Goal hours',totals.hours],['To pass 100',totals.to100],['To reach 120',totals.to120]].map(([label,n])=><div key={String(label)}><p className="text-sm text-muted-foreground">{label}</p><p className="numeric text-xl font-semibold">{Number(n).toFixed(1)}</p></div>)}</div>
  {yearTotals.length?<ul className="flex flex-wrap gap-3" aria-label="Hours by work year">{yearTotals.map(y=><li key={y.year} className="rounded-md border px-3 py-2 text-sm"><span className="text-muted-foreground">{y.year} work year</span><span className="numeric ml-2 font-semibold">{(y.minutes/60).toFixed(1)} hrs</span></li>)}</ul>:null}
  {q.isError?<p role="alert">Your history could not load. <Button variant="link" onClick={()=>void q.refetch()}>Try again</Button></p>:q.isPending?<p>Loading...</p>:!rows.length?<p>No work saved yet.</p>:null}
  <ul className="divide-y">{rows.map(r=><li key={r.id} className="space-y-2 py-4" data-history-row={r.id}>
   <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold break-words">{r.title}</p><p className="text-xs text-muted-foreground">{r.kind} · Work {shortDate(r.date)} · Saved {shortDate(r.savedAt)}{r.superseded?' · Original kept':''} · {r.files.length+r.paths.length} {r.files.length+r.paths.length===1?'file':'files'}{linkCount(r.activity)?` · ${linkCountLabel(linkCount(r.activity))}`:''}</p></div><p className="numeric shrink-0">{(r.minutes/60).toFixed(1)} hrs</p></div>
   <LinkedText text={r.activity} className="whitespace-pre-wrap break-words text-sm"/>
   {r.files.map(f=><SavedWorkFile key={f.document_id} file={f}/>)}{r.paths.map((_,i)=><HistoryEvidence key={i} entryId={r.entryId??r.id} index={i}/>)}
   {!readOnly&&(r.actorId===userId||r.entryId)?<div className="flex flex-wrap gap-2">{r.actorId===userId?<Button variant="outline" className="min-h-11" onClick={()=>setEditing(r)}>Edit</Button>:null}{r.entryId?<DeleteHoursButton entryId={r.entryId} label={`${(r.minutes/60).toFixed(1)} hrs on ${shortDate(r.date)}: ${(r.activity??'').slice(0,120)}`} onDeleted={()=>void q.refetch()}/>:null}</div>:null}
   {duplicates.has(r.id)&&!kept.has(r.id)?<div className="space-y-2 border-l-2 border-warning pl-3">
    <p className="text-sm">This looks like a duplicate. Keep both or remove one?</p>
    {!readOnly?<div className="flex flex-wrap gap-2">
     <Button variant="outline" className="min-h-11" onClick={()=>setKept(new Set([...kept,r.id]))}>Keep both</Button>
     {removable.has(r.id)?<Button variant="outline" className="min-h-11" onClick={()=>setArchiveCandidate(r)}>Remove duplicate</Button>:null}
    </div>:null}
   </div>:null}
  </li>)}</ul>
  {(adding||editing)&&!readOnly?<Dialog open onOpenChange={v=>{if(!v){setAdding(false);setEditing(null);}}}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing?'Edit':'Add work'}</DialogTitle></DialogHeader><OwnerWorkForm programId={programId} propertyId={editing?.propertyIds[0]??propertyId} source={editing?.source??'work'} cardId={editing?.cardId??null} title={editing?.title??'Added work'} initial={editing} onSaved={()=>{setAdding(false);setEditing(null);}}/></DialogContent></Dialog>:null}
  <Dialog open={Boolean(archiveCandidate)} onOpenChange={open=>{if(!open&&!archiving)setArchiveCandidate(null);}}>
   <DialogContent>
    <DialogHeader><DialogTitle>Remove duplicate?</DialogTitle></DialogHeader>
    <p className="text-sm text-muted-foreground">This archives the later copy. The first entry stays in your history, and the audit record is kept.</p>
    <div className="flex flex-wrap justify-end gap-2">
     <Button variant="outline" className="min-h-11" disabled={archiving} onClick={()=>setArchiveCandidate(null)}>Cancel</Button>
     <Button variant="destructive" className="min-h-11" disabled={archiving} onClick={()=>void removeDuplicate()}>{archiving?'Removing...':'Remove duplicate'}</Button>
    </div>
   </DialogContent>
  </Dialog>
 </section>;
}
function HistoryEvidence({entryId,index}:{entryId:string;index:number}) {
 const get=useServerFn(participationEvidenceUrlFn);
 const open=async()=>{try{const r=await get({data:{entryId,index}});window.open(r.url,'_blank','noopener,noreferrer');}catch{toast.error('This file could not open. Please try again.');}};
 return <Button variant="link" className="min-h-11" onClick={()=>void open()}>File {index+1}</Button>;
}
