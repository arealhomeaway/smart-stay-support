/** #45: the three Exhibit D choices. The database decides what each one does (set_exhibit_d_option). */
export const EXHIBIT_D_OPTIONS = [
  { value: "1", label: "Option 1: ARHA Manage / Owner Pay" },
  { value: "2", label: "Option 2: ARHA Manage / ARHA Pay" },
  { value: "3", label: "Option 3: Owner Pay / Owner Manage" },
] as const;
export type ExhibitDOption = (typeof EXHIBIT_D_OPTIONS)[number]["value"];

export function exhibitDLabel(v: string | null | undefined): string | null {
  return EXHIBIT_D_OPTIONS.find((o) => o.value === v)?.label ?? null;
}

export const EXHIBIT_D_FEE_REMINDER = "Option 2: check the $49 utility fee.";

/** The matrix step shows the fee reminder only for Option 2. */
export function matrixReminder(option: string | null | undefined): string | null {
  return option === "2" ? EXHIBIT_D_FEE_REMINDER : null;
}
