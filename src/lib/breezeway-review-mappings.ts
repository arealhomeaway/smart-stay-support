import { HOME_PROFILE_SECTIONS, type ProfileItem } from "./home-profile";

export type RequirementFingerprint = {
  templateKey: string;
  sectionName: string;
  actionText: string;
  requirementType: string;
  occurrence: number;
};

export type MappingRequirement = RequirementFingerprint & {
  answerCount: number;
  latestCapturedAt: string;
};

export type RequirementMapping = {
  id: string;
  lineageId: string;
  version: number;
  fingerprint: RequirementFingerprint;
  destinationItemKey: string;
  ownerVisible: boolean;
  current: boolean;
};

export type MappingCatalogGroup = {
  id: string;
  title: string;
  items: { key: string; label: string; shape: string }[];
};

/** Protected authority, encrypted codes, links and computed fields are never mappable. */
const EXCLUDED_ITEMS = new Set(["instant_book", "yale_live", "tier"]);

export function mappableProfileItems(): {
  section: string;
  sectionTitle: string;
  item: ProfileItem;
}[] {
  return HOME_PROFILE_SECTIONS.flatMap((section) =>
    section.items
      .filter(
        (item) =>
          !EXCLUDED_ITEMS.has(item.key) && (item.src.kind === "column" || item.src.kind === "json"),
      )
      .map((item) => ({ section: section.id, sectionTitle: section.title, item })),
  );
}

export function mappingCatalog(): MappingCatalogGroup[] {
  const grouped = new Map<string, MappingCatalogGroup>();
  for (const row of mappableProfileItems()) {
    const group = grouped.get(row.section) ?? {
      id: row.section,
      title: row.sectionTitle,
      items: [],
    };
    if (row.item.src.kind !== "column" && row.item.src.kind !== "json") continue;
    group.items.push({ key: row.item.key, label: row.item.label, shape: row.item.src.shape });
    grouped.set(row.section, group);
  }
  return [...grouped.values()];
}

export function profileItem(key: string) {
  return mappableProfileItems().find((row) => row.item.key === key) ?? null;
}

export function sameFingerprint(a: RequirementFingerprint, b: RequirementFingerprint) {
  return (
    a.templateKey === b.templateKey &&
    a.sectionName === b.sectionName &&
    a.actionText === b.actionText &&
    a.requirementType === b.requirementType &&
    a.occurrence === b.occurrence
  );
}

export type ProfileChange = {
  key: string;
  label: string;
  target: "column" | "json";
  column: string;
  path: string[];
  value: string | number | boolean | string[] | null;
};

/** Converts a captured answer using the existing Home Profile field's own type. */
export function profileChangeFor(
  destinationItemKey: string,
  response: string | null,
): ProfileChange {
  const row = profileItem(destinationItemKey);
  if (!row) throw new Error("That property field is not available for checklist mapping.");
  const source = row.item.src;
  if (source.kind !== "column" && source.kind !== "json")
    throw new Error("That property field is protected.");
  let value: ProfileChange["value"] = response;
  if (response !== null && source.shape === "number") {
    const parsed = Number(response.trim());
    if (!Number.isFinite(parsed)) throw new Error(`${row.item.label} needs a number.`);
    value = parsed;
  } else if (response !== null && source.shape === "boolean") {
    const normalized = response.trim().toLowerCase();
    if (["yes", "true", "1"].includes(normalized)) value = true;
    else if (["no", "false", "0"].includes(normalized)) value = false;
    else throw new Error(`${row.item.label} needs Yes or No.`);
  } else if (response !== null && source.shape === "date") {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(response.trim()) ||
      Number.isNaN(Date.parse(`${response.trim()}T00:00:00Z`))
    ) {
      throw new Error(`${row.item.label} needs a date.`);
    }
    value = response.trim();
  } else if (response !== null && source.shape === "list") {
    value = response
      .split(/[\n,]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return {
    key: row.item.key,
    label: row.item.label,
    target: source.kind,
    column: source.column,
    path: source.kind === "json" ? source.path : [],
    value,
  };
}
