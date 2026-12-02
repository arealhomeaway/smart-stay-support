/**
 * Budget & Invoices figures on the onboarding project (Help Tickets #53, #64), in the spec's order.
 * Invoice status is the existing choice field and sits ninth. Saves go through the existing project save.
 */
export const BUDGET_FACTS = [
  { key: "dfy_furnishing_estimate", label: "DFY furnishing estimate", kind: "money" },
  { key: "dfy_make_ready_estimate", label: "DFY make ready estimate", kind: "money" },
  { key: "budget_link", label: "Onboarding budget link", kind: "link" },
  { key: "estimated_margin", label: "Estimated margin", kind: "money" },
  { key: "total_furnishing", label: "Total furnishing", kind: "money" },
  { key: "total_repair_estimate", label: "Total repair estimate", kind: "money" },
  { key: "houzz_estimate_link", label: "Signed Houzz estimate link", kind: "link" },
  { key: "furnishing_change", label: "Change on furnishing", kind: "money" },
  { key: "first_invoice_amount", label: "First invoice amount", kind: "money" },
  { key: "second_invoice_amount", label: "Second invoice amount", kind: "money" },
  { key: "third_invoice_amount", label: "Third invoice amount", kind: "money" },
  { key: "final_repair_cost", label: "Final repair cost", kind: "money" },
] as const;
export type BudgetFactKey = (typeof BUDGET_FACTS)[number]["key"];
export type BudgetFacts = Partial<Record<BudgetFactKey, string | null>>;

/** Cleans a typed amount ("$18,500.50" to "18500.50"); null when blank; throws words when not an amount. */
export function cleanAmount(input: string): string | null {
  const t = input.trim().replace(/[$,\s]/g, "");
  if (!t) return null;
  if (!/^-?\d{1,10}(\.\d{1,2})?$/.test(t)) throw new Error("Enter an amount, like 18500 or 18,500.50.");
  return t;
}

export function cleanLink(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  if (!/^https?:\/\/\S+$/i.test(t) || t.length > 2000) throw new Error("Enter a web link starting with https://");
  return t;
}

export function showAmount(v: string | number | null | undefined): string {
  if (v == null || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("en-US", { style: "currency", currency: "USD" }) : String(v);
}
