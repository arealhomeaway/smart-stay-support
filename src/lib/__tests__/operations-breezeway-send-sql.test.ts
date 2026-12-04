import { beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const DIR = 'docs/pending/operations-breezeway-send';
const read = (name: string) => readFileSync(`${DIR}/${name}`, 'utf8');
const LIVE = read('live-capture/private.refuse_internal_work_orders.sql');
const UP = read('up.sql');
const UNDO = read('undo.sql');
const HOME = '10000000-0000-4000-8000-000000000001';
const OTHER_HOME = '10000000-0000-4000-8000-000000000002';
const TICKET = '20000000-0000-4000-8000-000000000001';
const OTHER_TICKET = '20000000-0000-4000-8000-000000000002';
const WO = '30000000-0000-4000-8000-000000000001';
let db: PGlite;

async function send(ticketId = TICKET, propertyId = HOME, workOrderId: string | null = null) {
  return db.query(`INSERT INTO public.breezeway_outbound_tasks
    (source_type, work_order_id, ticket_id, property_id, breezeway_home_id)
    VALUES ('ticket', $1, $2, $3, '1473933')`, [workOrderId, ticketId, propertyId]);
}

describe('Operations Breezeway send guard (isolated PostgreSQL)', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE SCHEMA private;
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.feature_flags(key text PRIMARY KEY, enabled boolean NOT NULL);
      CREATE TABLE public.properties(
        id uuid PRIMARY KEY, is_demo boolean, active boolean, archived_at timestamptz,
        breezeway_mapping_state text, breezeway_property_id text
      );
      CREATE TABLE public.tickets(
        id uuid PRIMARY KEY, property_id uuid, is_demo boolean, archived_at timestamptz
      );
      CREATE TABLE public.breezeway_sending_settings(
        id boolean PRIMARY KEY DEFAULT true, mode text NOT NULL, home_ids uuid[] NOT NULL DEFAULT '{}'
      );
      CREATE TABLE public.work_orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), is_demo boolean);
      CREATE TABLE public.breezeway_outbound_tasks(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_type text,
        work_order_id uuid, ticket_id uuid, property_id uuid, breezeway_home_id text
      );
    `);
  });

  beforeEach(async () => {
    await db.exec(`TRUNCATE public.feature_flags, public.properties, public.tickets,
      public.breezeway_sending_settings, public.work_orders, public.breezeway_outbound_tasks;
      INSERT INTO public.feature_flags VALUES
        ('internal_work_orders', false), ('breezeway_outbound', true), ('onboarding_breezeway_send', true);
      INSERT INTO public.properties VALUES
        ('${HOME}', false, true, NULL, 'verified', '1473933'),
        ('${OTHER_HOME}', false, true, NULL, 'verified', '1473933');
      INSERT INTO public.tickets VALUES
        ('${TICKET}', '${HOME}', false, NULL),
        ('${OTHER_TICKET}', '${OTHER_HOME}', false, NULL);
    `);
    await db.exec(LIVE);
    await db.exec(`DROP TRIGGER IF EXISTS work_orders_internal_switch ON public.work_orders;
      DROP TRIGGER IF EXISTS breezeway_outbound_internal_switch ON public.breezeway_outbound_tasks;
      CREATE TRIGGER work_orders_internal_switch BEFORE INSERT ON public.work_orders
        FOR EACH ROW EXECUTE FUNCTION private.refuse_internal_work_orders();
      CREATE TRIGGER breezeway_outbound_internal_switch BEFORE INSERT ON public.breezeway_outbound_tasks
        FOR EACH ROW EXECUTE FUNCTION private.refuse_internal_work_orders();`);
  });

  it('the captured live guard refuses a ticket send while internal work orders are off', async () => {
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('allows a verified non-demo ticket send with no internal Work Order', async () => {
    await db.exec(UP);
    await send();
    const count = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM public.breezeway_outbound_tasks');
    expect(count.rows[0]?.count).toBe(1);
  });

  it('refuses the same ticket send when the existing outbound switch is off', async () => {
    await db.exec(UP + "; UPDATE public.feature_flags SET enabled=false WHERE key='breezeway_outbound'");
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('refuses an unverified home and a demo ticket', async () => {
    await db.exec(UP);
    await db.query("UPDATE public.properties SET breezeway_mapping_state='unmapped' WHERE id=$1", [HOME]);
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
    await db.query("UPDATE public.properties SET breezeway_mapping_state='verified' WHERE id=$1", [HOME]);
    await db.query('UPDATE public.tickets SET is_demo=true WHERE id=$1', [TICKET]);
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('refuses a home outside pilot-only scope and allows the listed home', async () => {
    await db.exec(UP + `; INSERT INTO public.breezeway_sending_settings(mode, home_ids) VALUES ('pilot_only', '{}')`);
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
    await db.query('UPDATE public.breezeway_sending_settings SET home_ids=$1', [[HOME]]);
    await send();
    expect((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM public.breezeway_outbound_tasks')).rows[0]?.count).toBe(1);
  });

  it('fails closed on an unknown sending mode', async () => {
    await db.exec(UP + "; INSERT INTO public.breezeway_sending_settings(mode) VALUES ('unexpected')");
    await expect(send()).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('keeps the onboarding exception and its own switch unchanged', async () => {
    await db.exec(UP);
    await db.query("INSERT INTO public.breezeway_outbound_tasks(source_type) VALUES ('onboarding_task')");
    await db.exec("UPDATE public.feature_flags SET enabled=false WHERE key='onboarding_breezeway_send'");
    await expect(db.query("INSERT INTO public.breezeway_outbound_tasks(source_type) VALUES ('onboarding_task')")).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('does not permit an internal-Work-Order-linked ticket send while that switch is off', async () => {
    await db.exec(UP);
    await expect(send(TICKET, HOME, WO)).rejects.toThrow('Nothing is sent to Breezeway from Resolve for now.');
  });

  it('still refuses standalone internal Work Orders while off and preserves the old on switch', async () => {
    await db.exec(UP);
    await expect(db.query('INSERT INTO public.work_orders(is_demo) VALUES (false)')).rejects.toThrow('Work orders are made in Breezeway for now.');
    await db.query('INSERT INTO public.work_orders(is_demo) VALUES (true)');
    await db.exec("UPDATE public.feature_flags SET enabled=true WHERE key='internal_work_orders'");
    await db.query('INSERT INTO public.work_orders(is_demo) VALUES (false)');
    await send(TICKET, HOME, WO);
    expect((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM public.work_orders')).rows[0]?.count).toBe(2);
  });

  it('undo restores the exact live definition and keeps both triggers and ACL', async () => {
    await db.exec(UP);
    await db.exec(UNDO);
    const restored = await db.query<{ definition: string; acl: string[] | null }>("SELECT pg_get_functiondef('private.refuse_internal_work_orders()'::regprocedure) AS definition, proacl FROM pg_proc WHERE oid='private.refuse_internal_work_orders()'::regprocedure");
    await db.exec(LIVE);
    const live = await db.query<{ definition: string; acl: string[] | null }>("SELECT pg_get_functiondef('private.refuse_internal_work_orders()'::regprocedure) AS definition, proacl FROM pg_proc WHERE oid='private.refuse_internal_work_orders()'::regprocedure");
    expect(restored.rows[0]?.definition).toBe(live.rows[0]?.definition);
    expect(restored.rows[0]?.acl).toEqual(live.rows[0]?.acl);
    const triggers = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM pg_trigger WHERE NOT tgisinternal AND tgfoid='private.refuse_internal_work_orders()'::regprocedure");
    expect(triggers.rows[0]?.count).toBe(2);
  });
});
