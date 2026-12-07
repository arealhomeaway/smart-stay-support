import { describe, expect, it } from "bun:test";
import { anyLocked, movableTicketIds, selectedTicketIds } from "@/lib/oversight-bulk";
import { canRunBulkAction, planBulkUpdate } from "@/lib/queue-bulk";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

describe("oversight bulk", () => {
  it("a rolled-up reported issues row closes every issue inside it", () => {
    const ids = selectedTicketIds([{ id: id(1), status: "open", rollup: [{ id: id(2), status: "open" }, { id: id(3), status: "open" }] }, { id: id(4), status: "open" }]);
    expect(ids).toEqual([id(2), id(3), id(4)]);
  });
  it("skips locked members of a rolled-up selection without moving them", () => {
    const rows=[{ id:id(1),status:"open",rollup:[{id:id(2),status:"open",due_locked:true},{id:id(3),status:"open",due_locked:false}]}];
    expect(movableTicketIds(rows)).toEqual({ids:[id(3)],skipped:1});
    expect(anyLocked(rows)).toBe(true);
    expect(planBulkUpdate({ticketIds:[id(3)],action:"due",dueOn:"2026-12-07"})).toMatchObject({ok:true,patch:{due_on:"2026-12-07"}});
  });
  it("only Supervisors and Admin run Move due date and Close selected", () => {
    expect(canRunBulkAction({ roles: ["tech"] }, "due")).toBe(false);
    expect(canRunBulkAction({ roles: ["tech"] }, "close")).toBe(false);
    expect(canRunBulkAction({ roles: ["manager"] }, "close")).toBe(true);
  });
});
