import { describe, expect, it } from "bun:test";
import {
  cleaningFigures,
  cleaningStatus,
  companyKey,
  summarizeCleaning,
  type CleaningLedgerRow,
  type HomeCleaning,
} from "../cleaning-comparison";
import { oversightCsv, oversightPdf, oversightPropertiesCsv } from "../oversight-export";
import { oversightRow } from "../owner-oversight";
import { pdfText } from "./pdf-text";

const row = (over: Partial<CleaningLedgerRow>): CleaningLedgerRow => ({
  id: Math.random().toString(),
  property_id: "h1",
  completion_date: "2026-11-15",
  worker_id: null,
  breezeway_person_id: 1,
  breezeway_person_name: "Person One",
  breezeway_task_id: 100,
  attributed_minutes: 120,
  attribution_method: "multi_assignee_full_elapsed",
  counted: true,
  review_state: "needs_review",
  account_type: null,
  ...over,
});
const companies = new Set([companyKey("Bright Homes Services"), companyKey("TidyCo")]);
const period = { closingDates: ["2026-10-06"], startedOn: "2026-10-06", endsOn: "2026-12-31" };
const tracked = { tracked: true, trackedFrom: "2026-10-17" };
const sum = (rows: CleaningLedgerRow[]) =>
  summarizeCleaning(rows, companies, period, tracked, "2026-12-30");

describe("cleaning hours beside homeowner hours", () => {
  it("adds each person's time and finds the highest single cleaner", () => {
    const c = sum([
      row({}),
      row({ breezeway_task_id: 101, attributed_minutes: 60 }),
      row({ breezeway_person_id: 2, breezeway_person_name: "Person Two", attributed_minutes: 90 }),
    ]);
    expect(cleaningFigures(c)).toEqual({ all: 4.5, highest: 3 });
    expect(c.cleans).toBe(2);
  });

  it("leaves out a company login that repeats its cleaner's time", () => {
    const login = { breezeway_person_id: 9, breezeway_person_name: "Bright Homes Services LLC" };
    expect(cleaningFigures(sum([row({}), row(login)]))).toEqual({ all: 2, highest: 2 });
    // Once leadership classifies the account, that decision wins over its name.
    expect(
      cleaningFigures(sum([row({}), row({ ...login, account_type: "individual" })]))?.all,
    ).toBe(4);
    expect(
      cleaningFigures(sum([row({}), row({ breezeway_person_id: 7, account_type: "company" })]))
        ?.all,
    ).toBe(2);
  });

  it("says so when a cleaning has only a company login", () => {
    const c = sum([row({ breezeway_person_name: "TidyCo", review_state: "reviewed" })]);
    expect(c.unnamedCleans).toBe(1);
    expect(c.allMinutes).toBe(0);
    expect(cleaningStatus(c)).toBe("Not confirmed yet");
  });

  it("stays Not confirmed yet until every cleaning is reviewed", () => {
    const done = row({ review_state: "reviewed" });
    expect(cleaningStatus(sum([done, row({ breezeway_task_id: 101 })]))).toBe("Not confirmed yet");
    expect(cleaningStatus(sum([done]))).toBe("Confirmed");
  });

  it("counts only the program's own dates", () => {
    const c = sum([
      row({ completion_date: "2026-10-05" }),
      row({ completion_date: "2027-01-02" }),
      row({ review_state: "not_counted" }),
    ]);
    expect(c.allMinutes).toBe(0);
    expect(c.cleans).toBe(0);
  });
});

describe("Program oversight downloads", () => {
  const cleaning: HomeCleaning = {
    ...tracked,
    allMinutes: 2331,
    highestMinutes: 1465,
    cleans: 7,
    unconfirmedCleans: 7,
    unnamedCleans: 0,
  };
  const program = oversightRow({
    id: "p1",
    ownerName: "Riley Adler",
    ownerEmail: null,
    ownerLinked: true,
    status: "active",
    startedOn: "2026-10-06",
    endsOn: "2026-12-31",
    day: 80,
    daysLeft: 1,
    reportedHours: 120.6,
    benchmark: 100,
    goalMet: true,
    openTasks: 0,
    lastOwnerActivityAt: null,
    lastNotificationAt: null,
    properties: [
      { id: "h1", name: "12 Oak St", cleaning },
      { id: "h2", name: "14 Elm St", cleaning: { ...cleaning, tracked: false, trackedFrom: null } },
      { id: "h3", name: "16 Fir St", cleaning: null },
    ],
  });

  it("puts cleaning hours beside homeowner hours, and never a zero for a missing figure", async () => {
    const homes = oversightPropertiesCsv([program]).split("\r\n");
    expect(homes[1]).toContain(",120.6,Yes,38.85,24.42,Not confirmed yet,10/17/2026,");
    expect(homes[2]).toContain(",120.6,Yes,,,Cleaning hours not tracked,,");
    expect(homes[3]).toContain(",120.6,Yes,,,Cleaning hours did not load,,");
    const width = (line: string) => line.split(",").length;
    expect(width(homes[1]!)).toBe(width(homes[0]!));

    const line =
      "12 Oak St: all cleaners 38.85 hrs, highest single cleaner 24.42 hrs (Not confirmed yet)";
    expect(oversightCsv([program])).toContain(line);
    const pdf = await pdfText(await oversightPdf([program]));
    expect(pdf).toContain(
      "All cleaners 38.85 hrs  |  Highest single cleaner 24.42 hrs  |  Not confirmed yet",
    );
  });
});
