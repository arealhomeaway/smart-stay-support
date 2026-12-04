import { describe, expect, it as test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseOwnerUpdateDraft, showWorkingOnIt, workIsDone, workingOnItLine } from "../owner-update-draft";

describe("homeowner ticket update flow", () => {
  test("an open ticket with no approved update shows 'working on it'", () => {
    expect(showWorkingOnIt({ ownerUpdateRevision: null, requestCategory: "information_only" })).toBe(true);
  });
  test("an approved update replaces the 'working on it' card", () => {
    expect(showWorkingOnIt({ ownerUpdateRevision: 1, requestCategory: "information_only" })).toBe(false);
  });
  test("a pending owner approval is never hidden", () => {
    expect(showWorkingOnIt({ ownerUpdateRevision: null, requestCategory: "approve_only" })).toBe(false);
  });
  test("card line has the issue and date", () => {
    expect(workingOnItLine("Pest control", "2026-11-23T17:33:00Z")).toBe(
      "Pest control · reported Nov 23, 2026. We're working on this, details coming soon.",
    );
  });
  test("drafting starts when the ticket closes or Breezeway finishes", () => {
    expect(workIsDone("closed", false)).toBe(true);
    expect(workIsDone("resolved", false)).toBe(true);
    expect(workIsDone("open", true)).toBe(true);
    expect(workIsDone("open", false)).toBe(false);
  });
  test("an unusable AI answer gives no draft", () => {
    expect(parseOwnerUpdateDraft("not json")).toBeNull();
    expect(parseOwnerUpdateDraft('{"issue":"x"}')).toBeNull();
  });
  test("staged SQL: open/close stop emailing, first approval sends one alert", () => {
    const up = readFileSync("docs/pending/owner-ticket-update-flow/up.sql", "utf8");
    expect(up).toContain("IF NOT urgent THEN RETURN NEW; END IF;");
    expect(up).not.toContain("k := 'ticket_resolved'");
    expect(up).toContain("IF current_revision=0 AND NOT coalesce(t.is_demo,false) THEN");
    expect(up.match(/'ticket_update_ready'/g)?.length).toBe(1);
  });
});
