// @ts-nocheck: isolated SQL fixture, row shapes are checked by assertions.
import { beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(`docs/pending/onboarding-home/${p}`, "utf8");
const PM = "00000000-0000-4000-8000-000000000001";
const PROJ = "00000000-0000-4000-8000-000000000002";
const HOME = "00000000-0000-4000-8000-000000000003";
let db: PGlite;

const FIXTURE = `
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE FUNCTION public.is_onboarding_director(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.has_role(uuid, text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE TABLE public.onboarding_projects(id uuid PRIMARY KEY, property_id uuid, owner_type text, project_status text, pma_status text,
  invoice_status text, greater_area text, weekly_status text, committed_handoff_on date, project_manager uuid, is_demo boolean DEFAULT false);
CREATE TABLE public.onboarding_project_events(project_id uuid, property_id uuid, kind text, summary text, detail text, prior_value text, new_value text, actor uuid, is_demo boolean);
CREATE FUNCTION public.save_onboarding_project_details(_project_id uuid, _patch jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
INSERT INTO public.onboarding_projects(id, property_id, project_manager, invoice_status) VALUES ('${PROJ}','${HOME}','${PM}','Sent');
SELECT set_config('test.uid','${PM}',false);
`;
const save = (patch: object) => db.query(`SELECT public.save_onboarding_project_details('${PROJ}', $1::jsonb) AS r`, [JSON.stringify(patch)]);

describe("onboarding-home budget figures isolated apply and undo", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(FIXTURE);
    await db.exec(read("00-preflight.sql"));
    await db.exec(read("01-apply.sql"));
  });

  it("starts blank and leaves existing values alone", async () => {
    const row = (await db.query(`SELECT invoice_status, total_furnishing, budget_link FROM onboarding_projects`)).rows[0];
    expect(row).toEqual({ invoice_status: "Sent", total_furnishing: null, budget_link: null });
  });

  it("saves amounts, links and invoice status with one history line each", async () => {
    const r = (await save({ total_furnishing: "18500.50", budget_link: "https://example.com/b", invoice_status: "Paid" })).rows[0].r;
    expect(r.changed).toBe(3);
    const row = (await db.query(`SELECT invoice_status, total_furnishing::text t, budget_link FROM onboarding_projects`)).rows[0];
    expect(row).toEqual({ invoice_status: "Paid", t: "18500.50", budget_link: "https://example.com/b" });
    expect((await db.query(`SELECT count(*)::int n FROM onboarding_project_events`)).rows[0].n).toBe(3);
  });

  it("refuses a bad amount or a non-web link", async () => {
    await expect(save({ final_repair_cost: "abc" })).rejects.toThrow("must be an amount");
    await expect(save({ houzz_estimate_link: "javascript:alert(1)" })).rejects.toThrow("web link");
  });

  it("undo restores the earlier save and keeps saved figures", async () => {
    await db.exec(read("99-undo.sql"));
    await expect(save({ total_furnishing: "1" })).rejects.toThrow("cannot be saved here");
    const row = (await db.query(`SELECT total_furnishing::text t FROM onboarding_projects`)).rows[0];
    expect(row.t).toBe("18500.50");
  });
});
