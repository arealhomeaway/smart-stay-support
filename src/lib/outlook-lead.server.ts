/**
 * Email → Lead (server-only).
 *
 * An Outlook rule or a coordinator marks a message "Resolve: direct booking"
 * and it becomes a row in the existing Tenant Lead workflow — same stages,
 * same derived follow-up engine, same screens. There is no second lead
 * pipeline for Outlook; only the provenance differs.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { deriveLeadFromEmail, type OutlookSource } from "./outlook-email";
import { isMissingColumn } from "./direct-bookings";
import { findPortalLink } from "./portal-requests";

type Db = SupabaseClient<Database>;
type LeadSource = Database["public"]["Enums"]["lead_source"];

const KNOWN_SOURCES: LeadSource[] = [
  "insurance",
  "relocation",
  "corporate",
  "direct",
  "referral",
  "realtor",
  "website",
  "phone",
  "email",
  "social",
  "other",
];

export type LeadIntakeResult = { leadId: string; contactName: string; source: LeadSource };

export async function createLeadFromEmail(
  db: Db,
  input: {
    subject: string;
    body: string;
    source: OutlookSource;
    isTest?: boolean;
    /** Omitted preserves Direct Booking intake; null selects Operations Leads. */
    kind?: "direct_booking" | null;
    /** The message exactly as received (often HTML), read only for the partner portal link. */
    raw?: { content?: string | null; contentType?: string | null };
  },
): Promise<LeadIntakeResult> {
  // A [RESOLVE TEST] email from an ARHA address: the existing demo marking,
  // plus email_test so the request shows a Test chip and its alerts say Test.
  const isTest = input.isTest === true;
  const derived = deriveLeadFromEmail({
    subject: input.subject,
    body: input.body,
    fromName: input.source.fromName,
    fromAddress: input.source.fromAddress,
  });

  // A source we could not read from the email is recorded as "email" and
  // flagged, so the coordinator sets the real one rather than the record
  // silently claiming a channel it never came from.
  const confident = derived.source && (KNOWN_SOURCES as string[]).includes(derived.source);
  const source = (confident ? derived.source : "email") as LeadSource;

  // Reuse ticket coverage routing for the Operations lead's authorized owner.
  // Direct Booking ownership and its approval workflow remain untouched.
  let operationsOwner: string | null = null;
  if (input.kind === null) {
    const routing = await db.rpc('coordinator_for', { _team: 'guest_experience', _at: new Date().toISOString() });
    if (routing.error) throw new Error('The lead owner could not be found. Intake will retry.');
    operationsOwner = routing.data?.[0]?.user_id ?? null;
    if (!operationsOwner) throw new Error('No Operations lead owner is available. Intake will retry.');
  }

  const row = {
      contact_name: derived.contact_name,
      email: derived.email,
      phone: derived.phone,
      company: derived.company,
      preferred_channel: "email",
      ...(input.kind === null ? { assigned_to: operationsOwner } : {}),
      source,
      source_detail: {
        origin: "outlook",
        ...(input.kind === null ? { system: "outlook" } : {}),
        source_confirmed: Boolean(confident),
        mailbox: input.source.mailbox,
        message_id: input.source.messageId,
        internet_message_id: input.source.internetMessageId,
        conversation_id: input.source.conversationId,
        subject: input.source.subject,
        from_name: input.source.fromName,
        from_address: input.source.fromAddress,
        to_recipients: input.source.toRecipients,
        received_at: input.source.receivedAt,
        web_link: input.source.webLink,
        has_attachments: input.source.hasAttachments,
        attachments: input.source.attachments,
        ...(isTest ? { email_test: true } : {}),
      },
      stage: "new",
      requirements: derived.requirements,
      notes: derived.notes,
      ...(isTest ? { is_demo: true } : {}),
  };
  // The partner's request link, from the link addresses in the HTML (a button
  // such as View Details) as well as the text. Only a listed partner host is kept.
  const portalLink = findPortalLink({ content: input.raw?.content, contentType: input.raw?.contentType, text: input.body });
  // Every tagged partner email is now a Direct Booking request. Until the
  // staged Direct Bookings columns are applied, the old lead row is written
  // exactly as before so intake never stops.
  const request = { ...row, kind: input.kind === null ? null : "direct_booking", subject: input.source.subject };
  let result = await db
    .from("leads")
    .insert((portalLink ? { ...request, portal_link: portalLink } : request) as never)
    .select("id, contact_name, source")
    .single();
  if (portalLink && result.error && isMissingColumn(result.error)) {
    result = await db.from("leads").insert(request as never).select("id, contact_name, source").single();
  }
  if (result.error && isMissingColumn(result.error)) {
    result = await db.from("leads").insert(row as never).select("id, contact_name, source").single();
  }
  const { data, error } = result;
  if (error || !data) throw new Error(error?.message ?? "The request could not be saved.");

  await db.from("lead_activity").insert({
    lead_id: data.id,
    channel: "email",
    outcome: "Created from Outlook",
    note: [`Created from an Outlook email: ${input.source.subject}`, input.body.slice(0, 3000)]
      .filter(Boolean)
      .join("\n\n"),
    to_stage: "new",
    occurred_at: input.source.receivedAt ?? new Date().toISOString(),
  });

  return { leadId: data.id, contactName: data.contact_name ?? derived.contact_name, source: data.source as LeadSource };
}
