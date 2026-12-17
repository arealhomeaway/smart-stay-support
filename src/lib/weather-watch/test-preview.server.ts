/**
 * Refreshes the one test message already delivered to the Daily Operations group.
 * It only ever edits that message in place: it never sends, so nobody is notified and a
 * missing message is reported, never replaced. Nothing here comes from the browser, and
 * the settings row and the test receipt are read only, never written.
 */
import { TEST_HTML } from "./plan";
import { destinationStillValid, editHtml, telegramCall, type TgCall } from "./telegram.server";

export type TestSettingsRow = {
  chat_id: number | null;
  bot_id: number | null;
  verified_at: string | null;
  test_sent_at: string | null;
  test_message_id: number | null;
};
export type TestReceiptRow = {
  dedupe_key: string;
  kind: string;
  mode: string;
  status: string;
  telegram_message_id: number | null;
};
export type TestPreviewReaders = {
  settings: () => Promise<TestSettingsRow | null>;
  /** Every delivery row recorded for this Telegram message id. */
  receipts: (messageId: number) => Promise<TestReceiptRow[] | null>;
};
export type TestTarget = { chatId: number; botId: number; messageId: number };
type Found = { ok: true; target: TestTarget } | { ok: false; error: string };
const NO_TEST = "There is no delivered test message to refresh.";

/** The saved test message, only when a successful test is on record for this verification. */
export async function findTestTarget(read: TestPreviewReaders): Promise<Found> {
  const s = await read.settings();
  if (!s) return { ok: false, error: "Could not read Weather Watch status." };
  if (s.chat_id == null || s.bot_id == null || !s.verified_at)
    return { ok: false, error: "Verify the bot and group first." };
  if (!s.test_sent_at || s.test_message_id == null) return { ok: false, error: NO_TEST };
  const verified = Date.parse(s.verified_at);
  if (!(Date.parse(s.test_sent_at) >= verified)) return { ok: false, error: NO_TEST };
  const rows = await read.receipts(s.test_message_id);
  if (!rows) return { ok: false, error: "Could not read the test record." };
  const receipt = rows.length === 1 ? rows[0] : undefined;
  if (
    !receipt ||
    receipt.kind !== "test" ||
    receipt.mode !== "test" ||
    receipt.status !== "sent" ||
    receipt.telegram_message_id !== s.test_message_id ||
    !receipt.dedupe_key.startsWith("test:") ||
    Date.parse(receipt.dedupe_key.slice(5)) !== verified
  )
    return { ok: false, error: NO_TEST };
  return {
    ok: true,
    target: { chatId: s.chat_id, botId: s.bot_id, messageId: s.test_message_id },
  };
}

export async function refreshTestPreview(
  read: TestPreviewReaders,
  call: TgCall = telegramCall,
): Promise<{ ok: true; messageId: number } | { ok: false; error: string }> {
  const found = await findTestTarget(read);
  if (!found.ok) return found;
  const { chatId, botId, messageId } = found.target;
  const problem = await destinationStillValid({ chatId, botId }, call);
  if (problem) return { ok: false, error: `${problem} Nothing was changed or sent.` };
  const res = await editHtml(chatId, messageId, TEST_HTML, call);
  if (res.ok) return { ok: true, messageId };
  return {
    ok: false,
    error: res.lost
      ? "The test message is no longer in the group, so it could not be refreshed. Nothing new was sent."
      : res.uncertain
        ? `${res.error}. The test message may or may not have been refreshed. Nothing new was sent.`
        : `${res.error}. The test message was not refreshed. Nothing new was sent.`,
  };
}

type Db = import("@supabase/supabase-js").SupabaseClient;
export const testPreviewReaders = (db: Db): TestPreviewReaders => ({
  settings: async () => {
    const { data, error } = await db
      .from("weather_watch_settings")
      .select("chat_id,bot_id,verified_at,test_sent_at,test_message_id")
      .maybeSingle();
    return error ? null : ((data as TestSettingsRow | null) ?? null);
  },
  receipts: async (messageId) => {
    const { data, error } = await db
      .from("weather_watch_deliveries")
      .select("dedupe_key,kind,mode,status,telegram_message_id")
      .eq("telegram_message_id", messageId)
      .limit(5);
    return error ? null : ((data as TestReceiptRow[] | null) ?? []);
  },
});
