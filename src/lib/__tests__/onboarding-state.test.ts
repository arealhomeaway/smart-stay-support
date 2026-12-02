/**
 * The authoritative onboarding state model.
 *
 * These tests cover the state-integrity rules the beta depends on: one
 * lifecycle, phase- and date-aware release, accepted-plan locking, and a
 * handoff gate that always explains itself.
 */
import { describe, expect, it } from "bun:test";
import type { WorkflowTask } from "@/lib/onboarding-workflow";
import {
  buildReleaseContext,
  deriveLifecycle,
  handoffReadiness,
  isPostLock,
  releaseState,
  type StateProperty,
} from "@/lib/onboarding-state";

function property(over: Partial<StateProperty> = {}): StateProperty {
  return {
    id: "p1",
    name: "1039 Swinton Way",
    lifecycle_status: "onboarding",
    onboarding_stage: "phase1_inspection",
    access_notes: "Front lockbox",
    actual_access_on: "2026-01-05",
    planned_closing_on: "2026-01-01",
    handoff_accepted_at: null,
    ...over,
  };
}

function task(over: Partial<WorkflowTask> = {}): WorkflowTask {
  return {
    id: "t1",
    property_id: "p1",
    stage: "phase1_inspection",
    title: "New House Assessment",
    detail: null,
    assigned_to: null,
    assigned_seat: null,
    due_on: "2026-01-10",
    due_on_source: null,
    due_on_overridden: false,
    schedule_anchor: null,
    schedule_offset_days: null,
    depends_on: null,
    parent_task_id: null,
    blocker: null,
    blocks_handoff: false,
    evidence_required: false,
    evidence_note: null,
    requires_owner_approval: false,
    owner_approval_status: "not_required",
    exception_reason: null,
    carryover_of: null,
    carryover_reason: null,
    linked_ticket_id: null,
    status: "open",
    sort_order: 1,
    completed_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const PROJECT = { id: "pr1", status: "active" as string | null, completed_at: null };

it("a business-decision Task cannot be completed without approval even when its old flag is false", () => {
  const t = task({ owner_dependency: "business_decision", requires_owner_approval: false });
  const ctx = buildReleaseContext({ property: property(), project: PROJECT, tasks: [t], handoff: null });
  expect(releaseState(t, [t], ctx).canComplete).toBe(false);
  expect(releaseState({ ...t, owner_approval_status: "approved" }, [t], ctx).canComplete).toBe(true);
});

describe("release integrity", () => {
  function context(t: WorkflowTask) {
    return buildReleaseContext({
      property: property(),
      project: PROJECT,
      tasks: [t],
      handoff: null,
    });
  }
  it("lets milestone-anchored work be done before the milestone lands", () => {
    const t = task({ schedule_anchor: "actual_closing" });
    expect(releaseState(t, [t], context(t)).canComplete).toBe(true);
  });
  it("allows pre-close work scheduled relative to planned closing", () => {
    const t = task({
      stage: "post_contract",
      schedule_anchor: "planned_closing",
      schedule_offset_days: -7,
    });
    expect(releaseState(t, [t], context(t)).canComplete).toBe(true);
  });
  it("treats prerequisites as advice, never as a block", () => {
    const t = task({ depends_on: ["missing"] });
    expect(releaseState(t, [t], context(t)).state).toBe("ready");
  });

  it("reopened work can be finished again with no proof (O7 changed Nov 22)", () => {
    const t = task({ completed_at: "2026-01-10T00:00:00Z", evidence_required: true });
    expect(releaseState(t, [t], context(t)).canComplete).toBe(true);
  });
});

describe("one authoritative lifecycle", () => {
  it("keeps Operations acceptance distinct from Supervisor Live", () => {
    const life = deriveLifecycle({ property: property({ lifecycle_status: "handoff_requested", handoff_accepted_at: "2026-09-14T00:00:00Z" }), project: PROJECT, tasks: [],
      handoff: { id: "h", status: "accepted_pending_live", gate_step: "live_confirmation" } });
    expect(life.accepted).toBe(true);
    expect(life.live).toBe(false);
    expect(life.phase).toBe("live_confirmation");
    expect(life.chainKey).toBe("live_confirmation");
  });
  it("treats a home with no project as not started, whatever legacy fields say", () => {
    const life = deriveLifecycle({
      property: property({ onboarding_stage: "phase4_purchasing" }),
      project: null,
      tasks: [],
      handoff: null,
    });
    expect(life.notStarted).toBe(true);
  });

  it("keeps an existing project available when all its Tasks are archived", () => {
    const life = deriveLifecycle({
      property: property({ lifecycle_status: "onboarding" }),
      project: PROJECT,
      tasks: [],
      handoff: null,
    });
    expect(life.notStarted).toBe(false);
  });

  it("lets acceptance override a stale open handoff row", () => {
    const life = deriveLifecycle({
      property: property({
        lifecycle_status: "active_operations",
        handoff_accepted_at: "2026-02-01T00:00:00.000Z",
      }),
      project: PROJECT,
      tasks: [task()],
      handoff: { id: "h", status: "requested", gate_step: "kati_review" },
    });
    expect(life.accepted).toBe(true);
    expect(life.locked).toBe(true);
  });
});

describe("every phase is workable", () => {
  it("releases later phases even before access is confirmed", () => {
    const ctx = buildReleaseContext({
      property: property({ actual_access_on: null, access_notes: null }),
      project: PROJECT,
      tasks: [task({ stage: "phase4_purchasing" })],
      handoff: null,
    });
    const v = releaseState(task({ stage: "phase4_purchasing" }), [], ctx);
    expect(v.canComplete).toBe(true);
  });

  it("does not hold a later phase behind an unfinished earlier phase", () => {
    const tasks = [task({ id: "a" }), task({ id: "b", stage: "phase4_purchasing" })];
    const ctx = buildReleaseContext({
      property: property(),
      project: PROJECT,
      tasks,
      handoff: null,
    });
    expect(releaseState(tasks[0]!, tasks, ctx).state).toBe("ready");
    const later = releaseState(tasks[1]!, tasks, ctx);
    expect(later.state).toBe("ready");
    expect(later.canComplete).toBe(true);
  });
});


describe("an accepted plan is locked", () => {
  it("refuses completion once the home is with Operations", () => {
    const tasks = [task()];
    const ctx = buildReleaseContext({
      property: property({
        lifecycle_status: "active_operations",
        handoff_accepted_at: "2026-02-01T00:00:00.000Z",
      }),
      project: PROJECT,
      tasks,
      handoff: null,
    });
    expect(releaseState(tasks[0]!, tasks, ctx).canComplete).toBe(false);
  });

  it("marks work created after the lock as outside that plan", () => {
    expect(
      isPostLock(
        { created_at: "2026-03-01T00:00:00.000Z", status: "open" },
        "2026-02-01T00:00:00.000Z",
      ),
    ).toBe(true);
    expect(
      isPostLock(
        { created_at: "2026-01-01T00:00:00.000Z", status: "open" },
        "2026-02-01T00:00:00.000Z",
      ),
    ).toBe(false);
  });
});

describe("the handoff gate explains itself", () => {
  it("blocks and names every failing condition", () => {
    const r = handoffReadiness(
      { property: property(), project: PROJECT, tasks: [task()], handoff: null },
      [
        {
          key: "open_work",
          label: "Open work",
          detail: "1 step is still open.",
          passed: false,
          blocking: true,
        },
      ],
      { pendingFacts: 1, openFinancials: 2 },
    );
    expect(r.ready).toBe(false);
    expect(r.reasons.length > 2).toBe(true);
    expect(r.reasons.every((x) => x.detail.length > 0)).toBe(true);
  });

  it("opens the gate when nothing is outstanding", () => {
    const r = handoffReadiness(
      {
        property: property(),
        project: PROJECT,
        tasks: [task({ status: "complete", completed_at: "2026-01-06T00:00:00.000Z" })],
        handoff: null,
      },
      [
        {
          key: "open_work",
          label: "Open work",
          detail: "All steps are complete.",
          passed: true,
          blocking: true,
        },
      ],
      {},
    );
    expect(r.ready).toBe(true);
  });
});
