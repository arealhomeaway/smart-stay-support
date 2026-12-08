import { afterEach, describe, expect, it } from "bun:test";
import { createFakeIntakeDb, installFakeMailbox, type FakeMessage } from "./fakeIntakeDb";
import { handleNotifications } from "@/lib/email-intake.server";
import { CREATE_TICKET_TAG, DIRECT_BOOKING_TAG } from "@/lib/mail-categories";

const start = "2026-11-16T14:00:00Z";
let mailbox: ReturnType<typeof installFakeMailbox> | null = null;
afterEach(() => { mailbox?.restore(); mailbox = null; });

function moved(id: string, categories = [CREATE_TICKET_TAG]): FakeMessage {
  return { id, internetMessageId: `<${id}@example.com>`, conversationId: `thread-${id}`,
    subject: "Guest needs help", receivedDateTime: "2026-11-16T14:05:00Z", categories,
    from: { emailAddress: { address: "guest@example.com" } },
    body: { content: "The AC is not cooling.", contentType: "text" }, hasAttachments: false };
}

describe("Outlook moved-message notification recovery", () => {
  it("creates exactly one ticket immediately when the notification id no longer resolves", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(true, start);
    mailbox = installFakeMailbox([moved("new-folder-id")]);
    await handleNotifications(fake.db, ["old-folder-id", "another-old-id"]);
    expect(fake.rows("tickets")).toHaveLength(1);
    expect(fake.rows("integration_events").filter(r => r["operation"] === "sweep_run")).toHaveLength(1);
    await handleNotifications(fake.db, ["old-folder-id"]);
    expect(fake.rows("tickets")).toHaveLength(1);
  });

  it("recovers a moved Direct Booking email through the same canonical intake path", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(true, start);
    mailbox = installFakeMailbox([moved("moved-lead", [DIRECT_BOOKING_TAG])]);
    await handleNotifications(fake.db, ["stale-lead-id"], { fetchMessage: async () => null });
    expect(fake.rows("leads")).toHaveLength(1);
    expect(fake.rows("tickets")).toHaveLength(0);
  });

  it("does no recovery or provider work when intake is off", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(false, start);
    mailbox = installFakeMailbox([moved("disabled")]);
    let fetched = 0;
    const result = await handleNotifications(fake.db, ["old"], { fetchMessage: async () => { fetched++; return null; } });
    expect(result.refused).toBe(true); expect(fetched).toBe(0);
    expect(mailbox.graphCalls()).toHaveLength(0); expect(fake.rows("tickets")).toHaveLength(0);
  });

  it("does not import mail before the activation line during recovery", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(true, start);
    mailbox = installFakeMailbox([{ ...moved("old-mail"), receivedDateTime: "2026-11-16T13:00:00Z" }], { honourTime: false });
    await handleNotifications(fake.db, ["stale"], { fetchMessage: async () => null });
    expect(fake.rows("tickets")).toHaveLength(0);
    expect(fake.rows("leads")).toHaveLength(0);
  });

  it("recovers when reading the notification throws instead of silently acknowledging it", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(true, start);
    mailbox = installFakeMailbox([moved("retry-id")]);
    await handleNotifications(fake.db, ["failed-id"], { fetchMessage: async () => { throw new Error("Temporary read failure"); } });
    expect(fake.rows("tickets")).toHaveLength(1);
  });

  it("fails the notification for provider retry when recovery cannot read Outlook", async () => {
    const fake = createFakeIntakeDb(); fake.setSwitch(true, start);
    mailbox = installFakeMailbox([]);
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: "Temporarily unavailable" }), { status: 503 })) as typeof fetch;
    await expect(handleNotifications(fake.db, ["unreadable"])).rejects.toThrow("Mail provider [503]");
    expect(fake.rows("tickets")).toHaveLength(0);
    expect(fake.rows("integration_events").find(r => r["operation"] === "sweep_run")?.["status"]).toBe("error");
  });
});