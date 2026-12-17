/** Real dependencies for the Weather Watch scan: the server database key, OwnerRez GET, NWS and this bot. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownerRezGet } from "@/lib/ownerrez.server";
import { formatPropertyLabel } from "@/lib/property-label";
import type { Forecast, RawBooking } from "./core";
import type { IncidentState } from "./plan";
import { nwsCollection, nwsPoint, nwsGridpoint, nwsUserAgent } from "./nws.server";
import { botTokenSet, destinationStillValid, editHtml, sendHtml } from "./telegram.server";
import type { Claim, Deps, GridRow, OrProperty, ResolveHome, Settings, Store } from "./run.server";

type Db = SupabaseClient;
const must = <T>(r: { data: T; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`Weather Watch could not ${what}.`);
  return r.data;
};

export function supabaseStore(db: Db): Store {
  return {
    async beginRun(mode, sending) {
      return must(
        await db.rpc("weather_watch_begin_run", { _mode: mode, _sending: sending }),
        "start a scan",
      ) as string | null;
    },
    async finishRun(id, status, alertsComplete, summary) {
      must(
        await db
          .from("weather_watch_runs")
          .update({
            status,
            alerts_complete: alertsComplete,
            summary,
            finished_at: new Date().toISOString(),
          })
          .eq("id", id),
        "save the scan result",
      );
    },
    async settings(): Promise<Settings> {
      const s = must(
        await db
          .from("weather_watch_settings")
          .select("auto_send,chat_id,bot_id,test_sent_at,nws_contact")
          .maybeSingle(),
        "read its settings",
      );
      return {
        autoSend: s?.auto_send === true,
        chatId: s?.chat_id ?? null,
        botId: s?.bot_id ?? null,
        testSentAt: s?.test_sent_at ?? null,
        nwsContact: s?.nws_contact ?? null,
      };
    },
    async lastCompleteScan() {
      const r = must(
        await db
          .from("weather_watch_runs")
          .select("started_at")
          .eq("alerts_complete", true)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        "read scan history",
      );
      return r ? Date.parse(r.started_at) : null;
    },
    async grid() {
      const rows =
        must(
          await db.from("weather_watch_grid").select("*").limit(5000),
          "read saved forecast areas",
        ) ?? [];
      return new Map(
        rows.map((r) => [
          r.home_key as string,
          {
            wfo: r.wfo,
            gridX: r.grid_x,
            gridY: r.grid_y,
            timeZone: r.time_zone,
            forecastZone: r.forecast_zone,
            countyZone: r.county_zone,
            fireZone: r.fire_zone,
            lat: r.lat,
            lon: r.lon,
            fetchedAt: Date.parse(r.fetched_at),
          } as GridRow,
        ]),
      );
    },
    async saveGrid(homeKey, g) {
      must(
        await db.from("weather_watch_grid").upsert({
          home_key: homeKey,
          lat: g.lat,
          lon: g.lon,
          wfo: g.wfo,
          grid_x: g.gridX,
          grid_y: g.gridY,
          time_zone: g.timeZone,
          forecast_zone: g.forecastZone,
          county_zone: g.countyZone,
          fire_zone: g.fireZone,
          fetched_at: new Date(g.fetchedAt).toISOString(),
        }),
        "save a forecast area",
      );
    },
    async forecasts() {
      const rows =
        must(
          await db.from("weather_watch_forecasts").select("grid_key,data").limit(5000),
          "read saved forecasts",
        ) ?? [];
      return new Map(rows.map((r) => [r.grid_key as string, r.data as Forecast]));
    },
    async saveForecast(gridKey, forecast) {
      must(
        await db.from("weather_watch_forecasts").upsert({
          grid_key: gridKey,
          data: forecast,
          fetched_at: new Date(forecast.fetchedAt).toISOString(),
        }),
        "save a forecast",
      );
    },
    async incidents() {
      const rows =
        must(
          await db.from("weather_watch_incidents").select("key,state").limit(5000),
          "read open incidents",
        ) ?? [];
      return new Map(rows.map((r) => [r.key as string, r.state as IncidentState]));
    },
    async saveIncident(key, state) {
      must(
        await db
          .from("weather_watch_incidents")
          .upsert({ key, state, updated_at: new Date().toISOString() }),
        "save an incident",
      );
    },
    async claim(run, incident, kind, mode, dedupe, part, parts, body): Promise<Claim> {
      const rows = must(
        await db.rpc("weather_watch_claim_delivery", {
          _run: run,
          _incident: incident,
          _kind: kind,
          _mode: mode,
          _dedupe: dedupe,
          _part: part,
          _parts: parts,
          _body: body,
        }),
        "record a message",
      ) as { delivery_id: string; claimed: boolean; delivery_status: string }[];
      const row = rows[0];
      if (!row) throw new Error("Weather Watch could not record a message.");
      return { id: row.delivery_id, claimed: row.claimed, status: row.delivery_status };
    },
    async settle(id, status, messageId, error) {
      must(
        await db
          .from("weather_watch_deliveries")
          .update({
            status,
            telegram_message_id: messageId,
            error,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id),
        "save a message result",
      );
    },
  };
}

type Page<T> = { items?: T[]; next_page_url?: string | null };
/** Follows OwnerRez paging. Only the path of the next page is used, always on the same API. */
async function ownerRezPages<T>(
  path: string,
  params: Record<string, string>,
  maxPages: number,
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = [];
  let page = await ownerRezGet<Page<T>>(path, params);
  for (let i = 1; ; i++) {
    items.push(...(page.items ?? []));
    const next = page.next_page_url;
    if (!next || (page.items ?? []).length === 0) return { items, complete: true };
    if (i >= maxPages) return { items, complete: false };
    const url = new URL(next, "https://api.ownerreservations.com");
    page = await ownerRezGet<Page<T>>(
      url.pathname.replace(/^\/v2/, ""),
      Object.fromEntries(url.searchParams),
    );
  }
}

export async function liveDeps(): Promise<Deps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as Db;
  const agent = (contact: string | null) => nwsUserAgent(contact);
  return {
    store: supabaseStore(db),
    now: () => Date.now(),
    tokenSet: botTokenSet(),
    async properties() {
      const read = await ownerRezPages<OrProperty>(
        "/properties",
        { limit: "50", includeInactive: "false" },
        20,
      );
      if (!read.complete) throw new Error("The OwnerRez home list was cut short.");
      return read.items;
    },
    async bookings(from, to) {
      const read = await ownerRezPages<RawBooking>("/bookings", { from, to, limit: "100" }, 40);
      // Keep dates and kind only. Guest names, amounts, codes and booking numbers are dropped here.
      return {
        complete: read.complete,
        items: read.items.map((b) => ({
          property_id: b.property_id ?? null,
          arrival: b.arrival ?? null,
          departure: b.departure ?? null,
          check_in: b.check_in ?? null,
          check_out: b.check_out ?? null,
          status: b.status ?? null,
          type: b.type ?? null,
          is_block: b.is_block ?? null,
          title: b.is_block ? (b.title ?? null) : null,
          notes: null,
        })),
      };
    },
    async resolveHomes(ids) {
      const out = new Map<string, ResolveHome>();
      for (let i = 0; i < ids.length; i += 200) {
        const rows =
          must(
            await db
              .from("properties")
              .select(
                "name,address_line1,nickname,unit,city,state,postal_code,market,time_zone,latitude,longitude,is_demo,archived_at,ownerrez_property_id",
              )
              .in("ownerrez_property_id", ids.slice(i, i + 200)),
            "read homes",
          ) ?? [];
        for (const r of rows)
          out.set(String(r.ownerrez_property_id), {
            label: formatPropertyLabel(r).primary,
            city: r.city,
            state: r.state,
            market: r.market,
            timeZone: r.time_zone,
            lat: r.latitude,
            lon: r.longitude,
            hidden: r.is_demo === true || r.archived_at !== null,
          });
      }
      return out;
    },
    alerts: (path, contact) => nwsCollection(path, agent(contact)),
    point: (lat, lon, contact) => nwsPoint(lat, lon, agent(contact)),
    gridpoint: (gridKey, contact) => nwsGridpoint(gridKey, agent(contact)),
    destinationProblem: (pinned) => destinationStillValid(pinned),
    send: (chatId, html, silent) => sendHtml(chatId, html, silent === true),
    edit: (chatId, messageId, html) => editHtml(chatId, messageId, html),
  };
}
