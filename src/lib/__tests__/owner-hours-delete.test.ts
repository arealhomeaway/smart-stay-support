import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
const sql = readFileSync("docs/pending/owner-hours-delete/apply.sql", "utf8");
describe("homeowner Delete on hours (Dec 14)", () => {
  it("admits any active program member through the member lock, not only the entry's author", () => {
    expect(sql).toContain("private.lock_owner_time_program(scope,uid,false,false)");
    expect(sql).not.toMatch(/owner_user_id\s*=\s*uid/);
  });
  it("archives the entry and every earlier version so none returns to the total", () => {
    expect(sql).toContain("WITH RECURSIVE chain");
    expect(sql).toContain("archive_reason='Deleted by homeowner'");
    expect(sql).not.toMatch(/DELETE FROM/i);
  });
  it("creates no owner notice", () => {
    expect(sql).not.toContain("record_homeowner_update");
  });
});
