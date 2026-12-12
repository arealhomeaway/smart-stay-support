import { afterAll, beforeAll, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import postgres from 'postgres';

// Native PostgreSQL, private Unix socket only. No managed database or mailbox is used.
let directory = '';
let started = false;
let first: ReturnType<typeof postgres>;
let second: ReturnType<typeof postgres>;
const run = (command: string, args: string[]) => execFileSync('runuser', ['-u', 'nobody', '--', realpathSync(`/usr/bin/${command}`), ...args], { stdio: 'pipe' });
beforeAll(async () => {
  directory = mkdtempSync('/tmp/outlook-native-');
  execFileSync('chown', ['nobody:nogroup', directory]);
  const library = resolve(dirname(realpathSync('/usr/bin/postgres')), '../lib');
  run('initdb', ['-D', `${directory}/data`, '-A', 'trust', '--no-locale', '-c', `dynamic_library_path=${library}`, '-c', 'shared_buffers=16MB']);
  run('pg_ctl', ['-D', `${directory}/data`, '-l', `${directory}/server.log`, '-o', `-k ${directory} -h '' -p 55439`, '-w', 'start']);
  started = true;
  first = postgres({ host: directory, port: 55439, user: 'nobody', database: 'postgres', max: 2 });
  second = postgres({ host: directory, port: 55439, user: 'nobody', database: 'postgres', max: 1 });
  await first.unsafe(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT 'service_role'::text$$;
    CREATE TYPE lead_source AS ENUM('email'); CREATE TYPE lead_stage AS ENUM('new','engaged');
    CREATE TABLE leads(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contact_name text,email text,phone text,company text,preferred_channel text,assigned_to uuid,source lead_source,source_detail jsonb,stage lead_stage,requirements text,notes text,is_demo boolean NOT NULL DEFAULT false,kind text,subject text,portal_link text,created_at timestamptz DEFAULT now());
    CREATE TABLE lead_activity(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lead_id uuid REFERENCES leads(id),channel text,outcome text,note text,to_stage lead_stage,occurred_at timestamptz);
    CREATE TABLE audit_log(actor_id uuid,actor_label text,action text,entity_type text,entity_label text,reason text,after_value jsonb);`);
  await first.unsafe(readFileSync('docs/pending/outlook-conversation-dedupe/apply.sql', 'utf8'));
});
afterAll(async () => {
  if (first) await first.end();
  if (second) await second.end();
  if (started) run('pg_ctl', ['-D', `${directory}/data`, '-m', 'immediate', '-w', 'stop']);
  if (directory) rmSync(directory, { recursive: true, force: true });
});
const payload = (message: string) => ({ row: { contact_name: 'Practice guest', source: 'email', kind: 'direct_booking', source_detail: { origin: 'outlook', mailbox: 'practice@example.com', message_id: message, internet_message_id: `<${message}>`, conversation_id: 'simultaneous-thread' } }, note: message });

it('a second native connection waits for the conversation transaction, then preserves both messages on one Direct Booking', async () => {
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let ready: () => void = () => {};
  const locked = new Promise<void>((resolve) => { ready = resolve; });
  const transaction = first.begin(async (sql) => {
    const rows = await sql.unsafe('SELECT public.ingest_outlook_lead($1::jsonb) AS result', [sql.json(payload('first'))]);
    ready();
    await hold;
    return rows;
  });
  await locked;
  const pidRows = await second`SELECT pg_backend_pid() AS pid`;
  const pid = pidRows[0]?.['pid'];
  if (typeof pid !== 'number') throw new Error('Second connection has no PID');
  const reply = second.unsafe('SELECT public.ingest_outlook_lead($1::jsonb) AS result', [second.json(payload('reply'))]);
  // Observe actual advisory-lock contention, not just Promise.all on a serialized emulator.
  void reply.then(() => {}, () => {});
  try {
    let waiting = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const status = await first.unsafe('SELECT wait_event FROM pg_stat_activity WHERE pid=$1', [pid]);
      if (status[0]?.['wait_event'] === 'advisory') { waiting = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(waiting).toBe(true);
  } finally { release(); }
  const [a, b] = await Promise.all([transaction, reply]);
  expect(a[0]?.['result'].leadId).toBe(b[0]?.['result'].leadId);
  expect(a[0]?.['result'].created).toBe(true);
  expect(b[0]?.['result'].created).toBe(false);
  const counts = await first`SELECT (SELECT count(*)::int FROM leads) AS leads, (SELECT count(*)::int FROM lead_activity) AS messages, (SELECT count(*)::int FROM outlook_lead_receipts) AS receipts`;
  expect(counts[0]).toMatchObject({ leads: 1, messages: 2, receipts: 2 });
  await second.unsafe('SELECT public.ingest_outlook_lead($1::jsonb)', [second.json(payload('reply'))]);
  expect((await first`SELECT count(*)::int AS n FROM lead_activity`)[0]?.['n']).toBe(2);
}, 30000);