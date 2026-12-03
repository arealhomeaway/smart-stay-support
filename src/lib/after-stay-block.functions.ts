import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { afterStayBlocks, type StayRow } from "./after-stay-block";
import { formatPropertyLabel } from "./property-label";

/** Staff-only list of upcoming checkouts that need an after-stay block (OwnerRez block SOP). */
export const loadAfterStayBlocks = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { assertStaff } = await import("./vendor.server");
  await assertStaff(context.supabase, context.userId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const to = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 400 * 86400000).toISOString().slice(0, 10);
  const cols = "ownerrez_booking_id,property_id,arrival_on,departure_on,pets,is_block,owner_stay,status,is_test";
  const read = (c: string) => supabaseAdmin.from("arrival_reservations").select(c)
    .eq("is_test", false).not("property_id", "is", null).gte("departure_on", today).lte("arrival_on", to).gte("arrival_on", from);
  // pet_hint arrives with the staged after-stay-pets package; until then pets count alone is used.
  let res = await read(`${cols},pet_hint`);
  if (res.error?.code === "42703") res = await read(cols);
  if (res.error) throw new Error("Could not read bookings.");
  type R = { ownerrez_booking_id: string; property_id: string | null; arrival_on: string; departure_on: string | null; pets: number | null; is_block: boolean; owner_stay: boolean; status: string | null; pet_hint?: boolean | null };
  const rows: StayRow[] = ((res.data ?? []) as unknown as R[]).map((r) => ({ id: r.ownerrez_booking_id, propertyId: r.property_id!, arrival: r.arrival_on, departure: r.departure_on, pets: r.pets, isBlock: r.is_block, ownerStay: r.owner_stay, status: r.status, petHint: r.pet_hint ?? null }));
  const items = afterStayBlocks(rows, today, to);
  const ids = [...new Set(items.map((i) => i.propertyId))];
  const { data: homes } = ids.length ? await supabaseAdmin.from("properties").select("id,name,address_line1,nickname,unit,city,state,postal_code").in("id", ids) : { data: [] };
  const label = new Map((homes ?? []).map((h) => [h.id, formatPropertyLabel(h).primary]));
  return items.map((i) => ({ ...i, home: label.get(i.propertyId) ?? "Home" }));
});
