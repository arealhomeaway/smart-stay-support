import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * ARHA Weather Watch setup, status and test controls. Admin only, checked on every call.
 * No call takes a chat, group or bot from the browser: the destination is fixed in server code.
 */
type Ctx = { supabase: unknown; userId: string };
async function adminDb(context: Ctx) {
  const { assertAdmin } = await import("./access.server");
  try {
    await assertAdmin(context.supabase as Parameters<typeof assertAdmin>[0], context.userId);
  } catch {
    throw new Error("Only an Admin can open Weather Watch.");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
}
async function audit(
  db: import("@supabase/supabase-js").SupabaseClient,
  actor: string,
  action: string,
  after: Record<string, unknown>,
) {
  await db.from("audit_log").insert({
    actor_id: actor,
    action: `weather_watch.${action}`,
    entity_type: "weather_watch",
    entity_label: "ARHA Weather Watch",
    after_value: after,
  });
}

export const loadWeatherWatch = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context);
    const { botTokenSet } = await import("./weather-watch/telegram.server");
    const { findTestTarget, testPreviewReaders } =
      await import("./weather-watch/test-preview.server");
    const [settings, runs, deliveries, testTarget] = await Promise.all([
      db
        .from("weather_watch_settings")
        .select(
          "auto_send,chat_id,chat_title,chat_type,bot_username,verified_at,test_sent_at,nws_contact",
        )
        .maybeSingle(),
      db
        .from("weather_watch_runs")
        .select("id,mode,sending,status,summary,started_at,finished_at")
        .order("started_at", { ascending: false })
        .limit(12),
      db
        .from("weather_watch_deliveries")
        .select("id,kind,mode,status,part,parts,body,error,attempts,created_at")
        .order("created_at", { ascending: false })
        .limit(20),
      findTestTarget(testPreviewReaders(db)),
    ]);
    if (settings.error || runs.error || deliveries.error)
      throw new Error("Could not read Weather Watch status.");
    const s = settings.data;
    return {
      tokenSaved: botTokenSet(),
      autoSend: s?.auto_send === true,
      verified: s?.chat_id != null && s?.verified_at != null,
      groupTitle: (s?.chat_title as string | null) ?? null,
      groupType: (s?.chat_type as string | null) ?? null,
      botUsername: (s?.bot_username as string | null) ?? null,
      verifiedAt: (s?.verified_at as string | null) ?? null,
      testSentAt: (s?.test_sent_at as string | null) ?? null,
      canRefreshTest: testTarget.ok,
      nwsContact: (s?.nws_contact as string | null) ?? "",
      runs: (runs.data ?? []).map((r) => ({
        id: r.id as string,
        mode: r.mode as string,
        sending: r.sending === true,
        status: r.status as string,
        startedAt: r.started_at as string,
        finishedAt: (r.finished_at as string | null) ?? null,
        summary: JSON.stringify(r.summary ?? {}),
      })),
      deliveries: (deliveries.data ?? []).map((d) => ({
        id: d.id as string,
        kind: d.kind as string,
        mode: d.mode as string,
        status: d.status as string,
        part: d.part as number,
        parts: d.parts as number,
        body: d.body as string,
        error: (d.error as string | null) ?? null,
        attempts: d.attempts as number,
        createdAt: d.created_at as string,
      })),
    };
  });

export const verifyWeatherWatchGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context);
    const { resolveDestination } = await import("./weather-watch/telegram.server");
    const found = await resolveDestination();
    if (!found.ok) return { ok: false as const, error: found.error };
    const d = found.destination,
      now = new Date().toISOString();
    // A fresh verification always turns sending off and asks for a new test.
    const { error } = await db
      .from("weather_watch_settings")
      .update({
        auto_send: false,
        chat_id: d.chatId,
        chat_title: d.chatTitle,
        chat_type: d.chatType,
        bot_id: d.botId,
        bot_username: d.botUsername,
        verified_at: now,
        verified_by: context.userId,
        test_sent_at: null,
        test_message_id: null,
        updated_at: now,
        updated_by: context.userId,
      })
      .eq("id", true);
    if (error)
      return {
        ok: false as const,
        error: "The group was found but could not be saved. Nothing changed.",
      };
    await audit(db, context.userId, "verified", {
      group: d.chatTitle,
      type: d.chatType,
      bot: d.botUsername,
      member: d.memberStatus,
      joinUpdateSeen: d.seenJoinUpdate,
    });
    return { ok: true as const };
  });

export const sendWeatherWatchTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context);
    const { destinationStillValid, sendHtml } = await import("./weather-watch/telegram.server");
    const { TEST_HTML } = await import("./weather-watch/plan");
    const s = (
      await db
        .from("weather_watch_settings")
        .select("chat_id,bot_id,verified_at,test_sent_at")
        .maybeSingle()
    ).data;
    if (!s?.chat_id || !s.bot_id || !s.verified_at)
      return { ok: false as const, error: "Verify the bot and group first." };
    if (s.test_sent_at) return { ok: false as const, error: "The test message was already sent." };
    const problem = await destinationStillValid({
      chatId: s.chat_id as number,
      botId: s.bot_id as number,
    });
    if (problem) return { ok: false as const, error: problem };
    const claim = await db.rpc("weather_watch_claim_delivery", {
      _run: null,
      _incident: null,
      _kind: "test",
      _mode: "test",
      _dedupe: `test:${s.verified_at as string}`,
      _part: 1,
      _parts: 1,
      _body: TEST_HTML,
    });
    const row = (
      claim.data as { delivery_id: string; claimed: boolean; delivery_status: string }[] | null
    )?.[0];
    if (claim.error || !row)
      return { ok: false as const, error: "The test could not be recorded, so it was not sent." };
    if (!row.claimed)
      return {
        ok: false as const,
        error:
          row.delivery_status === "uncertain"
            ? "An earlier test may have reached the group. Check the group, then verify again before another test."
            : "A test is already recorded for this verification.",
      };
    const res = await sendHtml(s.chat_id as number, TEST_HTML);
    const now = new Date().toISOString();
    if (!res.ok) {
      await db
        .from("weather_watch_deliveries")
        .update({
          status: res.uncertain ? "uncertain" : "failed",
          error: res.error,
          updated_at: now,
        })
        .eq("id", row.delivery_id);
      return {
        ok: false as const,
        error: res.uncertain
          ? `${res.error}. The test may or may not have reached the group. Check the group before trying again.`
          : res.error,
      };
    }
    await db
      .from("weather_watch_deliveries")
      .update({ status: "sent", telegram_message_id: res.result.message_id, updated_at: now })
      .eq("id", row.delivery_id);
    await db
      .from("weather_watch_settings")
      .update({
        test_sent_at: now,
        test_message_id: res.result.message_id,
        updated_at: now,
        updated_by: context.userId,
      })
      .eq("id", true);
    await audit(db, context.userId, "test_sent", { messageId: res.result.message_id });
    return { ok: true as const };
  });

/**
 * Silently edits the test message already in the group so it shows the current preview.
 * Takes no input: the group, bot and message come only from the saved, proven test.
 * It never sends, and it leaves the settings row and the test receipt as they are.
 */
export const refreshWeatherWatchTestPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context);
    const { refreshTestPreview, testPreviewReaders } =
      await import("./weather-watch/test-preview.server");
    const res = await refreshTestPreview(testPreviewReaders(db));
    if (!res.ok) return { ok: false as const, error: res.error };
    await audit(db, context.userId, "test_preview_refreshed", { messageId: res.messageId });
    return { ok: true as const };
  });

export const setWeatherWatchAutoSend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ on: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const db = await adminDb(context);
    const { botTokenSet } = await import("./weather-watch/telegram.server");
    if (data.on && !botTokenSet())
      return { ok: false as const, error: "The bot token is not saved yet." };
    const { error } = await db
      .from("weather_watch_settings")
      .update({
        auto_send: data.on,
        updated_at: new Date().toISOString(),
        updated_by: context.userId,
      })
      .eq("id", true);
    if (error)
      return {
        ok: false as const,
        error: data.on
          ? "Verify the group and send the test message first."
          : "Could not turn sending off. Try again.",
      };
    await audit(db, context.userId, data.on ? "auto_send_on" : "auto_send_off", {
      autoSend: data.on,
    });
    return { ok: true as const };
  });

export const saveWeatherWatchContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ contact: z.string().trim().max(120) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const db = await adminDb(context);
    const { error } = await db
      .from("weather_watch_settings")
      .update({
        nws_contact: data.contact || null,
        updated_at: new Date().toISOString(),
        updated_by: context.userId,
      })
      .eq("id", true);
    if (error) throw new Error("Could not save the contact.");
    return { ok: true as const };
  });

export const runWeatherWatchPractice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await adminDb(context);
    const { runScan } = await import("./weather-watch/run.server");
    const { liveDeps } = await import("./weather-watch/live.server");
    const result = await runScan("dry_run", await liveDeps());
    return result.ran
      ? { ok: true as const, status: result.status ?? "ok" }
      : { ok: false as const, error: "Another scan is running. Try again in a minute." };
  });
