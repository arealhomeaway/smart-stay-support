/**
 * ARHA Weather Watch: turns alerts, forecasts and calendars into incidents, decides what
 * is new enough to post, and writes the Telegram text. Pure, so repeat scans are testable.
 */
import {
  DAMAGING,
  DEFAULT_TZ,
  HORIZON_MS,
  assessVacancy,
  fnv,
  formatLocal,
  freezeWindow,
  gridHazardCategory,
  matchHome,
  maxLevel,
  rank,
  type CalEntry,
  type Forecast,
  type HazardCategory,
  type Home,
  type Level,
  type Vacancy,
  type WxAlert,
} from "./core";

export const FORECAST_MAX_AGE_MS = 3 * 3600_000;
const REOPEN_AFTER_MS = 3 * 3600_000;
const OUTLOOK_QUIET_MS = 6 * 3600_000;
const TELEGRAM_SAFE_CHARS = 3600;

export type IncidentHome = {
  id: string;
  label: string;
  city: string;
  matchedBy: "polygon" | "zone" | "forecast";
  vacancy?: Vacancy;
};
export type Incident = {
  key: string;
  market: string;
  category: HazardCategory;
  level: Level;
  events: string[];
  sources: string[];
  onset: number;
  ends: number;
  basis: WxAlert["basis"];
  tz: string;
  alertKeys: string[];
  warningKeys: string[];
  homes: IncidentHome[];
  warningHomes: IncidentHome[];
  forecastOnly: boolean;
};
export type EndedWarning = {
  key: string;
  market: string;
  category: HazardCategory;
  alertKey: string;
  event: string;
  office: string;
  onset: number;
  ends: number;
  tz: string;
  homes: IncidentHome[];
};
type WarnState = {
  homes: { id: string; label: string; city: string }[];
  onset: number;
  ends: number;
  events: string[];
  sources: string[];
  alertKeys: string[];
  tz: string;
};
export type IncidentState = {
  market: string;
  category: HazardCategory;
  active: boolean;
  level: Level;
  homeIds: string[];
  alertKeys: string[];
  onset: number;
  ends: number;
  postedAt: number;
  firstSeen: number;
  lastSeen: number;
  warn: WarnState | null;
  reported: string[];
};
export type PlannedMessage = {
  kind: "heads_up" | "after_event";
  key: string;
  reason: string;
  dedupe: string;
  parts: string[];
};
export type EvaluateInput = {
  homes: Home[];
  alerts: WxAlert[];
  outlooks?: { zones: string[]; categories: HazardCategory[]; office: string; ends: number }[];
  forecasts: Map<string, Forecast>;
  calendars: Map<string, CalEntry[]> | null;
  calendarWindow: { start: number; end: number };
  now: number;
};

const homeTz = (h: Home) => h.timeZone ?? DEFAULT_TZ;
const pick = (h: Home, matchedBy: IncidentHome["matchedBy"]): IncidentHome => ({
  id: h.id,
  label: h.label,
  city: h.city,
  matchedBy,
});

type Draft = Omit<Incident, "homes" | "warningHomes" | "tz"> & {
  homes: Map<
    string,
    { home: Home; matchedBy: IncidentHome["matchedBy"]; cold: { start: number; end: number } }
  >;
  warningIds: Set<string>;
};

export function evaluate(input: EvaluateInput): {
  incidents: Incident[];
  ended: EndedWarning[];
  needsCalendar: boolean;
} {
  const { homes, now } = input,
    horizonEnd = now + HORIZON_MS;
  const drafts = new Map<string, Draft>(),
    ended: EndedWarning[] = [];
  const add = (
    home: Home,
    category: HazardCategory,
    level: Level,
    event: string,
    source: string,
    onset: number,
    ends: number,
    matchedBy: IncidentHome["matchedBy"],
    alert?: WxAlert,
  ) => {
    const key = `${home.market}|${category}`;
    const d: Draft = drafts.get(key) ?? {
      key,
      market: home.market,
      category,
      level,
      events: [],
      sources: [],
      onset,
      ends,
      basis: null,
      alertKeys: [],
      warningKeys: [],
      homes: new Map(),
      warningIds: new Set<string>(),
      forecastOnly: true,
    };
    drafts.set(key, d);
    d.level = maxLevel(d.level, level);
    d.onset = Math.min(d.onset, onset);
    d.ends = Math.max(d.ends, ends);
    if (!d.events.includes(event)) d.events.push(event);
    if (!d.sources.includes(source)) d.sources.push(source);
    if (alert) {
      d.forecastOnly = false;
      if (!d.alertKeys.includes(alert.key)) d.alertKeys.push(alert.key);
      if (alert.level === "warning") {
        d.warningIds.add(home.id);
        if (!d.warningKeys.includes(alert.key)) d.warningKeys.push(alert.key);
      }
      if (alert.basis === "observed" || (alert.basis && !d.basis)) d.basis = alert.basis;
    }
    const prior = d.homes.get(home.id);
    const cold = {
      start: Math.max(now, Math.min(prior?.cold.start ?? onset, onset)),
      end: Math.max(prior?.cold.end ?? ends, ends),
    };
    d.homes.set(home.id, {
      home,
      matchedBy: prior && prior.matchedBy !== "forecast" ? prior.matchedBy : matchedBy,
      cold,
    });
  };

  for (const alert of input.alerts) {
    const matched = homes.map((h) => ({ h, m: matchHome(alert, h) })).filter((x) => x.m);
    if (matched.length === 0) continue;
    if (alert.cancelled || alert.ends <= now) {
      if (alert.level !== "warning" || !DAMAGING.has(alert.category)) continue;
      const byMarket = new Map<string, Home[]>();
      for (const { h } of matched) byMarket.set(h.market, [...(byMarket.get(h.market) ?? []), h]);
      for (const [market, list] of byMarket)
        ended.push({
          key: `${market}|${alert.category}`,
          market,
          category: alert.category,
          alertKey: alert.key,
          event: alert.event,
          office: alert.office,
          onset: alert.onset,
          ends: Math.min(alert.ends, now),
          tz: homeTz(list[0]!),
          homes: list.map((h) => pick(h, "polygon")),
        });
      continue;
    }
    if (alert.onset >= horizonEnd) continue;
    for (const { h, m } of matched)
      add(
        h,
        alert.category,
        alert.level,
        alert.event,
        alert.office,
        alert.onset,
        alert.ends,
        m === "zone" ? "zone" : "polygon",
        alert,
      );
  }
  for (const o of input.outlooks ?? []) {
    for (const h of homes)
      if (h.zones.some((z) => o.zones.includes(z.toUpperCase())))
        for (const c of o.categories)
          add(
            h,
            c,
            "outlook",
            "Hazardous Weather Outlook (today and tonight)",
            o.office,
            now,
            Math.min(o.ends, horizonEnd),
            "zone",
          );
  }
  for (const h of homes) {
    const fc = h.gridKey ? input.forecasts.get(h.gridKey) : undefined;
    if (!fc || now - fc.fetchedAt > FORECAST_MAX_AGE_MS) continue;
    const cold = freezeWindow(fc, now, horizonEnd);
    if (cold)
      add(
        h,
        "freeze",
        "outlook",
        `Forecast low ${cold.minF} F`,
        "NWS hourly forecast",
        cold.start,
        cold.end,
        "forecast",
      );
    for (const hz of fc.hazards) {
      const category = gridHazardCategory(hz.code);
      if (!category || hz.end <= now || hz.start >= horizonEnd) continue;
      add(
        h,
        category,
        "outlook",
        "NWS forecast hazard grid",
        "NWS forecast grid",
        Math.max(now, hz.start),
        hz.end,
        "forecast",
      );
    }
  }

  const incidents: Incident[] = [];
  let needsCalendar = false;
  for (const d of drafts.values()) {
    const vacancyGated = d.category === "freeze",
      marksVacancy = vacancyGated || d.category === "winter";
    if (marksVacancy) needsCalendar = true;
    const list: IncidentHome[] = [];
    for (const { home, matchedBy, cold } of d.homes.values()) {
      const item = pick(home, matchedBy);
      if (marksVacancy) {
        const v = assessVacancy(
          input.calendars ? (input.calendars.get(home.id) ?? []) : null,
          cold,
          input.calendarWindow,
          homeTz(home),
        );
        if (vacancyGated && v.status === "not_vacant") continue;
        if (v.status !== "not_vacant") item.vacancy = v;
      }
      list.push(item);
    }
    if (list.length === 0) continue;
    list.sort((a, b) => a.label.localeCompare(b.label));
    const tzCount = new Map<string, number>();
    for (const { home } of d.homes.values())
      tzCount.set(homeTz(home), (tzCount.get(homeTz(home)) ?? 0) + 1);
    const tz = [...tzCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? DEFAULT_TZ;
    const { homes: _h, warningIds, ...rest } = d;
    const lows = rest.events
      .map((e) => /^Forecast low (-?\d+) F$/.exec(e))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]));
    const events =
      lows.length > 1
        ? [
            ...rest.events.filter((e) => !/^Forecast low /.test(e)),
            `Forecast low ${Math.min(...lows)} F`,
          ]
        : rest.events;
    incidents.push({
      ...rest,
      events,
      tz,
      homes: list,
      warningHomes: list.filter((h) => warningIds.has(h.id)),
    });
  }
  incidents.sort((a, b) => a.key.localeCompare(b.key));
  return { incidents, ended, needsCalendar };
}

/* ------------------------------ wording ------------------------------ */
const HAZARD: Record<HazardCategory, string> = {
  freeze: "Freeze risk",
  winter: "Winter storm or ice",
  severe_storm: "Severe thunderstorm or hail",
  wind: "Damaging wind",
  tornado: "Tornado",
  flood: "Flooding",
  fire_weather: "Fire weather (not a confirmed fire)",
  wildfire: "Wildfire",
};
const LEVEL: Record<Level, string> = {
  warning: "WARNING. Happening now or about to.",
  watch: "WATCH. Possible, not happening yet.",
  advisory: "ADVISORY. Less severe, still plan for it.",
  outlook: "FORECAST RISK. No watch or warning issued yet.",
};
const ACTION: Record<HazardCategory, string> = {
  freeze:
    "Confirm heat is on and set to at least 55 F, drip faucets, open sink cabinets, and confirm who can reach each home. For Confirm occupancy homes, check the calendar first.",
  winter:
    "Confirm heat and access for each home. Tell guests in residence. Plan a check of vacant homes once roads are safe.",
  severe_storm:
    "No action at the home during the storm. Tell guests in residence to shelter. Plan a roof, window and yard check once it is safe.",
  wind: "No action at the home during high wind. Plan a check of fences, trees, roofs and outdoor items once it is safe.",
  tornado:
    "Tell guests in residence to shelter now. Nobody goes to a home until the warning has ended.",
  flood:
    "Tell guests in residence to avoid flooded roads. Plan a check for water in each home once it is safe.",
  fire_weather:
    "Fire weather means dry and windy, not a fire. No outdoor burning or fire pits. Watch for any wildfire warning.",
  wildfire:
    "Follow official evacuation orders. Call guests in residence now. Nobody goes to a home until officials say it is safe.",
};
function vacancyNote(v: Vacancy | undefined) {
  if (!v) return "";
  if (v.status === "unknown") return " | occupancy not checked, calendar unavailable";
  const nights = `${v.nights}${v.open ? "+" : ""} unbooked nights`;
  return v.status === "confirm"
    ? ` | CONFIRM OCCUPANCY, block or hold inside ${nights}`
    : ` | VACANT ${nights}`;
}
const homeLine = (h: IncidentHome) =>
  `- ${h.label}${h.city ? `, ${h.city}` : ""}${vacancyNote(h.vacancy)}${h.matchedBy === "zone" ? " | by county or zone" : ""}`;

/** Splits home lines so every Telegram message stays well under the 4,096 character limit. */
export function chunk(
  header: string[],
  lines: string[],
  footer: string[],
  limit = TELEGRAM_SAFE_CHARS,
): string[] {
  const fixed = header.join("\n").length + footer.join("\n").length + 40;
  const groups: string[][] = [[]];
  let size = fixed;
  for (const line of lines) {
    const safe = line.length > 300 ? `${line.slice(0, 297)}...` : line;
    if (size + safe.length + 1 > limit && groups[groups.length - 1]!.length > 0) {
      groups.push([]);
      size = fixed;
    }
    groups[groups.length - 1]!.push(safe);
    size += safe.length + 1;
  }
  return groups.map((g, i) =>
    [
      ...header,
      ...(groups.length > 1 ? [`Part ${i + 1} of ${groups.length}`] : []),
      ...g,
      ...footer,
    ].join("\n"),
  );
}

export function headsUpText(i: Incident, reason: string): string[] {
  const gated = i.category === "freeze";
  const header = [
    `ARHA Weather Watch: ${reason}`,
    `Market: ${i.market}`,
    `Hazard: ${HAZARD[i.category]}`,
    `Level: ${LEVEL[i.level]}`,
    `NWS: ${i.events.join("; ")}`,
    ...(i.basis
      ? [`NWS basis: ${i.basis === "observed" ? "observed" : "radar indicated, not yet observed"}`]
      : []),
    `Starts: ${formatLocal(i.onset, i.tz)}`,
    `Ends: ${formatLocal(i.ends, i.tz)}`,
    `Source: ${i.sources.join("; ")} (api.weather.gov)`,
    gated
      ? `Homes with 7 or more unbooked nights during the cold (${i.homes.length}):`
      : `Homes at risk, booked or not (${i.homes.length}):`,
  ];
  const footer = [
    `Next action: ${ACTION[i.category]}`,
    "This is the risk area from NWS. It does not mean any home is damaged.",
  ];
  return chunk(header, i.homes.map(homeLine), footer);
}
export function afterEventText(key: string, w: WarnState): string[] {
  const [market, category] = key.split("|") as [string, HazardCategory];
  const header = [
    "ARHA Weather Watch: After the event",
    `Market: ${market}`,
    `Hazard: ${HAZARD[category]}`,
    `NWS: ${w.events.join("; ")}`,
    `Warning started: ${formatLocal(w.onset, w.tz)}`,
    `Warning ended: ${formatLocal(w.ends, w.tz)}`,
    `Source: ${w.sources.join("; ")} (api.weather.gov)`,
    `Homes that were inside the warning area (${w.homes.length}):`,
  ];
  const footer = [
    "Next action: check each home once local conditions are safe and open a ticket for anything found.",
    "These homes were in the warning area. Damage is not confirmed.",
  ];
  return chunk(
    header,
    w.homes.map((h) => plainHomeLine(h.label, h.city)),
    footer,
  );
}
/** One home per line; the test message uses it too, so both always read the same. */
function plainHomeLine(label: string, city?: string | null): string {
  return `- ${label}${city ? `, ${city}` : ""}`;
}
export const TEST_TEXT = [
  "ARHA Weather Watch: TEST ONLY",
  "This is a test message with made up data. It is not real weather.",
  "Market: Test market",
  "Hazard: Severe thunderstorm or hail",
  "Level: WARNING. Happening now or about to.",
  "Homes at risk, booked or not (1):",
  plainHomeLine("TEST HOME 1 (not a real home)", "Test city"),
  "Next action: none. No reply is needed.",
].join("\n");

/* ------------------------------ decisions ---------------------------- */
function reasonToPost(i: Incident, s: IncidentState | undefined, now: number): string | null {
  const label =
    i.level === "warning"
      ? "WARNING"
      : i.level === "watch"
        ? "Watch"
        : i.level === "advisory"
          ? "Advisory"
          : "Forecast risk";
  if (!s || !s.active) return label;
  if (rank(i.level) > rank(s.level)) return `${label} (upgraded)`;
  const quiet = i.level === "outlook" && now - s.postedAt < OUTLOOK_QUIET_MS;
  if (i.level === "warning" && i.warningKeys.some((k) => !s.alertKeys.includes(k)))
    return `${label} (new warning area)`;
  if (!quiet && i.homes.some((h) => !s.homeIds.includes(h.id))) return `${label} (more homes)`;
  if (i.level !== "outlook" && (i.onset < s.onset - 2 * 3600_000 || i.ends > s.ends + 6 * 3600_000))
    return `${label} (timing changed)`;
  return null;
}
const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];
function mergeWarn(
  prior: WarnState | null,
  homes: IncidentHome[],
  onset: number,
  ends: number,
  events: string[],
  sources: string[],
  alertKeys: string[],
  tz: string,
  reported: string[],
): WarnState | null {
  const fresh = alertKeys.filter((k) => !reported.includes(k));
  if (fresh.length === 0 || homes.length === 0) return prior;
  const byId = new Map((prior?.homes ?? []).map((h) => [h.id, h]));
  for (const h of homes) byId.set(h.id, { id: h.id, label: h.label, city: h.city });
  return {
    homes: [...byId.values()].sort((a, b) => a.label.localeCompare(b.label)),
    onset: Math.min(prior?.onset ?? onset, onset),
    ends: Math.max(prior?.ends ?? ends, ends),
    events: union(prior?.events ?? [], events),
    sources: union(prior?.sources ?? [], sources),
    alertKeys: union(prior?.alertKeys ?? [], fresh),
    tz: prior?.tz ?? tz,
  };
}

export type ScanPlan = {
  messages: PlannedMessage[];
  /** State to save when the message for that key was delivered (or when there is none). */
  posted: Map<string, IncidentState>;
  /** State to save when the message for that key could not be sent, so it is tried again. */
  unposted: Map<string, IncidentState>;
};

/**
 * `alertsComplete` is false when any alert feed failed or was cut short. Then nothing is
 * closed and no after-event list is sent, so a feed gap never reads as "all clear".
 */
export function planScan(
  result: { incidents: Incident[]; ended: EndedWarning[] },
  states: Map<string, IncidentState>,
  now: number,
  alertsComplete: boolean,
): ScanPlan {
  const messages: PlannedMessage[] = [],
    posted = new Map<string, IncidentState>(),
    unposted = new Map<string, IncidentState>();
  const blank = (market: string, category: HazardCategory): IncidentState => ({
    market,
    category,
    active: false,
    level: "outlook",
    homeIds: [],
    alertKeys: [],
    onset: now,
    ends: now,
    postedAt: 0,
    firstSeen: now,
    lastSeen: now,
    warn: null,
    reported: [],
  });
  const live = new Map(result.incidents.map((i) => [i.key, i]));
  const keys = new Set([...states.keys(), ...live.keys(), ...result.ended.map((e) => e.key)]);

  for (const key of [...keys].sort()) {
    const prior = states.get(key),
      i = live.get(key);
    const [market, category] = key.split("|") as [string, HazardCategory];
    const base = prior ?? blank(market, category);
    let warn = base.warn;
    for (const e of result.ended.filter((x) => x.key === key))
      warn = mergeWarn(
        warn,
        e.homes,
        e.onset,
        e.ends,
        [e.event],
        [e.office],
        [e.alertKey],
        e.tz,
        base.reported,
      );
    if (i && DAMAGING.has(i.category) && i.warningKeys.length > 0)
      warn = mergeWarn(
        warn,
        i.warningHomes,
        i.onset,
        Math.min(i.ends, now),
        i.events,
        i.sources,
        i.warningKeys,
        i.tz,
        base.reported,
      );

    let quietState: IncidentState = { ...base, warn };
    let sentState = quietState;
    if (i) {
      quietState = { ...quietState, lastSeen: now };
      const reason = reasonToPost(i, prior, now);
      if (reason) {
        const homeIds = i.homes.map((h) => h.id).sort();
        const dedupe = `up|${key}|${i.level}|${fnv(`${homeIds.join(",")}|${[...i.alertKeys].sort().join(",")}`)}|${Math.floor(i.onset / 3600_000)}`;
        messages.push({ kind: "heads_up", key, reason, dedupe, parts: headsUpText(i, reason) });
        sentState = {
          ...quietState,
          active: true,
          level: base.active ? maxLevel(base.level, i.level) : i.level,
          homeIds: base.active ? union(base.homeIds, homeIds) : homeIds,
          alertKeys: base.active ? union(base.alertKeys, i.alertKeys) : i.alertKeys,
          onset: i.onset,
          ends: i.ends,
          postedAt: now,
          firstSeen: base.active ? base.firstSeen : now,
        };
      } else sentState = quietState;
    } else if (base.active && alertsComplete && now - base.lastSeen > REOPEN_AFTER_MS) {
      quietState = { ...quietState, active: false };
      sentState = quietState;
    }

    const warningLive = Boolean(i && i.warningKeys.length > 0);
    if (warn && !warningLive && alertsComplete && now >= warn.ends) {
      const dedupe = `after|${key}|${fnv([...warn.alertKeys].sort().join(","))}`;
      messages.push({
        kind: "after_event",
        key,
        reason: "After the event",
        dedupe,
        parts: afterEventText(key, warn),
      });
      const done = { warn: null, reported: union(base.reported, warn.alertKeys).slice(-200) };
      sentState = { ...sentState, ...done };
    }
    posted.set(key, sentState);
    unposted.set(key, quietState);
  }
  return { messages, posted, unposted };
}
