import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const DIRECTOR = "00000000-0000-4000-8000-000000000001";
const STAFF = "00000000-0000-4000-8000-000000000002";
const FELL = "00000000-0000-4000-8000-0000000000a1";
const KEEP = "00000000-0000-4000-8000-0000000000a2";
const PROGRAM = "00000000-0000-4000-8000-0000000000b1";
const REVIEW = "00000000-0000-4000-8000-0000000000c1";
const ADDRESS = "100 Practice St, Tulsa, OK 74101";
const dir = "docs/pending/property-delete-fell-through/";
const file = (name: string) => readFileSync(dir + name, "utf8");
let db: PGlite;

/** Homes, enrollment and history with the same guards the live database uses on them. */
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA private;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('qa.uid',true),'')::uuid $$;
    CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.is_director(u uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.is_onboarding_director(u uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT u='${DIRECTOR}'::uuid $$;
    CREATE FUNCTION private.is_synthetic_account() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text); INSERT INTO profiles VALUES('${DIRECTOR}','Director of Onboarding');
    CREATE TABLE properties(id uuid PRIMARY KEY,address_line1 text,unit text,city text,state text,postal_code text,lifecycle_status text DEFAULT 'onboarding',ownerrez_property_id text,handoff_accepted_at timestamptz);
    CREATE TABLE onboarding_projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),project_status text,handoff_state text DEFAULT 'in_progress',ops_accepted_at timestamptz);
    CREATE TABLE onboarding_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),project_id uuid REFERENCES onboarding_projects(id));
    CREATE TABLE documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),storage_path text,external_url text);
    CREATE TABLE property_handoffs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),status text);
    CREATE TABLE tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_programs(id uuid PRIMARY KEY,property_id uuid REFERENCES properties(id) ON DELETE CASCADE,owner_record_id uuid,status text DEFAULT 'active',started_on date,completion_report jsonb,completed_at timestamptz,completed_by uuid,is_demo boolean DEFAULT false,archived_at timestamptz,report_version uuid DEFAULT gen_random_uuid(),updated_at timestamptz DEFAULT now());
    CREATE TABLE owner_program_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id) ON DELETE CASCADE,property_id uuid NOT NULL REFERENCES properties(id),inclusion_status text DEFAULT 'included',closing_date date,archived_at timestamptz,is_demo boolean DEFAULT false,created_at timestamptz DEFAULT now());
    CREATE TABLE owner_reviews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),property_id uuid REFERENCES properties(id),onboarding_task_id uuid,ticket_id uuid,template_id uuid,auto_ticket boolean DEFAULT false,is_demo boolean DEFAULT false,title text,responded_at timestamptz,owner_decision text,owner_response text);
    CREATE TABLE owner_review_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),review_id uuid REFERENCES owner_reviews(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_program_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),property_id uuid REFERENCES properties(id),kind text,summary text,detail jsonb DEFAULT '{}',previous_value text,new_value text,reason text,actor_id uuid,created_at timestamptz DEFAULT now());
    CREATE TABLE owner_time_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),review_id uuid REFERENCES owner_reviews(id));
    CREATE TABLE owner_time_entry_properties(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_id uuid REFERENCES owner_time_entries(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE owner_request_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),review_id uuid,task_id uuid,author_type text);
    CREATE TABLE owner_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),review_id uuid REFERENCES owner_reviews(id) ON DELETE CASCADE);
    CREATE TABLE ao_daily_email_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),notification_id uuid REFERENCES owner_notifications(id) ON DELETE CASCADE);
    CREATE TABLE owner_welcome_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE ao_home_plan_cards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),program_id uuid REFERENCES owner_programs(id),property_id uuid NOT NULL REFERENCES properties(id),owner_review_id uuid REFERENCES owner_reviews(id),owner_completed_at timestamptz);
    CREATE TABLE ao_card_progress(plan_card_id uuid REFERENCES ao_home_plan_cards(id));
    CREATE TABLE ao_contributions(plan_card_id uuid REFERENCES ao_home_plan_cards(id));
    CREATE TABLE ao_contribution_changes(plan_card_id uuid REFERENCES ao_home_plan_cards(id));
    CREATE TABLE onboarding_budgets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),project_id uuid REFERENCES onboarding_projects(id),approved_amount numeric,approved_at timestamptz,notes text);
    CREATE TABLE onboarding_budget_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),budget_id uuid REFERENCES onboarding_budgets(id),property_id uuid REFERENCES properties(id));
    CREATE TABLE onboarding_budget_changes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),budget_id uuid REFERENCES onboarding_budgets(id));
    CREATE TABLE approvals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),entity_id uuid,decided_at timestamptz,responded_at timestamptz,status text);
    CREATE TABLE work_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),responded_at timestamptz);
    CREATE TABLE arrival_reservations(ownerrez_booking_id bigint PRIMARY KEY,property_id uuid,is_block boolean);
    CREATE TABLE owner_closing_updates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),status text,sent_subject text,sent_body text,sent_at timestamptz,updated_at timestamptz);
    CREATE TABLE owner_closing_update_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),update_id uuid REFERENCES owner_closing_updates(id));
    CREATE TABLE property_label_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id),action text);
    CREATE TABLE help_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text DEFAULT 'new',property_id uuid REFERENCES properties(id));
    CREATE TABLE help_ticket_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ticket_id uuid REFERENCES help_tickets(id),kind text,author_id uuid,author_name text,body text);
    CREATE TABLE audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,actor_label text,action text,entity_type text,entity_id uuid,entity_label text,reason text,before_value jsonb,after_value jsonb,created_at timestamptz DEFAULT now());`);
  // Rows nobody uses in these cases, so the release step finds every table it names.
  for (const tab of [
    "ao_home_plan_settings",
    "ao_home_plan_settings_history",
    "ao_hours_report_homes",
    "ao_hours_report_holds",
    "active_owner_setup_items",
    "active_owner_enrollment_runs",
    "pid_sync_review_items",
    "property_pid_extra_fields",
    "breezeway_work_orders",
    "breezeway_work_order_photos",
    "breezeway_bridge_records",
  ])
    await db.exec(
      `CREATE TABLE ${tab}(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),property_id uuid REFERENCES properties(id))`,
    );
  // The existing remove action, reduced to what it writes. Its own rules are tested elsewhere.
  await db.exec(`CREATE FUNCTION public.change_owner_program(_program_id uuid,_expected_version uuid,_action text,_property_id uuid DEFAULT NULL,_closing_date date DEFAULT NULL,_settings jsonb DEFAULT NULL,_status text DEFAULT NULL,_reason text DEFAULT NULL,_phase text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      UPDATE owner_program_properties SET inclusion_status='removed' WHERE program_id=_program_id AND property_id=_property_id;
      INSERT INTO property_label_events(property_id,action) VALUES(_property_id,'removed');
      INSERT INTO owner_program_events(program_id,property_id,kind,summary,reason,actor_id) VALUES(_program_id,_property_id,'property_removed','Property removed from the program. Its history is preserved.',_reason,auth.uid());
      RETURN '{}'::jsonb; END $$;`);
  const base = readFileSync("docs/pending/property-delete/01_property_delete.sql", "utf8");
  await db.exec(base);
  await db.exec(file("captured-live.sql"));
  for (const [tab, fn] of [
    ["owner_programs", "guard_owner_lifecycle_writes"],
    ["owner_program_properties", "guard_owner_lifecycle_writes"],
    ["owner_program_events", "guard_owner_lifecycle_writes"],
    ["owner_reviews", "guard_owner_lifecycle_writes"],
    ["owner_closing_updates", "guard_owner_closing_update"],
    ["owner_closing_update_events", "block_owner_closing_update_event_change"],
    ["property_label_events", "block_property_label_event_change"],
  ] as const)
    await db.exec(
      `CREATE TRIGGER t_${fn} BEFORE ${fn.startsWith("guard_owner_l") ? "INSERT OR " : ""}UPDATE OR DELETE ON ${tab} FOR EACH ROW EXECUTE FUNCTION private.${fn}()`,
    );
  await db.exec(file("apply.sql"));
});
afterAll(async () => {
  await db.close();
});

const HOMES = `INSERT INTO properties(id,address_line1,city,state,postal_code,ownerrez_property_id) VALUES('${FELL}','100 Practice St','Tulsa','OK','74101','901'),('${KEEP}','200 Practice St','Tulsa','OK','74101','902');
  INSERT INTO onboarding_projects(property_id,project_status) VALUES('${FELL}','Contract Fell Through'),('${KEEP}','Waiting for Design');
  INSERT INTO onboarding_budgets(property_id) VALUES('${FELL}');
  INSERT INTO owner_programs(id,property_id,started_on) VALUES('${PROGRAM}','${FELL}','2027-01-08');
  INSERT INTO owner_program_properties(program_id,property_id,closing_date) VALUES('${PROGRAM}','${FELL}','2027-01-08'),('${PROGRAM}','${KEEP}','2027-01-18');
  INSERT INTO owner_reviews(id,program_id,property_id,title) VALUES('${REVIEW}','${PROGRAM}','${FELL}','Tour the home');
  INSERT INTO ao_home_plan_cards(program_id,property_id,owner_review_id) VALUES('${PROGRAM}','${FELL}','${REVIEW}');
  INSERT INTO owner_program_events(program_id,property_id,kind,summary) VALUES('${PROGRAM}','${FELL}','program_created','Program created as a draft.');
  INSERT INTO owner_welcome_messages(program_id,property_id) VALUES('${PROGRAM}','${FELL}');
  INSERT INTO arrival_reservations VALUES(1,'${FELL}',true);
  INSERT INTO owner_closing_updates(property_id,status) VALUES('${FELL}','stopped');
  INSERT INTO owner_closing_update_events(property_id,update_id) SELECT property_id,id FROM owner_closing_updates;
  INSERT INTO property_label_events(property_id,action) VALUES('${FELL}','added');`;

async function sandbox(run: () => Promise<void>) {
  await db.exec("BEGIN");
  try {
    await db.exec(HOMES);
    await as(DIRECTOR);
    await run();
  } finally {
    await db.exec("ROLLBACK");
  }
}
async function as(user: string) {
  await db.query("select set_config('qa.uid',$1,false)", [user]);
}
async function reasons(home = FELL) {
  return (
    await db.query<{ r: { reasons: string[] } }>("select check_onboarding_property_delete($1) r", [
      home,
    ])
  ).rows[0]?.r.reasons;
}
async function remove() {
  return (
    await db.query<{ r: { auditId: string } }>(
      "select delete_onboarding_property($1,$2,'Buyer walked away') r",
      [FELL, ADDRESS],
    )
  ).rows[0]?.r;
}
async function one<T>(sql: string) {
  return (await db.query<T>(sql)).rows[0];
}

describe("Deleting an Active Owner home whose contract fell through", () => {
  beforeEach(async () => {
    await as(DIRECTOR);
  });

  it("lets a Director delete it and leaves the program and the other home as they were", () =>
    sandbox(async () => {
      const link = `select id,inclusion_status,closing_date::text from owner_program_properties where property_id='${KEEP}'`;
      const before = await one(link);
      expect(await reasons()).toEqual([]);
      await remove();
      expect(await one(`select count(*)::int n from properties where id='${FELL}'`)).toEqual({
        n: 0,
      });
      expect(await one(`select count(*)::int n from ao_home_plan_cards`)).toEqual({ n: 0 });
      expect(
        await one(
          `select property_id,status,started_on::text from owner_programs where id='${PROGRAM}'`,
        ),
      ).toEqual({ property_id: KEEP, status: "active", started_on: "2027-01-08" });
      expect(await one(link)).toEqual(before);
    }));

  it("keeps the enrollment history: program events and the welcome stay, removed rows are copied", () =>
    sandbox(async () => {
      const audit = await remove();
      const kinds = (
        await db.query<{ kind: string }>("select kind from owner_program_events order by kind")
      ).rows.map((r) => r.kind);
      expect(kinds).toEqual(["program_created", "program_updated", "property_removed"]);
      expect(await one("select count(*)::int n from owner_welcome_messages")).toEqual({ n: 1 });
      const copies = (
        await db.query<{ source_table: string; n: number }>(
          "select source_table,count(*)::int n from property_deletion_records where deletion_id=$1 group by 1",
          [audit?.auditId],
        )
      ).rows;
      const copied = Object.fromEntries(copies.map((c) => [c.source_table, c.n]));
      expect(copied).toMatchObject({
        properties: 1,
        owner_program_properties: 1,
        ao_home_plan_cards: 1,
        owner_reviews: 1,
        property_label_events: 2,
        owner_closing_update_events: 1,
      });
      expect(
        await one(
          "select record->>'ownerrez_property_id' id from property_deletion_records where source_table='properties'",
        ),
      ).toEqual({ id: "901" });
    }));

  it("keeps blocking until the Status says Contract Fell Through", () =>
    sandbox(async () => {
      const list = await reasons(KEEP);
      expect(list).toContain("An OwnerRez ID is on file.");
      expect(list).toContain(
        "This home is in Active Owner. If the deal fell through, set its Status to Contract Fell Through and check again.",
      );
      expect(list).toContain("Other linked records must be kept.");
    }));

  const blockers: [string, string, string][] = [
    [
      "an Operations ticket",
      `insert into tickets(property_id) values('${FELL}')`,
      "Operations tickets are on file.",
    ],
    [
      "homeowner hours",
      `insert into owner_time_entries(program_id) values('${PROGRAM}'); insert into owner_time_entry_properties(entry_id,property_id) select id,'${FELL}' from owner_time_entries`,
      "Homeowner hours are on file.",
    ],
    [
      "a budget amount",
      "update onboarding_budgets set approved_amount=500",
      "Finance records are on file.",
    ],
    [
      "a guest stay",
      `insert into arrival_reservations values(2,'${FELL}',false)`,
      "Guest or owner stays are on file.",
    ],
    [
      "a card the homeowner started",
      "insert into ao_card_progress select id from ao_home_plan_cards",
      "The homeowner has started work on this home.",
    ],
    [
      "being the program's only home",
      `update owner_program_properties set inclusion_status='removed' where property_id='${KEEP}'`,
      "This is the only home in the homeowner's Active Owner program.",
    ],
  ];
  for (const [name, sql, reason] of blockers)
    it(`still blocks ${name}`, () =>
      sandbox(async () => {
        await db.exec(sql);
        expect(await reasons()).toContain(reason);
        await expect(remove()).rejects.toThrow(reason);
      }));

  it("refuses anyone who is not Admin or a Director", () =>
    sandbox(async () => {
      await as(STAFF);
      await expect(remove()).rejects.toThrow("Only Admin and the Directors");
    }));

  it("does not open the enrollment history to any other path, even with the marker set", () =>
    sandbox(async () => {
      await db.exec(`select set_config('resolve.fell_through_release','${FELL}',true)`);
      await expect(
        db.exec(`delete from owner_program_properties where property_id='${FELL}'`),
      ).rejects.toThrow("Remove enrollment without deleting its history.");
    }));

  it("undo restores the exact live rules", async () => {
    await db.exec("BEGIN");
    await db.exec(file("undo.sql"));
    const checks = (
      await db.query<{ check_name: string; ok: boolean }>(
        file("preflight.sql").replace(/UNION ALL SELECT 'no email run[^;]*/, ""),
      )
    ).rows;
    expect(checks.filter((c) => c.check_name.startsWith("unchanged") && !c.ok)).toEqual([]);
    expect(checks.filter((c) => c.check_name.startsWith("unchanged"))).toHaveLength(6);
    await db.exec("ROLLBACK");
  });
});
