/**
 * Logic and Automations register (Phase 1). One row per automation, pointing at
 * its real source: an on/off switch (feature_flags), a scheduled job, or a rule
 * built into the database or server code. Pure data and rules, no I/O.
 */
export type AutomationArea = "Operations" | "Onboarding" | "Behind the scenes" | "Page settings";
export type AutomationSource =
  | { kind: "switch"; key: string }
  | { kind: "job"; names: string[] }
  | { kind: "rule" };

export type AutomationEntry = {
  id: string;
  area: AutomationArea;
  group: string;
  name: string;
  does: string;
  when: string;
  then: string;
  source: AutomationSource;
  /** Also gated by a switch (shown with the job or rule). */
  switchKey?: string;
};

export const AREA_ORDER: AutomationArea[] = ["Operations", "Onboarding", "Behind the scenes", "Page settings"];

/** Switches only Admin may change on this page. Mirrors private.automation_switch_protected. */
export const PROTECTED_SWITCHES = [
  "email_intake", "breezeway_bridge", "breezeway_outbound", "arrival_checks", "onboarding_breezeway_send",
  "owner_alerts", "internal_work_orders", "pid_nightly_sync", "quarterly_scheduler",
] as const;

export function isProtectedSwitch(key: string): boolean {
  return (PROTECTED_SWITCHES as readonly string[]).includes(key);
}

const sw = (key: string): AutomationSource => ({ kind: "switch", key });
const job = (...names: string[]): AutomationSource => ({ kind: "job", names });
const rule: AutomationSource = { kind: "rule" };

const checklist = (key: string, label: string): AutomationEntry => ({
  id: key, area: "Operations", group: "Tickets and escalations", name: `Guided checklist: ${label}`,
  does: `New ${label.toLowerCase()} tickets follow the guided checklist.`,
  when: `A ${label.toLowerCase()} ticket is created`, then: "The ticket uses the guided checklist", source: sw(key),
});

const page = (key: string, name: string, does: string): AutomationEntry => ({
  id: key, area: "Page settings", group: "Shows or hides", name, does, when: "Someone opens the app", then: does, source: sw(key),
});

export const AUTOMATIONS: AutomationEntry[] = [
  // Operations: Arrivals and stays
  { id: "arrival-checks", area: "Operations", group: "Arrivals and stays", name: "Arrival checks",
    does: "Makes one arrival check for each arriving home.", when: "Every minute",
    then: "Creates an arrival check for arrivals at least 2 hours after the switch was turned on",
    source: job("arrival-checks"), switchKey: "arrival_checks" },
  { id: "after-stay-blocks", area: "Operations", group: "Arrivals and stays", name: "After-stay blocks list",
    does: "Lists long-stay checkouts and the block days the SOP needs.", when: "Someone opens Routines",
    then: "Shows Needs block, Block too short, Block in place or Next guest arrives too soon", source: rule },
  { id: "extension-check-ins", area: "Operations", group: "Arrivals and stays", name: "Extension check-ins",
    does: "Lists extension holds with a check-in 14 days before the hold starts.", when: "Someone opens Routines",
    then: "Shows each hold and its check-in date", source: rule },
  { id: "direct-booking-escalation", area: "Operations", group: "Arrivals and stays", name: "Direct Booking approval alerts",
    does: "Alerts when a Direct Booking approval waits too long.", when: "Every 20 seconds",
    then: "Sends the next alert tier", source: job("direct-booking-approval-escalation") },
  // Operations: Breezeway and work orders
  { id: "breezeway-bridge", area: "Operations", group: "Breezeway and work orders", name: "Breezeway issues to tickets",
    does: "Turns a Breezeway reported issue on a verified home into one ticket.", when: "Breezeway sends an update",
    then: "Creates one ticket for Team B, linked to the work order", source: sw("breezeway_bridge") },
  { id: "breezeway-safety-sweep", area: "Operations", group: "Breezeway and work orders", name: "Breezeway safety sweep",
    does: "Catches Breezeway updates that were missed.", when: "Every 10 minutes",
    then: "Refreshes up to 10 work orders", source: job("breezeway-safety-sweep") },
  { id: "breezeway-outbound", area: "Operations", group: "Breezeway and work orders", name: "Send to Breezeway from a ticket",
    does: "Lets approved staff create a Breezeway task, pilot home only.", when: "Someone presses Send",
    then: "Creates one Breezeway task", source: sw("breezeway_outbound") },
  { id: "internal-work-orders", area: "Operations", group: "Breezeway and work orders", name: "Resolve work orders",
    does: "Work orders made in Resolve. Off: work orders live in Breezeway.", when: "Someone creates a work order",
    then: "Creates a Resolve work order", source: sw("internal_work_orders") },
  // Operations: Tickets and escalations
  { id: "ticket-routing", area: "Operations", group: "Tickets and escalations", name: "Route by the time",
    does: "Gives each new ticket to the coordinator on shift, then on call, then the Supervisor.", when: "A ticket is created",
    then: "Assigns the ticket", source: rule },
  { id: "ticket-timed-alerts", area: "Operations", group: "Tickets and escalations", name: "Ticket timed alerts",
    does: "Alerts when a ticket's response clock runs late.", when: "Every minute",
    then: "Sends the late alert", source: job("ticket-timed-alerts") },
  { id: "email-intake", area: "Operations", group: "Tickets and escalations", name: "Email intake",
    does: "Turns requests to the shared mailbox into tickets.", when: "Every minute",
    then: "Creates one ticket per new request", source: job("resolve-mailbox-sync"), switchKey: "email_intake" },
  { id: "approval-alerts", area: "Operations", group: "Tickets and escalations", name: "Approval alerts",
    does: "Tells the right person when an approval is asked, decided or has no one to route to.", when: "An approval changes",
    then: "Sends an alert", source: rule },
  checklist("checklist_lockout", "Lockout"),
  checklist("checklist_cleaning", "Cleaning"),
  checklist("checklist_maintenance", "Maintenance"),
  checklist("checklist_other_complaint", "Other complaint"),
  checklist("checklist_damage", "Damage"),
  checklist("checklist_booking", "Booking"),
  // Operations: Routines
  { id: "survey-review-check", area: "Operations", group: "Routines", name: "Survey reviews in routine work",
    does: "Shows survey reviews in Record routine work.", when: "Someone opens Record routine work",
    then: "Lists survey reviews", source: sw("survey_review_check") },
  { id: "survey-creates-review", area: "Operations", group: "Routines", name: "Survey response creates a review",
    does: "Each guest survey answer becomes a review to follow up.", when: "A guest answers the survey",
    then: "Creates a guest review", source: rule },
  { id: "quarterly-scheduler", area: "Operations", group: "Routines", name: "Quarterly inspections",
    does: "Creates quarterly inspection work each night.", when: "Every day",
    then: "Creates due quarterly inspections", source: job("quarterly-inspection-scheduler"), switchKey: "quarterly_scheduler" },
  { id: "str-cleaner-time", area: "Operations", group: "Routines", name: "STR cleaner time",
    does: "Updates cleaner hours each morning and sends a Monday digest.", when: "Each morning; Mondays",
    then: "Updates hours; sends the weekly digest", source: job("str-cleaner-time-nightly", "str-cleaner-time-weekly-digest") },
  // Onboarding: Project plan and tasks
  { id: "handoff-reminders", area: "Onboarding", group: "Project plan and tasks", name: "Handoff reminders",
    does: "Reminds the team about handoffs waiting to be accepted.", when: "Every day",
    then: "Sends reminders", source: job("handoff-reminders") },
  { id: "handoff-alerts", area: "Onboarding", group: "Project plan and tasks", name: "Handoff and task alerts",
    does: "Alerts on handoff ready, task done, notes, and tasks a PM adds.", when: "A project, task or note changes",
    then: "Sends the matching alert", source: rule },
  { id: "breezeway-onboarding-send", area: "Onboarding", group: "Project plan and tasks", name: "Onboarding Send to Breezeway",
    does: "Lets a work order task create its Breezeway task once, verified homes only.", when: "Someone presses Send",
    then: "Creates one Breezeway task", source: sw("onboarding_breezeway_send") },
  { id: "onedrive-copy", area: "Onboarding", group: "Project plan and tasks", name: "OneDrive copy",
    does: "Copies step uploads into the step's OneDrive folder.", when: "A file is uploaded on a step with a folder",
    then: "Copies the file", source: sw("onedrive_task_copy") },
  // Onboarding: Active Owner
  { id: "ao-unlock", area: "Onboarding", group: "Active Owner", name: "Card unlock",
    does: "Unlocks a homeowner card when its linked onboarding task is done.", when: "A task is completed",
    then: "Unlocks the card, if the home's plan switch is on", source: rule },
  { id: "ao-enrollment", area: "Onboarding", group: "Active Owner", name: "Enrollment rules",
    does: "Keeps the program window, closing date and owner in step with the home.", when: "An enrollment changes",
    then: "Updates the program", source: rule },
  // Onboarding: Owner emails
  { id: "owner-alerts", area: "Onboarding", group: "Owner emails", name: "Owner alerts delivery",
    does: "Sends waiting homeowner emails and alerts.", when: "Every 5 minutes",
    then: "Delivers queued alerts", source: job("deliver-owner-alerts"), switchKey: "owner_alerts" },
  // Behind the scenes
  { id: "pid-nightly", area: "Behind the scenes", group: "Syncs", name: "PID nightly copy",
    does: "Copies home details from the PID at 2 AM Central.", when: "Every night", then: "Updates home details", source: sw("pid_nightly_sync") },
  { id: "ownerrez-sync", area: "Behind the scenes", group: "Syncs", name: "OwnerRez bookings, reviews and touch bases",
    does: "Reads OwnerRez bookings and blocks 45 days ahead, nightly reviews and guest touch bases. Never writes to OwnerRez.",
    when: "On the five-minute pass", then: "Updates bookings, reviews and touch base tasks", source: job("deliver-owner-alerts") },
  { id: "external-sync", area: "Behind the scenes", group: "Syncs", name: "Onboarding external sync",
    does: "Reads onboarding setup from outside tools. Never writes.", when: "On a schedule", then: "Refreshes read-only setup", source: sw("onboarding_external_sync") },
  { id: "sharepoint-docs", area: "Behind the scenes", group: "Syncs", name: "SharePoint documents",
    does: "Reads documents from the approved SharePoint folder.", when: "Someone opens documents", then: "Shows the files", source: sw("onboarding_sharepoint_docs") },
  { id: "backups", area: "Behind the scenes", group: "Nightly jobs", name: "Nightly backups",
    does: "Makes the nightly backup and export, and checks none was missed.", when: "Every night",
    then: "Saves a backup", source: job("nightly-backup-0700utc", "nightly-backup-0800utc", "nightly-export-continue", "nightly-export-missed-check") },
  { id: "bonus-periods", area: "Behind the scenes", group: "Nightly jobs", name: "Bonus periods",
    does: "Opens and closes bonus periods on time.", when: "Every hour", then: "Updates periods", source: job("bonus-periods") },
  { id: "team-records-draw", area: "Behind the scenes", group: "Nightly jobs", name: "Team records draw",
    does: "Picks the weekly records to check.", when: "Mondays", then: "Draws the records", source: job("team-records-draw") },
  { id: "ticket-notices", area: "Behind the scenes", group: "Notifications", name: "Ticket notices",
    does: "Sends ticket, note and work order alerts to the right people.", when: "A ticket, note or work order changes",
    then: "Sends the alert", source: rule },
  page("operations_queue_v2", "Team Queue", "Shows My Work and the Team Queue."),
  page("onboarding_portal_v2", "Onboarding workflow", "Shows the structured onboarding workflow and review queue."),
  page("onboarding_home_tiles", "Onboarding Home tiles", "Shows the row of tiles on the Onboarding Home."),
  page("vendor_portal", "Vendor pages", "Shows vendor management pages and scorecards."),
  page("quarterly_reviews", "Quarterly reviews", "Shows the quarterly review workspace."),
  page("work_map", "Work Map", "Shows the Work Map tab next to Properties."),
  page("work_orders_page", "Work Orders menu", "Shows Work Orders in the left menu."),
  page("claims_menu", "Claims and refunds menu", "Shows Guest Claims and Refunds at the end of My day."),
  page("imported_tickets_page", "Imported tickets page", "Shows the old Imported tickets lists."),
  page("arrival_ready_button", "Old Ready for arrival button", "Shows the old Ready for arrival button on a home."),
  page("finance_packet_button", "Old Finance packet button", "Shows the old Finance packet button on Home."),
];

export type JobHealth = { job_name: string; schedule: string; active: boolean; last_start: string | null; last_status: string | null; last_message: string | null; runs_7d: number; failures_7d: number };
export type AutomationStatus = "On" | "Off" | "Broken" | "Built in";

/** On / Off / Broken. Broken = a job's last run failed. A switch that is off wins over its job. */
export function automationStatus(entry: AutomationEntry, flags: Map<string, boolean>, jobs: Map<string, JobHealth>): AutomationStatus {
  const key = entry.source.kind === "switch" ? entry.source.key : entry.switchKey;
  if (key !== undefined && flags.get(key) !== true) return "Off";
  if (entry.source.kind === "job") {
    const rows = entry.source.names.map((n) => jobs.get(n)).filter((r): r is JobHealth => !!r);
    if (rows.length > 0 && rows.every((r) => !r.active)) return "Off";
    if (rows.some((r) => r.active && r.last_status === "failed")) return "Broken";
    return "On";
  }
  return key !== undefined ? "On" : "Built in";
}

export function lastRun(entry: AutomationEntry, jobs: Map<string, JobHealth>): string | null {
  if (entry.source.kind !== "job") return null;
  const starts = entry.source.names.map((n) => jobs.get(n)?.last_start).filter((s): s is string => !!s);
  return starts.sort().at(-1) ?? null;
}

export function runsThisWeek(entry: AutomationEntry, jobs: Map<string, JobHealth>): { runs: number; failures: number } | null {
  if (entry.source.kind !== "job") return null;
  return entry.source.names.reduce((a, n) => ({ runs: a.runs + (jobs.get(n)?.runs_7d ?? 0), failures: a.failures + (jobs.get(n)?.failures_7d ?? 0) }), { runs: 0, failures: 0 });
}

/** The switch this row's toggle changes, when the page may change it. */
export function toggleKey(entry: AutomationEntry, isAdmin = false): string | null {
  const key = entry.source.kind === "switch" ? entry.source.key : entry.switchKey;
  return key && (isAdmin || !isProtectedSwitch(key)) ? key : null;
}
