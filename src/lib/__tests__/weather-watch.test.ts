import { describe, expect, it } from "bun:test";
import {
  assessVacancy,
  classifyEvent,
  matchHome,
  normalizeAlert,
  outlookCategories,
  parseGridpoint,
  freezeWindow,
  toCalEntry,
  zonedInstant,
  HORIZON_MS,
  CALENDAR_PAD_MS,
  type CalEntry,
  type Forecast,
  type Home,
  type RawBooking,
  type WxAlert,
} from "@/lib/weather-watch/core";
import { chunk, evaluate, planScan, type IncidentState } from "@/lib/weather-watch/plan";
import {
  runScan,
  type Deps,
  type Store,
  type GridRow,
  type Claim,
} from "@/lib/weather-watch/run.server";
import {
  resolveDestination,
  CHAT_CANDIDATES,
  type TgCall,
  type TgResult,
} from "@/lib/weather-watch/telegram.server";
import { nwsGet, nwsCollection, nwsUserAgent, stateCode } from "@/lib/weather-watch/nws.server";

/* Synthetic fixture homes and events only. Nothing here is a real home, guest or alert. */
const TZ = "America/Chicago";
const NOW = Date.parse("2027-01-10T18:00:00Z"); // noon Central
const at = (date: string, time: string) => zonedInstant(date, time, TZ);
const home = (id: string, over: Partial<Home> = {}): Home => ({
  id,
  label: `Fixture ${id}`,
  city: "Testville",
  state: "OK",
  market: "Test market",
  lat: 35.5,
  lon: -97.5,
  timeZone: TZ,
  zones: ["OKZ025", "OKC109"],
  gridKey: "OUN/1,1",
  checkIn: "16:00",
  checkOut: "10:00",
  ...over,
});
const stay = (arrival: string, departure: string, over: Partial<RawBooking> = {}): RawBooking => ({
  property_id: 1,
  arrival,
  departure,
  check_in: "16:00",
  check_out: "10:00",
  status: "active",
  type: "booking",
  is_block: false,
  ...over,
});
const entries = (list: RawBooking[]) =>
  list.map((b) => toCalEntry(b, home("1"), TZ)).filter((e): e is CalEntry => e !== null);
const WIN = { start: NOW - CALENDAR_PAD_MS, end: NOW + HORIZON_MS + CALENDAR_PAD_MS };
const COLD = { start: at("2027-01-11", "00:00"), end: at("2027-01-11", "09:00") };
const SQUARE = [
  [
    [-98, 35],
    [-97, 35],
    [-97, 36],
    [-98, 36],
    [-98, 35],
  ],
];
const alert = (over: Partial<WxAlert> = {}): WxAlert => ({
  id: "a1",
  key: "KOUN.SV.W.0001.2027",
  event: "Severe Thunderstorm Warning",
  category: "severe_storm",
  level: "warning",
  onset: NOW,
  ends: NOW + 3600_000,
  cancelled: false,
  polygons: [SQUARE],
  zones: [],
  basis: "radar indicated",
  office: "NWS Norman OK",
  ...over,
});
const coldForecast = (): Forecast => ({
  fetchedAt: NOW,
  hazards: [],
  hours: Array.from({ length: 48 }, (_, i) => ({
    start: NOW + i * 3600_000,
    end: NOW + (i + 1) * 3600_000,
    tempF: i >= 12 && i <= 21 ? 28 : 45,
  })),
});
const scan = (over: Partial<Parameters<typeof evaluate>[0]> = {}) =>
  evaluate({
    homes: [home("1")],
    alerts: [],
    forecasts: new Map(),
    calendars: new Map(),
    calendarWindow: WIN,
    now: NOW,
    ...over,
  });

describe("Weather Watch vacancy rule", () => {
  it("exactly seven unbooked nights overlapping the cold is flagged", () => {
    const v = assessVacancy(
      entries([stay("2027-01-02", "2027-01-08"), stay("2027-01-15", "2027-01-20")]),
      COLD,
      WIN,
      TZ,
    );
    expect(v).toEqual({ status: "vacant", nights: 7, open: false });
  });
  it("six nights is not flagged", () => {
    expect(
      assessVacancy(
        entries([stay("2027-01-02", "2027-01-08"), stay("2027-01-14", "2027-01-20")]),
        COLD,
        WIN,
        TZ,
      ).status,
    ).toBe("not_vacant");
  });
  it("a longer gap that starts before the 48 hours and ends after it is flagged with its real length", () => {
    const v = assessVacancy(
      entries([stay("2026-12-28", "2027-01-01"), stay("2027-01-22", "2027-01-25")]),
      COLD,
      WIN,
      TZ,
    );
    expect(v).toEqual({ status: "vacant", nights: 21, open: false });
  });
  it("a gap that reaches the edge of the calendar we read is a minimum, never a guessed total", () => {
    const before = assessVacancy(entries([stay("2027-01-20", "2027-01-25")]), COLD, WIN, TZ);
    expect(before.status).toBe("vacant");
    expect(before.open).toBe(true);
    expect(before.nights).toBeGreaterThan(6);
    const none = assessVacancy([], COLD, WIN, TZ);
    expect(none.status).toBe("vacant");
    expect(none.open).toBe(true);
  });
  it("a home with a guest in it during the cold is not flagged", () => {
    expect(assessVacancy(entries([stay("2027-01-09", "2027-01-13")]), COLD, WIN, TZ).status).toBe(
      "not_vacant",
    );
  });
  it("arrival and departure times count: cold after check in is occupied, cold before check in is still the gap", () => {
    const list = entries([stay("2027-01-01", "2027-01-04"), stay("2027-01-11", "2027-01-14")]);
    expect(
      assessVacancy(
        list,
        { start: at("2027-01-11", "02:00"), end: at("2027-01-11", "08:00") },
        WIN,
        TZ,
      ),
    ).toEqual({ status: "vacant", nights: 7, open: false });
    expect(
      assessVacancy(
        list,
        { start: at("2027-01-11", "20:00"), end: at("2027-01-12", "08:00") },
        WIN,
        TZ,
      ).status,
    ).toBe("not_vacant");
    const leaving = entries([stay("2027-01-05", "2027-01-11"), stay("2027-01-18", "2027-01-20")]);
    expect(
      assessVacancy(
        leaving,
        { start: at("2027-01-11", "22:00"), end: at("2027-01-12", "08:00") },
        WIN,
        TZ,
      ).status,
    ).toBe("vacant");
  });
  it("cancelled stays are ignored and an owner stay counts as occupied", () => {
    expect(
      toCalEntry(stay("2027-01-09", "2027-01-13", { status: "canceled" }), home("1"), TZ),
    ).toBeNull();
    const owner = entries([
      stay("2027-01-09", "2027-01-13", { is_block: true, type: "block", title: "Owner stay" }),
    ]);
    expect(owner[0]?.kind).toBe("owner");
    expect(assessVacancy(owner, COLD, WIN, TZ).status).toBe("not_vacant");
  });
  it("an unexplained block or a pending hold inside the gap is Confirm occupancy, not vacant and not occupied", () => {
    const block = entries([
      stay("2027-01-02", "2027-01-05"),
      stay("2027-01-09", "2027-01-13", { is_block: true, type: "block", title: "Blocked" }),
      stay("2027-01-16", "2027-01-20"),
    ]);
    expect(assessVacancy(block, COLD, WIN, TZ).status).toBe("confirm");
    const hold = entries([
      stay("2027-01-02", "2027-01-05"),
      stay("2027-01-09", "2027-01-13", { status: "pending" }),
      stay("2027-01-16", "2027-01-20"),
    ]);
    expect(assessVacancy(hold, COLD, WIN, TZ).status).toBe("confirm");
  });
  it("a short block that still leaves seven clear nights stays vacant", () => {
    const list = entries([
      stay("2026-12-30", "2026-12-31", { is_block: true, type: "block", title: "Cleaning block" }),
      stay("2027-01-20", "2027-01-22"),
    ]);
    expect(assessVacancy(list, COLD, WIN, TZ).status).toBe("vacant");
  });
  it("no calendar means occupancy not checked, never vacant or occupied", () => {
    expect(assessVacancy(null, COLD, WIN, TZ).status).toBe("unknown");
  });
});

describe("Weather Watch hazards and matching", () => {
  it("names watches, warnings and advisories and keeps fire weather apart from wildfire", () => {
    expect(classifyEvent("Tornado Watch")).toEqual({ category: "tornado", level: "watch" });
    expect(classifyEvent("Severe Thunderstorm Warning")).toEqual({
      category: "severe_storm",
      level: "warning",
    });
    expect(classifyEvent("Flash Flood Warning")).toEqual({ category: "flood", level: "warning" });
    expect(classifyEvent("High Wind Warning")).toEqual({ category: "wind", level: "warning" });
    expect(classifyEvent("Winter Storm Watch")).toEqual({ category: "winter", level: "watch" });
    expect(classifyEvent("Freeze Warning")).toEqual({ category: "freeze", level: "warning" });
    expect(classifyEvent("Wind Chill Advisory")).toEqual({ category: "freeze", level: "advisory" });
    expect(classifyEvent("Red Flag Warning")).toEqual({
      category: "fire_weather",
      level: "warning",
    });
    expect(classifyEvent("Fire Warning")).toEqual({ category: "wildfire", level: "warning" });
    expect(classifyEvent("Special Weather Statement")).toBeNull();
  });
  it("matches a warning polygon to each home, and uses zones only for zone-only alerts", () => {
    expect(matchHome(alert(), home("in"))).toBe("polygon");
    expect(matchHome(alert(), home("out", { lat: 36.5 }))).toBeNull();
    expect(matchHome(alert({ zones: ["OKC109"] }), home("out", { lat: 36.5 }))).toBeNull();
    expect(matchHome(alert({ polygons: null, zones: ["OKC109"] }), home("z"))).toBe("zone");
    expect(matchHome(alert({ polygons: null, zones: ["OKZ999"] }), home("z"))).toBeNull();
  });
  it("reads an NWS alert without guessing: test alerts and unknown events are dropped", () => {
    const feature = {
      geometry: { type: "Polygon", coordinates: SQUARE },
      properties: {
        id: "x",
        status: "Actual",
        messageType: "Alert",
        event: "Tornado Warning",
        onset: "2027-01-10T18:00:00Z",
        ends: "2027-01-10T18:45:00Z",
        senderName: "NWS Norman OK",
        geocode: { UGC: ["OKC109"] },
        affectedZones: ["https://api.weather.gov/zones/county/OKC109"],
        parameters: {
          VTEC: ["/O.NEW.KOUN.TO.W.0007.270110T1800Z-270110T1845Z/"],
          tornadoDetection: ["OBSERVED"],
        },
      },
    };
    const a = normalizeAlert(feature)!;
    expect(a.key).toBe("KOUN.TO.W.0007.2027");
    expect(a.basis).toBe("observed");
    expect(a.zones).toEqual(["OKC109"]);
    expect(a.cancelled).toBe(false);
    expect(
      normalizeAlert({ ...feature, properties: { ...feature.properties, status: "Test" } }),
    ).toBeNull();
    expect(
      normalizeAlert({
        ...feature,
        properties: { ...feature.properties, event: "Air Quality Alert" },
      }),
    ).toBeNull();
    expect(
      normalizeAlert({
        ...feature,
        properties: {
          ...feature.properties,
          parameters: { VTEC: ["/O.CAN.KOUN.TO.W.0007.270110T1800Z-270110T1845Z/"] },
        },
      })!.cancelled,
    ).toBe(true);
  });
  it("an outlook that says nothing is expected yields nothing", () => {
    expect(
      outlookCategories(
        ".DAY ONE...Today and Tonight. No hazardous weather is expected at this time. .DAYS TWO THROUGH SEVEN... Hail possible.",
      ),
    ).toEqual([]);
    expect(
      outlookCategories(
        ".DAY ONE...Today and Tonight. Large hail and damaging winds are possible. .DAYS TWO THROUGH SEVEN... None.",
      ),
    ).toEqual(["severe_storm", "wind"]);
  });
  it("reads hourly temperatures and finds a low at or below 32 F inside 48 hours", () => {
    const raw = {
      properties: {
        temperature: {
          uom: "wmoUnit:degC",
          values: [
            { validTime: "2027-01-11T06:00:00+00:00/PT3H", value: 0 },
            { validTime: "2027-01-11T09:00:00+00:00/PT1H", value: 1 },
            { validTime: "2027-01-14T06:00:00+00:00/PT2H", value: -5 },
          ],
        },
        hazards: {
          values: [
            {
              validTime: "2027-01-11T00:00:00+00:00/PT12H",
              value: [{ phenomenon: "WS", significance: "A" }],
            },
          ],
        },
      },
    };
    const fc = parseGridpoint(raw, NOW)!;
    expect(fc.hazards[0]).toMatchObject({ code: "WS", sig: "A" });
    expect(freezeWindow(fc, NOW, NOW + HORIZON_MS)).toMatchObject({
      minF: 32,
      end: Date.parse("2027-01-11T09:00:00Z"),
    });
    expect(freezeWindow({ ...fc, hours: fc.hours.slice(1) }, NOW, NOW + HORIZON_MS)).toBeNull();
  });
});

describe("Weather Watch incidents and messages", () => {
  it("a booked home under a hail warning is flagged, with no occupancy note", () => {
    const { incidents } = scan({
      alerts: [alert()],
      calendars: new Map([["1", entries([stay("2027-01-08", "2027-01-14")])]]),
    });
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({
      category: "severe_storm",
      level: "warning",
      basis: "radar indicated",
    });
    expect(incidents[0]?.homes[0]).toEqual({
      id: "1",
      label: "Fixture 1",
      city: "Testville",
      matchedBy: "polygon",
    });
  });
  it("a forecast low of 28 F with no alert flags only the seven-night vacant home, as forecast risk", () => {
    const homes = [home("1"), home("2")];
    const calendars = new Map([
      ["1", entries([stay("2027-01-02", "2027-01-05")])],
      ["2", entries([stay("2027-01-08", "2027-01-14", { property_id: 2 })])],
    ]);
    const { incidents, needsCalendar } = scan({
      homes,
      forecasts: new Map([["OUN/1,1", coldForecast()]]),
      calendars,
    });
    expect(needsCalendar).toBe(true);
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({
      category: "freeze",
      level: "outlook",
      forecastOnly: true,
      events: ["Forecast low 28 F"],
    });
    expect(incidents[0]?.homes.map((h) => h.id)).toEqual(["1"]);
    const text = planScan({ incidents, ended: [] }, new Map(), NOW, true).messages[0]!.parts[0]!;
    expect(text).toContain("FORECAST RISK. No watch or warning issued yet.");
    expect(text).toContain("VACANT");
    expect(text).toContain("Market: Test market");
  });
  it("a freeze warning is a warning, a freeze watch is a watch, and Confirm occupancy is listed apart", () => {
    const zoneAlert = alert({
      key: "KOUN.FZ.W.0002.2027",
      event: "Freeze Warning",
      category: "freeze",
      polygons: null,
      zones: ["OKZ025"],
      basis: null,
      onset: COLD.start,
      ends: COLD.end,
    });
    const calendars = new Map([
      [
        "1",
        entries([
          stay("2027-01-02", "2027-01-05"),
          stay("2027-01-09", "2027-01-13", { is_block: true, type: "block", title: "Blocked" }),
          stay("2027-01-16", "2027-01-20"),
        ]),
      ],
    ]);
    const res = scan({ alerts: [zoneAlert], calendars });
    expect(res.incidents[0]?.level).toBe("warning");
    expect(res.incidents[0]?.homes[0]).toMatchObject({
      matchedBy: "zone",
      vacancy: { status: "confirm" },
    });
    const text = planScan(res, new Map(), NOW, true).messages[0]!.parts[0]!;
    expect(text).toContain("CONFIRM OCCUPANCY");
    expect(text).toContain("by county or zone");
    expect(
      scan({ alerts: [{ ...zoneAlert, event: "Freeze Watch", level: "watch" }], calendars })
        .incidents[0]?.level,
    ).toBe("watch");
  });
  it("when the calendar is unavailable, cold weather homes are listed as not checked rather than cleared", () => {
    const res = scan({ forecasts: new Map([["OUN/1,1", coldForecast()]]), calendars: null });
    expect(res.incidents[0]?.homes[0]?.vacancy?.status).toBe("unknown");
  });
  it("a stale forecast is never used", () => {
    expect(
      scan({
        forecasts: new Map([["OUN/1,1", { ...coldForecast(), fetchedAt: NOW - 4 * 3600_000 }]]),
      }).incidents,
    ).toHaveLength(0);
  });
  it("a red flag warning reads as fire weather, not a fire, and gets no after-event list", () => {
    const red = alert({
      key: "KOUN.FW.W.0003.2027",
      event: "Red Flag Warning",
      category: "fire_weather",
      polygons: null,
      zones: ["OKZ025"],
      basis: null,
    });
    const plan = planScan(scan({ alerts: [red] }), new Map(), NOW, true);
    expect(plan.messages[0]!.parts[0]).toContain("Fire weather (not a confirmed fire)");
    const later = planScan(
      scan({ alerts: [], now: NOW + 5 * 3600_000 }),
      plan.posted,
      NOW + 5 * 3600_000,
      true,
    );
    expect(later.messages).toHaveLength(0);
  });
  it("repeat scans post once; an upgrade, more homes or a new warning area post again", () => {
    const watch = alert({
      key: "KOUN.SV.A.0001.2027",
      event: "Severe Thunderstorm Watch",
      level: "watch",
      polygons: null,
      zones: ["OKZ025"],
      basis: null,
      ends: NOW + 6 * 3600_000,
    });
    const first = planScan(scan({ alerts: [watch] }), new Map(), NOW, true);
    expect(first.messages.map((m) => m.reason)).toEqual(["Watch"]);
    const again = planScan(
      scan({ alerts: [watch], now: NOW + 600_000 }),
      first.posted,
      NOW + 600_000,
      true,
    );
    expect(again.messages).toHaveLength(0);
    const upgraded = planScan(
      scan({ alerts: [watch, alert()], now: NOW + 1200_000 }),
      again.posted,
      NOW + 1200_000,
      true,
    );
    expect(upgraded.messages.map((m) => m.reason)).toEqual(["WARNING (upgraded)"]);
    const second = planScan(
      scan({
        homes: [home("1"), home("2")],
        alerts: [watch, alert(), alert({ id: "a2", key: "KOUN.SV.W.0002.2027" })],
        now: NOW + 1800_000,
      }),
      upgraded.posted,
      NOW + 1800_000,
      true,
    );
    expect(second.messages.map((m) => m.reason)).toEqual(["WARNING (new warning area)"]);
    const same = planScan(
      scan({
        homes: [home("1"), home("2")],
        alerts: [watch, alert(), alert({ id: "a2", key: "KOUN.SV.W.0002.2027" })],
        now: NOW + 2400_000,
      }),
      second.posted,
      NOW + 2400_000,
      true,
    );
    expect(same.messages).toHaveLength(0);
  });
  it("a steady forecast does not repost, and the same plan always carries the same key", () => {
    const input = { forecasts: new Map([["OUN/1,1", coldForecast()]]) };
    const first = planScan(scan(input), new Map(), NOW, true);
    expect(planScan(scan(input), new Map(), NOW, true).messages[0]?.dedupe).toBe(
      first.messages[0]!.dedupe,
    );
    expect(planScan(scan(input), first.posted, NOW, true).messages).toHaveLength(0);
  });
  it("sends one after-event list when a damaging warning ends, and never while the feed is incomplete", () => {
    const first = planScan(scan({ alerts: [alert()] }), new Map(), NOW, true);
    const t = NOW + 2 * 3600_000;
    const gap = planScan(scan({ alerts: [], now: t }), first.posted, t, false);
    expect(gap.messages).toHaveLength(0);
    expect(gap.posted.get("Test market|severe_storm")?.active).toBe(true);
    const done = planScan(scan({ alerts: [], now: t }), first.posted, t, true);
    expect(done.messages.map((m) => m.kind)).toEqual(["after_event"]);
    expect(done.messages[0]!.parts[0]).toContain("Damage is not confirmed.");
    expect(done.messages[0]!.parts[0]).toContain("- Fixture 1, Testville");
    expect(
      planScan(scan({ alerts: [], now: t + 600_000 }), done.posted, t + 600_000, true).messages,
    ).toHaveLength(0);
  });
  it("a warning that started and ended between scans still gets its after-event list once", () => {
    const gone = alert({ cancelled: true, onset: NOW - 1800_000, ends: NOW - 600_000 });
    const res = scan({ alerts: [gone] });
    expect(res.incidents).toHaveLength(0);
    const plan = planScan(res, new Map(), NOW, true);
    expect(plan.messages.map((m) => m.kind)).toEqual(["after_event"]);
    expect(planScan(scan({ alerts: [gone] }), plan.posted, NOW, true).messages).toHaveLength(0);
  });
  it("splits a long home list into safe parts with every home listed once", () => {
    const lines = Array.from({ length: 400 }, (_, i) => `- Fixture home number ${i}, Testville`);
    const parts = chunk(["Header"], lines, ["Footer"]);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length < 4096).toBe(true);
    expect(parts.join("\n").match(/- Fixture home number/g)).toHaveLength(400);
    expect(parts[0]).toContain(`Part 1 of ${parts.length}`);
  });
  it("messages carry no guest, rate, code or booking details and no emoji or long dash", () => {
    const text = planScan(
      scan({ alerts: [alert()] }),
      new Map(),
      NOW,
      true,
    ).messages[0]!.parts.join("\n");
    expect(text).not.toMatch(/guest name|\$|door code|booking id|reservation/i);
    expect(text).not.toMatch(/[\u2013\u2014]|\p{Extended_Pictographic}/u);
    expect(text).toContain("Next action:");
    expect(text).toContain("Source: NWS Norman OK");
    expect(text).toMatch(/Starts: .*C[SD]T/);
  });
});

/* ------------------------------ full scan ----------------------------- */
function memory(
  settings = {
    autoSend: true,
    chatId: CHAT_CANDIDATES[0]!,
    botId: 7,
    testSentAt: "2027-01-01T00:00:00Z",
    nwsContact: null as string | null,
  },
) {
  const m = {
    running: false,
    runs: [] as { status: string; complete: boolean; summary: Record<string, unknown> }[],
    grid: new Map<string, GridRow>(),
    forecasts: new Map<string, Forecast>(),
    incidents: new Map<string, IncidentState>(),
    deliveries: new Map<
      string,
      { id: string; status: string; attempts: number; body: string; mode: string }
    >(),
    lastComplete: null as number | null,
  };
  const store: Store = {
    async beginRun() {
      if (m.running) return null;
      m.running = true;
      return `run${m.runs.length + 1}`;
    },
    async finishRun(_id, status, complete, summary) {
      m.running = false;
      m.runs.push({ status, complete, summary });
      if (complete) m.lastComplete = NOW;
    },
    async settings() {
      return settings;
    },
    async lastCompleteScan() {
      return m.lastComplete;
    },
    async grid() {
      return new Map(m.grid);
    },
    async saveGrid(k, r) {
      m.grid.set(k, r);
    },
    async forecasts() {
      return new Map(m.forecasts);
    },
    async saveForecast(k, f) {
      m.forecasts.set(k, f);
    },
    async incidents() {
      return new Map(m.incidents);
    },
    async saveIncident(k, s) {
      m.incidents.set(k, s);
    },
    async claim(_run, _incident, _kind, mode, dedupe, _part, _parts, body): Promise<Claim> {
      const existing = m.deliveries.get(dedupe);
      if (!existing) {
        m.deliveries.set(dedupe, {
          id: dedupe,
          status: mode === "dry_run" ? "dry_run" : "sending",
          attempts: 1,
          body,
          mode,
        });
        return { id: dedupe, claimed: mode !== "dry_run", status: "sending" };
      }
      if (existing.status === "failed" && existing.attempts < 5) {
        existing.status = "sending";
        existing.attempts++;
        return { id: dedupe, claimed: true, status: "sending" };
      }
      return { id: dedupe, claimed: false, status: existing.status };
    },
    async settle(id, status) {
      m.deliveries.get(id)!.status = status;
    },
  };
  return { m, store };
}
function deps(
  store: Store,
  over: Partial<Deps> & { features?: unknown[]; sent?: string[] } = {},
): Deps {
  const sent = over.sent ?? [];
  const warning = {
    geometry: { type: "Polygon", coordinates: SQUARE },
    properties: {
      id: "w1",
      status: "Actual",
      messageType: "Alert",
      event: "Severe Thunderstorm Warning",
      onset: new Date(NOW).toISOString(),
      ends: new Date(NOW + 3600_000).toISOString(),
      senderName: "NWS Norman OK",
      parameters: { VTEC: ["/O.NEW.KOUN.SV.W.0001.270110T1800Z-270110T1900Z/"] },
    },
  };
  return {
    store,
    now: () => NOW,
    tokenSet: true,
    properties: async () => [
      {
        id: 1,
        name: "Fixture one",
        active: true,
        latitude: 35.5,
        longitude: -97.5,
        check_in: "16:00",
        check_out: "10:00",
        address: { city: "Testville", state: "Oklahoma" },
      },
    ],
    bookings: async () => ({ items: [], complete: true }),
    resolveHomes: async () =>
      new Map([
        [
          "1",
          {
            label: "1 Fixture St",
            city: "Testville",
            state: "OK",
            market: "Test market",
            timeZone: null,
            lat: null,
            lon: null,
            hidden: false,
          },
        ],
      ]),
    alerts: async (path) => ({
      features: path.startsWith("/alerts/active") ? (over.features ?? [warning]) : [],
      complete: true,
    }),
    point: async () => ({
      wfo: "OUN",
      gridX: 1,
      gridY: 1,
      timeZone: TZ,
      forecastZone: "OKZ025",
      countyZone: "OKC109",
      fireZone: "OKZ025",
    }),
    gridpoint: async () => ({
      properties: {
        temperature: {
          uom: "wmoUnit:degC",
          values: [{ validTime: `${new Date(NOW).toISOString()}/PT48H`, value: 10 }],
        },
      },
    }),
    destinationProblem: async () => null,
    send: async (_chat, text) => {
      sent.push(text);
      return { ok: true, result: { message_id: sent.length } };
    },
    ...over,
  };
}

describe("Weather Watch scan", () => {
  it("sends one heads-up, then nothing on repeat scans, even after a restart", async () => {
    const { m, store } = memory();
    const sent: string[] = [];
    const first = await runScan("scheduled", deps(store, { sent }));
    expect(first).toMatchObject({ ran: true, status: "ok", sending: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("- 1 Fixture St, Testville");
    await runScan("scheduled", deps(store, { sent }));
    m.incidents.clear(); // state lost: the delivery record alone still prevents a duplicate
    await runScan("scheduled", deps(store, { sent }));
    expect(sent).toHaveLength(1);
  });
  it("with automatic sending off nothing is sent and nothing is recorded as posted", async () => {
    const { m, store } = memory({
      autoSend: false,
      chatId: null as unknown as number,
      botId: 7,
      testSentAt: "x",
      nwsContact: null,
    });
    const sent: string[] = [];
    const r = await runScan("scheduled", deps(store, { sent }));
    expect(r.sending).toBe(false);
    expect(sent).toHaveLength(0);
    expect(m.incidents.size).toBe(0);
    expect(m.deliveries.size).toBe(0);
    expect((r.summary?.["planned"] as unknown[]).length).toBe(1);
  });
  it("a practice scan records the text, sends nothing and does not use up the real message", async () => {
    const { m, store } = memory();
    const sent: string[] = [];
    await runScan("dry_run", deps(store, { sent }));
    expect(sent).toHaveLength(0);
    expect([...m.deliveries.values()].map((d) => d.status)).toEqual(["dry_run"]);
    await runScan("scheduled", deps(store, { sent }));
    expect(sent).toHaveLength(1);
  });
  it("a second scan while one is running does nothing", async () => {
    const { m, store } = memory();
    m.running = true;
    expect(await runScan("scheduled", deps(store))).toEqual({ ran: false });
  });
  it("a send Telegram refused is tried again next scan; an unknown result is never sent twice", async () => {
    const a = memory();
    const sent: string[] = [];
    let fail = true;
    const send = async (_c: number, text: string): Promise<TgResult<{ message_id: number }>> => {
      if (fail) return { ok: false, uncertain: false, error: "Telegram answered 400" };
      sent.push(text);
      return { ok: true, result: { message_id: 1 } };
    };
    expect((await runScan("scheduled", deps(a.store, { send }))).status).toBe("partial");
    expect(a.m.incidents.get("Test market|severe_storm")?.active).toBe(false);
    fail = false;
    await runScan("scheduled", deps(a.store, { send }));
    expect(sent).toHaveLength(1);
    const b = memory();
    let calls = 0;
    const lost = async (): Promise<TgResult<{ message_id: number }>> => {
      calls++;
      return { ok: false, uncertain: true, error: "Telegram timed out" };
    };
    await runScan("scheduled", deps(b.store, { send: lost }));
    await runScan("scheduled", deps(b.store, { send: lost }));
    expect(calls).toBe(1);
    expect([...b.m.deliveries.values()][0]?.status).toBe("uncertain");
  });
  it("stops before sending when the group no longer proves itself", async () => {
    const { m, store } = memory();
    const sent: string[] = [];
    const r = await runScan(
      "scheduled",
      deps(store, {
        sent,
        destinationProblem: async () => "The bot or group no longer matches what was verified.",
      }),
    );
    expect(r.status).toBe("failed");
    expect(sent).toHaveLength(0);
    expect(m.deliveries.size).toBe(0);
  });
  it("an NWS outage is a recorded gap: open incidents stay open and no after-event list goes out", async () => {
    const { m, store } = memory();
    const sent: string[] = [];
    await runScan("scheduled", deps(store, { sent }));
    const r = await runScan(
      "scheduled",
      deps(store, {
        sent,
        now: () => NOW + 2 * 3600_000,
        alerts: async () => {
          throw new Error("NWS timed out");
        },
      }),
    );
    expect(r.status).toBe("partial");
    expect(sent).toHaveLength(1);
    expect(m.runs[1]?.complete).toBe(false);
    expect(m.incidents.get("Test market|severe_storm")?.active).toBe(true);
    expect(String((r.summary?.["gaps"] as string[])[0])).toContain("NWS alerts could not be read");
  });
  it("an OwnerRez calendar outage lists cold homes as not checked", async () => {
    const { store } = memory();
    const sent: string[] = [];
    const cold = {
      properties: {
        temperature: {
          uom: "wmoUnit:degC",
          values: [{ validTime: `${new Date(NOW).toISOString()}/PT48H`, value: -4 }],
        },
      },
    };
    await runScan(
      "scheduled",
      deps(store, {
        sent,
        features: [],
        gridpoint: async () => cold,
        bookings: async () => {
          throw new Error("down");
        },
      }),
    );
    expect(sent[0]).toContain("occupancy not checked, calendar unavailable");
  });
  it("an OwnerRez home list outage fails the scan and sends nothing", async () => {
    const { store } = memory();
    const sent: string[] = [];
    const r = await runScan(
      "scheduled",
      deps(store, {
        sent,
        properties: async () => {
          throw new Error("OwnerRez request failed (503).");
        },
      }),
    );
    expect(r.status).toBe("failed");
    expect(sent).toHaveLength(0);
  });
});

describe("Weather Watch destination and sources", () => {
  const tg = (
    answers: Record<string, (body?: Record<string, unknown>) => TgResult<unknown>>,
  ): TgCall =>
    (async (method: string, body?: Record<string, unknown>) => answers[method]!(body)) as TgCall;
  const me = () => ({
    ok: true as const,
    result: { id: 7, is_bot: true, username: "ARHAWeatherWatchBot" },
  });
  const none = () => ({
    ok: false as const,
    uncertain: false,
    error: "Telegram answered 400: chat not found",
  });
  it("pins the supergroup id only when title, type and membership all prove out", async () => {
    const call = tg({
      getMe: me,
      getChat: (b) =>
        b?.["chat_id"] === CHAT_CANDIDATES[0]
          ? {
              ok: true,
              result: { id: CHAT_CANDIDATES[0], type: "supergroup", title: "Daily Operations" },
            }
          : none(),
      getChatMember: () => ({ ok: true, result: { status: "member" } }),
      getUpdates: () => ({ ok: true, result: [] }),
    });
    const r = await resolveDestination(call);
    expect(r).toMatchObject({
      ok: true,
      destination: {
        chatId: -1002417310347,
        chatType: "supergroup",
        botUsername: "ARHAWeatherWatchBot",
      },
    });
  });
  it("fails closed for a different bot, a different title, a bot that is not a member, two matches, or a join to another same-named group", async () => {
    const chat = (title: string) => (b?: Record<string, unknown>) =>
      b?.["chat_id"] === CHAT_CANDIDATES[0]
        ? { ok: true as const, result: { id: CHAT_CANDIDATES[0], type: "supergroup", title } }
        : none();
    const member = (status: string) => () => ({ ok: true as const, result: { status } });
    const updates = () => ({ ok: true as const, result: [] });
    expect(
      (
        await resolveDestination(
          tg({
            getMe: () => ({ ok: true, result: { id: 9, is_bot: true, username: "OtherBot" } }),
          }),
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await resolveDestination(
          tg({
            getMe: me,
            getChat: chat("Daily Operations 2"),
            getChatMember: member("member"),
            getUpdates: updates,
          }),
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await resolveDestination(
          tg({
            getMe: me,
            getChat: chat("Daily Operations"),
            getChatMember: member("left"),
            getUpdates: updates,
          }),
        )
      ).ok,
    ).toBe(false);
    const both = (b?: Record<string, unknown>) => ({
      ok: true as const,
      result: { id: b?.["chat_id"], type: "supergroup", title: "Daily Operations" },
    });
    expect(
      (
        await resolveDestination(
          tg({ getMe: me, getChat: both, getChatMember: member("member"), getUpdates: updates }),
        )
      ).ok,
    ).toBe(false);
    const elsewhere = () => ({
      ok: true as const,
      result: [
        {
          my_chat_member: {
            chat: { id: -100999, type: "supergroup", title: "Daily Operations" },
            new_chat_member: { status: "member" },
          },
        },
      ],
    });
    expect(
      (
        await resolveDestination(
          tg({
            getMe: me,
            getChat: chat("Daily Operations"),
            getChatMember: member("member"),
            getUpdates: elsewhere,
          }),
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await resolveDestination(
          tg({
            getMe: me,
            getChat: () => ({ ok: false, uncertain: true, error: "Telegram timed out" }),
          }),
        )
      ).ok,
    ).toBe(false);
  });
  it("NWS reads send a real User-Agent, back off on 503 and follow pages", async () => {
    const seen: string[] = [];
    let n = 0;
    const flaky = async (url: string, init?: RequestInit) => {
      seen.push(String((init?.headers as Record<string, string>)["User-Agent"]));
      n++;
      return n < 3
        ? new Response("busy", { status: 503 })
        : Response.json({
            features: [1],
            pagination: url.includes("cursor")
              ? {}
              : { next: "https://api.weather.gov/alerts?cursor=2" },
          });
    };
    const waits: number[] = [];
    expect(
      await nwsGet(
        "https://api.weather.gov/x",
        nwsUserAgent("ops@example.com"),
        flaky,
        async (ms) => {
          waits.push(ms);
        },
      ),
    ).toBeTruthy();
    expect(seen[0]).toBe("ARHA-Weather-Watch/1.0 (A Real Home Away operations; ops@example.com)");
    expect(waits).toEqual([500, 1500]);
    const paged = await nwsCollection("/alerts?x=1", nwsUserAgent(null), flaky);
    expect(paged).toEqual({ features: [1, 1], complete: true });
    await expect(
      nwsGet(
        "https://api.weather.gov/x",
        "ua",
        async () => new Response("no", { status: 404 }),
        async () => {},
      ),
    ).rejects.toThrow("NWS answered 404");
    expect(stateCode("Oklahoma")).toBe("OK");
    expect(stateCode("tx")).toBe("TX");
    expect(stateCode("Nowhere")).toBeNull();
  });
});
