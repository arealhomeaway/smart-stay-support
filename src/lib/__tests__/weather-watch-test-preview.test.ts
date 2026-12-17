import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import {
  TEST_HTML,
  headsUpParts,
  homeBullet,
  plainText,
  type Incident,
} from "@/lib/weather-watch/plan";
import {
  CHAT_CANDIDATES,
  sendHtml,
  type TgCall,
  type TgResult,
} from "@/lib/weather-watch/telegram.server";
import {
  findTestTarget,
  refreshTestPreview,
  type TestPreviewReaders,
  type TestReceiptRow,
  type TestSettingsRow,
} from "@/lib/weather-watch/test-preview.server";

/* Made-up ids only. No Telegram call is ever made: every call goes to the recorder below. */
const CHAT = CHAT_CANDIDATES[0]!;
const VERIFIED = "2026-12-17T00:55:00+00:00";
const settings = (over: Partial<TestSettingsRow> = {}): TestSettingsRow => ({
  chat_id: CHAT,
  bot_id: 7,
  verified_at: VERIFIED,
  test_sent_at: "2026-12-17T01:00:00+00:00",
  test_message_id: 555,
  ...over,
});
const receipt = (over: Partial<TestReceiptRow> = {}): TestReceiptRow => ({
  dedupe_key: `test:${VERIFIED}`,
  kind: "test",
  mode: "test",
  status: "sent",
  telegram_message_id: 555,
  ...over,
});
const readers = (s: TestSettingsRow | null, rows: TestReceiptRow[] | null): TestPreviewReaders => ({
  settings: async () => s,
  receipts: async () => rows,
});
type Answer = (body?: Record<string, unknown>) => TgResult<unknown>;
function recorder(over: Record<string, Answer> = {}) {
  const calls: { method: string; body?: Record<string, unknown> }[] = [];
  const answers: Record<string, Answer> = {
    getMe: () => ({ ok: true, result: { id: 7, is_bot: true, username: "ARHAWeatherWatchBot" } }),
    getChat: (b) =>
      b?.["chat_id"] === CHAT
        ? { ok: true, result: { id: CHAT, type: "supergroup", title: "Daily Operations" } }
        : { ok: false, uncertain: false, error: "Telegram answered 400: chat not found" },
    getChatMember: () => ({ ok: true, result: { status: "member" } }),
    getUpdates: () => ({ ok: true, result: [] }),
    editMessageText: () => ({ ok: true, result: {} }),
    ...over,
  };
  const call = (async (method: string, body?: Record<string, unknown>) => {
    calls.push(body ? { method, body } : { method });
    const answer = answers[method];
    if (!answer) throw new Error(`Unexpected Telegram method ${method}`);
    return answer(body);
  }) as TgCall;
  const methods = () => calls.map((c) => c.method);
  return { call, calls, methods };
}
const fnSource = readFileSync("src/lib/weather-watch.functions.ts", "utf8");
const block = (name: string) => {
  const start = fnSource.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const next = fnSource.indexOf("\nexport const ", start + 1);
  return fnSource.slice(start, next === -1 ? undefined : next);
};

describe("Weather Watch test preview wording", () => {
  it("is the approved winterization sample in Telegram HTML", () => {
    expect(TEST_HTML).toBe(
      [
        "<b>OKC · Winterization check</b>",
        "<i>Sample only. No action needed.</i>",
        "",
        "<b>31°F</b> expected Thursday morning",
        "",
        "<b>Winterization list · 2 homes</b>",
        "• Sample Oak House · 9 unbooked nights",
        "• Sample Maple House · 12 unbooked nights",
        "",
        "<b>Confirm occupancy · 1 home</b>",
        "• Sample Pine House · calendar hold",
      ].join("\n"),
    );
  });
  it("stays short, plain and clearly made up", () => {
    const seen = plainText(TEST_HTML);
    expect(seen.length < 320).toBe(true);
    expect(seen).not.toMatch(/TEST ONLY|Weather Watch|Market:|Hazard:|Level:|Next action/i);
    expect(seen).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(seen).not.toMatch(/\n\n\n/);
    expect(seen.match(/°F/g)).toHaveLength(1);
    for (const line of seen.split("\n").filter((l) => l.startsWith("• ")))
      expect(line).toMatch(/^• Sample /);
  });
  it("uses the same home line as a real alert", () => {
    const incident: Incident = {
      key: "Test market|freeze",
      market: "Test market",
      category: "freeze",
      level: "watch",
      events: [],
      sources: [],
      forecastOnly: true,
      wfo: null,
      onset: Date.parse("2027-01-11T10:00:00Z"),
      ends: Date.parse("2027-01-11T15:00:00Z"),
      tz: "America/Chicago",
      minF: 31,
      homes: [
        {
          id: "h1",
          label: "Sample Oak House",
          city: "Testville",
          vacancy: { status: "vacant", nights: 9, open: false },
        },
      ],
      warningHomes: [],
    } as unknown as Incident;
    const real = headsUpParts(incident).join("\n");
    expect(real).toContain(homeBullet("Sample Oak House", " · 9 nights"));
    expect(TEST_HTML).toContain(homeBullet("Sample Oak House", " · 9 unbooked nights"));
    expect(homeBullet("A <b> & Co")).toBe("• A &lt;b&gt; &amp; Co");
  });
});

describe("Weather Watch first test send", () => {
  it("sends the sample as HTML with previews off", async () => {
    const t = recorder({ sendMessage: () => ({ ok: true, result: { message_id: 1 } }) });
    await sendHtml(CHAT, TEST_HTML, false, t.call);
    expect(t.calls).toEqual([
      {
        method: "sendMessage",
        body: {
          chat_id: CHAT,
          text: TEST_HTML,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        },
      },
    ]);
  });
  it("the Admin test action records and sends that HTML, never plain text", () => {
    const send = block("sendWeatherWatchTest");
    expect(send).toContain("const db = await adminDb(context);");
    expect(send).toContain("_body: TEST_HTML,");
    expect(send).toContain("await sendHtml(s.chat_id as number, TEST_HTML)");
    expect(send).toContain("destinationStillValid(");
    expect(fnSource).not.toMatch(/sendText|TEST_TEXT/);
  });
});

describe("Weather Watch refresh test preview", () => {
  it("is Admin only and takes nothing from the browser", () => {
    const refresh = block("refreshWeatherWatchTestPreview");
    expect(refresh).toContain(".middleware([requireSupabaseAuth])");
    expect(refresh.indexOf("await adminDb(context)")).toBeGreaterThan(-1);
    expect(refresh.indexOf("await adminDb(context)") < refresh.indexOf("refreshTestPreview(")).toBe(
      true,
    );
    expect(refresh).not.toMatch(/inputValidator|\bdata\b/);
    expect(refresh).not.toMatch(
      /\.update\(|\.rpc\(|weather_watch_settings|weather_watch_deliveries/,
    );
    const helper = readFileSync("src/lib/weather-watch/test-preview.server.ts", "utf8");
    expect(helper).not.toMatch(
      /sendHtml|sendText|sendMessage|\.update\(|\.insert\(|\.upsert\(|\.delete\(|\.rpc\(/,
    );
  });
  it("edits only the saved test message, silently, after proving the group again", async () => {
    const t = recorder();
    const r = await refreshTestPreview(readers(settings(), [receipt()]), t.call);
    expect(r).toEqual({ ok: true, messageId: 555 });
    expect(
      t
        .methods()
        .filter(
          (m) => m !== "getMe" && m !== "getChat" && m !== "getChatMember" && m !== "getUpdates",
        ),
    ).toEqual(["editMessageText"]);
    expect(t.methods().indexOf("getChatMember") < t.methods().indexOf("editMessageText")).toBe(
      true,
    );
    expect(t.calls.at(-1)).toEqual({
      method: "editMessageText",
      body: {
        chat_id: CHAT,
        message_id: 555,
        text: TEST_HTML,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      },
    });
  });
  it("treats an unchanged message as done", async () => {
    const t = recorder({
      editMessageText: () => ({
        ok: false,
        uncertain: false,
        error: "Telegram answered 400: Bad Request: message is not modified",
      }),
    });
    expect(await refreshTestPreview(readers(settings(), [receipt()]), t.call)).toEqual({
      ok: true,
      messageId: 555,
    });
    expect(t.methods()).not.toContain("sendMessage");
  });
  const failures: [string, string, boolean, RegExp][] = [
    [
      "deleted",
      "Telegram answered 400: Bad Request: message to edit not found",
      false,
      /no longer in the group/,
    ],
    ["refused", "Telegram answered 403: Forbidden: bot was kicked", false, /was not refreshed/],
    ["timed out", "Telegram timed out", true, /may or may not/],
  ];
  for (const [name, error, uncertain, words] of failures)
    it(`a ${name} target reports the problem and never posts a replacement`, async () => {
      const t = recorder({ editMessageText: () => ({ ok: false, uncertain, error }) });
      const r = await refreshTestPreview(readers(settings(), [receipt()]), t.call);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toMatch(words);
        expect(r.error).toContain("Nothing new was sent.");
      }
      expect(t.methods().filter((m) => m === "editMessageText")).toHaveLength(1);
      expect(t.methods()).not.toContain("sendMessage");
    });
  it("stops before any edit when the bot or group no longer proves out", async () => {
    const t = recorder({ getChatMember: () => ({ ok: true, result: { status: "left" } }) });
    const r = await refreshTestPreview(readers(settings(), [receipt()]), t.call);
    expect(r.ok).toBe(false);
    expect(t.methods()).not.toContain("editMessageText");
    expect(t.methods()).not.toContain("sendMessage");
    const other = recorder();
    expect(
      (await refreshTestPreview(readers(settings({ bot_id: 8 }), [receipt()]), other.call)).ok,
    ).toBe(false);
    expect(other.methods()).not.toContain("editMessageText");
  });
  const noTarget: [string, TestSettingsRow | null, TestReceiptRow[] | null][] = [
    ["no settings", null, [receipt()]],
    ["not verified", settings({ verified_at: null }), [receipt()]],
    ["no test sent", settings({ test_sent_at: null }), [receipt()]],
    ["no saved message", settings({ test_message_id: null }), [receipt()]],
    [
      "a test older than the verification",
      settings({ test_sent_at: "2026-12-16T00:00:00+00:00" }),
      [receipt()],
    ],
    ["no receipt", settings(), []],
    ["an unreadable receipt", settings(), null],
    ["a failed receipt", settings(), [receipt({ status: "failed" })]],
    ["an unknown-result receipt", settings(), [receipt({ status: "uncertain" })]],
    ["a real alert receipt", settings(), [receipt({ kind: "heads_up", mode: "live" })]],
    [
      "a receipt from another verification",
      settings(),
      [receipt({ dedupe_key: "test:2026-12-01T00:00:00+00:00" })],
    ],
    ["a receipt for another message", settings(), [receipt({ telegram_message_id: 556 })]],
    ["two receipts for the message", settings(), [receipt(), receipt()]],
  ];
  for (const [name, s, rows] of noTarget)
    it(`with ${name} there is no target and Telegram is never called`, async () => {
      const t = recorder();
      expect((await findTestTarget(readers(s, rows))).ok).toBe(false);
      expect((await refreshTestPreview(readers(s, rows), t.call)).ok).toBe(false);
      expect(t.calls).toEqual([]);
    });
  it("accepts the receipt when the saved times are the same moment written two ways", async () => {
    const found = await findTestTarget(
      readers(settings(), [receipt({ dedupe_key: "test:2026-12-17T00:55:00.000Z" })]),
    );
    expect(found).toEqual({ ok: true, target: { chatId: CHAT, botId: 7, messageId: 555 } });
  });
  it("only reads: the sending switch, verification, test time and receipt are never written", async () => {
    const s = settings(),
      row = receipt();
    const before = JSON.stringify([s, row]);
    let reads = 0;
    const read: TestPreviewReaders = {
      settings: async () => (reads++, s),
      receipts: async () => (reads++, [row]),
    };
    expect(Object.keys(read).sort()).toEqual(["receipts", "settings"]);
    await refreshTestPreview(read, recorder().call);
    expect(reads).toBe(2);
    expect(JSON.stringify([s, row])).toBe(before);
  });
  it("the button shows only for an existing proven test", () => {
    const panel = readFileSync("src/components/WeatherWatchPanel.tsx", "utf8");
    expect(panel).toContain("{d.canRefreshTest && (");
    expect(panel).toContain("Refresh test preview");
    expect(block("loadWeatherWatch")).toContain("canRefreshTest: testTarget.ok,");
  });
});
