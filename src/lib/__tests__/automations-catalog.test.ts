import { describe, expect, it } from "bun:test";
import { AUTOMATIONS, automationStatus, isProtectedSwitch, toggleKey, type JobHealth } from "@/lib/automations-catalog";
import { can } from "@/lib/permissions";
import { canOpenPath } from "@/lib/route-access";

const get = (id: string) => AUTOMATIONS.find((a) => a.id === id)!;
const job = (p: Partial<JobHealth>): JobHealth => ({ job_name: "x", schedule: "", active: true, last_start: null, last_status: "succeeded", last_message: null, runs_7d: 0, failures_7d: 0, ...p });

describe("Logic and Automations", () => {
  it("Admin and both Directors edit; the Operations Supervisor only views", () => {
    expect(can(["admin"], "automations_edit")).toBe(true);
    expect(can(["manager"], "automations_edit", { opsDirector: true })).toBe(true);
    expect(can(["onboarding"], "automations_edit", { onboardingDirector: true })).toBe(true);
    expect(can(["manager"], "automations_view", { opsSupervisor: true })).toBe(true);
    expect(can(["manager"], "automations_edit", { opsSupervisor: true })).toBe(false);
    expect(can(["tech"], "automations_view")).toBe(false);
  });
  it("the page opens for viewers only", () => {
    expect(canOpenPath("/automations", { roles: ["manager"], seats: { opsSupervisor: true } })).toBe(true);
    expect(canOpenPath("/automations", { roles: ["tech"] })).toBe(false);
  });
  it("switches that need a test stay off this page", () => {
    for (const k of ["email_intake", "breezeway_bridge", "arrival_checks", "onboarding_breezeway_send", "owner_alerts"]) expect(isProtectedSwitch(k)).toBe(true);
    expect(toggleKey(get("email-intake"))).toBeNull();
    expect(toggleKey(get("checklist_lockout"))).toBe("checklist_lockout");
  });
  it("a failed last run shows Broken; an off switch shows Off", () => {
    const e = get("ticket-timed-alerts");
    expect(automationStatus(e, new Map(), new Map([["ticket-timed-alerts", job({ last_status: "failed" })]]))).toBe("Broken");
    expect(automationStatus(get("email-intake"), new Map([["email_intake", false]]), new Map([["resolve-mailbox-sync", job({})]]))).toBe("Off");
  });
  it("every automation has a unique id", () => {
    expect(new Set(AUTOMATIONS.map((a) => a.id)).size).toBe(AUTOMATIONS.length);
  });
});
