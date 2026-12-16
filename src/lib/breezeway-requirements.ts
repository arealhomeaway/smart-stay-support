/** Client-safe Breezeway checklist-response contracts and privacy helpers. */

export type ResponseStructure =
  | { type: "null" }
  | { type: "string"; content: "withheld" }
  | { type: "number" | "boolean" }
  | { type: "array"; length: number; item?: ResponseStructure }
  | { type: "object"; fields: Record<string, ResponseStructure> }
  | { type: "unsupported" };

/**
 * Describes an untrusted provider response without returning any primitive value.
 * Field names and collection sizes are enough to verify the API contract; answers,
 * question text, codes, guest details and media URLs never leave this helper.
 */
export function responseStructure(value: unknown, depth = 0): ResponseStructure {
  if (value === null) return { type: "null" };
  if (typeof value === "string") return { type: "string", content: "withheld" };
  if (typeof value === "number") return { type: "number" };
  if (typeof value === "boolean") return { type: "boolean" };
  if (depth >= 8) return { type: "unsupported" };
  if (Array.isArray(value)) {
    const items = value.map((item) => responseStructure(item, depth + 1));
    const objectItems = items.filter(
      (item): item is Extract<ResponseStructure, { type: "object" }> => item.type === "object",
    );
    const item =
      objectItems.length === items.length && items.length
        ? {
            type: "object" as const,
            fields: Object.assign({}, ...objectItems.map((entry) => entry.fields)) as Record<
              string,
              ResponseStructure
            >,
          }
        : items[0];
    return {
      type: "array",
      length: value.length,
      ...(item ? { item } : {}),
    };
  }
  if (typeof value === "object") {
    const fields: Record<string, ResponseStructure> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      fields[key] = responseStructure(child, depth + 1);
    }
    return { type: "object", fields };
  }
  return { type: "unsupported" };
}

export type CapturedRequirementPhoto = {
  url: string;
  position: number;
  reportEligible: boolean;
};

export type CapturedRequirement = {
  position: number;
  externalRequirementId: null;
  sectionName: string;
  actionText: string;
  requirementType: string;
  occurrence: number;
  homeElementName: string | null;
  responsePresent: boolean;
  responseText: string | null;
  notePresent: boolean;
  noteText: string | null;
  photoRequired: boolean;
  photos: CapturedRequirementPhoto[];
};

function nullableText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new Error(`Breezeway returned an unexpected ${field}.`);
  return value;
}

function requiredText(value: unknown, field: string): string {
  const text = nullableText(value, field);
  if (!text?.trim()) throw new Error(`Breezeway returned no ${field}.`);
  return text;
}

function httpsPhotoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Report eligibility comes from the authenticated task read, never from the answer URL alone. */
export function reportEligiblePhotoUrls(task: unknown): Set<string> {
  if (!task || typeof task !== "object" || Array.isArray(task)) return new Set();
  const photos = (task as Record<string, unknown>)["photos"];
  if (!Array.isArray(photos)) return new Set();
  const eligible = new Set<string>();
  for (const photo of photos) {
    if (!photo || typeof photo !== "object" || Array.isArray(photo)) continue;
    const row = photo as Record<string, unknown>;
    if (row["include_in_task_report"] !== true) continue;
    const url = [row["url"], row["photo_url"], row["image_url"]].find(
      (value) => typeof value === "string",
    );
    const safeUrl = httpsPhotoUrl(url);
    if (safeUrl) eligible.add(safeUrl);
  }
  return eligible;
}

/**
 * Parses the documented response without dropping malformed or unanswered items.
 * Breezeway supplies no requirement ID, so identity is exact template/section/action/
 * type text plus the occurrence of that exact combination within the checklist.
 */
export function parseRequirementResponse(raw: unknown, templateKey: string): CapturedRequirement[] {
  if (!Array.isArray(raw)) throw new Error("Breezeway returned an unexpected checklist response.");
  const occurrences = new Map<string, number>();
  return raw.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Breezeway returned an unexpected checklist item.");
    }
    const row = entry as Record<string, unknown>;
    const sectionName = requiredText(row["section_name"], "checklist section");
    const actionText = requiredText(row["action"], "checklist action");
    const requirementType = requiredText(row["type_requirement"], "checklist answer type");
    const identity = JSON.stringify([templateKey, sectionName, actionText, requirementType]);
    const occurrence = (occurrences.get(identity) ?? 0) + 1;
    occurrences.set(identity, occurrence);
    const responseText = nullableText(row["response"], "answer");
    const noteText = nullableText(row["note"], "note");
    const rawPhotos = row["photos"];
    if (!Array.isArray(rawPhotos)) throw new Error("Breezeway returned an unexpected photo list.");
    const photos = rawPhotos.map((url, photoIndex) => {
      const safeUrl = httpsPhotoUrl(url);
      if (!safeUrl) throw new Error("Breezeway returned an invalid photo link.");
      return { url: safeUrl, position: photoIndex + 1, reportEligible: false };
    });
    return {
      position: index + 1,
      externalRequirementId: null,
      sectionName,
      actionText,
      requirementType,
      occurrence,
      homeElementName: nullableText(row["home_element_name"], "home area"),
      responsePresent: responseText !== null,
      responseText,
      notePresent: noteText !== null,
      noteText,
      photoRequired: row["photo_required"] === true,
      photos,
    };
  });
}

/** Parses answers with report eligibility supplied by the separate task response. */
export function parseCompletedRequirements(raw: unknown, task: unknown, templateKey: string) {
  const eligible = reportEligiblePhotoUrls(task);
  const parsed = parseRequirementResponse(raw, templateKey);
  return parsed.map((answer) => ({
    ...answer,
    photos: answer.photos.map((photo) => ({ ...photo, reportEligible: eligible.has(photo.url) })),
  }));
}

export function templateKeyForTask(task: unknown, workOrderName: string): string {
  if (task && typeof task === "object" && !Array.isArray(task)) {
    const row = task as Record<string, unknown>;
    const direct = row["template_id"] ?? row["templateId"];
    if (
      (typeof direct === "number" && Number.isFinite(direct)) ||
      (typeof direct === "string" && direct.trim())
    ) {
      return `id:${String(direct)}`;
    }
    const template = row["template"];
    if (template && typeof template === "object" && !Array.isArray(template)) {
      const id = (template as Record<string, unknown>)["id"];
      if ((typeof id === "number" && Number.isFinite(id)) || (typeof id === "string" && id.trim()))
        return `id:${String(id)}`;
    }
  }
  return `name:${workOrderName}`;
}

/** Owner publication fails closed on contact, guest, payment or access-code text. */
export function ownerSafeAnswer(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (/(?:https?:\/\/|www\.)/i.test(text)) return null;
  if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(text)) return null;
  if (/(?:\+?\d[\d\s().-]{7,}\d)/.test(text) && !/^\d+(?:\.\d+)?$/.test(text)) return null;
  if (/(?:\$\s*\d|\b(?:cost|price|charge|invoice|payment|payout)\b)/i.test(text)) return null;
  if (
    /\b(?:guest|reservation|booking|vendor|cleaner|technician|password|passcode|gate\s*code|lock\s*code|pin\s*code)\b/i.test(
      text,
    )
  )
    return null;
  return text.slice(0, 4000);
}
