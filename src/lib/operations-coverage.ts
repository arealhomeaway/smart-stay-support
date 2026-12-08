import { centralToday } from '@/lib/team-schedule';

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function readDate(value: string, year: number): string | null {
  const text = value.trim().replace(/^(mon|tue|wed|thu|fri|sat|sun)\w*\s+/i, '');
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const written = /^([a-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i.exec(text);
  let y = year, m = 0, d = 0;
  if (iso) { y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]); }
  else if (written) { m = MONTHS.indexOf((written[1] ?? '').toLowerCase().slice(0,3)) + 1; d = Number(written[2]); y = Number(written[3] ?? year); }
  else return null;
  const check = new Date(Date.UTC(y,m-1,d));
  if (m<1 || m>12 || check.getUTCFullYear()!==y || check.getUTCMonth()!==m-1 || check.getUTCDate()!==d) return null;
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

/** One date or an inclusive date range; all dates belong to Central time. */
export function operationsTimeOffDates(value: string, now = new Date()): { from: string; to: string } | null {
  const parts = value.trim().split(/\s+to\s+/i);
  if (!parts[0] || parts.length>2) return null;
  const year = Number(centralToday(now).slice(0,4));
  const from = readDate(parts[0],year);
  const to = parts[1] ? readDate(parts[1],year) : from;
  return from && to && to>=from ? {from,to} : null;
}