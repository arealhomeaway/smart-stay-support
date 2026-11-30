/**
 * Breezeway work orders on onboarding steps (Kati ticket 67).
 *
 * The only work orders are work orders IN Breezeway; Resolve creates no
 * internal work order. A step whose title starts with "Work order:" carries a
 * Breezeway section: a tentative date, who it is assigned to (a Breezeway
 * person or left unassigned), and the Breezeway task it is linked to.
 * Pure and browser-safe; the database action save_onboarding_task_breezeway
 * repeats the parsing rule.
 */
export const ONBOARDING_BREEZEWAY_SEND_FLAG = "onboarding_breezeway_send";

export function isBreezewayWorkOrderStep(title: string | null | undefined): boolean {
  return /^\s*(draft\s+)?work order\s*:/i.test(title ?? "");
}

/** Setup steps that show the home's Breezeway property link from the mirror. */
export function showsBreezewayHomeLink(title: string | null | undefined): boolean {
  return /^\s*set up the breezeway (property profile|and yale integration)/i.test(title ?? "");
}

export type BreezewayRef = { ok: true; taskId: number; url: string | null } | { ok: false; error: string };

export const BREEZEWAY_REF_ERROR = "Paste the Breezeway task number, or its link from app.breezeway.io.";

/** A pasted task number or app.breezeway.io link, read the same way the database reads it. */
export function parseBreezewayRef(input: string | null | undefined): BreezewayRef | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  if (/^#?\d{1,15}$/.test(raw)) return { ok: true, taskId: Number(raw.replace("#", "")), url: null };
  const match = /^https:\/\/app\.breezeway\.io\/\S*?\btasks?\/(\d{1,15})\b/i.exec(raw);
  if (match) return { ok: true, taskId: Number(match[1]), url: raw };
  return { ok: false, error: BREEZEWAY_REF_ERROR };
}

export function breezewayTaskUrl(taskId: number | string): string {
  return `https://app.breezeway.io/task/${taskId}`;
}

export type BreezewayConnection = "not_linked" | "waiting_for_sync" | "connected";

/** Connected only once the linked task is seen in the Breezeway mirror. */
export function breezewayConnection(input: {
  breezewayTaskId: number | null | undefined;
  mirrored: boolean;
}): BreezewayConnection {
  if (!input.breezewayTaskId) return "not_linked";
  return input.mirrored ? "connected" : "waiting_for_sync";
}

export const CONNECTION_LABEL: Record<BreezewayConnection, string> = {
  not_linked: "Not sent yet",
  waiting_for_sync: "Linked. Waiting for the Breezeway sync",
  connected: "Connected to Breezeway",
};

/** Why Send to Breezeway cannot run, or null when it may. The switch is checked first. */
export function sendToBreezewayRefusal(input: {
  switchOn: boolean;
  homeEligible: boolean;
  homeReason?: string | null;
  tentativeDate: string | null | undefined;
  alreadyLinked: boolean;
}): string | null {
  if (!input.switchOn) return "Sending to Breezeway from onboarding is switched off. Create the work order in Breezeway, then paste its number here.";
  if (input.alreadyLinked) return "This task is already linked to a Breezeway work order.";
  if (!input.homeEligible) return input.homeReason || "This home is not verified in Breezeway yet.";
  if (!input.tentativeDate) return "Pick a tentative date first.";
  return null;
}

/** One send per task: the request key never changes for a task. */
export function onboardingSendRequestKey(taskId: string): string {
  return `onboarding-task-${taskId}`;
}

/** The Task title without "Work order:" or "Draft work order:". */
export function stripWorkOrderPrefix(title: string | null | undefined): string {
  return String(title ?? "").replace(/^\s*(draft\s+)?work order\s*:\s*/i, "").trim();
}

/**
 * Item 37: the Breezeway Title default. The chosen template's name; before a
 * template is chosen, the Task title without its work order prefix.
 */
export function breezewayTitleDefault(taskTitle: string | null | undefined, templateName?: string | null): string {
  return (templateName ?? "").trim() || stripWorkOrderPrefix(taskTitle);
}

/**
 * Item 37: a new template replaces the title only while it still reads the last
 * default, so a title the user typed is kept.
 */
export function nextBreezewayTitle(current: string, previousDefault: string, nextDefault: string): string {
  return current.trim() === previousDefault.trim() ? nextDefault : current;
}

const HEADING = /^\s*[A-Z][A-Za-z ]{1,30}:\s*$/;

/**
 * Item 36: the Breezeway Description default is the step's short summary only:
 * the "About this step" text, else the first sentence of the step description.
 * Never the full About this step / Instructions text.
 */
export function breezewayStepSummary(detail: string | null | undefined, description?: string | null): string {
  const text = String(detail ?? "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*about this step\s*:/i.test(l));
  if (at >= 0) {
    const out: string[] = [];
    const inline = lines[at]!.replace(/^\s*about this step\s*:\s*/i, "").trim();
    if (inline) out.push(inline);
    for (let n = at + 1; n < lines.length; n++) {
      const l = lines[n]!;
      if (!l.trim()) { if (out.length) break; continue; }
      if (HEADING.test(l)) break;
      out.push(l.trim());
    }
    if (out.length) return out.join(" ");
  }
  return firstSentence(text) || firstSentence(description);
}

function firstSentence(text: string | null | undefined): string {
  const line = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !HEADING.test(l));
  if (!line) return "";
  const body = line.replace(/^(\d+[.)]|[-*\u2022])\s+/, "");
  const m = body.match(/^(.+?[.!?])(\s|$)/);
  return (m ? m[1]! : body).trim();
}

/** Help #74: the Breezeway template whose name matches the Task title, or null when none clearly does. */
export function matchBreezewayTemplate<T extends { id: number; name: string }>(taskTitle: string | null | undefined, templates: readonly T[]): T | null {
  const norm = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const title = norm(stripWorkOrderPrefix(taskTitle ?? ""));
  if (title.length < 3) return null;
  const named = templates.map((t) => ({ t, n: norm(t.name) })).filter((x) => x.n.length >= 3);
  const exact = named.filter((x) => x.n === title);
  if (exact.length === 1) return exact[0]!.t;
  if (exact.length > 1) return null;
  const contained = named.filter((x) => title.includes(x.n) || x.n.includes(title));
  if (!contained.length) return null;
  contained.sort((a, b) => b.n.length - a.n.length);
  if (contained.length > 1 && contained[0]!.n.length === contained[1]!.n.length) return null;
  return contained[0]!.t;
}

/** Help #75: draft work order groups, in the order the Project Manager reviews them. */
export const WORK_ORDER_GROUPS = [
  "Internet and Wi-Fi",
  "Security and access",
  "Inspections and repairs",
  "Safety and maintenance",
  "Deliveries and furniture",
  "Essentials and supplies",
  "Installation and staging",
  "Linens and beds",
  "Property documentation",
  "Exterior care",
  "Cleaning and removal",
  "Final inspection and photography",
  "Other work orders",
] as const;
export type WorkOrderGroup = (typeof WORK_ORDER_GROUPS)[number];

const GROUP_RULES: [WorkOrderGroup, RegExp][] = [
  ["Final inspection and photography", /final inspection|photographer/],
  ["Property documentation", /photos? of|take photos|manufacturer|labels?\b/],
  ["Internet and Wi-Fi", /internet|wi ?fi/],
  ["Security and access", /\blocks?\b|lockbox|keypad|\bring\b|camera|surveillance|door keys?|security/],
  ["Safety and maintenance", /carbon monoxide|smoke|air filter|detector/],
  ["Inspections and repairs", /inspection|repair|carpet|paint/],
  ["Deliveries and furniture", /deliver|furniture|appliance|assemble/],
  ["Essentials and supplies", /essentials|supply|supplies|dishware/],
  ["Installation and staging", /curtain|tv mount|roku|remote|\bstage|staging|decor|décor/],
  ["Linens and beds", /linen|\bbeds?\b/],
  ["Exterior care", /lawn|landscap|yard|exterior/],
  ["Cleaning and removal", /clean|trash|dispose|disposal|transport|removal/],
];

export function workOrderGroup(title: string | null | undefined): WorkOrderGroup {
  const t = stripWorkOrderPrefix(title ?? "").toLowerCase();
  for (const [g, re] of GROUP_RULES) if (re.test(t)) return g;
  return "Other work orders";
}

/** Groups in fixed order; empty groups left out. */
export function groupWorkOrders<T extends { title: string | null }>(tasks: readonly T[]): { group: WorkOrderGroup; tasks: T[] }[] {
  const by = new Map<WorkOrderGroup, T[]>();
  for (const t of tasks) {
    const g = workOrderGroup(t.title);
    by.set(g, [...(by.get(g) ?? []), t]);
  }
  return WORK_ORDER_GROUPS.filter((g) => by.has(g)).map((g) => ({ group: g, tasks: by.get(g)! }));
}
