// @ts-nocheck: isolated SQL fixture; row shapes are checked by assertions.
import { beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(`docs/pending/extension-check-ins/${name}`, "utf8");
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const COORD = U(1), SUPERVISOR = U(2), HOME = U(10);
let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid','${uid ?? ""}',false)`);

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE public.test_roles(user_id uuid, role text);
CREATE TABLE public.test_functional_roles(user_id uuid, code text);
CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.test_roles WHERE user_id=$1 AND role=$2) $$;
CREATE FUNCTION public.holds_functional_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM public.test_functional_roles WHERE user_id=$1 AND code=$2) $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text, email text);
CREATE TABLE public.properties(id uuid PRIMARY KEY, name text, nickname text, address_line1 text, unit text, city text, state text, postal_code text, ownerrez_property_id text, is_demo boolean DEFAULT false, archived_at timestamptz, active boolean DEFAULT true);
CREATE TABLE public.arrival_reservations(
  ownerrez_booking_id text PRIMARY KEY, ownerrez_property_id text, property_id uuid,
  arrival_on date NOT NULL, departure_on date, status text, is_block boolean DEFAULT false,
  is_test boolean DEFAULT false, title text, guest_first_name text, booked_at timestamptz
);
INSERT INTO public.profiles VALUES ('${COORD}','Property Coordinator','pc@example.test'),('${SUPERVISOR}','Operations Supervisor','sup@example.test');
INSERT INTO public.test_roles VALUES ('${COORD}','tech'),('${SUPERVISOR}','manager');
INSERT INTO public.properties(id,name,address_line1,ownerrez_property_id) VALUES ('${HOME}','Test home','100 Test St','999');
INSERT INTO public.arrival_reservations(ownerrez_booking_id,ownerrez_property_id,property_id,arrival_on,departure_on,status,is_block,title,guest_first_name)
VALUES
 ('5001','999','${HOME}',CURRENT_DATE-90,CURRENT_DATE+17,'active',false,NULL,'Avery'),
 ('6001','999','${HOME}',CURRENT_DATE+17,CURRENT_DATE+107,'active',true,'Blocked for potential extension',NULL);
`;

const list = async () => (await db.query("SELECT public.extension_check_in_list() AS result")).rows[0].result;
const updatedAt = async () => (await db.query("SELECT updated_at::text AS value FROM public.extension_check_ins WHERE ownerrez_block_id='6001'")).rows[0].value;
const update = (outcome: string, expected: string | null, extra = "") => db.query(
  `SELECT public.record_extension_check_in('6001','${outcome}','${outcome} note',${extra || "NULL,NULL"},${expected ? `'${expected}'` : "NULL"})`,
);

describe("extension check-ins isolated apply, practice and undo", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    const preflight = await db.query(read("00-preflight.sql"));
    expect(preflight.rows[0]).toMatchObject({ check_ins_absent: true, events_absent: true, functions_absent: true, reservation_source_ready: true });
    await db.exec(read("01-apply.sql"));
  });

  it("lists the synced hold, matched guest and two-week date without writing a row", async () => {
    await as(COORD);
    const result = await list();
    expect(result.canClose).toBe(false);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].blockId).toBe("6001");
    expect(result.rows[0].bookingId).toBe("5001");
    expect(result.rows[0].guestFirstName).toBe("Avery");
    expect(result.rows[0].nights).toBe(90);
    const expectedDue = (await db.query("SELECT (CURRENT_DATE+3)::text AS value")).rows[0].value;
    expect(result.rows[0].checkInDueOn).toBe(expectedDue);
    expect(result.rows[0].checkInDueOn).not.toBe(result.rows[0].blockStart);
    expect((await db.query("SELECT count(*)::int AS n FROM public.extension_check_ins")).rows[0].n).toBe(0);
  });

  it("creates one workflow row and one history event only when staff save", async () => {
    await update("contacted", null);
    expect((await list()).rows[0].status).toBe("contacted");
    expect((await db.query("SELECT count(*)::int AS n FROM public.extension_check_in_events")).rows[0].n).toBe(1);
  });

  it("refuses a stale save and requires dates for extension and block shortening", async () => {
    await expect(update("waiting", "2020-01-01T00:00:00+00:00")).rejects.toThrow("updated by someone else");
    await expect(update("extended", await updatedAt())).rejects.toThrow("new departure");
    await expect(update("block_shortened", await updatedAt())).rejects.toThrow("block end");
    await update("follow_up", await updatedAt());
    expect((await list()).rows[0].status).toBe("waiting");
  });

  it("keeps closure with Operations leadership and retains closed history if the block is cancelled", async () => {
    await expect(db.query(`SELECT public.close_extension_check_in('6001','Not allowed',NULL)`)).rejects.toThrow("Operations Supervisor");
    await as(SUPERVISOR);
    await db.query(`SELECT public.close_extension_check_in('6001','Reviewed','${await updatedAt()}')`);
    await db.exec("UPDATE public.arrival_reservations SET status='canceled' WHERE ownerrez_booking_id='6001'");
    const result = await list();
    expect(result.canClose).toBe(true);
    expect(result.rows[0].status).toBe("closed");
    expect(result.rows[0].closedBy).toBe("Operations Supervisor");
    expect(result.rows[0].events.map((e) => e.kind)).toEqual(["closed", "follow_up", "contacted"]);
  });

  it("keeps history append-only and refuses signed-out reads", async () => {
    await expect(db.exec("UPDATE public.extension_check_in_events SET note='changed'")).rejects.toThrow("cannot be changed");
    await as(null);
    await expect(list()).rejects.toThrow("Only Operations staff");
  });

  it("undo removes only the new objects and leaves the synced reservations", async () => {
    await db.exec(read("99-undo.sql"));
    expect((await db.query("SELECT count(*)::int AS n FROM public.arrival_reservations")).rows[0].n).toBe(2);
    expect((await db.query("SELECT to_regclass('public.extension_check_ins') AS value")).rows[0].value).toBeNull();
  });
});
