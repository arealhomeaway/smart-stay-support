import { describe, expect, it as test } from "bun:test";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../../../docs/pending/breezeway-owner-review/apply.sql", import.meta.url),
  "utf8",
);

describe("staged Breezeway review database contract", () => {
  test("only a newly linked open Task requires review; existing links and completed Tasks stay unchanged", () => {
    expect(sql).toContain("_task.status<>'complete'");
    expect(sql).toContain(
      "ON CONFLICT (task_id) DO UPDATE SET tentative_date=EXCLUDED.tentative_date",
    );
    expect(sql).not.toContain("requires_breezeway_review=EXCLUDED.requires_breezeway_review");
    expect(sql).not.toMatch(
      /UPDATE public\.onboarding_task_breezeway_links\s+SET requires_breezeway_review=true/i,
    );
  });

  test("every manual or automatic completion path is held until the guarded approval transaction", () => {
    expect(sql).toContain("BEFORE UPDATE OF status,completed_at ON public.onboarding_tasks");
    expect(sql).toContain("Approve the completed Breezeway work before completing this Task.");
    expect(sql).toContain("PERFORM set_config('private.breezeway_review_approved','true',true)");
    expect(sql).toContain("AND l.requires_breezeway_review) THEN RETURN false; END IF;");
  });

  test("client-supplied actions and mapping metadata are server-only", () => {
    for (const signature of [
      "reserve_breezeway_review_action(uuid,uuid,text,jsonb)",
      "settle_breezeway_review_attempt(uuid,uuid,text,text)",
      "finalize_breezeway_review(uuid,uuid)",
      "breezeway_mapping_requirements()",
    ]) {
      expect(sql).toContain(
        `REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon, authenticated;`,
      );
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${signature} TO service_role;`);
    }
  });

  test("mapping list ordering preserves its mixed-case response fields", () => {
    expect(sql).toContain(
      'ORDER BY x."latestCapturedAt" DESC, x."templateKey", x."sectionName", x."actionText", x.occurrence',
    );
  });

  test("mapping history has a covering foreign-key index", () => {
    expect(sql).toContain(
      "CREATE INDEX breezeway_review_events_mapping ON public.breezeway_review_events(mapping_id);",
    );
  });

  test("owner work reads only the latest approved publication and never review internals", () => {
    const ownerReader = sql.slice(
      sql.indexOf("CREATE OR REPLACE FUNCTION public.owner_home_work_orders"),
    );
    expect(ownerReader).toContain(
      "LEFT JOIN LATERAL (SELECT * FROM public.breezeway_owner_publications",
    );
    expect(ownerReader).toContain("CASE WHEN w.status='Approved' AND pub.id IS NOT NULL");
    expect(ownerReader).toContain("w.department IN ('maintenance','inspection','housekeeping')");
    expect(ownerReader).not.toContain("breezeway_review_attempts");
    expect(ownerReader).not.toContain("breezeway_review_events");
    expect(ownerReader).not.toContain("note_text");
    expect(ownerReader).not.toContain("review_comment");
  });
});

describe("checklist capture save", () => {
  test("the capture call keeps its database client so a completed work order is saved", () => {
    const source = readFileSync(
      new URL("../breezeway-requirements.server.ts", import.meta.url),
      "utf8",
    );
    const call = source.slice(
      source.indexOf("const rpc ="),
      source.indexOf('rpc("capture_breezeway_requirements"'),
    );
    expect(call).toContain(".bind(supabaseAdmin)");
  });
});
