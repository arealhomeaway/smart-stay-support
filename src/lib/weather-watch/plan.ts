/**
 * ARHA Weather Watch: turns alerts, forecasts and calendars into events, decides what
 * deserves a new post, a silent edit or nothing, and writes the Telegram HTML.
 * Pure, so repeat scans are testable.
 */
import {
  DAMAGING,
  DEFAULT_TZ,
  HORIZON_MS,
  assessVacancy,
  fnv,
  formatMoment,
  formatRange,
  freezeWindow,
  localDate,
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
/** An event closes only after its last known end has passed and it has been unseen this long. */
const CLOSE_AFTER_MS = 6 * 3600_000;
/** A saved event nobody has scanned for this long is treated as over, whatever it says. */
const STALE_MS = 24 * 3600_000;
/** With no calendar, a new cold event is held unless the cold starts within this time. */
const HOLD_WITHOUT_CALENDAR_MS = 12 * 3600_000;
/** Telegram allows 4,096 characters after formatting is parsed; this leaves room to spare. */
export const TELEGRAM_BUDGET = 3800;
const LONG_LIST = 8;
const LABEL_MAX = 120;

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
  minF: number | null;
  wfo: string | null;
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
/** The Telegram messages that hold the current post, so later changes edit them in place. */
export type PostRef = { messageIds: number[]; hash: string };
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
  /** Absent on events posted before in-place edits existed: those are never re-sent wholesale. */
  post?: PostRef;
  warnedIds?: string[];
  /** The send-once key of a post that has not gone out yet, kept so a retry never doubles it. */
  pending?: string;
};
export type PlannedMessage = {
  kind: "heads_up" | "after_event";
  mode: "post" | "edit";
  key: string;
  reason: string;
  dedupe: string;
  parts: string[];
  /** Existing Telegram message ids to edit, in part order. Parts beyond these are sent quietly. */
  targets: number[];
  hash: string;
};
export type EvaluateInput = {
  homes: Home[];
  alerts: WxAlert[];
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

type Draft = Omit<Incident, "homes" | "warningHomes" | "tz" | "wfo"> & {
  homes: Map<
    string,
    { home: Home; matchedBy: IncidentHome["matchedBy"]; cold: { start: number; end: number } }
  >;
  warningIds: Set<string>;
};

/**
 * What counts as an event worth telling Operations about:
 * a forecast at or below freezing (vacancy decides the homes), and official watches and
 * warnings. Advisories, Hazardous Weather Outlooks, forecast hazard grids and a Fire Weather
 * Watch are routine and stay quiet. One event per market and hazard, whatever the source.
 */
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
    onset: number,
    ends: number,
    matchedBy: IncidentHome["matchedBy"],
    source: { alert: WxAlert } | { minF: number },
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
      minF: null,
    };
    drafts.set(key, d);
    d.level = maxLevel(d.level, level);
    d.onset = Math.min(d.onset, onset);
    d.ends = Math.max(d.ends, ends);
    if ("alert" in source) {
      const { alert } = source;
      d.forecastOnly = false;
      if (!d.events.includes(alert.event)) d.events.push(alert.event);
      if (!d.sources.includes(alert.office)) d.sources.push(alert.office);
      if (!d.alertKeys.includes(alert.key)) d.alertKeys.push(alert.key);
      if (alert.level === "warning") {
        d.warningIds.add(home.id);
        if (!d.warningKeys.includes(alert.key)) d.warningKeys.push(alert.key);
      }
      if (alert.basis === "observed" || (alert.basis && !d.basis)) d.basis = alert.basis;
    } else d.minF = d.minF === null ? source.minF : Math.min(d.minF, source.minF);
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
    if (alert.level !== "watch" && alert.level !== "warning") continue;
    if (alert.category === "fire_weather" && alert.level !== "warning") continue;
    for (const { h, m } of matched)
      add(
        h,
        alert.category,
        alert.level,
        alert.onset,
        alert.ends,
        m === "zone" ? "zone" : "polygon",
        { alert },
      );
  }
  for (const h of homes) {
    const fc = h.gridKey ? input.forecasts.get(h.gridKey) : undefined;
    if (!fc || now - fc.fetchedAt > FORECAST_MAX_AGE_MS) continue;
    const cold = freezeWindow(fc, now, horizonEnd);
    if (cold) add(h, "freeze", "outlook", cold.start, cold.end, "forecast", { minF: cold.minF });
  }

  const incidents: Incident[] = [];
  let needsCalendar = false;
  for (const d of drafts.values()) {
    const gated = d.category === "freeze";
    if (gated) needsCalendar = true;
    const list: IncidentHome[] = [];
    for (const { home, matchedBy, cold } of d.homes.values()) {
      const item = pick(home, matchedBy);
      if (gated) {
        const v = assessVacancy(
          input.calendars ? (input.calendars.get(home.id) ?? []) : null,
          cold,
          input.calendarWindow,
          homeTz(home),
        );
        if (v.status === "not_vacant") continue;
        item.vacancy = v;
      }
      list.push(item);
    }
    if (list.length === 0) continue;
    list.sort((a, b) => a.label.localeCompare(b.label));
    const most = (values: string[]) => {
      const count = new Map<string, number>();
      for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
      return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    };
    const all = [...d.homes.values()].map((x) => x.home);
    const { homes: _h, warningIds, ...rest } = d;
    incidents.push({
      ...rest,
      tz: most(all.map(homeTz)) ?? DEFAULT_TZ,
      wfo: most(all.flatMap((h) => (h.gridKey ? [h.gridKey.split("/")[0] ?? ""] : []))),
      homes: list,
      warningHomes: list.filter((h) => warningIds.has(h.id)),
    });
  }
  incidents.sort((a, b) => a.key.localeCompare(b.key));
  return { incidents, ended, needsCalendar };
}

/* ------------------------------ wording ------------------------------ */
/** Every dynamic value passes through here before it reaches Telegram HTML. */
export const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The text a reader sees once Telegram has parsed the HTML. */
export const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
export const parsedLength = (html: string) => plainText(html).length;
const tidy = (value: string, max = LABEL_MAX) => {
  const one = value.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 3)}...` : one;
};

const TITLE: Record<HazardCategory, string> = {
  freeze: "Winterization check",
  winter: "Winter storm prep",
  severe_storm: "Severe storm prep",
  wind: "High wind prep",
  tornado: "Tornado prep",
  flood: "Flood prep",
  fire_weather: "Fire weather prep",
  wildfire: "Wildfire response",
};
const WARNING_TITLE: Partial<Record<HazardCategory, string>> = {
  tornado: "Tornado warning",
  severe_storm: "Severe storm warning",
};
const WATCH_ACTION: Record<HazardCategory, string> = {
  freeze: "Check the vacancy list and confirm winterization before the freeze.",
  winter: "Tell guests in residence and plan home checks once roads are safe.",
  severe_storm: "Tell guests in residence and plan roof, window and yard checks once it is safe.",
  wind: "Plan fence, tree, roof and outdoor item checks once it is safe.",
  tornado: "Tell guests in residence to be ready to shelter.",
  flood: "Tell guests in residence to avoid flooded roads and plan water checks once it is safe.",
  fire_weather: "Pause fire pits and outdoor burning at these homes.",
  wildfire: "Follow official evacuation orders and call guests in residence.",
};
const WARNING_ACTION: Partial<Record<HazardCategory, string>> = {
  severe_storm:
    "Tell guests in residence to shelter. Plan roof, window and yard checks once it is safe.",
  tornado: "Tell guests in residence to shelter now. No one goes to a home until the warning ends.",
  wildfire:
    "Follow official evacuation orders and call guests in residence now. No one goes to a home until officials say it is safe.",
};
const homesN = (n: number) => (n === 1 ? "1 home" : `${n} homes`);

type Entry = { section: string; city: string; text: string };
type Layout = { title: string; lead: string[]; entries: Entry[]; footer: string[] };

function renderPart(layout: Layout, entries: Entry[], part: number, count: number) {
  const totals = new Map<string, number>();
  for (const e of layout.entries) totals.set(e.section, (totals.get(e.section) ?? 0) + 1);
  const out = [`<b>${esc(layout.title)}</b>${count > 1 ? ` (${part} of ${count})` : ""}`];
  if (part === 1) out.push(...layout.lead);
  const sections: { name: string; cities: { name: string; lines: string[] }[] }[] = [];
  for (const e of entries) {
    let s = sections[sections.length - 1];
    if (!s || s.name !== e.section) sections.push((s = { name: e.section, cities: [] }));
    let c = s.cities[s.cities.length - 1];
    if (!c || c.name !== e.city) s.cities.push((c = { name: e.city, lines: [] }));
    c.lines.push(e.text);
  }
  for (const s of sections) {
    const total = totals.get(s.name) ?? 0;
    const body = s.cities
      .map((c) => [`<b>${esc(c.name)}</b>`, ...c.lines.map(bulletLine)].join("\n"))
      .join("\n\n");
    out.push("", `<b>${esc(s.name)} (${total})</b>`);
    out.push(total > LONG_LIST ? `<blockquote expandable>${body}</blockquote>` : body);
  }
  if (layout.footer.length) out.push("", ...layout.footer);
  return out.join("\n");
}

/**
 * Splits a long list across messages. Every part is complete HTML by itself, stays inside
 * the Telegram limit after parsing, and every home appears exactly once.
 */
export function paginate(layout: Layout, budget = TELEGRAM_BUDGET): string[] {
  const groups: Entry[][] = [[]];
  for (const e of layout.entries) {
    const current = groups[groups.length - 1]!;
    const trial = renderPart(layout, [...current, e], groups.length, 99);
    if (current.length > 0 && parsedLength(trial) > budget) groups.push([e]);
    else current.push(e);
  }
  return groups.map((g, i) => renderPart(layout, g, i + 1, groups.length));
}

function sourceLine(label: string, wfo: string | null | undefined) {
  const text = esc(tidy(label, 60));
  return wfo && /^[A-Za-z]{3}$/.test(wfo)
    ? `Source: <a href="https://www.weather.gov/${wfo.toLowerCase()}/">${text}</a>`
    : `Source: ${text}`;
}
const byCity = <T extends { city: string; label: string }>(homes: T[]) =>
  [...homes].sort(
    (a, b) => (a.city || "~").localeCompare(b.city || "~") || a.label.localeCompare(b.label),
  );
/** One home per bullet. Real alerts and the test preview both use it, so they read the same. */
const homeText = (label: string, note = "") => `${esc(tidy(label))}${note}`;
const bulletLine = (text: string) => `• ${text}`;
export const homeBullet = (label: string, note = "") => bulletLine(homeText(label, note));
const entry = (section: string, h: { city: string; label: string }, note = ""): Entry => ({
  section,
  city: tidy(h.city, 60) || "City not set",
  text: homeText(h.label, note),
});

function headsUpLayout(i: Incident, upgraded: boolean): Layout {
  const range = formatRange(i.onset, i.ends, i.tz);
  const title = `${tidy(i.market, 60)} · ${
    (i.level === "warning" ? WARNING_TITLE[i.category] : undefined) ?? TITLE[i.category]
  }`;
  const named = [...i.events]
    .sort((x, y) => Number(/warning|emergency/i.test(y)) - Number(/warning|emergency/i.test(x)))
    .map((e) => tidy(e));
  const footer = [
    sourceLine(i.forecastOnly ? "NWS forecast" : i.sources.slice(0, 2).join(", "), i.wfo),
  ];
  if (i.category === "freeze") {
    const vacant = i.homes.filter((h) => h.vacancy?.status === "vacant");
    const confirm = i.homes.filter((h) => h.vacancy?.status !== "vacant");
    const unknown = confirm.some((h) => h.vacancy?.status === "unknown");
    const what = [i.minF !== null ? `${i.minF}°F forecast` : null, ...named]
      .filter(Boolean)
      .join(" · ");
    const summary = unknown
      ? `The calendar could not be read. Confirm occupancy at ${homesN(confirm.length)}.`
      : [
          vacant.length
            ? `${homesN(vacant.length)} ${vacant.length === 1 ? "shows" : "show"} 7+ unbooked nights.`
            : "",
          confirm.length
            ? `Confirm occupancy at ${vacant.length ? `${confirm.length} more` : homesN(confirm.length)}.`
            : "",
        ]
          .filter(Boolean)
          .join(" ");
    return {
      title,
      lead: [esc(`${what} · ${range}`), "", esc(summary), esc(WATCH_ACTION.freeze)],
      entries: [
        ...byCity(vacant).map((h) =>
          entry(
            "Vacant 7+ nights",
            h,
            h.vacancy ? ` · ${h.vacancy.open ? "≥" : ""}${h.vacancy.nights} nights` : "",
          ),
        ),
        ...byCity(confirm).map((h) => entry("Confirm occupancy", h)),
      ],
      footer,
    };
  }
  const warned = new Set(i.warningHomes.map((h) => h.id));
  const inWarning = i.homes.filter((h) => warned.has(h.id)),
    inWatch = i.homes.filter((h) => !warned.has(h.id));
  const what = `${upgraded ? "Upgraded: " : ""}${named.join(", ")}${
    i.category === "fire_weather" ? " (fire weather, not a fire)" : ""
  }`;
  const summary =
    i.level === "warning"
      ? `${homesN(inWarning.length)} in the warning area${
          inWatch.length ? `, ${inWatch.length} more in the watch area` : ""
        }.`
      : `${homesN(i.homes.length)} in the watch area.`;
  const action =
    (i.level === "warning" ? WARNING_ACTION[i.category] : undefined) ?? WATCH_ACTION[i.category];
  return {
    title,
    lead: [esc(`${what} · ${range}`), "", esc(summary), esc(action)],
    entries: [
      ...byCity(inWarning).map((h) => entry("Warning area", h)),
      ...byCity(inWatch).map((h) => entry("Watch area", h)),
    ],
    footer,
  };
}
export const headsUpParts = (i: Incident, upgraded = false) => paginate(headsUpLayout(i, upgraded));

export function afterEventParts(key: string, w: WarnState): string[] {
  const [market, category] = key.split("|") as [string, HazardCategory];
  const n = w.homes.length;
  return paginate({
    title: `${tidy(market, 60)} · Home check after the warning`,
    lead: [
      esc(`${w.events.map((e) => tidy(e)).join(", ")} · ended ${formatMoment(w.ends, w.tz)}`),
      "",
      esc(`${homesN(n)} ${n === 1 ? "was" : "were"} in the warning area. Damage is not confirmed.`),
      esc(
        category === "wildfire"
          ? "Check each home once officials say it is safe and open a ticket for anything found."
          : "Check each home once it is safe and open a ticket for anything found.",
      ),
    ],
    entries: byCity(w.homes).map((h) => entry("Homes to check", h)),
    footer: [sourceLine(w.sources.slice(0, 2).join(", ") || "NWS", null)],
  });
}
/**
 * The connection test: a short made-up winterization preview built from the same title,
 * escaping and home line as a real alert. Sent and edited as Telegram HTML.
 */
const sampleSection = (name: string, homes: [label: string, note: string][]) => [
  "",
  `<b>${esc(name)} · ${homesN(homes.length)}</b>`,
  ...homes.map(([label, note]) => homeBullet(label, ` · ${esc(note)}`)),
];
export const TEST_HTML = [
  `<b>${esc(`OKC · ${TITLE.freeze}`)}</b>`,
  "<i>Sample only. No action needed.</i>",
  "",
  `<b>31°F</b> expected Thursday morning`,
  ...sampleSection("Winterization list", [
    ["Sample Oak House", "9 unbooked nights"],
    ["Sample Maple House", "12 unbooked nights"],
  ]),
  ...sampleSection("Confirm occupancy", [["Sample Pine House", "calendar hold"]]),
].join("\n");

/* ------------------------------ decisions ---------------------------- */
const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];
const hashOf = (parts: string[]) => fnv(parts.join("\u0001"));
const isLive = (s: IncidentState | undefined, now: number): s is IncidentState =>
  Boolean(s && s.active && now - s.lastSeen <= STALE_MS);

/** A warning reaching homes that had none, or a higher level, is the only reason to post again. */
function escalated(i: Incident, s: IncidentState) {
  if (i.category === "freeze") return false;
  if (rank(i.level) > rank(s.level)) return true;
  if (i.level !== "warning") return false;
  return s.warnedIds
    ? i.warningHomes.some((h) => !s.warnedIds!.includes(h.id))
    : i.warningKeys.some((k) => !s.alertKeys.includes(k));
}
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
 * One heads-up per event, one after-event list when a damaging warning ends, a new post only
 * for a real escalation, and a silent edit of the original post for everything smaller.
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
  const current = new Map(result.incidents.map((i) => [i.key, i]));
  const keys = new Set([...states.keys(), ...current.keys(), ...result.ended.map((e) => e.key)]);

  for (const key of [...keys].sort()) {
    const prior = states.get(key),
      found = current.get(key);
    const [market, category] = key.split("|") as [string, HazardCategory];
    const { pending, ...base } = prior ?? blank(market, category);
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
    if (found && DAMAGING.has(found.category) && found.warningKeys.length > 0)
      warn = mergeWarn(
        warn,
        found.warningHomes,
        found.onset,
        Math.min(found.ends, now),
        found.events,
        found.sources,
        found.warningKeys,
        found.tz,
        base.reported,
      );

    let quietState: IncidentState = { ...base, warn };
    let sentState = quietState;
    if (found) {
      const live = isLive(prior, now);
      // Once an event has started its start time stays put, so a rolling forecast is not news.
      const i: Incident =
        live && base.onset <= now ? { ...found, onset: Math.min(base.onset, found.onset) } : found;
      const noCalendar =
        i.category === "freeze" && i.homes.some((h) => h.vacancy?.status === "unknown");
      const homeIds = i.homes.map((h) => h.id).sort();
      const warnedNow = i.warningHomes.map((h) => h.id).sort();
      if (live) quietState = { ...quietState, lastSeen: now, ends: Math.max(base.ends, i.ends) };
      else {
        // An event that closed, or that nobody scanned for a day, starts over as a new event.
        const { post: _gone, warnedIds: _w, ...rest } = quietState;
        quietState = { ...rest, active: false, lastSeen: now };
      }
      const next: IncidentState = {
        ...quietState,
        active: true,
        level: live ? maxLevel(base.level, i.level) : i.level,
        homeIds: live ? union(base.homeIds, homeIds) : homeIds,
        alertKeys: live ? union(base.alertKeys, i.alertKeys) : i.alertKeys,
        warnedIds: live ? union(base.warnedIds ?? [], warnedNow) : warnedNow,
        onset: i.onset,
        ends: i.ends,
        firstSeen: live ? base.firstSeen : now,
      };
      const post = (reason: string, dedupe: string, upgraded: boolean) => {
        const canonical = headsUpParts(i);
        messages.push({
          kind: "heads_up",
          mode: "post",
          key,
          reason,
          dedupe: pending ?? dedupe,
          parts: upgraded ? headsUpParts(i, true) : canonical,
          targets: [],
          hash: hashOf(canonical),
        });
        const { post: _old, ...fresh } = next;
        sentState = { ...fresh, postedAt: now };
        quietState = { ...quietState, pending: pending ?? dedupe };
      };
      if (!live) {
        if (!(noCalendar && i.onset - now > HOLD_WITHOUT_CALENDAR_MS)) {
          const anchor = i.alertKeys.length
            ? `a:${[...i.alertKeys].sort()[0]}`
            : `d:${localDate(i.onset, i.tz)}`;
          post("New event", `wx2|${key}|new|${anchor}`, false);
        }
      } else if (escalated(i, base)) {
        post(
          "Upgraded",
          `wx2|${key}|up|${i.level}|${fnv(`${warnedNow.join(",")}|${[...i.warningKeys].sort().join(",")}`)}`,
          true,
        );
      } else if (!noCalendar) {
        const targets = base.post?.messageIds ?? [];
        if (targets.length === 0) {
          // Posted before in-place edits existed (or the post can no longer be edited):
          // nothing is replayed, and only homes the group has never seen earn one new post.
          if (homeIds.some((id) => !base.homeIds.includes(id)))
            post("More homes", `wx2|${key}|homes|${fnv(homeIds.join(","))}`, false);
        } else {
          const parts = headsUpParts(i);
          const hash = hashOf(parts);
          if (hash !== base.post?.hash) {
            while (parts.length < targets.length)
              parts.push(
                `<b>${esc(`${tidy(i.market, 60)} · ${TITLE[i.category]}`)}</b>\nThe current list is in the first message.`,
              );
            messages.push({
              kind: "heads_up",
              mode: "edit",
              key,
              reason: "Updated in place",
              dedupe: `wx2|${key}|edit|${hash}`,
              parts,
              targets,
              hash,
            });
            sentState = next;
          }
        }
      }
    } else if (
      base.active &&
      alertsComplete &&
      now > base.ends &&
      now - base.lastSeen > CLOSE_AFTER_MS
    ) {
      quietState = { ...quietState, active: false };
      sentState = quietState;
    }

    const warningLive = Boolean(found && found.warningKeys.length > 0);
    if (warn && !warningLive && alertsComplete && now >= warn.ends) {
      const dedupe = `after|${key}|${fnv([...warn.alertKeys].sort().join(","))}`;
      messages.push({
        kind: "after_event",
        mode: "post",
        key,
        reason: "After the event",
        dedupe,
        parts: afterEventParts(key, warn),
        targets: [],
        hash: "",
      });
      const done = { warn: null, reported: union(base.reported, warn.alertKeys).slice(-200) };
      sentState = { ...sentState, ...done };
    }
    posted.set(key, sentState);
    unposted.set(key, quietState);
  }
  return { messages, posted, unposted };
}
