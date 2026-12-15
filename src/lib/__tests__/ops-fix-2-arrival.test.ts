/** Ops Fix 2: arrival list sections, time left, hidden recurring work orders and done labels. */
import { describe, expect, it as test } from "bun:test";
import { readFileSync } from "node:fs";
import { arrivalDoneLabel, arrivalDueIn, arrivalSections, lastClean, openMaintenance, parseArrivalHiddenNames, DEFAULT_ARRIVAL_HIDDEN_NAMES, type MirrorOrder } from "../arrival-check";
import { BREEZEWAY_NOT_APPROVED } from "../routine-controls";
import { departureMatchingDue } from "../departure-matching.server";

const now = new Date("2026-12-15T18:00:00Z"); // noon Central
const o = (p: Partial<MirrorOrder>): MirrorOrder => ({ breezeway_task_id: Math.floor(Math.random() * 1e9), name: "Fix sink", department: "maintenance", status: "created", stage: null, breezeway_created_at: "2026-12-10T12:00:00Z", finished_at: null, scheduled_date: null, report_url: null, ...p });
const row = (id: string, arrival_on: string, check_in_at: string, status = "open") => ({ id, arrival_on, check_in_at, status });

describe("arrival list", () => {
  test("Today is earliest check-in first; Coming up is the next 3 days; past days never show", () => {
    const s = arrivalSections([
      row("late", "2026-12-15", "2026-12-15T22:00:00Z"), row("early", "2026-12-15", "2026-12-15T21:00:00Z"),
      row("past", "2026-12-14", "2026-12-14T22:00:00Z"), row("d3", "2026-12-18", "2026-12-18T22:00:00Z"),
      row("d1", "2026-12-16", "2026-12-16T22:00:00Z"), row("d4", "2026-12-19", "2026-12-19T22:00:00Z"),
      row("done", "2026-12-15", "2026-12-15T20:00:00Z", "complete"),
    ], now);
    expect(s.today.map(r => r.id)).toEqual(["early", "late"]);
    expect(s.upcoming.map(r => r.id)).toEqual(["d1", "d3"]);
    expect(s.done.map(r => r.id)).toEqual(["done"]);
  });
  test("time left reads in plain words", () => {
    expect(arrivalDueIn("2026-12-15T20:00:00Z", now)).toEqual({ text: "Due in 2 hours", late: false });
    expect(arrivalDueIn("2026-12-15T18:40:00Z", now)).toEqual({ text: "Due in 40 minutes", late: false });
    expect(arrivalDueIn("2026-12-15T17:30:00Z", now)).toEqual({ text: "Late by 30 minutes", late: true });
    expect(arrivalDueIn(null, now).text).toBe("");
  });
  test("closed rows read Done, on time or Done, late", () => {
    expect(arrivalDoneLabel("on_time")).toBe("Done, on time");
    expect(arrivalDoneLabel("late")).toBe("Done, late");
    expect(arrivalDoneLabel("missed")).toBe("Done, late");
  });
});

describe("step 1 last clean", () => {
  test("the most recent clean on or before check-in, with no 30 day limit", () => {
    const old = o({ breezeway_task_id: 1, department: "housekeeping", name: "ARHA Departure Clean", scheduled_date: "2026-08-01", status: "approved" });
    const future = o({ breezeway_task_id: 2, department: "housekeeping", name: "ARHA Departure Clean", scheduled_date: "2026-12-20" });
    expect(lastClean([future, old], "2026-12-15")?.order.breezeway_task_id).toBe(1);
    expect(lastClean([future], "2026-12-15")).toBeNull();
  });
});

describe("step 3 hidden work orders", () => {
  test("starting names are Trash Valet, Lawn and Pest Control", () => {
    expect(DEFAULT_ARRIVAL_HIDDEN_NAMES).toEqual(["Trash Valet", "Lawn", "Pest Control"]);
    expect(parseArrivalHiddenNames(null)).toEqual(DEFAULT_ARRIVAL_HIDDEN_NAMES);
    expect(parseArrivalHiddenNames({ names: [" Pool Service ", "", "Pool Service"] })).toEqual(["Pool Service"]);
    expect(parseArrivalHiddenNames({ names: [] })).toEqual([]);
  });
  test("a scheduled recurring service is hidden; the same name with no date still shows", () => {
    const r = openMaintenance([
      o({ name: "Weekly Trash Valet", scheduled_date: "2026-12-15" }), o({ name: "Lawn mowing", scheduled_date: "2026-12-14" }),
      o({ name: "Quarterly Pest Control", scheduled_date: "2026-12-12" }), o({ name: "Lawn sprinkler broken", scheduled_date: null }),
    ], now, { arrivalOn: "2026-12-15" });
    expect(r.shown.map(x => x.name)).toEqual(["Lawn sprinkler broken"]);
  });
  test("work scheduled after the check-in date is hidden; on or before it shows", () => {
    const r = openMaintenance([o({ name: "After", scheduled_date: "2026-12-16" }), o({ name: "Same day", scheduled_date: "2026-12-15" })], now, { arrivalOn: "2026-12-15" });
    expect(r.shown.map(x => x.name)).toEqual(["Same day"]);
  });
  test("the Admin tools list replaces the starting names", () => {
    const r = openMaintenance([o({ name: "Pool Service", scheduled_date: "2026-12-15" }), o({ name: "Lawn mowing", scheduled_date: "2026-12-15" })], now, { arrivalOn: "2026-12-15", hiddenNames: ["Pool Service"] });
    expect(r.shown.map(x => x.name)).toEqual(["Lawn mowing"]);
  });
});

describe("wiring", () => {
  const panel = readFileSync("src/components/tickets/ArrivalCheckPanel.tsx", "utf8");
  const drawer = readFileSync("src/components/routines/RoutineDrawer.tsx", "utf8");
  test("step wording", () => {
    expect(panel).toContain("No clean found in Breezeway for this stay. Check Breezeway, then check this step.");
    expect(panel).toContain("No open repairs for this home.");
    expect(panel).toContain("Send check-in details to the guest in OwnerRez, then check this step.");
    expect(panel).not.toContain("Guidebook link not saved");
    expect(panel.toLowerCase()).not.toContain("home page");
  });
  test("a Looks good review approves its work order one at a time, and a refusal keeps the review", () => {
    expect(BREEZEWAY_NOT_APPROVED).toBe("Saved in Resolve. Breezeway did not approve it. Approve it in Breezeway.");
    expect(drawer).toContain('outcome === "looks_good"');
    expect(drawer).toContain("approveInBreezeway({ data: { routineId: savedId } })");
    const server = readFileSync("src/lib/breezeway-workorders.server.ts", "utf8");
    const fn = server.slice(server.indexOf("export async function approveAfterReview"));
    expect(fn).toContain('r.outcome !== "looks_good"');
    expect(fn.slice(0, fn.indexOf("\n}\n"))).not.toMatch(/for \(|\.map\(/);
  });
  test("cleaning review matching runs only while the real homes switch is on", () => {
    const at = new Date("2026-12-15T18:02:00Z");
    expect(departureMatchingDue(at, null)).toBe(false);
    expect(departureMatchingDue(at, { enabled: false })).toBe(false);
    expect(departureMatchingDue(at, { enabled: true })).toBe(true);
    expect(departureMatchingDue(new Date("2026-12-15T18:07:00Z"), { enabled: true })).toBe(false);
  });
});
