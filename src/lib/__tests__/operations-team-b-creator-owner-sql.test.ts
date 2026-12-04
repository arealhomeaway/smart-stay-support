import { beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const DIR = 'docs/pending/operations-team-b-creator-owner';
const UP = readFileSync(`${DIR}/up.sql`, 'utf8');
const UNDO = readFileSync(`${DIR}/undo.sql`, 'utf8');
const CALLER = '10000000-0000-4000-8000-000000000001';
const ROUTED = '10000000-0000-4000-8000-000000000002';
let db: PGlite;

async function insert(values: Record<string, unknown>) {
  const columns = Object.keys(values);
  const params = Object.values(values);
  const result = await db.query<{ assigned_to: string | null; current_action_owner: string | null; assignment_source: string | null; assignment_note: string | null }>(
    `INSERT INTO public.tickets(${columns.join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')})
     RETURNING assigned_to, current_action_owner, assignment_source, assignment_note`, params);
  return result.rows[0]!;
}

describe('Team B creator ownership (isolated PostgreSQL)', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TABLE public.tickets(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text, external_source text,
        functional_role_code text, work_type_id uuid, assignment_source text, assignment_note text,
        created_by uuid, assigned_to uuid, current_action_owner uuid
      );
      CREATE FUNCTION public.ticket_route_at(_role_code text, _work_type_id uuid, _at timestamptz)
      RETURNS TABLE(user_id uuid, source text, note text) LANGUAGE sql STABLE AS $$
        SELECT '${ROUTED}'::uuid, 'schedule', 'Routed by schedule'
      $$;`);
    await db.exec(UP + `;
      CREATE TRIGGER auto_assign_ticket BEFORE INSERT ON public.tickets
      FOR EACH ROW EXECUTE FUNCTION public.auto_assign_ticket();`);
  });

  beforeEach(async () => {
    await db.exec(`TRUNCATE public.tickets; SET test.uid='${CALLER}';` + UP);
  });

  it('keeps a hand-made Team B ticket with its creator', async () => {
    const row = await insert({ status: 'open', created_by: CALLER, assigned_to: CALLER, current_action_owner: CALLER, assignment_source: 'creator' });
    expect(row.assigned_to).toBe(CALLER);
    expect(row.current_action_owner).toBe(CALLER);
    expect(row.assignment_source).toBe('creator');
    expect(row.assignment_note).toBe('Created on Team B New ticket');
  });

  it('does not honor a creator marker when the caller is not the creator', async () => {
    const row = await insert({ status: 'open', created_by: ROUTED, assigned_to: CALLER, current_action_owner: CALLER, assignment_source: 'creator' });
    expect(row.assigned_to).toBe(ROUTED);
    expect(row.assignment_source).toBe('schedule');
  });

  it('does not honor a creator marker when the owners were not supplied as the caller', async () => {
    const row = await insert({ status: 'open', created_by: CALLER, assigned_to: ROUTED, current_action_owner: ROUTED, assignment_source: 'creator' });
    expect(row.assigned_to).toBe(ROUTED);
    expect(row.assignment_note).toBe('Routed by schedule');
  });

  it('keeps ordinary Record work routing unchanged', async () => {
    const row = await insert({ status: 'open', created_by: CALLER, assignment_source: null });
    expect(row.assigned_to).toBe(ROUTED);
    expect(row.assignment_source).toBe('schedule');
  });

  it('preserves Notion owners and closed-ticket behavior', async () => {
    const notion = await insert({ status: 'open', external_source: 'notion', assigned_to: CALLER, current_action_owner: CALLER });
    expect(notion.assigned_to).toBe(CALLER);
    expect(notion.assignment_source).toBeNull();
    const closed = await insert({ status: 'closed', created_by: CALLER, assigned_to: CALLER, current_action_owner: CALLER, assignment_source: 'creator' });
    expect(closed.assignment_note).toBeNull();
  });

  it('undo restores the exact captured live definition', async () => {
    await db.exec(UNDO);
    const restored = await db.query<{ definition: string }>("SELECT pg_get_functiondef('public.auto_assign_ticket()'::regprocedure) AS definition");
    await db.exec(UNDO);
    const live = await db.query<{ definition: string }>("SELECT pg_get_functiondef('public.auto_assign_ticket()'::regprocedure) AS definition");
    expect(restored.rows[0]?.definition).toBe(live.rows[0]?.definition);
  });
});
