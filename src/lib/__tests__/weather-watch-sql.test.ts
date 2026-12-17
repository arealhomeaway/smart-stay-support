import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";

const sql = readFileSync("docs/pending/weather-watch/apply.sql", "utf8");
const migration = readFileSync("drizzle/migrations/0429_weather_watch.sql", "utf8");
const TABLES = ["settings", "runs", "grid", "forecasts", "incidents", "deliveries"];

describe("Weather Watch database rules", () => {
  it("the recorded migration is the staged file", () => {
    expect(migration.trim()).toBe(sql.trim());
  });
  it("every table is private: row security on, no policy, no grant to signed-in or public roles", () => {
    for (const t of TABLES)
      expect(sql).toContain(`ALTER TABLE public.weather_watch_${t} ENABLE ROW LEVEL SECURITY;`);
    expect(sql).not.toMatch(/CREATE POLICY/i);
    expect(sql).not.toMatch(/GRANT[^;]*TO[^;]*(anon|authenticated)/);
    expect(sql).toMatch(
      /REVOKE ALL ON public\.weather_watch_settings[^;]*FROM PUBLIC, anon, authenticated;/,
    );
  });
  it("only the server may start a scan or claim a message", () => {
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.weather_watch_begin_run(text, boolean) FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "REVOKE ALL ON FUNCTION public.weather_watch_claim_delivery(uuid, text, text, text, text, integer, integer, text) FROM PUBLIC, anon, authenticated;",
    );
  });
  it("sending starts off and cannot be on without a verified group and a later test", () => {
    expect(sql).toContain("auto_send boolean NOT NULL DEFAULT false");
    expect(sql).toMatch(
      /NOT auto_send OR \(chat_id IS NOT NULL AND bot_id IS NOT NULL AND verified_at IS NOT NULL\s+AND test_sent_at IS NOT NULL AND test_sent_at >= verified_at\)/,
    );
  });
  it("only the Daily Operations group can ever be saved as the destination", () => {
    expect(sql).toContain("CHECK (chat_id IS NULL OR chat_id IN (-1002417310347, -2417310347))");
  });
  it("a message part is claimed once and an unknown result is never sent again", () => {
    expect(sql).toContain("dedupe_key text NOT NULL UNIQUE");
    expect(sql).toContain("ON CONFLICT (dedupe_key) DO NOTHING");
    expect(sql).toContain("IF _row.status = 'failed' AND _row.attempts < 5 THEN");
    expect(sql).toContain("CREATE UNIQUE INDEX weather_watch_one_running");
  });
  it("it adds nothing to existing tables and drops nothing", () => {
    expect(sql).not.toMatch(/\bALTER TABLE public\.(?!weather_watch_)/);
    expect(sql).not.toMatch(/\bDROP\b/i);
  });
});
