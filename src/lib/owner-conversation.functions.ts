import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingDbObject } from "@/lib/ao-ui";
import type { ConversationMessage } from "./owner-conversation";

const idOnly = (d: unknown) => z.object({ id: z.string().uuid() }).parse(d);

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

/** Messages for one request. RLS limits this to staff or the enrolled homeowner. */
export const readOwnerConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(idOnly)
  .handler(async ({ context, data }) => {
    const res = await context.supabase
      .from("owner_request_messages")
      .select("id, author_type, author_name, body, event, request_kind, created_at, attachment_document_ids")
      .eq("work_item_id", data.id)
      .order("created_at", { ascending: true });
    // Code can ship before the additive message column. Existing conversations keep working.
    if (res.error && isMissingDbObject(res.error)) {
      const old = await context.supabase
        .from("owner_request_messages")
        .select("id, author_type, author_name, body, event, request_kind, created_at")
        .eq("work_item_id", data.id)
        .order("created_at", { ascending: true });
      fail(old.error);
      return (old.data ?? []) as ConversationMessage[];
    }
    fail(res.error);
    const rows = (res.data ?? []) as unknown as (Omit<ConversationMessage, "attachments"> & { attachment_document_ids?: string[] | null })[];
    const ids = [...new Set(rows.flatMap((m) => m.attachment_document_ids ?? []))];
    const names = new Map<string, string>();
    if (ids.length) {
      // The caller already read these exact message IDs under their own permissions.
      // Only public display names are resolved, never storage paths or other records.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const docs = await supabaseAdmin.from("documents").select("id, title, original_filename").in("id", ids);
      fail(docs.error);
      for (const d of docs.data ?? []) names.set(d.id, d.title || d.original_filename || "File");
    }
    return rows.map((m) => ({
      id: m.id,
      author_type: m.author_type,
      author_name: m.author_name,
      body: m.body,
      event: m.event,
      request_kind: m.request_kind ?? null,
      created_at: m.created_at,
      attachments: (m.attachment_document_ids ?? []).map((document_id) => ({ document_id, name: names.get(document_id) ?? "File" })),
    })) satisfies ConversationMessage[];
  });

export const postOwnerConversationMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), body: z.string().trim().min(1, "Type a message before sending.").max(5000) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    fail((await context.supabase.rpc("post_owner_request_message", { _id: data.id, _body: data.body })).error);
    return { ok: true as const };
  });

/** Staff: explicitly ask the homeowner for fresh feedback or a new decision. */
export const requestOwnerResponse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      body: z.string().trim().min(1, "Explain what you are asking the homeowner.").max(5000),
      kind: z.enum(["feedback", "decision"]),
    }).parse(d),
  )
  .handler(async ({ context, data }) => {
    fail((await context.supabase.rpc("request_owner_response", { _id: data.id, _body: data.body, _kind: data.kind })).error);
    return { ok: true as const };
  });

export const resolveOwnerRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(idOnly)
  .handler(async ({ context, data }) => {
    fail((await context.supabase.rpc("resolve_owner_request", { _id: data.id })).error);
    return { ok: true as const };
  });

export const reopenOwnerRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(idOnly)
  .handler(async ({ context, data }) => {
    fail((await context.supabase.rpc("reopen_owner_request", { _id: data.id })).error);
    return { ok: true as const };
  });
