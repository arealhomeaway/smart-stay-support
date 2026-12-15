/**
 * The pass that turns time into notifications (server-only).
 *
 * It reads the open work, asks the pure rules in `deadline-alerts.ts` what has
 * gone past its clock, drops anything already sent, and writes the rest into
 * the staff inbox through `notify_staff` — which is the same path every other
 * staff alert takes, so email fan-out, demo suppression and the
 * never-notify-yourself rule all continue to apply without being restated.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  ALERT_KINDS,
  CLAIM_FILING_ALERT_KINDS,
  alertKey,
  claimDeadlineAlerts,
  newAlerts,
  ticketSlaAlerts,
  vendorDispatchAlerts,
  type ClaimForAlerts,
  type DeadlineAlert,
  type TicketForAlerts,
  type WorkOrderForAlerts,
} from "@/lib/deadline-alerts";
import { MAINTENANCE_POLICY, normalisePriority } from "@/lib/maintenance-policy";

type Client = SupabaseClient<Database>;

/** How far back the pass looks for an alert it already sent. */
const DEDUPE_DAYS = 30;

export async function sweepDeadlineAlerts(supabase: Client, now = new Date()) {
  // Vendor credential expiry reminders: database-owned, one per stage, never repeated.
  const compliance = await supabase.rpc("vendor_compliance_sweep", {});
  if (compliance.error) throw new Error(compliance.error.message);
  // Transitional Review deadlines for migrated vendors (14/7/1-day reminders, end-of-window review).
  const transitional = await supabase.rpc("vendor_transitional_sweep", {});
  if (transitional.error) throw new Error(transitional.error.message);
  // Help #89: overnight Today/Routine tickets wait for the morning shift, then route normally.
  // Skips quietly until docs/pending/overnight-morning-wait is applied.
  const morning = await (supabase as unknown as { rpc: (n: string) => Promise<{ error: { code?: string; message: string } | null }> }).rpc("route_morning_waiting");
  if (morning.error && morning.error.code !== "PGRST202" && morning.error.code !== "42883") throw new Error(morning.error.message);
  // Ops Fix 1: Direct Bookings with no reply for 72 hours alert the Operations Supervisor, then
  // expire; arrival checks still open 24 hours after check-in close as Not recorded. Both skip
  // quietly until docs/pending/ops-fix-1-stale-work is applied.
  for (const fn of ["direct_booking_expiry_sweep", "arrival_not_recorded_sweep"]) {
    const r = await (supabase as unknown as { rpc: (n: string) => Promise<{ error: { code?: string; message: string } | null }> }).rpc(fn);
    if (r.error && r.error.code !== "PGRST202" && r.error.code !== "42883") throw new Error(r.error.message);
  }
  const since = new Date(now.getTime() - DEDUPE_DAYS * 86_400_000).toISOString();

  const [tickets, workOrders, claims] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, ref, created_at, reported_at, title, status, priority, assigned_to, acknowledged_at, action_started_at, response_due_at, action_due_at, is_demo",
      )
      .not("assigned_to", "is", null)
      .not("status", "in", "(resolved,closed,deleted)"),
    supabase
      .from("work_orders")
      .select(
        "id, ticket_id, title, priority, assigned_to, closed_at, vendor_name, vendor_contacted_at, vendor_acknowledged_at, vendor_eta_at, vendor_arrived_at, is_demo",
      )
      .is("closed_at", null)
      .not("assigned_to", "is", null),
    supabase
      .from("claims")
      .select("id, title, stage, assigned_to, deadline_on, deadline_source, deadline_verified, is_demo")
      .in("stage", ["potential", "gathering", "costing", "ready_to_submit"])
      .not("deadline_on", "is", null),
  ]);

  const failure = tickets.error ?? workOrders.error ?? claims.error;
  if (failure) throw new Error(failure.message);
  // Unowned claim reminders go to the Operations Supervisor (cover first, then the role holder).
  const supervisor = await supabase.rpc("seat_holder_at", { _role_code: "ops_supervisor" });
  const supervisorId = supervisor.error ? null : ((supervisor.data as string | null) ?? null);
  // Demo claims never reach real staff: unowned ones go to the designated demo stand-in, which
  // notify_staff_isolated re-checks before anything is written.
  const demoSeats = await supabase.from("app_settings").select("value").eq("key", "demo_notification_recipients").maybeSingle();
  const demoValue = (demoSeats.data?.value ?? null) as Record<string, unknown> | null;
  const demoSupervisorId = typeof demoValue?.["ops_supervisor"] === "string" ? (demoValue["ops_supervisor"] as string) : null;

  const candidates: DeadlineAlert[] = [
    ...ticketSlaAlerts((tickets.data ?? []) as unknown as TicketForAlerts[], now),
    ...vendorDispatchAlerts(
      (workOrders.data ?? []).map((wo) => ({
        ...wo,
        acknowledge_minutes:
          MAINTENANCE_POLICY.vendorAcknowledgeMinutes[
            normalisePriority((wo as { priority?: string | null }).priority)
          ],
      })) as unknown as WorkOrderForAlerts[],
      now,
    ),
    ...claimDeadlineAlerts((claims.data ?? []) as unknown as ClaimForAlerts[], now, supervisorId, demoSupervisorId),
  ];

  if (candidates.length === 0) {
    return { ok: true as const, considered: 0, created: 0, notes: [] as string[] };
  }

  const { data: sent, error: sentError } = await supabase
    .from("staff_notifications")
    .select("kind, user_id, entity_id, link_path")
    .in("kind", [...ALERT_KINDS])
    .in("entity_id", Array.from(new Set(candidates.map((a) => a.entityId))))
    // Filing alerts are once per claim and deadline date for good, not only for 30 days.
    .or(`created_at.gte.${since},kind.in.(${CLAIM_FILING_ALERT_KINDS.join(",")})`);
  if (sentError) throw new Error(sentError.message);

  const alreadySent = new Set(
    (sent ?? []).map((row) =>
      alertKey({
        kind: row.kind as DeadlineAlert["kind"],
        userId: row.user_id,
        entityId: row.entity_id ?? "",
        linkPath: row.link_path,
      }),
    ),
  );

  const pending = newAlerts(candidates, alreadySent);
  const notes: string[] = [];
  let created = 0;

  for (const alert of pending) {
    // Demo claim alerts may only reach designated synthetic recipients.
    const fn = alert.entityType === "claim" ? "notify_staff_isolated" : "notify_staff";
    const { error } = await supabase.rpc(fn, {
      _user_id: alert.userId,
      _kind: alert.kind,
      _title: alert.title,
      _body: alert.body,
      _entity_type: alert.entityType,
      _entity_id: alert.entityId,
      _link_path: alert.linkPath,
      _priority: alert.priority,
      // Nobody performed this — the clock did. The generated signature does
      // not mark the actor nullable, but the function accepts NULL.
      _actor_id: null as unknown as string,
      // Urgent items earn an email; the rest stay in the in-app inbox.
      _email: !alert.isDemo && alert.priority === "urgent",
      _is_demo: alert.isDemo,
    });
    if (error) notes.push(error.message);
    else created++;
  }

  return { ok: true as const, considered: candidates.length, created, notes };
}
