/**
 * My Tasks home filters (help ticket #87): filter Tasks by fields from the Onboarding Home database.
 * Pure rules; the page reads each home's live project and nothing here writes.
 */
export type HomeFilterKey = "projectStatus" | "ownerType" | "area" | "pma" | "pm" | "stager";
export type HomeFilters = Record<HomeFilterKey, string[]> & { closeFrom: string; closeTo: string };

export const HOME_FILTER_LABELS: Record<HomeFilterKey, string> = {
  projectStatus: "Project status",
  ownerType: "Owner type",
  area: "Area",
  pma: "PMA status",
  pm: "Project Manager",
  stager: "Stager",
};
export const HOME_FILTER_KEYS = Object.keys(HOME_FILTER_LABELS) as HomeFilterKey[];
export const HOME_FILTERS_EMPTY: HomeFilters = {
  projectStatus: [], ownerType: [], area: [], pma: [], pm: [], stager: [], closeFrom: "", closeTo: "",
};
/** The value used when a home has no entry for a field. */
export const NOT_SET = "__not_set";

export type HomeFacts = {
  property_id: string;
  project_status?: string | null;
  owner_type?: string | null;
  greater_area?: string | null;
  market?: string | null;
  pma_status?: string | null;
  project_manager?: string | null;
  staging_provider?: string | null;
  planned_closing_on?: string | null;
};

const clean = (v: string | null | undefined) => (v ?? "").trim();

export function homeValue(h: HomeFacts | undefined, key: HomeFilterKey): string {
  if (!h) return NOT_SET;
  const v =
    key === "projectStatus" ? clean(h.project_status)
    : key === "ownerType" ? clean(h.owner_type)
    : key === "area" ? clean(h.greater_area) || clean(h.market)
    : key === "pma" ? clean(h.pma_status)
    : key === "pm" ? clean(h.project_manager)
    : clean(h.staging_provider);
  return v || NOT_SET;
}

/** Choices for each field, from the homes in view, sorted, with Not set last when present. */
export function homeFilterOptions(homes: readonly HomeFacts[]): Record<HomeFilterKey, string[]> {
  const out = {} as Record<HomeFilterKey, string[]>;
  for (const k of HOME_FILTER_KEYS) {
    const vals = [...new Set(homes.map((h) => homeValue(h, k)))];
    const set = vals.filter((v) => v !== NOT_SET).sort((a, b) => a.localeCompare(b));
    out[k] = vals.includes(NOT_SET) ? [...set, NOT_SET] : set;
  }
  return out;
}

/** True when the home passes every picked field (choices within a field are any-of). */
export function matchesHomeFilters(h: HomeFacts | undefined, f: HomeFilters): boolean {
  for (const k of HOME_FILTER_KEYS) {
    if (f[k].length && !f[k].includes(homeValue(h, k))) return false;
  }
  if (f.closeFrom || f.closeTo) {
    const d = h?.planned_closing_on ?? "";
    if (!d) return false;
    if (f.closeFrom && d < f.closeFrom) return false;
    if (f.closeTo && d > f.closeTo) return false;
  }
  return true;
}

export function homeFilterCount(f: HomeFilters): number {
  return HOME_FILTER_KEYS.filter((k) => f[k].length > 0).length + (f.closeFrom || f.closeTo ? 1 : 0);
}

export function parseHomeFilters(raw: unknown): HomeFilters {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 120))].slice(0, 50) : [];
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const out = { ...HOME_FILTERS_EMPTY };
  for (const k of HOME_FILTER_KEYS) out[k] = list(r[k]);
  out.closeFrom = date(r["closeFrom"]);
  out.closeTo = date(r["closeTo"]);
  return out;
}
