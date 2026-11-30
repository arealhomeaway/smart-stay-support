import { describe, expect, it } from 'bun:test';
import { canonicalEmailContacts, homeownerFirstName, templateAccess, templateDepartment } from '../email-template-library';

describe('canonical homeowner email', () => {
  it('autofills the canonical primary even when the older contact list is empty', () => {
    const c = canonicalEmailContacts({ name: 'NCSG LLC (Cassidy Loutos & Niko Mangola)', email: 'loutoslaw@gmail.com', co_owner_name: 'Niko', co_owner_email: 'Mangola' });
    expect(c.primary?.email).toBe('loutoslaw@gmail.com');
    expect(c.name).toBe('NCSG LLC (Cassidy Loutos & Niko Mangola)');
    expect(c.firstName).toBe('Cassidy');
    expect(c.coOwners).toEqual([]);
  });
  it('offers valid co-owners once and never substitutes them for the primary', () => {
    const c = canonicalEmailContacts({ name: 'Dana Reed', email: 'dana@example.com', co_owner_name: 'Sam Reed', co_owner_email: 'sam@example.com' }, [
      { role: 'co_owner', full_name: 'Sam Reed', email: 'SAM@example.com' },
      { role: 'co_owner', full_name: 'Dana Reed', email: 'dana@example.com' },
    ]);
    expect(c.primary?.email).toBe('dana@example.com');
    expect(c.coOwners.map((r) => r.email)).toEqual(['sam@example.com']);
  });
  it('uses an explicit profile first name instead of a business word', () => {
    expect(homeownerFirstName('Holding LLC', 'Dana')).toBe('Dana');
    expect(homeownerFirstName('Holding LLC')).toBeNull();
  });
  it('keeps a canonical name even when its email is missing', () => {
    const c = canonicalEmailContacts({ name: 'Dana Reed', email: null });
    expect(c.name).toBe('Dana Reed'); expect(c.primary).toBeNull();
  });
});
describe('separate email libraries', () => {
  it('onboarding and operations never overlap', () => {
    expect(templateDepartment(['onboarding_task'])).toBe('onboarding');
    expect(templateDepartment(['ticket', 'property'])).toBe('operations');
    expect(templateDepartment(['direct_booking'])).toBe('operations');
    expect(templateDepartment(['onboarding_task', 'ticket'])).toBeNull();
  });
  const pm = { admin: false, director: false, onboarding: true, operations: false, supervisor: false };
  it('project managers read onboarding but do not edit it or read operations', () => {
    expect(templateAccess('onboarding', pm)).toEqual({ read: true, edit: false });
    expect(templateAccess('operations', pm)).toEqual({ read: false, edit: false });
  });
  it('operations supervisors edit operations but cannot access onboarding', () => {
    const who = { ...pm, onboarding: false, operations: true, supervisor: true };
    expect(templateAccess('operations', who)).toEqual({ read: true, edit: true });
    expect(templateAccess('onboarding', who)).toEqual({ read: false, edit: false });
  });
  it('directors and admin edit both distinct libraries', () => {
    for (const who of [{ ...pm, director: true }, { ...pm, admin: true }]) {
      expect(templateAccess('onboarding', who).edit).toBe(true);
      expect(templateAccess('operations', who).edit).toBe(true);
    }
  });
});