import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MultiFileUpload } from '@/components/MultiFileUpload';
import { useOwnerCardUpload, useOpenOwnerFile } from '@/components/owner/CompletedCardPanel';
import { LinkedText } from '@/components/owner/LinkedText';
import { centralToday } from '@/lib/central-today';
import { activityCounter, OWNER_ACTIVITY_MAX, ownerSaveMessage } from '@/lib/owner-save-error';
import { readOwnerWorkHistory, saveOwnerCardWork } from '@/lib/owner-work-history.functions';
import type { WorkHistoryRow } from '@/lib/owner-work-history';
import { checklistComplete, isDisplayField, safeCardUrl, type OutputField } from '@/lib/ao-ui';
import { loadCardProgress, saveCardProgress } from '@/lib/ao-data';
import { ExternalLink } from 'lucide-react';
import { shortDate } from '@/lib/owner-opportunity-board';
import { isRepeatableCard, recentReviewMonths, repeatCloseLabel, repeatSeriesLine, repeatSourceField, repeatSourceLabel, type OwnerCardSourceOption } from '@/lib/active-owner-meetings';

export function OwnerWorkForm({programId, source='work', cardId=null, propertyId=null, title='Added work', fields=[], readOnly=false, initial=null, publicationId, approvalId, decisionChoices, reviewId=null, repeatRule=null, cardCode=null, sourceOptions=[], onSaved}: {
 programId:string; source?:string; cardId?:string|null; propertyId?:string|null; title?:string;
 fields?:OutputField[]; readOnly?:boolean; initial?:WorkHistoryRow|null; publicationId?:string; approvalId?:string;
 reviewId?:string|null; decisionChoices?: {value:string; label:string}[]; repeatRule?:string|null; cardCode?:string|null; sourceOptions?:OwnerCardSourceOption[]; onSaved?:()=>void;
}) {
 const repeating=isRepeatableCard({repeat_rule:repeatRule});
 const sourceField=repeatSourceField(cardCode);
 const availableSources=cardCode==='A66'?recentReviewMonths(centralToday()):sourceOptions;
 const read = useServerFn(readOwnerWorkHistory);
 const q = useQuery({queryKey:['owner-work-history',programId],queryFn:()=>read({data:{programId}})});
 const rows=(q.data??[]).filter(r=>!r.superseded && cardId && (r.cardId===cardId || Boolean(reviewId && r.reviewId===reviewId)));
 const saved=initial??rows.find(r=>r.cardId===cardId)??rows[0]??null;
 const seriesRows=rows.length?rows:saved?[saved]:[];
 const seriesLine=repeatSeriesLine(seriesRows,repeatRule);
 const [mode,setMode]=useState<'view'|'edit'|'add'>(initial?'edit':'view');
 const [activity,setActivity]=useState(typeof initial?.values['activity']==='string'?initial.values['activity']:initial?.activity??'');
 const [hours,setHours]=useState(initial?String(Math.floor(initial.minutes/60)):'');
 const [minutes,setMinutes]=useState(initial?String(initial.minutes%60):'');
 const [day,setDay]=useState(initial?.date.slice(0,10)??centralToday());
 const [link,setLink]=useState(typeof initial?.values['link']==='string'?initial.values['link']:'');
 const [values,setValues]=useState<Record<string,string|number|boolean|null>>(initial?.values??(sourceField&&availableSources.length===1?{[sourceField]:availableSources[0]!.key}:{}));
 const [files,setFiles]=useState(initial?.files??[]);
 // Checklist cards keep each tick in the database so the owner can leave and come back.
 const checks=fields.filter(f=>f.type==='check');
 const progressCard=source==='plan'&&checks.length>0&&cardId?cardId:null;
 const progress=useQuery({queryKey:['ao-card-progress',progressCard],queryFn:()=>loadCardProgress(progressCard!),enabled:Boolean(progressCard)&&!initial,retry:false});
 useEffect(()=>{if(progress.data)setValues(v=>({...progress.data,...v}));},[progress.data]);
 const tick=(k:string,on:boolean)=>{const next={...values,[k]:on};setValues(next);
  if(progressCard&&!readOnly){const only=Object.fromEntries(checks.map(c=>[c.key,next[c.key]===true]));void saveCardProgress(progressCard,only).catch(e=>toast.error(ownerSaveMessage(e)));}};
 const resources=fields.filter(isDisplayField).length?<div className="space-y-2" data-testid="card-resources">{fields.filter(isDisplayField).map(f=>f.type==='heading'?<h3 key={f.key} className="pt-2 text-sm font-semibold">{f.label}</h3>:f.type==='callout'?<LinkedText key={f.key} text={f.label} className="block whitespace-pre-wrap rounded-md border border-primary/30 bg-primary/5 p-3 text-sm"/>:safeCardUrl(f.url)?<a key={f.key} href={safeCardUrl(f.url)!} target="_blank" rel="noopener noreferrer" className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent"><span className="min-w-0"><span className="block font-medium text-primary">{f.label}</span>{f.note?<span className="block text-muted-foreground">{f.note}</span>:null}</span><ExternalLink className="size-4 shrink-0" aria-hidden/></a>:<p key={f.key} className="text-sm">{f.label}</p>)}</div>:null;
 const checklistBlocks=checks.length>0&&!checklistComplete(fields,values);
 const [busy,setBusy]=useState(false);
 const [closeSeries,setCloseSeries]=useState(false);
 const key=useRef(crypto.randomUUID());
 const upload=useOwnerCardUpload(propertyId);
 const call=useServerFn(saveOwnerCardWork); const qc=useQueryClient();
 const save=useMutation({mutationFn:()=>call({data:{saveKey:key.current,programId,source,cardId,propertyIds:propertyId?[propertyId]:[],
  activity,minutes:(Number(hours)||0)*60+(Number(minutes)||0),entryDate:day,
  values:{...values,activity,link},files,paths:[],phase:'ongoing',mode:mode==='add'?'add':'save',
  ...(mode==='edit'&&saved?.saveId?{editSaveId:saved.saveId}:{}),
  ...(mode==='edit'&&saved?.entryId?{editEntryId:saved.entryId}:{}),
  ...(repeating&&closeSeries?{closeSeries:true}:{}),
  ...(typeof values['decision']==='string'?{decision:values['decision']}:{}),...(publicationId?{publicationId}:{}),...(approvalId?{approvalId}:{})}}),
  onSuccess:async()=>{key.current=crypto.randomUUID();setMode('view');setActivity('');setLink('');setHours('');setMinutes('');setCloseSeries(false);
   await Promise.all(['owner-work-history','owner-home','ao-owner-plan','ao-card-answer','owner-opportunities','owner-onboarding','owner-approvals'].map(k=>qc.invalidateQueries({queryKey:[k]})));
   toast.success('Saved'); onSaved?.();},onError:e=>toast.error(ownerSaveMessage(e))});
 const begin=(next:'edit'|'add')=>{setMode(next);key.current=crypto.randomUUID();setCloseSeries(false);setActivity(next==='edit'?(typeof saved?.values['activity']==='string'?saved.values['activity']:saved?.activity??''):'');setLink(next==='edit'&&typeof saved?.values['link']==='string'?saved.values['link']:'');
  setHours(next==='edit'?String(Math.floor((saved?.minutes??0)/60)):'');setMinutes(next==='edit'?String((saved?.minutes??0)%60):'');
  setValues(next==='edit'?saved?.values??{}:{});setFiles(next==='edit'?saved?.files??[]:[]);setDay(next==='edit'?saved?.date.slice(0,10)??centralToday():centralToday());};
 if(saved&&mode==='view') return <section className="space-y-3 pb-16" aria-label="Saved card">
  {resources}
  <p className="font-semibold text-success">Saved</p><p className="numeric">{repeating?seriesLine:`${(rows.length?rows.reduce((n,r)=>n+r.minutes,0):saved.minutes)/60} hrs · ${shortDate(saved.date)}`}</p>
  <LinkedText text={saved.activity} className="whitespace-pre-wrap break-words" />
  {saved.files.map(f=><SavedWorkFile key={f.document_id} file={f}/>)}
  {!readOnly?<div className="flex flex-wrap justify-end gap-2"><Button variant="outline" className="min-h-11" onClick={()=>begin('edit')}>Edit</Button><Button variant="outline" className="min-h-11" onClick={()=>begin('add')}>Add more time</Button></div>:null}
 </section>;
 return <form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!readOnly&&!save.isPending)save.mutate();}} aria-label={`Save work on ${title}`}>
  {resources}
  {checks.length?<fieldset className="space-y-2" disabled={readOnly}><legend className="text-sm font-semibold">Checklist</legend>{checks.map(f=><label key={f.key} className="flex min-h-11 items-center gap-3 rounded-md border p-3 text-sm"><Checkbox checked={values[f.key]===true} onCheckedChange={c=>tick(f.key,c===true)} aria-label={f.label}/><span>{f.label}{f.optional?<span className="text-muted-foreground"> (optional)</span>:null}</span></label>)}</fieldset>:null}
  {repeating?<p className="text-sm font-medium" data-testid="meeting-series-total">{seriesLine}</p>:null}
  <div className="space-y-1"><Label htmlFor={`work-${cardId??'added'}`}>What did you do?</Label><Textarea id={`work-${cardId??'added'}`} value={activity} maxLength={OWNER_ACTIVITY_MAX} onChange={e=>setActivity(e.target.value)}/><p className="text-right text-xs text-muted-foreground" aria-live="polite">{activityCounter(activity)}</p></div>
  <fieldset disabled={readOnly} className="space-y-3">
  {sourceField?<div><Label htmlFor={`source-${sourceField}`}>{repeatSourceLabel(cardCode)}</Label><select id={`source-${sourceField}`} className="min-h-11 w-full rounded-md border bg-background px-3" value={String(values[sourceField]??'')} onChange={e=>setValues({...values,[sourceField]:e.target.value})}><option value="">Choose</option>{availableSources.map(option=><option key={option.key} value={option.key}>{option.label}</option>)}</select></div>:null}
  {fields.filter(f=>f.type!=='yes_no'&&f.type!=='check'&&!isDisplayField(f)).map(f=><div key={f.key}><Label htmlFor={`field-${f.key}`}>{f.label}</Label>{f.type==='long_text'?<Textarea id={`field-${f.key}`} value={String(values[f.key]??'')} onChange={e=>setValues({...values,[f.key]:e.target.value})}/>:<Input id={`field-${f.key}`} className="min-h-11" type={f.type==='number'?'number':f.type==='date'?'date':'text'} value={String(values[f.key]??'')} onChange={e=>setValues({...values,[f.key]:e.target.value})}/>}</div>)}
  {fields.filter(f=>f.type==='yes_no').map(f=><div key={f.key}><Label htmlFor={`choice-${f.key}`}>{f.label}</Label><select id={`choice-${f.key}`} className="min-h-11 w-full rounded-md border bg-background px-3" value={String(values[f.key]??'')} onChange={e=>setValues({...values,[f.key]:e.target.value})}><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></div>)}
  {decisionChoices?.length?<div><Label htmlFor="work-decision">Your choice</Label><select id="work-decision" className="min-h-11 w-full rounded-md border bg-background px-3" value={String(values['decision']??'')} onChange={e=>setValues({...values,decision:e.target.value})}><option value="">Choose</option>{decisionChoices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></div>:null}
  <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="work-hours">Hours</Label><Input id="work-hours" type="number" value={hours} onChange={e=>setHours(e.target.value)}/></div><div><Label htmlFor="work-minutes">Minutes</Label><Input id="work-minutes" type="number" value={minutes} onChange={e=>setMinutes(e.target.value)}/></div></div>
  <div><Label htmlFor="work-date">Date</Label><Input id="work-date" type="date" value={day} onChange={e=>setDay(e.target.value)}/></div>
  <div><Label htmlFor="work-link">Link or file (optional)</Label><Input id="work-link" value={link} onChange={e=>setLink(e.target.value)}/></div>
  {files.map(f=><div key={f.document_id} className="flex items-center justify-between gap-2"><SavedWorkFile file={f}/><Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0" aria-label={`Remove ${f.name||'file'}`} onClick={()=>setFiles(v=>v.filter(x=>x.document_id!==f.document_id))}>Remove</Button></div>)}
  {propertyId?<MultiFileUpload label="Add file" autoStart upload={upload} onBusyChange={setBusy} onResults={r=>setFiles(v=>[...v,...r.filter(x=>!v.some(f=>f.document_id===x.document_id))])}/>:null}
  {repeating?<label className="flex min-h-11 items-center gap-3 rounded-md border p-3 text-sm"><Checkbox checked={closeSeries} onCheckedChange={checked=>setCloseSeries(checked===true)}/>{repeatCloseLabel(repeatRule)}</label>:null}
  </fieldset>
  {checklistBlocks&&!readOnly?<p className="text-sm text-muted-foreground">Check off each item to finish this card.</p>:null}
  {save.isError?<p role="alert" className="text-sm text-destructive">{ownerSaveMessage(save.error)}</p>:null}
  <div className="flex justify-end gap-2">{readOnly?<p className="self-center text-sm text-muted-foreground">Preview only. The homeowner saves here.</p>:null}<Button type="submit" className="min-h-11" disabled={readOnly||save.isPending||busy||checklistBlocks||Boolean(sourceField&&!values[sourceField])}>{save.isPending?'Saving...':'Save'}</Button>{mode!=='view'&&!readOnly?<Button type="button" variant="ghost" className="min-h-11" onClick={()=>setMode('view')}>Cancel</Button>:null}</div>
 </form>;
}

export function SavedWorkFile({file}:{file:{document_id:string;name:string}}) {
 // Same signed document link used by completed cards and staff views.
 const [opening,setOpening]=useState(false); const openFile=useOpenOwnerFile();
 const open=async()=>{setOpening(true);try{await openFile(file);}catch(e){toast.error(ownerSaveMessage(e));}finally{setOpening(false);}};
 return <Button type="button" variant="link" className="min-h-11 max-w-full whitespace-normal break-words" disabled={opening} onClick={()=>void open()}>{file.name||'File'}</Button>;
}
