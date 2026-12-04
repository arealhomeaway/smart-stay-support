import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export type PickerVendor = { id: string; name: string; personId: number };
export type PickerPerson = { id: number; name: string; email?: string | null };
export type AssigneeChoice = { vendorOrgId: string; assigneeIds: number[] };

/** Approved Resolve vendors on top (single pick, vendor-checked on send);
 *  below, the regular Breezeway person search (anyone active in Breezeway). */
export function BreezewayAssigneePicker({ vendors, people, loading, value, onChange }: {
  vendors: PickerVendor[]; people: PickerPerson[]; loading: boolean;
  value: AssigneeChoice; onChange: (next: AssigneeChoice) => void;
}) {
  const [q, setQ] = useState('');
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? people.filter(p => `${p.name} ${p.email ?? ''}`.toLowerCase().includes(s)) : people;
    return list.slice(0, 12);
  }, [people, q]);
  const row = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-secondary';
  return <div className="grid gap-3">
    <div className="grid gap-1.5">
      <Label>Approved vendors</Label>
      <div className="space-y-0.5 rounded-lg border border-border p-1">
        {loading && <p className="p-2 text-xs text-muted-foreground">Loading vendors...</p>}
        {!loading && vendors.length === 0 && <p className="p-2 text-xs text-muted-foreground">No approved vendors yet. Search Breezeway below.</p>}
        {vendors.map(v => {
          const on = value.vendorOrgId === v.id;
          return <label key={v.id} className={`${row} ${on ? 'bg-secondary' : ''}`}>
            <input type="radio" name="bw-approved-vendor" checked={on} onChange={() => onChange({ vendorOrgId: v.id, assigneeIds: [v.personId] })} />
            <span className="min-w-0 truncate">{v.name}</span>
          </label>;
        })}
      </div>
    </div>
    <div className="grid gap-1.5">
      <Label htmlFor="bw-person-search">Or anyone in Breezeway</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-3 size-4 text-muted-foreground" />
        <Input id="bw-person-search" className="min-h-11 pl-8" placeholder="Search Breezeway people and vendors" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg border border-border p-1">
        {loading && <p className="p-2 text-xs text-muted-foreground">Loading people...</p>}
        {!loading && matches.length === 0 && <p className="p-2 text-xs text-muted-foreground">No match.</p>}
        {matches.map(p => {
          const on = !value.vendorOrgId && value.assigneeIds.includes(p.id);
          return <label key={p.id} className={`${row} ${on ? 'bg-secondary' : ''}`}>
            <input type="checkbox" checked={on} onChange={() => {
              const base = value.vendorOrgId ? [] : value.assigneeIds;
              onChange({ vendorOrgId: '', assigneeIds: on ? base.filter(id => id !== p.id) : [...base, p.id] });
            }} />
            <span className="min-w-0 truncate">{p.name}</span>
            {p.email ? <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground">{p.email}</span> : null}
          </label>;
        })}
      </div>
    </div>
  </div>;
}
