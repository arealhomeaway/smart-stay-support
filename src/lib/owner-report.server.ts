/**
 * Hours & Participation Report.
 *
 * Built entirely from saved participation records — no staff assembly, no
 * upload, no email. Ownership is enforced by the caller (the server function
 * resolves the program from the signed-in homeowner's own account), and the
 * file bytes are returned through that authenticated call, never a public URL.
 *
 * Counting rules mirror the portal exactly (see owner-participation.server):
 * minutes live on the entry, shared properties never multiply an entry, a
 * superseded entry is replaced by its amendment, and a returned entry does
 * not count until the homeowner corrects it.
 */

import { reviewedOwnerUpdateText } from "./owner-reviewed-update";
import { loadOwnerResponseReceipts } from "./owner-response-history.server";
import { readOwnerParticipation } from "./owner-participation-reader.server";
import { ownerReportAction } from "./owner-report-action";
import { loadEntryLabels, loadReportWording, loadSavedWork } from "./report-v2.server";
import { entryFiles, savedFileName, savedLinks } from "./owner-work-history";
import { EARLIER_ACTIVITY, labelFor, wordingVersionLabel } from "./report-v2";
import { centralToday } from "./central-today";
import { usCalendarDate } from "./dates";
import { toCsv } from "./plan-csv";
import { PDFDocument, PDFString, StandardFonts, rgb } from "pdf-lib";
import type { Client } from "./owner-participation.server";
import { loadProgramAggregate, combinedMinutes } from "./owner-participation.server";
import {
  hoursFromMinutes,
  participationWindowEnd,
  aggregateParticipationPeriod,
  countsTowardParticipation,
  participationYearTotals,
  OWNER_GOAL_HOURS,
  ownerGoalMet,
} from "./owner-participation";

export type ReportEntry = {
  reviewedUpdate?: string;
  id: string;
  date: string;
  activity: string;
  detail: string;
  minutes: number;
  hours: number;
  properties: string[];
  shared: boolean;
  status: string;
  counts: boolean;
  reason: string;
  inPeriod: boolean;
  /** Owner-facing participation type, from the linked opportunity. */
  action: string;
  /** Onboarding, Operations, Program — or "Legacy" for pre-opportunity records. */
  source: string;
  opportunity: string;
  /** Every link saved with this entry. */
  links: string[];
  /** Every file sent with this entry, by the name the homeowner uploaded. */
  files: string[];
  /** "Property-specific" when tagged to a home, otherwise "General". */
  scope: "Property-specific" | "General";
  /** Who logged the entry. Attribution only; totals sum every member. */
  loggedBy: string;
  /** Library card code and title, or "Earlier activity". */
  card: string;
};

export type ReportAction = {
  date: string;
  kind: string;
  summary: string;
  document: string;
};

export type OwnerReport = Awaited<ReturnType<typeof buildOwnerReport>>;

const STATUS_LABEL: Record<string, string> = {
  approved: "Approved by ARHA",
  pending: "Awaiting review",
  submitted: "Awaiting review",
  returned: "Returned for correction",
};

function statusLabel(s: string) {
  return STATUS_LABEL[s] ?? s;
}

function fileName(base: string, ext: string) {
  return `${base
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()}.${ext}`;
}

/** Owner-visible report model. Internal notes and other owners never appear. */
export async function buildOwnerReport(supabase: Client, programId: string) {
  const agg = await loadProgramAggregate(supabase, programId, { ownerView: true });
  const p = agg.program;

  const propNames = new Map(agg.properties.map((x) => [x.propertyId, x.name] as const));
  const startedOn = p.startedOn;
  const endsOn = participationWindowEnd(startedOn, p.endsOn);
  const today = new Date().toISOString().slice(0, 10);
  const windowClosed = Boolean(endsOn && endsOn < today) || p.status === "completed";
  const kind: "progress" | "final" = windowClosed ? "final" : "progress";

  const { actionLabel, sourceLabel } = await import("./owner-opportunity");
  const opportunities = new Map(agg.reviews.map((r) => [r.id, r] as const));

  const superseded = new Set(agg.entries.filter((e) => e.superseded).map((e) => e.id));
  const [labels, wording, savedWork] = await Promise.all([
    loadEntryLabels(
      supabase,
      agg.entries.map((e) => e.id),
    ),
    loadReportWording(supabase),
    loadSavedWork(supabase, programId),
  ]);
  const ownerFallback = p.ownerName ?? "Homeowner";
  // Homes closing in the same calendar year share one participation total.
  // An entry is "in period" when dated in a participation year (General and
  // pre-closing entries included), up to today.
  const closings = agg.includedProperties
    .filter((x) => x.closingDate)
    .map((x) => x.closingDate as string);
  const period = aggregateParticipationPeriod(agg);
  const inAnyWindow = (date: string) => countsTowardParticipation(date, period, today);

  const entries: ReportEntry[] = agg.entries.map((e) => {
    const isSuperseded = superseded.has(e.id);
    const opp = e.review_id ? opportunities.get(e.review_id) : undefined;
    const saved = savedWork.get(e.id);
    // Logged time counts immediately; only a later correction replaces it.
    const counts = !isSuperseded;
    const inPeriod = inAnyWindow(e.entry_date);
    return {
      id: e.id,
      date: e.entry_date,
      activity: e.activity,
      detail: [e.output, e.comments, reviewedOwnerUpdateText(e.owner_update_snapshot)]
        .filter(Boolean)
        .join(" · "),
      reviewedUpdate: reviewedOwnerUpdateText(e.owner_update_snapshot),
      minutes: e.minutes,
      hours: hoursFromMinutes(e.minutes),
      properties: e.propertyIds.map((id) => propNames.get(id) ?? "Property"),
      shared: e.propertyIds.length > 1,
      status: isSuperseded ? "Superseded by a correction" : "Logged",
      counts,
      reason: e.correction_reason ?? "",
      inPeriod,
      action: opp ? actionLabel(opp.owner_action_type) : (e.activity_category ?? "Participation"),
      source: opp ? sourceLabel(opp.source_type) : "Legacy / Unlinked",
      opportunity: opp?.title ?? (saved?.kind === "Card" ? saved.title : ""),
      links: savedLinks({ activity: e.activity, values: saved?.values ?? {} }),
      files: saved
        ? [...saved.files.map((f) => f.name || "File"), ...entryFiles(saved).map((f) => f.name)]
        : e.attachment_path
          ? [savedFileName(e.attachment_path)]
          : [],
      scope: e.propertyIds.length ? "Property-specific" : "General",
      ...labelFor(labels, e.id, ownerFallback),
    };
  });

  const inPeriod = entries.filter((e) => e.inPeriod);
  const outsidePeriod = entries.filter((e) => !e.inPeriod);
  const countable = inPeriod.filter((e) => e.counts);

  const totals = {
    reportedMinutes: combinedMinutes(countable),
    approvedMinutes: combinedMinutes(
      countable.filter((e) => e.status === STATUS_LABEL["approved"]),
    ),
    pendingMinutes: combinedMinutes(countable.filter((e) => e.status !== STATUS_LABEL["approved"])),
    returnedMinutes: combinedMinutes(
      inPeriod.filter((e) => !e.counts && e.status !== "Superseded by a correction"),
    ),
    supersededMinutes: combinedMinutes(
      inPeriod.filter((e) => e.status === "Superseded by a correction"),
    ),
    outsidePeriodMinutes: combinedMinutes(outsidePeriod.filter((e) => e.counts)),
    sharedEntries: countable.filter((e) => e.shared).length,
    generalMinutes: combinedMinutes(countable.filter((e) => e.scope === "General")),
    propertySpecificMinutes: combinedMinutes(
      countable.filter((e) => e.scope === "Property-specific"),
    ),
  };
  const windowRows = countable.map((e) => ({ entry_date: e.date, minutes: e.minutes }));
  const yearTotals = participationYearTotals(windowRows, closings, today).map((y) => ({
    year: y.year,
    hours: hoursFromMinutes(y.minutes),
  }));

  // Participation actions: approvals, returns and revisions. These are a
  // record of what happened — they never add hours on the owner's behalf.
  const events = await readOwnerParticipation(supabase, "events", programId);
  if (events.error) throw events.error;
  const responses = (await loadOwnerResponseReceipts(supabase, programId, { ownerView: true })).map(
    (receipt) => ({
      ...receipt,
      propertyName: receipt.propertyId
        ? (propNames.get(receipt.propertyId) ?? "Previously enrolled property")
        : "Program opportunity",
      inPeriod: countsTowardParticipation(receipt.createdAt.slice(0, 10), period, today),
    }),
  );
  const retainedReviewIds = new Set(responses.map((receipt) => receipt.reviewId));

  const actions: ReportAction[] = (events.data ?? [])
    .map(ownerReportAction)
    .filter((action): action is ReportAction => action !== null);

  const decisions = agg.reviews
    .filter((r) => r.responded_at && !retainedReviewIds.has(r.id))
    .map((r) => ({
      date: (r.responded_at ?? "").slice(0, 10),
      kind: "owner decision",
      summary: `${r.title} · ${r.owner_decision ?? r.outcome ?? "responded"}`,
      document: r.attachment_path ? r.attachment_path.split("/").pop()! : "",
    }));

  const allActions = [...actions, ...decisions].sort((a, b) => (a.date < b.date ? 1 : -1));

  return {
    kind,
    generatedAt: new Date().toISOString(),
    program: {
      id: p.id,
      ownerName: p.ownerName ?? "Homeowner",
      status: p.status,
      startedOn,
      endsOn,
      day: agg.snapshot.day,
      totalDays: agg.snapshot.totalDays,
    },
    properties: agg.includedProperties.map((x) => ({ name: x.name, address: x.address })),
    yearTotals,
    combinedWindowHours: hoursFromMinutes(totals.reportedMinutes),
    totals: {
      ...totals,
      reportedHours: hoursFromMinutes(totals.reportedMinutes),
      approvedHours: hoursFromMinutes(totals.approvedMinutes),
      pendingHours: hoursFromMinutes(totals.pendingMinutes),
      returnedHours: hoursFromMinutes(totals.returnedMinutes),
      supersededHours: hoursFromMinutes(totals.supersededMinutes),
      outsidePeriodHours: hoursFromMinutes(totals.outsidePeriodMinutes),
      generalHours: hoursFromMinutes(totals.generalMinutes),
      propertySpecificHours: hoursFromMinutes(totals.propertySpecificMinutes),
    },
    entries: inPeriod,
    outsidePeriod,
    actions: allActions,
    responses,
    wording,
  };
}

/** "A26 Review the floor plan" reads "Review the floor plan"; card codes stay out of owner files. */
function opportunityName(e: ReportEntry) {
  if (e.opportunity) return e.opportunity;
  return e.card === EARLIER_ACTIVITY ? "" : e.card.replace(/^[A-Z]{1,3}\d+\s+/, "");
}

/** Everything the homeowner wrote about one activity, on one line and never cut short. */
function activityText(e: ReportEntry) {
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
  const title = oneLine(opportunityName(e));
  const note = oneLine(e.activity);
  const named = !title || note.toLowerCase().startsWith(title.toLowerCase());
  return [named ? note : note ? `${title}: ${note}` : title, oneLine(e.detail)]
    .filter(Boolean)
    .join(" · ");
}

export type ReportLine = {
  date: string;
  home: string;
  activity: string;
  hours: number;
  loggedBy: string;
  links: string[];
  files: string[];
};

/**
 * The one layout behind the spreadsheet and the PDF: a short summary, then one
 * line per activity, oldest first. An entry replaced by a correction is left
 * out, so the lines account for the whole total.
 */
export function reportLayout(report: OwnerReport) {
  const lines = (entries: ReportEntry[]): ReportLine[] =>
    entries
      .filter((e) => e.counts)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => ({
        date: usCalendarDate(e.date),
        home: e.properties.join("; ") || "General",
        activity: activityText(e),
        hours: e.hours,
        loggedBy: e.loggedBy,
        links: e.links,
        files: e.files,
      }));
  const { startedOn, endsOn } = report.program;
  const summary: [string, string | number][] = [
    ["Homeowner", report.program.ownerName],
    [
      report.properties.length === 1 ? "Home" : "Homes",
      report.properties.map((p) => p.name).join("; ") || "None yet",
    ],
    [
      "Program dates",
      startedOn ? `${usCalendarDate(startedOn)} to ${usCalendarDate(endsOn)}` : "Not started",
    ],
    ["Total hours", report.totals.reportedHours],
    ...(report.yearTotals.length > 1
      ? report.yearTotals.map((y): [string, number] => [`Hours in ${y.year}`, y.hours])
      : []),
    ...(report.totals.outsidePeriodHours > 0
      ? [["Hours outside the program dates", report.totals.outsidePeriodHours] as [string, number]]
      : []),
    [
      `Goal: more than ${OWNER_GOAL_HOURS} hours`,
      ownerGoalMet(report.totals.reportedMinutes)
        ? "Goal met"
        : `${report.totals.reportedHours} of ${OWNER_GOAL_HOURS} hours`,
    ],
    ["Report date", usCalendarDate(centralToday(new Date(report.generatedAt)))],
  ];
  return { summary, activities: lines(report.entries), outside: lines(report.outsidePeriod) };
}

const REPORT_COLUMNS = ["Date", "Home", "Activity", "Hours", "Logged by"];
const RECORDS_COLUMN = "Links and files";
const ROUNDING_NOTE =
  "Hours on each line are rounded to two decimals. The total uses the exact minutes.";
const OUTSIDE_HEADING = "Logged outside the program dates (not in the total)";

export function reportCsv(report: OwnerReport) {
  const { summary, activities, outside } = reportLayout(report);
  const columns = [...REPORT_COLUMNS, RECORDS_COLUMN];
  const cells = (l: ReportLine) => [
    l.date,
    l.home,
    l.activity,
    l.hours,
    l.loggedBy,
    [...l.links, ...l.files].join("; "),
  ];
  return toCsv(
    [`Hours & Participation Report: ${report.kind === "final" ? "Year-end" : "Progress"}`],
    [
      ...summary,
      [],
      columns,
      ...activities.map(cells),
      ...(outside.length ? [[], [OUTSIDE_HEADING], columns, ...outside.map(cells)] : []),
      [],
      ["How to read this report"],
      [ROUNDING_NOTE],
      ...report.wording.sentences.map((sentence) => [sentence]),
      [wordingVersionLabel(report.wording)],
    ],
  );
}

const TEAL = rgb(0.075, 0.455, 0.478);
const INK = rgb(0.067, 0.09, 0.098);
const MUTED = rgb(0.42, 0.45, 0.46);
const GOLD = rgb(0.722, 0.573, 0.306);

/** A link the PDF can open, with the characters a PDF address cannot hold written as codes. */
function webAddress(value: string): { href?: string } {
  if (!/^https?:/i.test(value) || !URL.canParse(value)) return {};
  return { href: new URL(value).href.replace(/[()\\]/g, (c) => `%${c.charCodeAt(0).toString(16)}`) };
}

export async function reportPdf(report: OwnerReport) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Homeowners type freely: a line break, emoji or symbol the font lacks must never stop the report.
  const printable = new Set(font.getCharacterSet());
  const keep = (s: string) => [...s].filter((c) => printable.has(c.codePointAt(0)!)).join("");
  const clean = (s: string) =>
    [...s.replace(/\s+/g, " ")]
      .map((c) => (printable.has(c.codePointAt(0)!) ? c : keep(c.normalize("NFKD"))))
      .join("");
  const W = 612;
  const H = 792;
  const M = 48;
  let page = doc.addPage([W, H]);
  let y = H - M;

  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const space = (n: number) => {
    if (y - n < M + 24) newPage();
    y -= n;
  };
  const text = (
    s: string,
    opts: { size?: number; f?: typeof font; color?: typeof INK; x?: number } = {},
  ) => {
    const size = opts.size ?? 10;
    page.drawText(clean(s), {
      x: opts.x ?? M,
      y,
      size,
      font: opts.f ?? font,
      color: opts.color ?? INK,
    });
  };
  const wrap = (s: string, width: number, size: number, f = font) => {
    const out: string[] = [];
    let line = "";
    // A link or other unbroken text wider than its column is split so it stays inside it.
    const words = clean(s)
      .split(" ")
      .flatMap((word) => {
        const parts: string[] = [];
        let part = "";
        for (const c of word) {
          if (part && f.widthOfTextAtSize(part + c, size) > width) {
            parts.push(part);
            part = c;
          } else part += c;
        }
        return [...parts, part];
      });
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  const para = (s: string, size = 9, color = MUTED) => {
    for (const line of wrap(s, W - M * 2, size)) {
      space(size + 3);
      text(line, { size, color });
    }
  };
  const linkTo = (href: string, x: number, width: number) =>
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [x, y - 2, x + width, y + 8],
          Border: [0, 0, 0],
          A: { Type: "Action", S: "URI", URI: PDFString.of(href) },
        }),
      ),
    );
  const heading = (s: string) => {
    if (y - 56 < M + 24) newPage();
    space(24);
    text(s, { size: 12, f: bold, color: TEAL });
    space(8);
    page.drawLine({
      start: { x: M, y },
      end: { x: W - M, y },
      thickness: 0.7,
      color: GOLD,
    });
  };

  // Masthead
  page.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: TEAL });
  page.drawText("A REAL HOME AWAY", {
    x: M,
    y: H - 46,
    size: 16,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(
    report.kind === "final"
      ? "Hours & Participation Report: Year-end"
      : "Hours & Participation Report: Progress",
    { x: M, y: H - 66, size: 11, font, color: rgb(0.9, 0.96, 0.96) },
  );
  page.drawText("Every home. Every guest. Every time.", {
    x: M,
    y: H - 82,
    size: 8,
    font,
    color: rgb(0.8, 0.92, 0.92),
  });
  y = H - 120;

  const { summary, activities, outside } = reportLayout(report);
  text(report.program.ownerName, { size: 14, f: bold });
  space(6);
  for (const [label, value] of summary.slice(1)) {
    wrap(String(value), W - M - 190, 9.5).forEach((line, i) => {
      space(14);
      if (i === 0) text(label, { size: 9.5, color: MUTED });
      text(line, { size: 9.5, f: bold, x: 190 });
    });
  }

  const cols = [
    { x: M, w: 54 },
    { x: M + 60, w: 96 },
    { x: M + 162, w: 232 },
    { x: M + 406, w: 34 },
    { x: M + 446, w: 70 },
  ] as const;
  const rowHead = () => {
    space(14);
    REPORT_COLUMNS.forEach((label, i) => text(label, { size: 8, f: bold, x: cols[i]!.x }));
    space(4);
  };
  /** Full notes: cells wrap, and a long note continues on the next page under the same headings. */
  const table = (lines: ReportLine[]) => {
    rowHead();
    for (const l of lines) {
      const cells = [l.date, l.home, l.activity, String(l.hours), l.loggedBy].map((value, i) =>
        wrap(value, cols[i]!.w, 8).map((line): { line: string; href?: string } => ({ line })),
      );
      // Links and files sit under the note they belong to; a link opens from any of its lines.
      const more: { value: string; href?: string }[] = [
        ...l.links.filter((href) => !l.activity.includes(href)).map((value) => ({ value, ...webAddress(value) })),
        ...(l.files.length ? [{ value: `${l.files.length === 1 ? "File" : "Files"}: ${l.files.join("; ")}` }] : []),
      ];
      for (const m of more)
        cells[2]!.push(
          ...wrap(m.value, cols[2].w, 8).map((line) => ({
            line,
            ...(m.href ? { href: m.href } : {}),
          })),
        );
      const height = Math.max(...cells.map((c) => c.length));
      const fits = height * 10 <= H - M * 2 - 60;
      if (fits && y - height * 10 - 4 < M + 24) {
        newPage();
        rowHead();
      }
      space(4);
      for (let i = 0; i < height; i += 1) {
        if (y - 10 < M + 24) {
          newPage();
          rowHead();
        }
        space(10);
        cells.forEach((c, k) => {
          const cell = c[i];
          if (!cell) return;
          text(cell.line, { size: 8, x: cols[k]!.x, ...(cell.href ? { color: TEAL } : {}) });
          if (cell.href) linkTo(cell.href, cols[k]!.x, font.widthOfTextAtSize(cell.line, 8));
        });
      }
    }
  };

  heading("Activities");
  if (activities.length) table(activities);
  else para("No activities logged yet.");
  if (outside.length) {
    heading(OUTSIDE_HEADING);
    table(outside);
  }

  // Answers the homeowner gave on their opportunities. A record only; they never add hours.
  const answers = [
    ...report.responses.map((r) => ({
      date: r.createdAt.slice(0, 10),
      title: r.propertyName,
      body:
        [r.response, reviewedOwnerUpdateText(r.ownerUpdate)].filter(Boolean).join(" · ") ||
        "Reviewed",
      inPeriod: r.inPeriod,
    })),
    ...report.actions
      .filter((a) => a.kind === "owner decision")
      .map((a) => ({
        date: a.date,
        title: "",
        body: [a.summary.replace(/ · responded$/, ""), a.document].filter(Boolean).join(" · "),
        inPeriod: true,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  if (answers.length) {
    heading("Your answers and decisions");
    para("These are kept for your records and do not add hours.");
    for (const a of answers) {
      space(4);
      para(
        [usCalendarDate(a.date), a.title, a.inPeriod ? "" : "Outside program dates", a.body]
          .filter(Boolean)
          .join(" · "),
        8.5,
        INK,
      );
    }
  }

  heading("How to read this report");
  para(`• ${ROUNDING_NOTE}`, 8.5);
  for (const n of report.wording.sentences) para(`• ${n}`, 8.5);
  para(wordingVersionLabel(report.wording), 7.5);

  const bytes = await doc.save();
  return bytes;
}

export function reportFileNames(report: OwnerReport) {
  const base = `arha-participation-${report.kind}-${report.program.ownerName}-${report.generatedAt.slice(0, 10)}`;
  return { pdf: fileName(base, "pdf"), csv: fileName(base, "csv") };
}
