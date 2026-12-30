import { readAllRows } from "./read-all-rows";
import {
  companyKey,
  summarizeCleaning,
  type CleaningLedgerRow,
  type HomeCleaning,
} from "./cleaning-comparison";

/**
 * Cleaning hours per home for Program oversight. Called only after the page's
 * own leadership check: the cleaner ledger is closed to other accounts, and
 * only totals leave this function, never a cleaner's name.
 */
export async function loadHomeCleaning(
  programs: readonly {
    id: string;
    startedOn: string | null;
    endsOn: string | null;
    properties: readonly { id: string }[];
  }[],
): Promise<Map<string, HomeCleaning>> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const homes = [...new Set(programs.flatMap((p) => p.properties.map((h) => h.id)))];
  const out = new Map<string, HomeCleaning>();
  if (homes.length === 0) return out;

  const [ledger, tracking, companies, links] = await Promise.all([
    readAllRows((from, to) =>
      db
        .from("cleaner_exposure_ledger")
        .select(
          "id, property_id, completion_date, worker_id, breezeway_person_id, breezeway_person_name, breezeway_task_id, attributed_minutes, attribution_method, counted, review_state, cleaner_workers(account_type)",
          { count: "exact" },
        )
        .in("property_id", homes)
        .is("superseded_at", null)
        .eq("is_fixture", false)
        .order("id")
        .range(from, to),
    ),
    db
      .from("cleaner_hours_properties")
      .select("property_id, tracking_from")
      .in("property_id", homes),
    readAllRows((from, to) =>
      db
        .from("vendor_orgs")
        .select("id, legal_name, display_name", { count: "exact" })
        .eq("vendor_class", "company")
        .order("id")
        .range(from, to),
    ),
    db
      .from("owner_program_properties")
      .select("program_id, property_id, closing_date")
      .eq("inclusion_status", "included")
      .in("property_id", homes),
  ]);
  if (tracking.error) throw tracking.error;
  if (links.error) throw links.error;

  const rows: CleaningLedgerRow[] = ledger.data.map(({ cleaner_workers, ...row }) => ({
    ...row,
    account_type: cleaner_workers?.account_type ?? null,
  }));
  const names = new Set(
    companies.data
      .flatMap((c) => [companyKey(c.legal_name), companyKey(c.display_name)])
      .filter(Boolean),
  );
  const trackedFrom = new Map(tracking.data.map((t) => [t.property_id, t.tracking_from]));

  for (const program of programs) {
    const period = {
      closingDates: links.data
        .filter((l) => l.program_id === program.id)
        .map((l) => l.closing_date),
      startedOn: program.startedOn,
      endsOn: program.endsOn,
    };
    for (const home of program.properties)
      out.set(
        `${program.id}:${home.id}`,
        summarizeCleaning(
          rows.filter((r) => r.property_id === home.id),
          names,
          period,
          { tracked: trackedFrom.has(home.id), trackedFrom: trackedFrom.get(home.id) ?? null },
        ),
      );
  }
  return out;
}

/** Adds cleaning hours to the oversight rows. A failed read shows as "did not load", never as zero. */
export async function withHomeCleaning<
  H extends { id: string },
  P extends { id: string; startedOn: string | null; endsOn: string | null; properties: H[] },
>(programs: P[]) {
  let cleaning: Map<string, HomeCleaning> | null = null;
  try {
    cleaning = await loadHomeCleaning(programs);
  } catch (error) {
    console.error("[program-oversight] cleaning hours did not load", error);
  }
  return programs.map((p) => ({
    ...p,
    properties: p.properties.map((h) => ({
      ...h,
      cleaning: cleaning?.get(`${p.id}:${h.id}`) ?? null,
    })),
  }));
}
