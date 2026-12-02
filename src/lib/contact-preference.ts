/** Optional work contact preference on a team profile (Help Ticket #48). */
export const CONTACT_METHODS = [
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number]["value"];

export function cleanContactMethod(value: unknown): ContactMethod | null {
  if (value == null || value === "") return null;
  if (value === "email" || value === "phone") return value;
  throw new Error("Choose Email or Phone.");
}

export function contactMethodLabel(value: ContactMethod | null | undefined): string | null {
  return CONTACT_METHODS.find((method) => method.value === value)?.label ?? null;
}
