import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from '@/components/ui/table';
import { getEmailTemplateLibrary } from '@/lib/email-template-library.functions';
import { saveEmailTemplate, retireEmailTemplate } from '@/lib/email-composer.functions';
import { AUDIENCE_LABELS, CONTEXT_LABELS, MERGE_FIELDS, type ComposerContext, type MessageAudience } from '@/lib/email-composer';

import type { EmailDepartment, EmailTemplateRow } from '@/lib/email-template-library';

export function EmailTemplateLibrary({ department }: { department: EmailDepartment }) {
  const load = useServerFn(getEmailTemplateLibrary);
  const save = useServerFn(saveEmailTemplate);
  const retire = useServerFn(retireEmailTemplate);
  const qc = useQueryClient();
  const library = useQuery({ queryKey: ['email-template-library', department], queryFn: () => load({ data: { department } }) });
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('all');
  const [showRetired, setShowRetired] = useState(false);
  const [editing, setEditing] = useState<EmailTemplateRow | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [audience, setAudience] = useState<MessageAudience>('owner');
  const [contexts, setContexts] = useState<string[]>(department === 'onboarding' ? ['onboarding_task'] : ['ticket']);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  function edit(row: EmailTemplateRow | null) {
    setEditing(row); setName(row?.name ?? ''); setAudience((row?.audience as MessageAudience) ?? 'owner');
    setContexts(row?.contexts ?? (department === 'onboarding' ? ['onboarding_task'] : ['ticket']));
    setSubject(row?.subject ?? ''); setBody(row?.body ?? ''); setOpen(true);
  }
  function refresh() {
    void qc.invalidateQueries({ queryKey: ['email-template-library'] });
    void qc.invalidateQueries({ queryKey: ['composer-context'] });
    void qc.invalidateQueries({ queryKey: ['template-step-kinds'] });
    void qc.invalidateQueries({ queryKey: ['direct-booking'] });
  }
  const saving = useMutation({
    mutationFn: () => save({ data: { id: editing?.id ?? null, name, audience, contexts, subject, body, active: editing?.active ?? true } }),
    onSuccess: () => { toast.success('Template saved.'); setOpen(false); refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const retiring = useMutation({ mutationFn: (id: string) => retire({ data: { id } }),
    onSuccess: () => { toast.success('Template retired.'); setOpen(false); refresh(); }, onError: (error: Error) => toast.error(error.message) });
  const rows = library.data?.templates ?? [];
  const stages = [...new Set(rows.flatMap((r) => r.stages ?? []))];
  const visible = rows.filter((r) => Boolean(r.active) !== showRetired &&
    `${r.name} ${r.subject}`.toLowerCase().includes(search.trim().toLowerCase()) &&
    (stage === 'all' || (stage === 'unlinked' ? !r.stages?.length : r.stages?.includes(stage))));
  const canEdit = library.data?.canEdit === true;
  if (library.isPending) return <p className="text-muted-foreground">Loading email templates...</p>;
  if (library.isError) return <p role="alert" className="text-destructive">{library.error.message}</p>;
  return <section className="space-y-4" aria-label={`${department === 'onboarding' ? 'Onboarding' : 'Operations'} email templates`}>
    <div className="flex flex-wrap items-center gap-3">
      <Input className="min-h-11 w-full sm:max-w-sm" aria-label="Find email templates" placeholder="Find by title or subject" value={search} onChange={(e) => setSearch(e.target.value)} />
      {department === 'onboarding' && <Select value={stage} onValueChange={setStage}><SelectTrigger className="min-h-11 w-full sm:w-64" aria-label="Plan stage"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All plan stages</SelectItem>{stages.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}<SelectItem value="unlinked">No stage linked</SelectItem></SelectContent></Select>}
      <label className="flex min-h-11 items-center gap-2 text-sm"><Checkbox checked={showRetired} onCheckedChange={(v) => setShowRetired(v === true)} />Retired</label>
      {canEdit && <Button className="min-h-11 sm:ml-auto" onClick={() => edit(null)}>New email template</Button>}
    </div>
    <Table><TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Subject</TableHead>{department === 'onboarding' && <TableHead>Plan stage</TableHead>}<TableHead>Audience</TableHead></TableRow></TableHeader><TableBody>
      {visible.map((r) => <TableRow key={r.id}><TableCell><Button className="min-h-11 h-auto max-w-64 justify-start whitespace-normal text-left" variant="link" onClick={() => edit(r)}>{r.name}</Button></TableCell><TableCell className="min-w-48 max-w-sm whitespace-normal break-words">{r.subject}</TableCell>{department === 'onboarding' && <TableCell className="min-w-40 whitespace-normal">{r.stages?.length ? r.stages.join(', ') : 'No stage linked'}</TableCell>}<TableCell>{AUDIENCE_LABELS[r.audience as MessageAudience]}</TableCell></TableRow>)}
    </TableBody></Table>
    {!visible.length && <p className="text-sm text-muted-foreground">No email templates found.</p>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing?.name ?? 'New email template'}</DialogTitle><DialogDescription>{department === 'onboarding' ? 'Onboarding' : 'Operations'}</DialogDescription></DialogHeader>
      <div className="space-y-4"><div className="space-y-2"><Label htmlFor="library-name">Title</Label><Input id="library-name" value={name} readOnly={!canEdit} onChange={(e) => setName(e.target.value)} /></div>
        <div className="space-y-2"><Label>Audience</Label><Select value={audience} onValueChange={(v) => setAudience(v as MessageAudience)} disabled={!canEdit}><SelectTrigger className="min-h-11" aria-label="Audience"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(AUDIENCE_LABELS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent></Select></div>
        {department === 'operations' && <div className="space-y-2"><Label>Used in</Label><div className="flex flex-wrap gap-4">{['ticket', 'work_order', 'property', 'direct_booking'].map((c) => <label key={c} className="flex min-h-11 items-center gap-2 text-sm"><Checkbox disabled={!canEdit} checked={contexts.includes(c)} onCheckedChange={(v) => setContexts((prev) => v ? [...new Set([...prev, c])] : prev.filter((x) => x !== c))} />{c === 'direct_booking' ? 'Direct Bookings' : CONTEXT_LABELS[c as ComposerContext]}</label>)}</div></div>}
        <div className="space-y-2"><Label htmlFor="library-subject">Subject</Label><Input id="library-subject" readOnly={!canEdit} value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="library-body">Message</Label><Textarea id="library-body" rows={12} readOnly={!canEdit} value={body} onChange={(e) => setBody(e.target.value)} /><p className="text-xs text-muted-foreground">{MERGE_FIELDS.map((f) => `{{${f.key}}}`).join(' · ')}</p></div>
        {canEdit && <div className="flex flex-wrap justify-end gap-2">{editing?.active && <Button className="min-h-11" variant="outline" disabled={retiring.isPending || saving.isPending} onClick={() => retiring.mutate(editing.id)}>Retire</Button>}<Button className="min-h-11" disabled={saving.isPending || retiring.isPending} onClick={() => saving.mutate()}>{saving.isPending ? 'Saving...' : 'Save template'}</Button></div>}
      </div>
    </DialogContent></Dialog>
  </section>;
}