import { firstName } from './task-email';

export type EmailDepartment = 'onboarding' | 'operations';
export type EmailTemplateRow = {
  id: string; name: string; audience: string; contexts: string[];
  subject: string; body: string; active?: boolean; stages?: string[];
};

/** Mixed department templates are never offered in either library. */
export function templateDepartment(contexts: readonly string[]): EmailDepartment | null {
  if (!contexts.length) return null;
  if (contexts.every((c) => c === 'onboarding_task')) return 'onboarding';
  if (contexts.every((c) => ['ticket', 'work_order', 'property', 'direct_booking'].includes(c))) return 'operations';
  return null;
}

export function templateAccess(department: EmailDepartment, who: {
  admin: boolean; director: boolean; onboarding: boolean; operations: boolean; supervisor: boolean;
}) {
  return {
    read: who.admin || who.director || (department === 'onboarding' ? who.onboarding : who.operations),
    edit: who.admin || who.director || (department === 'operations' && who.supervisor),
  };
}

export function homeownerFirstName(name: string | null, profileFirstName?: string | null): string | null {
  if (profileFirstName?.trim()) return profileFirstName.trim();
  // Business records can contain an explicitly named household in parentheses.
  const household = name?.match(/\(([^)]+)\)/)?.[1];
  if (household) return firstName(household.split(/\s*&\s*|\s+and\s+/i)[0]);
  if (/\b(llc|inc|ltd|trust|company|corporation)\b/i.test(name ?? '')) return null;
  return firstName(name);
}

export function canonicalEmailContacts(owner: {
  name: string | null; email: string | null; co_owner_name?: string | null; co_owner_email?: string | null;
}, roster: { role: string; full_name: string | null; email: string | null; first_name?: string | null }[] = []) {
  const valid = (email: string | null | undefined) => Boolean(email && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim()));
  const profile = roster.find((r) => r.role === 'primary');
  const email = valid(owner.email) ? owner.email?.trim() : profile?.email?.trim();
  const name = owner.name?.trim() || profile?.full_name?.trim() || null;
  const primary = valid(email) && email ? { name, email, firstName: homeownerFirstName(name, profile?.first_name) } : null;
  const seen = new Set(primary ? [primary.email.toLowerCase()] : []);
  const coOwners = [
    { name: owner.co_owner_name ?? null, email: owner.co_owner_email ?? null },
    ...roster.filter((r) => r.role === 'co_owner').map((r) => ({ name: r.full_name, email: r.email })),
  ].flatMap((r) => {
    if (!valid(r.email) || !r.email) return [];
    const address = r.email.trim();
    if (seen.has(address.toLowerCase())) return [];
    seen.add(address.toLowerCase());
    return [{ name: r.name, email: address, firstName: homeownerFirstName(r.name) }];
  });
  return { primary, coOwners, name, firstName: homeownerFirstName(name, profile?.first_name) };
}