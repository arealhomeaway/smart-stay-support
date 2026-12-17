/**
 * Telegram for ARHA Weather Watch. Uses only this bot's own token
 * (ARHA_WEATHER_TELEGRAM_BOT_TOKEN), read on the server at call time and never logged.
 * The destination is never taken from a request: only the two numeric forms of the
 * Daily Operations group shown by Telegram Web are ever tried, then proven with Telegram.
 */
export const BOT_USERNAME = "ARHAWeatherWatchBot";
export const GROUP_TITLE = "Daily Operations";
/** Telegram Web shows the group as #-2417310347. A supergroup's Bot API id adds the -100 prefix. */
export const CHAT_CANDIDATES: readonly number[] = [-1002417310347, -2417310347];
const TIMEOUT_MS = 10_000;

export type TgResult<T> =
  { ok: true; result: T } | { ok: false; uncertain: boolean; error: string; retryAfter?: number };
export type TgCall = <T>(method: string, body?: Record<string, unknown>) => Promise<TgResult<T>>;
export const botTokenSet = () => Boolean(process.env["ARHA_WEATHER_TELEGRAM_BOT_TOKEN"]);

/** `uncertain` means Telegram may or may not have acted (timeout, network, 5xx). */
export const telegramCall: TgCall = async <T>(
  method: string,
  body?: Record<string, unknown>,
): Promise<TgResult<T>> => {
  const token = process.env["ARHA_WEATHER_TELEGRAM_BOT_TOKEN"];
  if (!token)
    return { ok: false, uncertain: false, error: "The Weather Watch bot token is not saved yet." };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: T;
      description?: string;
      parameters?: { retry_after?: number };
    } | null;
    if (res.ok && json?.ok) return { ok: true, result: json.result as T };
    const retryAfter = json?.parameters?.retry_after;
    return {
      ok: false,
      uncertain: res.status >= 500,
      error: `Telegram answered ${res.status}${json?.description ? `: ${json.description}` : ""}`,
      ...(retryAfter ? { retryAfter } : {}),
    };
  } catch (e) {
    // Never include the error text: a fetch error can carry the request URL, which holds the token.
    return {
      ok: false,
      uncertain: true,
      error:
        e instanceof Error && e.name === "TimeoutError"
          ? "Telegram timed out"
          : "Telegram could not be reached",
    };
  }
};

type Me = { id: number; is_bot: boolean; username?: string };
type Chat = { id: number; type: string; title?: string };
type Member = { status: string };
type Update = {
  my_chat_member?: { chat?: Chat; new_chat_member?: { status?: string; user?: { id?: number } } };
};
export type Destination = {
  chatId: number;
  chatTitle: string;
  chatType: string;
  botId: number;
  botUsername: string;
  memberStatus: string;
  seenJoinUpdate: boolean;
};
const JOINED = new Set(["member", "administrator"]);

/**
 * Proves the bot and the one group before anything is ever sent. Fails closed when the bot
 * is not @ARHAWeatherWatchBot, when no candidate or more than one candidate passes, when the
 * title or type differs, or when a join update points at a different Daily Operations group.
 */
export async function resolveDestination(
  call: TgCall = telegramCall,
): Promise<{ ok: true; destination: Destination } | { ok: false; error: string }> {
  const me = await call<Me>("getMe");
  if (!me.ok) return { ok: false, error: me.error };
  if (!me.result.is_bot || (me.result.username ?? "").toLowerCase() !== BOT_USERNAME.toLowerCase())
    return {
      ok: false,
      error: `This token belongs to a different bot, not @${BOT_USERNAME}. Nothing was saved.`,
    };

  const passed: Destination[] = [];
  for (const chatId of CHAT_CANDIDATES) {
    const chat = await call<Chat>("getChat", { chat_id: chatId });
    if (!chat.ok) {
      if (chat.uncertain) return { ok: false, error: `${chat.error}. Try again.` };
      continue;
    }
    const c = chat.result;
    if (
      c.id !== chatId ||
      (c.title ?? "").trim() !== GROUP_TITLE ||
      (c.type !== "group" && c.type !== "supergroup")
    )
      continue;
    const member = await call<Member>("getChatMember", { chat_id: chatId, user_id: me.result.id });
    if (!member.ok) {
      if (member.uncertain) return { ok: false, error: `${member.error}. Try again.` };
      continue;
    }
    if (!JOINED.has(member.result.status)) continue;
    passed.push({
      chatId,
      chatTitle: GROUP_TITLE,
      chatType: c.type,
      botId: me.result.id,
      botUsername: me.result.username ?? BOT_USERNAME,
      memberStatus: member.result.status,
      seenJoinUpdate: false,
    });
  }
  if (passed.length === 0)
    return {
      ok: false,
      error: `Telegram does not show @${BOT_USERNAME} as a member of the ${GROUP_TITLE} group. Nothing was saved.`,
    };
  if (passed.length > 1)
    return { ok: false, error: `More than one group matched ${GROUP_TITLE}. Nothing was saved.` };
  const destination = passed[0]!;

  // Join updates are extra proof only. A webhook or an empty queue simply leaves this unknown.
  const updates = await call<Update[]>("getUpdates", {
    allowed_updates: ["my_chat_member"],
    timeout: 0,
    limit: 100,
  });
  if (updates.ok) {
    const joins = updates.result
      .map((u) => u.my_chat_member)
      .filter(
        (m) =>
          m?.chat &&
          (m.chat.title ?? "").trim() === GROUP_TITLE &&
          JOINED.has(m.new_chat_member?.status ?? ""),
      );
    if (joins.some((m) => m?.chat?.id !== destination.chatId))
      return {
        ok: false,
        error: `The bot was added to another group named ${GROUP_TITLE}. Nothing was saved.`,
      };
    destination.seenJoinUpdate = joins.length > 0;
  }
  return { ok: true, destination };
}

/** Re-proves the pinned destination right before sending. Any difference stops the send. */
export async function destinationStillValid(
  pinned: { chatId: number; botId: number },
  call: TgCall = telegramCall,
): Promise<string | null> {
  if (!CHAT_CANDIDATES.includes(pinned.chatId))
    return "The saved group is not the Daily Operations group.";
  const fresh = await resolveDestination(call);
  if (!fresh.ok) return fresh.error;
  if (fresh.destination.chatId !== pinned.chatId || fresh.destination.botId !== pinned.botId)
    return "The bot or group no longer matches what was verified.";
  return null;
}

const HTML = { parse_mode: "HTML", link_preview_options: { is_disabled: true } } as const;
/** Sends Telegram HTML with link previews off. `silent` sends without a notification. */
export function sendHtml(
  chatId: number,
  html: string,
  silent = false,
  call: TgCall = telegramCall,
) {
  return call<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text: html,
    ...HTML,
    ...(silent ? { disable_notification: true } : {}),
  });
}
/** `lost` means that message can no longer be edited, so it is left alone for good. */
export type EditResult =
  | { ok: true }
  | { ok: false; lost: boolean; uncertain: boolean; error: string; retryAfter?: number };
/** Edits one of this bot's own messages in place. Telegram never notifies anyone of an edit. */
export async function editHtml(
  chatId: number,
  messageId: number,
  html: string,
  call: TgCall = telegramCall,
): Promise<EditResult> {
  const res = await call<unknown>("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: html,
    ...HTML,
  });
  if (res.ok || /message is not modified/i.test(res.error)) return { ok: true };
  const lost =
    !res.uncertain &&
    /message to edit not found|message can't be edited|MESSAGE_ID_INVALID/i.test(res.error);
  return {
    ok: false,
    lost,
    uncertain: res.uncertain,
    error: res.error,
    ...(res.retryAfter ? { retryAfter: res.retryAfter } : {}),
  };
}

export function sendText(chatId: number, text: string, call: TgCall = telegramCall) {
  return call<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}
