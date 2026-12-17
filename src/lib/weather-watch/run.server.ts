/**
 * ARHA Weather Watch scan. Reads OwnerRez (GET only) and NWS, plans messages, and sends
 * only when automatic sending is on and the pinned group still proves itself.
 * A data gap is recorded as a gap. It is never treated as "all clear".
 */
import {
  CALENDAR_PAD_MS,
  HORIZON_MS,
  normalizeAlert,
  parseGridpoint,
  toCalEntry,
  validTimeZone,
  DEFAULT_TZ,
  type CalEntry,
  type Forecast,
  type Home,
  type RawBooking,
  type WxAlert,
} from "./core";
import {
  evaluate,
  planScan,
  FORECAST_MAX_AGE_MS,
  type EvaluateInput,
  type IncidentState,
  type PostRef,
} from "./plan";
import { gridKeyOf, stateCode, type GridPoint } from "./nws.server";
import type { EditResult, TgResult } from "./telegram.server";

const GRID_MAX_AGE_MS = 30 * 86400_000;
const FORECAST_REFRESH_MS = 55 * 60_000;
const POINTS_PER_RUN = 20;
const FORECASTS_PER_RUN = 30;
const CATCH_UP_MAX_MS = 24 * 3600_000;

export type Settings = {
  autoSend: boolean;
  chatId: number | null;
  botId: number | null;
  testSentAt: string | null;
  nwsContact: string | null;
};
export type GridRow = GridPoint & { lat: number; lon: number; fetchedAt: number };
export type OrProperty = {
  id: number | string;
  name?: string | null;
  active?: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
  check_in?: string | null;
  check_out?: string | null;
  address?: { city?: string | null; state?: string | null } | null;
};
export type ResolveHome = {
  label: string;
  city: string | null;
  state: string | null;
  market: string | null;
  timeZone: string | null;
  lat: number | null;
  lon: number | null;
  hidden: boolean;
};
export type Claim = { id: string; claimed: boolean; status: string };
export type Store = {
  beginRun(mode: "scheduled" | "dry_run", sending: boolean): Promise<string | null>;
  finishRun(
    id: string,
    status: string,
    alertsComplete: boolean,
    summary: Record<string, unknown>,
  ): Promise<void>;
  settings(): Promise<Settings>;
  lastCompleteScan(): Promise<number | null>;
  grid(): Promise<Map<string, GridRow>>;
  saveGrid(homeKey: string, row: GridRow): Promise<void>;
  forecasts(): Promise<Map<string, Forecast>>;
  saveForecast(gridKey: string, forecast: Forecast): Promise<void>;
  incidents(): Promise<Map<string, IncidentState>>;
  saveIncident(key: string, state: IncidentState): Promise<void>;
  claim(
    run: string,
    incident: string,
    kind: string,
    mode: "live" | "dry_run",
    dedupe: string,
    part: number,
    parts: number,
    body: string,
  ): Promise<Claim>;
  settle(
    id: string,
    status: "sent" | "failed" | "uncertain",
    messageId: number | null,
    error: string | null,
  ): Promise<void>;
};
export type Deps = {
  store: Store;
  now: () => number;
  tokenSet: boolean;
  properties(): Promise<OrProperty[]>;
  bookings(from: string, to: string): Promise<{ items: RawBooking[]; complete: boolean }>;
  resolveHomes(ids: string[]): Promise<Map<string, ResolveHome>>;
  alerts(path: string, contact: string | null): Promise<{ features: unknown[]; complete: boolean }>;
  point(lat: number, lon: number, contact: string | null): Promise<GridPoint>;
  gridpoint(gridKey: string, contact: string | null): Promise<unknown>;
  destinationProblem(pinned: { chatId: number; botId: number }): Promise<string | null>;
  /** Telegram HTML. `silent` delivers without a notification (extra parts of an edited post). */
  send(chatId: number, html: string, silent?: boolean): Promise<TgResult<{ message_id: number }>>;
  /** Replaces the text of one of this bot's own earlier messages. Never notifies anyone. */
  edit(chatId: number, messageId: number, html: string): Promise<EditResult>;
};
export type RunSummary = {
  ran: boolean;
  runId?: string;
  status?: string;
  sending?: boolean;
  summary?: Record<string, unknown>;
};

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]!);
    }),
  );
}
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function runScan(mode: "scheduled" | "dry_run", deps: Deps): Promise<RunSummary> {
  const { store } = deps,
    now = deps.now();
  const settings = await store.settings();
  const sending =
    mode === "scheduled" &&
    settings.autoSend &&
    settings.chatId !== null &&
    settings.botId !== null &&
    settings.testSentAt !== null &&
    deps.tokenSet;
  const runId = await store.beginRun(mode, sending);
  if (!runId) return { ran: false };
  const gaps: string[] = [];
  const summary: Record<string, unknown> = { gaps };
  let alertsComplete = false,
    status = "ok";
  try {
    /* Homes: current active OwnerRez properties, labelled the way Operations knows them. */
    const props = (await deps.properties()).filter((p) => p.active !== false);
    const known = await deps.resolveHomes(props.map((p) => String(p.id)));
    const grid = await store.grid();
    const base = props.flatMap((p) => {
      const id = String(p.id),
        r = known.get(id);
      if (r?.hidden) return [];
      const lat = typeof p.latitude === "number" ? p.latitude : (r?.lat ?? null),
        lon = typeof p.longitude === "number" ? p.longitude : (r?.lon ?? null);
      const city = r?.city ?? p.address?.city ?? "";
      return [
        {
          id,
          lat,
          lon,
          city,
          label: r?.label ?? p.name ?? `OwnerRez home ${id}`,
          state: stateCode(r?.state ?? p.address?.state) ?? "",
          market: r?.market ?? (city || "Market not set"),
          resolveTz: validTimeZone(r?.timeZone),
          checkIn: p.check_in ?? "16:00",
          checkOut: p.check_out ?? "10:00",
        },
      ];
    });
    if (base.length === 0) throw new Error("OwnerRez returned no active homes.");

    const stale = base
      .filter((h) => h.lat !== null && h.lon !== null)
      .filter((h) => {
        const g = grid.get(h.id);
        return (
          !g ||
          now - g.fetchedAt > GRID_MAX_AGE_MS ||
          Math.abs(g.lat - h.lat!) > 0.0005 ||
          Math.abs(g.lon - h.lon!) > 0.0005
        );
      });
    let pointFailures = 0;
    await pool(stale.slice(0, POINTS_PER_RUN), 5, async (h) => {
      try {
        const row = {
          ...(await deps.point(h.lat!, h.lon!, settings.nwsContact)),
          lat: h.lat!,
          lon: h.lon!,
          fetchedAt: now,
        };
        grid.set(h.id, row);
        await store.saveGrid(h.id, row);
      } catch {
        pointFailures++;
      }
    });
    const homes: Home[] = base.map((h) => {
      const g = grid.get(h.id);
      return {
        id: h.id,
        label: h.label,
        city: h.city,
        state: h.state,
        market: h.market,
        lat: h.lat,
        lon: h.lon,
        timeZone: h.resolveTz ?? validTimeZone(g?.timeZone),
        zones: [g?.forecastZone, g?.countyZone, g?.fireZone].filter((z): z is string => Boolean(z)),
        gridKey: g ? gridKeyOf(g) : null,
        checkIn: h.checkIn,
        checkOut: h.checkOut,
      };
    });
    const noCoords = homes.filter((h) => h.lat === null || h.lon === null).length,
      noGrid = homes.filter((h) => !h.gridKey).length;
    if (noCoords)
      gaps.push(
        `${noCoords} homes have no coordinates, so warning areas cannot be matched to them.`,
      );
    if (noGrid)
      gaps.push(
        `${noGrid} homes have no NWS forecast area yet${pointFailures ? " (NWS lookups failed)" : ""}, so zone alerts and forecasts are not checked for them.`,
      );

    /* Alerts: the active feed is the truth for what is in effect; the recent feed only finds warnings that ended between scans. */
    const states = [...new Set(homes.map((h) => h.state).filter(Boolean))].sort();
    const alerts: WxAlert[] = [];
    if (states.length === 0) gaps.push("No home has a state, so NWS alerts could not be read.");
    else
      try {
        const active = await deps.alerts(
          `/alerts/active?status=actual&area=${states.join(",")}`,
          settings.nwsContact,
        );
        const last = await store.lastCompleteScan();
        const since = new Date(
          Math.max(last ?? now - 6 * 3600_000, now - CATCH_UP_MAX_MS) - 5 * 60_000,
        )
          .toISOString()
          .replace(/\.\d+Z$/, "Z");
        const activeKeys = new Set<string>(),
          seen = new Set<string>();
        for (const f of active.features) {
          const p = (f as { properties?: Record<string, unknown> }).properties ?? {};
          // A Hazardous Weather Outlook is a routine, low-confidence outlook: never a post.
          if (p["event"] === "Hazardous Weather Outlook") continue;
          const a = normalizeAlert(f);
          if (!a || seen.has(a.id)) continue;
          seen.add(a.id);
          activeKeys.add(a.key);
          alerts.push(a);
        }
        let recentComplete = false;
        try {
          const recent = await deps.alerts(
            `/alerts?status=actual&area=${states.join(",")}&start=${encodeURIComponent(since)}&limit=500`,
            settings.nwsContact,
          );
          recentComplete = recent.complete;
          for (const f of recent.features) {
            const a = normalizeAlert(f);
            if (!a || seen.has(a.id) || activeKeys.has(a.key)) continue;
            seen.add(a.id);
            alerts.push({ ...a, cancelled: true, ends: Math.min(a.ends, now) });
          }
        } catch {
          gaps.push(
            "The NWS recent alerts feed failed, so a warning that ended between scans may be missed this time.",
          );
        }
        alertsComplete = active.complete && recentComplete;
        if (!active.complete) gaps.push("The NWS active alerts feed was cut short.");
      } catch (e) {
        gaps.push(
          `NWS alerts could not be read (${e instanceof Error ? e.message : "error"}). Existing incidents were left open.`,
        );
      }

    /* Forecasts: cached per NWS grid cell, the oldest refreshed first, a limited number per scan. */
    const forecasts = await store.forecasts();
    const cells = [...new Set(homes.map((h) => h.gridKey).filter((k): k is string => Boolean(k)))];
    const due = cells
      .filter((k) => now - (forecasts.get(k)?.fetchedAt ?? 0) > FORECAST_REFRESH_MS)
      .sort((a, b) => (forecasts.get(a)?.fetchedAt ?? 0) - (forecasts.get(b)?.fetchedAt ?? 0));
    await pool(due.slice(0, FORECASTS_PER_RUN), 8, async (k) => {
      try {
        const fc = parseGridpoint(await deps.gridpoint(k, settings.nwsContact), now);
        if (fc) {
          forecasts.set(k, fc);
          await store.saveForecast(k, fc);
        }
      } catch {
        /* counted below as a gap */
      }
    });
    const noForecast = homes.filter(
      (h) => h.gridKey && now - (forecasts.get(h.gridKey)?.fetchedAt ?? 0) > FORECAST_MAX_AGE_MS,
    ).length;
    if (noForecast)
      gaps.push(
        `${noForecast} homes have no current NWS forecast, so forecast freeze risk is not checked for them.`,
      );

    /* Calendar: read only when cold weather needs it. Guest details are never requested or kept. */
    const calendarWindow = {
      start: now - CALENDAR_PAD_MS,
      end: now + HORIZON_MS + CALENDAR_PAD_MS,
    };
    const input: EvaluateInput = {
      homes,
      alerts,
      forecasts,
      calendars: null,
      calendarWindow,
      now,
    };
    let result = evaluate(input);
    let calendar = "not needed";
    if (result.needsCalendar) {
      try {
        const read = await deps.bookings(
          ymd(calendarWindow.start - 86400_000),
          ymd(calendarWindow.end + 86400_000),
        );
        if (!read.complete) throw new Error("cut short");
        const byHome = new Map(homes.map((h) => [h.id, h]));
        const calendars = new Map<string, CalEntry[]>();
        for (const b of read.items) {
          const home = byHome.get(String(b.property_id));
          const entry = home ? toCalEntry(b, home, home.timeZone ?? DEFAULT_TZ) : null;
          if (home && entry) calendars.set(home.id, [...(calendars.get(home.id) ?? []), entry]);
        }
        result = evaluate({ ...input, calendars });
        calendar = "read";
      } catch {
        calendar = "unavailable";
        gaps.push(
          "The OwnerRez calendar could not be read in full, so cold weather homes are listed under Confirm occupancy and a posted list is left as it was.",
        );
      }
    }

    const priorStates = await store.incidents();
    const plan = planScan(result, priorStates, now, alertsComplete);
    Object.assign(summary, {
      homes: homes.length,
      alerts: alerts.filter((a) => !a.cancelled).length,
      calendar,
      incidents: result.incidents.map((i) => ({
        key: i.key,
        level: i.level,
        homes: i.homes.length,
      })),
      planned: plan.messages.map((m) => ({
        key: m.key,
        kind: m.kind,
        mode: m.mode,
        reason: m.reason,
        parts: m.parts.length,
      })),
    });

    /* Delivery. */
    const counts = { sent: 0, edited: 0, failed: 0, uncertain: 0, skipped: 0, dryRun: 0 };
    const delivered = new Map<string, boolean>();
    // Where each heads-up now lives in Telegram: a reference to edit later, or null when the
    // post can no longer be edited or its message ids are not all known.
    const refs = new Map<string, PostRef | null>();
    if (mode === "dry_run") {
      for (const m of plan.messages.filter((x) => x.mode === "post"))
        for (const [i, body] of m.parts.entries()) {
          await store.claim(
            runId,
            m.key,
            m.kind,
            "dry_run",
            `dry:${runId}:${m.dedupe}#${i + 1}`,
            i + 1,
            m.parts.length,
            body,
          );
          counts.dryRun++;
        }
    } else if (sending) {
      let blocked: string | null = null;
      if (plan.messages.length > 0) {
        blocked = await deps.destinationProblem({
          chatId: settings.chatId!,
          botId: settings.botId!,
        });
        if (blocked) {
          gaps.push(`Nothing was sent: ${blocked}`);
          status = "failed";
        }
      }
      for (const m of plan.messages) {
        let ok = !blocked,
          lost = false;
        const ids: (number | null)[] = [];
        for (const [i, body] of m.parts.entries()) {
          if (!ok || lost) break;
          const target = m.targets[i];
          if (target !== undefined) {
            const res = await deps.edit(settings.chatId!, target, body);
            if (res.ok) {
              ids.push(target);
              counts.edited++;
            } else if (res.lost) lost = true;
            else {
              ok = false;
              if (res.uncertain) counts.uncertain++;
              else counts.failed++;
              if (res.retryAfter) blocked = "Telegram asked us to slow down.";
            }
            continue;
          }
          const claim = await store.claim(
            runId,
            m.key,
            m.kind,
            "live",
            `${m.dedupe}#${i + 1}`,
            i + 1,
            m.parts.length,
            body,
          );
          if (!claim.claimed) {
            // Already sent or result unknown: never send again. Tried five times: stop. Another scan is sending it: leave it to that scan.
            if (claim.status === "sending") ok = false;
            else {
              counts.skipped++;
              ids.push(null);
            }
            continue;
          }
          const res = await deps.send(settings.chatId!, body, m.mode === "edit");
          if (res.ok) {
            await store.settle(claim.id, "sent", res.result.message_id, null);
            ids.push(res.result.message_id);
            counts.sent++;
          } else if (res.uncertain) {
            await store.settle(claim.id, "uncertain", null, res.error);
            ids.push(null);
            counts.uncertain++;
          } else {
            await store.settle(claim.id, "failed", null, res.error);
            counts.failed++;
            ok = false;
            if (res.retryAfter) blocked = "Telegram asked us to slow down.";
          }
        }
        delivered.set(m.key, (delivered.get(m.key) ?? true) && ok);
        if (m.kind === "heads_up" && ok) {
          const known = ids.filter((id): id is number => id !== null);
          refs.set(
            m.key,
            !lost && known.length === m.parts.length ? { messageIds: known, hash: m.hash } : null,
          );
        }
      }
      for (const [key, next] of plan.posted) {
        let state = delivered.get(key) === false ? plan.unposted.get(key)! : next;
        if (delivered.get(key) !== false && refs.has(key)) {
          const ref = refs.get(key);
          const { post: _old, ...rest } = state;
          state = ref ? { ...rest, post: ref } : rest;
        }
        if (JSON.stringify(state) !== JSON.stringify(priorStates.get(key)))
          await store.saveIncident(key, state);
      }
      if (counts.failed || counts.uncertain) status = "partial";
    }
    Object.assign(summary, counts);
    if (status === "ok" && gaps.length) status = "partial";
  } catch (e) {
    status = "failed";
    gaps.push(e instanceof Error ? e.message : "The scan failed.");
  }
  await store.finishRun(runId, status, alertsComplete, summary);
  return { ran: true, runId, status, sending, summary };
}
