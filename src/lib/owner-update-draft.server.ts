import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { parseOwnerUpdateDraft, workIsDone, type OwnerUpdateDraft } from "./owner-update-draft";

const INSTRUCTIONS = `You write short homeowner updates for A Real Home Away, a property manager that co-hosts the owner's home.
Write three plain parts from the staff notes: what the issue was, what work was done, how it turned out.
Rules: warm, plain words, short sentences. Never include guest names or contact details, door codes, passwords, lockbox or wifi details, staff names, internal notes about people, prices you are unsure of, or pay dates. Do not invent facts; if the outcome is unknown, say the work is finished and we will share anything further. No dashes used as punctuation, no emoji.
Each of issue and workPerformed must be at least 10 characters.`;

type Gathered = { done: boolean; text: string; images: string[] };

export async function gatherTicketWork(db: SupabaseClient<Database>, ticketId: string): Promise<Gathered> {
  const ticket = await db
    .from("tickets")
    .select("title, description, category, status, reported_at, resolved_at, resolution_notes")
    .eq("id", ticketId)
    .single();
  if (ticket.error) throw ticket.error;
  const [notes, orders] = await Promise.all([
    db.from("ticket_activity").select("kind, body, created_at").eq("ticket_id", ticketId).order("created_at").limit(60),
    db
      .from("breezeway_work_orders")
      .select("id, name, description, reported_issue, status, finished_at")
      .eq("linked_ticket_id", ticketId),
  ]);
  if (notes.error) throw notes.error;
  if (orders.error) throw orders.error;
  const orderIds = orders.data.map((o) => o.id);
  const [comments, photos] = orderIds.length
    ? await Promise.all([
        db.from("breezeway_work_order_comments").select("body, commented_at").in("work_order_id", orderIds).order("commented_at").limit(40),
        db.from("breezeway_work_order_photos").select("url, caption").in("work_order_id", orderIds).limit(20),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (comments.error) throw comments.error;
  if (photos.error) throw photos.error;
  const t = ticket.data;
  const lines = [
    `Ticket: ${t.title} (${t.category}), status ${t.status}, reported ${t.reported_at}${t.resolved_at ? `, resolved ${t.resolved_at}` : ""}.`,
    t.description ? `Description: ${t.description}` : "",
    t.resolution_notes ? `Resolution notes: ${t.resolution_notes}` : "",
    ...notes.data.filter((n) => n.body?.trim()).map((n) => `Note (${n.kind}): ${n.body}`),
    ...orders.data.map(
      (o) => `Breezeway work order: ${o.name ?? ""} ${o.reported_issue ?? ""} ${o.description ?? ""} status ${o.status ?? ""}${o.finished_at ? `, finished ${o.finished_at}` : ""}`,
    ),
    ...comments.data.filter((c) => c.body?.trim()).map((c) => `Breezeway completion note: ${c.body}`),
    ...photos.data.filter((p) => p.caption?.trim()).map((p) => `Photo caption: ${p.caption}`),
  ].filter(Boolean);
  return {
    done: workIsDone(t.status, orders.data.some((o) => Boolean(o.finished_at))),
    text: lines.join("\n").slice(0, 20000),
    images: photos.data.map((p) => p.url).filter((u): u is string => Boolean(u?.startsWith("https://"))).slice(0, 4),
  };
}

async function askModel(text: string, images: string[]): Promise<string> {
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    instructions: INSTRUCTIONS,
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: `Staff notes and Breezeway records:\n${text}` },
          ...images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "low" as const })),
        ],
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "owner_update",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["issue", "workPerformed", "outcome"],
          properties: {
            issue: { type: "string" },
            workPerformed: { type: "string" },
            outcome: { type: "string" },
          },
        },
      },
    },
  });
  let out = "";
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") out += event.delta;
  }
  return out;
}

/** Returns a draft, or null when the AI could not write one; the coordinator then writes it by hand. */
export async function draftOwnerUpdate(gathered: Gathered): Promise<OwnerUpdateDraft | null> {
  try {
    return parseOwnerUpdateDraft(await askModel(gathered.text, gathered.images));
  } catch (error) {
    // A photo link the AI cannot open must not block the draft: try once more with text only.
    if (error instanceof GatewayError && error.code === "request_rejected" && gathered.images.length) {
      try {
        return parseOwnerUpdateDraft(await askModel(gathered.text, []));
      } catch (retry) {
        console.error("owner update draft failed", retry);
        return null;
      }
    }
    console.error("owner update draft failed", error);
    return null;
  }
}
