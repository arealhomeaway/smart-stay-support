/** Official NWS API reads (api.weather.gov). GET only, with timeouts, backoff and pagination. */
const BASE = "https://api.weather.gov";
const TIMEOUT_MS = 10_000;
const MAX_PAGES = 8;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export function nwsUserAgent(contact: string | null | undefined) {
  const who = (contact ?? "")
    .replace(/[^\w@.+:/\- ]/g, "")
    .trim()
    .slice(0, 120);
  return `ARHA-Weather-Watch/1.0 (A Real Home Away operations${who ? `; ${who}` : ""})`;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retries a 429, a 5xx or a network error up to three tries, honoring a short Retry-After. */
export async function nwsGet(
  url: string,
  userAgent: string,
  fetcher: FetchLike = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<unknown> {
  let last = "NWS request failed";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await wait(500 * 3 ** (attempt - 1));
    try {
      const res = await fetcher(url, {
        headers: { "User-Agent": userAgent, Accept: "application/geo+json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return await res.json();
      last = `NWS answered ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) await wait(Math.min(retryAfter, 5) * 1000);
    } catch (e) {
      last =
        e instanceof Error && e.name === "TimeoutError"
          ? "NWS timed out"
          : "NWS could not be reached";
    }
  }
  throw new Error(last);
}

type Collection = { features?: unknown[]; pagination?: { next?: string } };
/** Follows NWS pagination. `complete` is false when the page cap cut the feed short. */
export async function nwsCollection(
  path: string,
  userAgent: string,
  fetcher?: FetchLike,
): Promise<{ features: unknown[]; complete: boolean }> {
  const features: unknown[] = [];
  let url: string | undefined = `${BASE}${path}`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const data = (await nwsGet(url, userAgent, fetcher)) as Collection;
    features.push(...(data.features ?? []));
    const next: string | undefined = data.pagination?.next;
    url = next && next.startsWith(BASE) && (data.features?.length ?? 0) > 0 ? next : undefined;
  }
  return { features, complete: !url };
}

export type GridPoint = {
  wfo: string;
  gridX: number;
  gridY: number;
  timeZone: string | null;
  forecastZone: string | null;
  countyZone: string | null;
  fireZone: string | null;
};
const tail = (v: unknown) => (typeof v === "string" && v ? (v.split("/").pop() ?? null) : null);
export async function nwsPoint(
  lat: number,
  lon: number,
  userAgent: string,
  fetcher?: FetchLike,
): Promise<GridPoint> {
  const data = (await nwsGet(
    `${BASE}/points/${lat.toFixed(4)},${lon.toFixed(4)}`,
    userAgent,
    fetcher,
  )) as { properties?: Record<string, unknown> };
  const p = data.properties ?? {};
  if (
    typeof p["gridId"] !== "string" ||
    typeof p["gridX"] !== "number" ||
    typeof p["gridY"] !== "number"
  )
    throw new Error("NWS returned no grid for this location");
  return {
    wfo: p["gridId"],
    gridX: p["gridX"],
    gridY: p["gridY"],
    timeZone: typeof p["timeZone"] === "string" ? p["timeZone"] : null,
    forecastZone: tail(p["forecastZone"]),
    countyZone: tail(p["county"]),
    fireZone: tail(p["fireWeatherZone"]),
  };
}
export const gridKeyOf = (g: Pick<GridPoint, "wfo" | "gridX" | "gridY">) =>
  `${g.wfo}/${g.gridX},${g.gridY}`;
export const nwsGridpoint = (gridKey: string, userAgent: string, fetcher?: FetchLike) =>
  nwsGet(`${BASE}/gridpoints/${gridKey}`, userAgent, fetcher);

const STATES: Record<string, string> = {
  oklahoma: "OK",
  texas: "TX",
  indiana: "IN",
  kansas: "KS",
  arkansas: "AR",
  missouri: "MO",
  louisiana: "LA",
  "new mexico": "NM",
  colorado: "CO",
  ohio: "OH",
  illinois: "IL",
  kentucky: "KY",
  michigan: "MI",
};
export function stateCode(state: string | null | undefined): string | null {
  const s = (state ?? "").trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return STATES[s.toLowerCase()] ?? null;
}
