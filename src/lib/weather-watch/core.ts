/**
 * ARHA Weather Watch: pure rules (no network, no database).
 * Hazard naming, home matching, vacancy and time helpers live here only.
 */
export type HazardCategory =
  "freeze" | "winter" | "severe_storm" | "wind" | "tornado" | "flood" | "fire_weather" | "wildfire";
export type Level = "outlook" | "advisory" | "watch" | "warning";

export const HORIZON_MS = 48 * 3600_000;
export const CALENDAR_PAD_MS = 14 * 86400_000;
export const MIN_VACANT_NIGHTS = 7;
export const FREEZE_F = 32;
const RANK: Record<Level, number> = { outlook: 0, advisory: 1, watch: 2, warning: 3 };
export const rank = (level: Level) => RANK[level];
export const maxLevel = (a: Level, b: Level): Level => (RANK[a] >= RANK[b] ? a : b);

/** Categories where a warning leads to one after-event list of homes to check. */
export const DAMAGING: ReadonlySet<HazardCategory> = new Set([
  "severe_storm",
  "wind",
  "tornado",
  "flood",
  "winter",
  "wildfire",
]);

export function classifyEvent(event: string): { category: HazardCategory; level: Level } | null {
  const e = event.trim().toLowerCase();
  const level: Level | null = /\b(warning|emergency)$/.test(e)
    ? "warning"
    : /\bwatch$/.test(e)
      ? "watch"
      : /\badvisory$/.test(e)
        ? "advisory"
        : null;
  if (!level) return null;
  const category: HazardCategory | null = /tornado/.test(e)
    ? "tornado"
    : /severe thunderstorm/.test(e)
      ? "severe_storm"
      : /wind chill|extreme cold|cold weather|freeze/.test(e)
        ? "freeze"
        : /winter storm|ice storm|blizzard|winter weather|freezing rain|snow squall|lake effect snow/.test(
              e,
            )
          ? "winter"
          : /flood/.test(e)
            ? "flood"
            : /red flag|fire weather/.test(e)
              ? "fire_weather"
              : /^fire warning$|^evacuation/.test(e)
                ? "wildfire"
                : /high wind|extreme wind|wind advisory|hurricane|tropical storm|storm surge/.test(
                      e,
                    )
                  ? "wind"
                  : null;
  return category ? { category, level } : null;
}

/** NWS forecast grid hazard codes (phenomenon) mapped to our categories. */
const GRID_CODES: Record<string, HazardCategory> = {
  SV: "severe_storm",
  TO: "tornado",
  FF: "flood",
  FA: "flood",
  FL: "flood",
  HW: "wind",
  WI: "wind",
  EW: "wind",
  HU: "wind",
  TR: "wind",
  WS: "winter",
  IS: "winter",
  BZ: "winter",
  WW: "winter",
  ZR: "winter",
  SQ: "winter",
  LE: "winter",
  FZ: "freeze",
  HZ: "freeze",
  EC: "freeze",
  CW: "freeze",
  WC: "freeze",
  FW: "fire_weather",
};
export const gridHazardCategory = (phenomenon: string): HazardCategory | null =>
  GRID_CODES[phenomenon.toUpperCase()] ?? null;

/* ----------------------------- geometry ----------------------------- */
export type Ring = number[][];
export type Polygon = Ring[];

function inRing(lon: number, lat: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    const xi = a?.[0],
      yi = a?.[1],
      xj = b?.[0],
      yj = b?.[1];
    if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function pointInPolygons(lon: number, lat: number, polygons: Polygon[]) {
  return polygons.some((poly) => {
    const outer = poly[0];
    if (!outer || !inRing(lon, lat, outer)) return false;
    return !poly.slice(1).some((hole) => inRing(lon, lat, hole));
  });
}

/* ------------------------------- alerts ------------------------------ */
export type WxAlert = {
  id: string;
  key: string;
  event: string;
  category: HazardCategory;
  level: Level;
  onset: number;
  ends: number;
  cancelled: boolean;
  polygons: Polygon[] | null;
  zones: string[];
  basis: "observed" | "radar indicated" | null;
  office: string;
};
type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const lastSegment = (url: string) => url.split("/").pop() ?? "";

/** One NWS GeoJSON alert feature to the fields we keep. Unknown shapes are dropped, never guessed. */
export function normalizeAlert(feature: unknown): WxAlert | null {
  const f = obj(feature),
    p = obj(f["properties"]);
  if (str(p["status"]) !== "Actual") return null;
  const event = str(p["event"]);
  const kind = classifyEvent(event);
  if (!kind) return null;
  const onset = Date.parse(str(p["onset"]) || str(p["effective"]) || str(p["sent"]));
  const ends = Date.parse(str(p["ends"]) || str(p["expires"]));
  if (!Number.isFinite(onset) || !Number.isFinite(ends)) return null;
  const params = obj(p["parameters"]);
  const vtec = arr(params["VTEC"])
    .map(str)
    .map((v) => /\/O\.(\w{3})\.(\w{4})\.(\w{2})\.(\w)\.(\d{4})\./.exec(v))
    .find(Boolean);
  const id = str(p["id"]) || str(f["id"]);
  const firstRef = str(obj(arr(p["references"])[0])["identifier"]);
  const key = vtec
    ? `${vtec[2]}.${vtec[3]}.${vtec[4]}.${vtec[5]}.${new Date(onset).getUTCFullYear()}`
    : firstRef || id;
  const action = vtec?.[1] ?? "";
  const cancelled =
    str(p["messageType"]) === "Cancel" || action === "CAN" || action === "EXP" || action === "UPG";
  const g = obj(f["geometry"]);
  const polygons: Polygon[] | null =
    g["type"] === "Polygon"
      ? [g["coordinates"] as Polygon]
      : g["type"] === "MultiPolygon"
        ? (g["coordinates"] as Polygon[])
        : null;
  const zones = new Set<string>();
  for (const z of arr(obj(p["geocode"])["UGC"])) if (str(z)) zones.add(str(z).toUpperCase());
  for (const z of arr(p["affectedZones"])) if (str(z)) zones.add(lastSegment(str(z)).toUpperCase());
  const detection = [
    params["tornadoDetection"],
    params["flashFloodDetection"],
    params["hailThreat"],
    params["windThreat"],
    params["thunderstormDamageThreat"],
  ]
    .flatMap(arr)
    .map((v) => str(v).toUpperCase())
    .join(" ");
  const basis = /OBSERVED/.test(detection)
    ? "observed"
    : /RADAR/.test(detection)
      ? "radar indicated"
      : null;
  return {
    id,
    key,
    event,
    category: kind.category,
    level: kind.level,
    onset,
    ends,
    cancelled,
    polygons,
    zones: [...zones],
    basis,
    office: str(p["senderName"]) || "NWS",
  };
}

/** Day one of a Hazardous Weather Outlook to categories; "none expected" text yields nothing. */
export function outlookCategories(description: string): HazardCategory[] {
  const text = description.replace(/\s+/g, " ");
  const start = text.search(/\.DAY ONE/i);
  if (start < 0) return [];
  const rest = text.slice(start);
  const end = rest.search(/\.DAYS? TWO/i);
  const day = (end > 0 ? rest.slice(0, end) : rest).toLowerCase();
  if (/no hazardous weather|not expected|is not anticipated/.test(day)) return [];
  const found: HazardCategory[] = [];
  if (/tornado/.test(day)) found.push("tornado");
  if (/hail|severe thunderstorm|severe storm/.test(day)) found.push("severe_storm");
  if (/damaging wind|high wind/.test(day)) found.push("wind");
  if (/flood/.test(day)) found.push("flood");
  if (/freezing rain|ice accumulation|winter storm|heavy snow|sleet/.test(day))
    found.push("winter");
  if (/fire weather|red flag|wildfire/.test(day)) found.push("fire_weather");
  return found;
}

/* -------------------------------- homes ------------------------------ */
export type Home = {
  id: string;
  label: string;
  city: string;
  state: string;
  market: string;
  lat: number | null;
  lon: number | null;
  timeZone: string | null;
  zones: string[];
  gridKey: string | null;
  checkIn: string;
  checkOut: string;
};
export type Match = "polygon" | "zone" | null;
export function matchHome(alert: Pick<WxAlert, "polygons" | "zones">, home: Home): Match {
  if (alert.polygons && home.lat !== null && home.lon !== null)
    return pointInPolygons(home.lon, home.lat, alert.polygons) ? "polygon" : null;
  return home.zones.some((z) => alert.zones.includes(z.toUpperCase())) ? "zone" : null;
}

/* -------------------------------- time ------------------------------- */
export const DEFAULT_TZ = "America/Chicago";
export function tzOffsetMs(tz: string, utcMs: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (
    Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) -
    Math.floor(utcMs / 1000) * 1000
  );
}
/** A local calendar date and clock time in a time zone as an instant. */
export function zonedInstant(date: string, time: string, tz: string) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0);
  return wall - tzOffsetMs(tz, wall - tzOffsetMs(tz, wall));
}
export const localDate = (ms: number, tz: string) =>
  new Date(ms + tzOffsetMs(tz, ms)).toISOString().slice(0, 10);
export const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);
export function formatLocal(ms: number, tz: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}
function clockParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const minute = get("minute");
  return {
    day: get("weekday"),
    date: `${get("month")} ${get("day")}`,
    time: `${get("hour")}${minute === "00" ? "" : `:${minute}`} ${/^p/i.test(get("dayPeriod")) ? "p.m." : "a.m."}`,
    zone: get("timeZoneName"),
  };
}
/** "Thu 7 a.m. to Fri 8 a.m. CST": weekday, clock time and one time zone, the date only when a weekday could repeat. */
export function formatRange(start: number, end: number, tz: string) {
  const a = clockParts(start, tz),
    b = clockParts(end, tz);
  const far = end - start >= 6 * 86400_000;
  const day = (c: typeof a) => (far ? `${c.day} ${c.date},` : c.day);
  const sameDay = !far && localDate(start, tz) === localDate(end, tz);
  return `${day(a)} ${a.time} to ${sameDay ? "" : `${day(b)} `}${b.time} ${b.zone}`;
}
export function formatMoment(ms: number, tz: string) {
  const c = clockParts(ms, tz);
  return `${c.day} ${c.time} ${c.zone}`;
}
export function validTimeZone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/* ------------------------------ calendar ----------------------------- */
export type CalEntry = {
  start: number;
  end: number;
  arrivalDate: string;
  departureDate: string;
  kind: "guest" | "owner" | "ambiguous";
};
export type RawBooking = {
  property_id?: number | string | null;
  arrival?: string | null;
  departure?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  status?: string | null;
  type?: string | null;
  is_block?: boolean | null;
  title?: string | null;
  notes?: string | null;
};

/**
 * Keeps only dates and a kind. Cancelled stays are ignored, an active guest booking and an
 * owner stay are occupancy, and any other block or unconfirmed hold is "confirm occupancy".
 */
export function toCalEntry(
  b: RawBooking,
  home: Pick<Home, "checkIn" | "checkOut">,
  tz: string,
): CalEntry | null {
  const status = (b.status ?? "active").toLowerCase();
  if (/cancel/.test(status)) return null;
  const arrivalDate = (b.arrival ?? "").slice(0, 10),
    departureDate = (b.departure ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate) || !/^\d{4}-\d{2}-\d{2}$/.test(departureDate))
    return null;
  const clock = (v: string | null | undefined, fallback: string) =>
    v && /^\d{1,2}:\d{2}/.test(v) ? v.slice(0, 5) : fallback;
  const isBlock = b.is_block === true || (b.type ?? "").toLowerCase() === "block";
  const ownerText = /\bowner('?s)?\b/i.test(`${b.title ?? ""} ${b.notes ?? ""}`);
  const kind: CalEntry["kind"] = isBlock
    ? ownerText
      ? "owner"
      : "ambiguous"
    : status === "active"
      ? ownerText
        ? "owner"
        : "guest"
      : "ambiguous";
  const start = zonedInstant(arrivalDate, clock(b.check_in, home.checkIn), tz);
  const end = zonedInstant(departureDate, clock(b.check_out, home.checkOut), tz);
  return end > start ? { start, end, arrivalDate, departureDate, kind } : null;
}

export type Vacancy = {
  status: "vacant" | "confirm" | "not_vacant" | "unknown";
  nights: number;
  open: boolean;
};
type Gap = { start: number; end: number; nights: number; open: boolean };

function qualifyingGap(
  entries: CalEntry[],
  cold: { start: number; end: number },
  win: { start: number; end: number },
  tz: string,
): Gap | null {
  const sorted = [...entries]
    .filter((e) => e.end > win.start && e.start < win.end)
    .sort((a, b) => a.start - b.start);
  const gaps: Gap[] = [];
  let cursor = { t: win.start, date: localDate(win.start, tz), open: true };
  for (const e of sorted) {
    if (e.start > cursor.t)
      gaps.push({
        start: cursor.t,
        end: e.start,
        nights: dayDiff(cursor.date, e.arrivalDate),
        open: cursor.open,
      });
    if (e.end > cursor.t) cursor = { t: e.end, date: e.departureDate, open: false };
  }
  if (cursor.t < win.end)
    gaps.push({
      start: cursor.t,
      end: win.end,
      nights: dayDiff(cursor.date, localDate(win.end, tz)),
      open: true,
    });
  return (
    gaps.find((g) => g.start < cold.end && g.end > cold.start && g.nights >= MIN_VACANT_NIGHTS) ??
    null
  );
}

/**
 * A home counts as vacant for cold weather when one continuous run of at least seven
 * unbooked local nights overlaps the cold period. `open` means the run reaches the edge
 * of the calendar we read, so the count is a minimum and never a guessed total.
 */
export function assessVacancy(
  entries: CalEntry[] | null | undefined,
  cold: { start: number; end: number },
  win: { start: number; end: number },
  tz: string,
): Vacancy {
  if (!entries) return { status: "unknown", nights: 0, open: false };
  const firm = qualifyingGap(
    entries.filter((e) => e.kind !== "ambiguous"),
    cold,
    win,
    tz,
  );
  if (!firm) return { status: "not_vacant", nights: 0, open: false };
  const unclear = entries.some(
    (e) => e.kind === "ambiguous" && e.start < firm.end && e.end > firm.start,
  );
  if (!unclear) return { status: "vacant", nights: firm.nights, open: firm.open };
  const strict = qualifyingGap(entries, cold, win, tz);
  return strict
    ? { status: "vacant", nights: strict.nights, open: strict.open }
    : { status: "confirm", nights: firm.nights, open: firm.open };
}

/* ------------------------------ forecast ----------------------------- */
export type Forecast = {
  fetchedAt: number;
  hours: { start: number; end: number; tempF: number }[];
  hazards: { start: number; end: number; code: string; sig: string }[];
};

function parseValidTime(validTime: string): { start: number; end: number } | null {
  const [iso, dur] = validTime.split("/");
  const start = Date.parse(iso ?? "");
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(dur ?? "");
  if (!Number.isFinite(start) || !m) return null;
  return {
    start,
    end:
      start + (Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 3600_000 + Number(m[3] ?? 0) * 60_000,
  };
}
/** Raw NWS gridpoint data to hourly temperatures (F) and forecast hazards. */
export function parseGridpoint(raw: unknown, fetchedAt: number): Forecast | null {
  const p = obj(obj(raw)["properties"]);
  const temp = obj(p["temperature"]);
  const celsius = !/degF/i.test(str(temp["uom"]));
  const hours: Forecast["hours"] = [];
  for (const v of arr(temp["values"])) {
    const span = parseValidTime(str(obj(v)["validTime"])),
      value = obj(v)["value"];
    if (span && typeof value === "number")
      hours.push({ ...span, tempF: Math.round((celsius ? value * 1.8 + 32 : value) * 10) / 10 });
  }
  if (hours.length === 0) return null;
  const hazards: Forecast["hazards"] = [];
  for (const v of arr(obj(p["hazards"])["values"])) {
    const span = parseValidTime(str(obj(v)["validTime"]));
    if (!span) continue;
    for (const h of arr(obj(v)["value"])) {
      const code = str(obj(h)["phenomenon"]),
        sig = str(obj(h)["significance"]);
      if (code) hazards.push({ ...span, code, sig });
    }
  }
  return { fetchedAt, hours, hazards };
}
/** First to last forecast hour at or below freezing inside the horizon. */
export function freezeWindow(fc: Forecast, now: number, horizonEnd: number) {
  const cold = fc.hours.filter((h) => h.tempF <= FREEZE_F && h.end > now && h.start < horizonEnd);
  if (cold.length === 0) return null;
  return {
    start: Math.max(now, Math.min(...cold.map((h) => h.start))),
    end: Math.max(...cold.map((h) => h.end)),
    minF: Math.round(Math.min(...cold.map((h) => h.tempF))),
  };
}

export function fnv(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
