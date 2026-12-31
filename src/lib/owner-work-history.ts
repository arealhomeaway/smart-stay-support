import { createElement } from 'react';
import { mirrorWorkStatus } from '@/lib/owner-home-records';
import { shortDate } from '@/lib/owner-opportunity-board';
import { splitLinks } from '@/lib/owner-links';
import { loggedMinutes } from '@/lib/owner-portal-look';
import { calendarWorkYearTotals, ownerWorkYear } from '@/lib/owner-participation';
export type WorkHistoryRow = {
 id: string; entryId: string | null; saveId: string | null; source: string; cardId: string | null;
 reviewId?: string | null; title: string; kind: 'Card' | 'Added work'; date: string; savedAt: string; activity: string | null;
 minutes: number; superseded: boolean; actorId: string | null; values: Record<string, string | number | boolean | null>;
 files: { document_id: string; name: string }[]; paths: string[]; propertyIds: string[]; flagged: boolean;
 /** What the opportunity asked, her saved notes, and files sent with any version of the entry. */
 asked?: string | null; note?: string | null; evidence?: { entryId: string; index: number; path: string }[];
};
// Two addresses pasted without a space between them are two links.
const urls = (text: string) => splitLinks(text.replace(/([a-z0-9])(https?:\/\/)/gi, '$1 $2')).flatMap(p => p.kind === 'link' ? [p.value] : []);
/** Every link saved with an entry, including links typed in its other fields. A link saved without a web address stays as typed. */
export function savedLinks(row: Pick<WorkHistoryRow, 'activity' | 'values'>): string[] {
 const link = row.values?.['link'];
 const typed = typeof link === 'string' && link.trim() && !urls(link).length ? [link.trim()] : [];
 return [...new Set([...urls(row.activity ?? ''), ...Object.values(row.values ?? {}).flatMap(v => typeof v === 'string' ? urls(v) : []), ...typed])];
}
/** The name she uploaded; stored files carry a generated prefix. */
export function savedFileName(path: string): string {
 return (path.split('/').pop() ?? '').replace(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-?/i, '') || 'File';
}
/** Files sent through the hours form, each with the entry version that opens it. */
export function entryFiles(row: Pick<WorkHistoryRow, 'id' | 'entryId' | 'paths' | 'evidence'>) {
 const list = row.evidence ?? (row.paths ?? []).map((path, index) => ({ entryId: row.entryId ?? row.id, index, path }));
 return list.map(f => ({ ...f, name: savedFileName(f.path) }));
}
export function historyTotals(rows: WorkHistoryRow[], goalYears?: string[]) {
 const goalRows = goalYears ? rows.filter(r => goalYears.includes(ownerWorkYear(r.date) ?? '')) : rows;
 const minutes = loggedMinutes(goalRows.map(r => ({ ...r, propertyIds: r.propertyIds ?? [] })));
 return { hours: minutes / 60, to100: Math.max(0, (6001 - minutes) / 60), to120: Math.max(0, (7200 - minutes) / 60) };
}
export function historyYearTotals(rows: WorkHistoryRow[]) {
 return calendarWorkYearTotals(rows.filter(r => !r.superseded).map(r => ({ entry_date: r.date, minutes: r.minutes })));
}
function duplicateGroups(rows: WorkHistoryRow[]): WorkHistoryRow[][] {
 const groups = new Map<string, WorkHistoryRow[]>();
 for (const r of rows) {
  if (!r.entryId || r.superseded) continue;
  const key = JSON.stringify([r.date.slice(0,10),r.minutes,r.activity ?? '']);
  groups.set(key,[...(groups.get(key) ?? []),r]);
 }
 return [...groups.values()].filter(g => g.length > 1);
}
export function duplicateHistoryIds(rows: WorkHistoryRow[]): Set<string> {
 return new Set(duplicateGroups(rows).flat().map(r => r.id));
}
/** Only later copies can be archived; the earliest saved matching entry stays as the original. */
export function duplicateRemovalIds(rows: WorkHistoryRow[]): Set<string> {
 return new Set(duplicateGroups(rows).flatMap(group => group
  .sort((a,b) => a.savedAt.localeCompare(b.savedAt) || a.id.localeCompare(b.id))
  .slice(1).map(r => r.id)));
}

// Optional fields come only from the owner-safe publication reader.
export type OwnerPortalWorkOrder = import('@/lib/owner-home-records').OwnerWorkOrder & {
 name?: string | null;
 department?: 'maintenance' | 'inspection' | 'cleaning' | null;
 approvedDetails?: { answers?: string[]; publishedPhotoUrls?: string[] } | null;
};

/** Explicit projection: no raw order, answer objects, or attachment fallback. */
export function ownerWorkPresentation(order: OwnerPortalWorkOrder) {
 const department = order.department;
 const type = department === 'inspection' ? 'Inspection' : department === 'cleaning' ? 'Cleaning' : 'Maintenance';
 const details = order.status.trim().toLowerCase() === 'approved' ? order.approvedDetails : null;
 const answers = Array.isArray(details?.answers)
  ? details.answers.filter((answer): answer is string => typeof answer === 'string' && Boolean(answer.trim())) : [];
 const photos = Array.isArray(details?.publishedPhotoUrls)
  ? details.publishedPhotoUrls.filter((url): url is string => {
   if (typeof url !== 'string') return false;
   try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
   } catch { return false; }
  }) : [];
 return {
  name: typeof order.name === 'string' && order.name.trim() ? order.name : `${type} work`,
  type, status: mirrorWorkStatus(order.status),
  scheduledDate: order.scheduled_date, completedDate: order.finished_at,
  answers, photos,
 };
}

/** Shared by linked and standalone orders in the existing Work at your home list. */
export function OwnerWorkOrderSummary({ order }: { order: OwnerPortalWorkOrder }) {
 const view = ownerWorkPresentation(order);
 return createElement('div', { className: 'space-y-2 text-sm' },
  createElement('h3', { className: 'break-words font-semibold' }, view.name),
  createElement('p', { className: 'text-portal-muted' }, `${view.type} · ${view.status}`),
  view.scheduledDate ? createElement('p', { className: 'text-portal-muted' }, `Scheduled ${shortDate(view.scheduledDate)}`) : null,
  view.completedDate ? createElement('p', { className: 'text-portal-muted' }, `Completed ${shortDate(view.completedDate)}`) : null,
  ...view.answers.map((answer, index) => createElement('p', { key: `answer-${index}`, className: 'whitespace-pre-wrap break-words' }, answer)),
  view.photos.length ? createElement('div', { className: 'grid grid-cols-1 gap-3 sm:grid-cols-2' },
   ...view.photos.map((url, index) => createElement('img', {
    key: `${index}-${url}`, src: url, alt: `Shared work photo ${index + 1}`,
    loading: 'lazy', referrerPolicy: 'no-referrer', className: 'h-auto w-full rounded-md',
   }))) : null,
 );
}
