/**
 * homeowner-history-fix on an isolated PostgreSQL: the exact live save rules, made-up homeowner rows.
 * Emily, Dec 31: every edit keeps the opportunity, links and files unless the homeowner removes them;
 * repairs change no hours, date or wording and send nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { entryFiles, savedLinks, type WorkHistoryRow } from "@/lib/owner-work-history";

const DIR = "docs/pending/homeowner-history-fix";
const read = (p: string) => readFileSync(p, "utf8");
const REPAIR = read(`${DIR}/repair.sql`);
const RACHEL = "80c6e551-e370-4ab3-bdfd-1cd7f5c39448";
const MIKE = "b3b78d70-190f-4984-bc2f-a263a74f4ad9";
const STRANGER = "20000000-0000-4000-8000-000000000009";
const PROGRAM = "c4f09fc4-7c10-4f35-964d-ed183d7691d7";
const HOME = "e0fc2763-1186-4b5a-9866-2bd9ff86f55d";
const LINK = "https://docs.example.test/photo-order";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Fix = { entry: string; own: string | null; restore: string | null; card: string | null; title: string };
const FIXES: Fix[] = [...REPAIR.matchAll(/\('([0-9a-f-]{36})'::uuid,(NULL|'[0-9a-f]{8}'),(?:'([0-9a-f-]{36})'::uuid|NULL),(?:'([0-9a-f-]{36})'::uuid|NULL(?:::uuid)?),'((?:[^']|'')*)','/g)].map(
  (m) => ({ entry: m[1]!, own: m[2] === "NULL" ? null : m[2]!.slice(1, -1), restore: m[3] ?? null, card: m[4] ?? null, title: m[5]!.replaceAll("''", "'") }),
);

let db: PGlite;
const as = (uid: string) => db.query("SELECT set_config('test.uid',$1,false)", [uid]);
const q = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const history = async (uid = RACHEL) => {
  await as(uid);
  return (await q<{ r: WorkHistoryRow[] }>("SELECT public.read_owner_work_history($1) r", [PROGRAM]))[0]!.r;
};
const current = async (entry: string) => (await history()).find((r) => r.entryId === entry)!;
const calls = async () => (await q<{ name: string }>("SELECT name FROM public.practice_calls ORDER BY name")).map((r) => r.name);
const entry = (id: string, activity: string, amends: string | null = null, paths: string[] = [], review: string | null = null) =>
  db.query(
    `INSERT INTO public.owner_time_entries(id,program_id,owner_user_id,phase,entry_date,minutes,activity,amends_entry_id,attachment_paths,review_id,created_at,attested)
     VALUES($1,$2,$3,'onboarding','2026-12-01',60,$4,$5,$6,$7,now()-interval '2 days',true)`,
    [id, PROGRAM, RACHEL, activity, amends, JSON.stringify(paths), review],
  );
const save = (id: string, entryId: string, source: string, card: string | null, title: string, values: object, files: object[] = []) =>
  db.query(
    `INSERT INTO public.owner_work_saves(id,program_id,actor_id,source,card_id,title,entry_id,field_values,files,property_ids,saved_at,work_date)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,ARRAY[$10]::uuid[],now()-interval '1 day','2026-12-01')`,
    [id, PROGRAM, RACHEL, source, card, title, entryId, JSON.stringify(values), JSON.stringify(files), HOME],
  );
const planCard = async (id: string, title: string, asked: string, review: string | null = null) => {
  const lib = crypto.randomUUID();
  await db.query("INSERT INTO public.ao_library_cards(id,title,what_text,code) VALUES($1,$2,$3,$4)", [lib, title, asked, id.slice(0, 4)]);
  await db.query("INSERT INTO public.ao_home_plan_cards(id,property_id,program_id,card_id,owner_review_id,owner_completed_at) VALUES($1,$2,$3,$4,$5,now())", [id, HOME, PROGRAM, lib, review]);
};
const formEdit = (r: WorkHistoryRow, change: object) =>
  db.query("SELECT public.save_owner_card_work($1)", [
    JSON.stringify({
      saveKey: crypto.randomUUID(), programId: PROGRAM, source: r.source, cardId: r.cardId, propertyIds: r.propertyIds, activity: r.values["activity"] ?? r.activity,
      minutes: r.minutes, entryDate: r.date, values: r.values, files: r.files, paths: [], phase: "ongoing", mode: "save", editSaveId: r.saveId, editEntryId: r.entryId, ...change,
    }),
  ]);

const CARD = uuid(1);
const REVIEW = "890d8e9d-11bd-45ec-a2f6-eb3f66903c35";
const FILE = { document_id: uuid(50), name: "Photo order.docx" };

describe("homeowner history fix on isolated PostgreSQL", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(read("docs/pending/active-owner-year-round/practice-schema.sql"));
    await db.exec(read(`${DIR}/practice.sql`));
    for (const f of ["private.owner_time_recent_repeat", "public.owner_update_time_entry", "public.save_owner_card_work", "public.read_owner_work_history"])
      await db.exec(read(`${DIR}/live-capture/${f}.sql`));
    await db.query("INSERT INTO public.owner_programs(id,owner_user_id,status) VALUES($1,$2,'active')", [PROGRAM, RACHEL]);
    await db.query("INSERT INTO public.practice_members VALUES($1,$2),($1,$3)", [PROGRAM, RACHEL, MIKE]);
    await planCard(CARD, "Plan your home's photo order", "Put the photos in the order a guest should see them.");
    await db.query("INSERT INTO public.ao_contributions(plan_card_id,property_id,program_id,card_id,submitted_by,field_values) SELECT id,property_id,program_id,card_id,$2,'{\"activity\":\"My answer\"}' FROM public.ao_home_plan_cards WHERE id=$1", [CARD, RACHEL]);

    // Every entry the repair names, as it stands today: a version whose own save is blank or missing.
    let n = 100;
    for (const f of FIXES) {
      const old = uuid(n++);
      const files = f.title === "Added work" ? [FILE] : [];
      if (f.restore) {
        const card = f.title === "Added work" ? null : uuid(n++);
        if (card) await planCard(card, f.title, `Asked: ${f.title}`);
        await entry(old, `First version ${n}`);
        await save(f.restore, old, card ? "plan" : "work", card, f.title, { activity: "First version", link: LINK }, files);
      }
      await entry(f.entry, `Current wording ${n}`, f.restore ? old : null);
      if (f.own) await save(`${f.own}-0000-4000-8000-000000000000`, f.entry, "work", null, "Added work", { activity: "x", link: f.card ? LINK : "" });
      if (f.card && f.card !== REVIEW && !(await q("SELECT 1 FROM public.ao_home_plan_cards WHERE id=$1", [f.card])).length) await planCard(f.card, f.title, `Asked: ${f.title}`);
    }
    await db.query(
      "INSERT INTO public.owner_reviews(id,program_id,property_id,title,recommendation,status,owner_response,responded_at) VALUES($1,$2,$3,'Share the mood boards and floor plans with the owner','Please look at the boards.','answered','Looks great, thanks!',now())",
      [REVIEW, PROGRAM, HOME],
    );
  });
  afterAll(async () => db?.close());

  it("shows the fault first: today an edit from Your hours drops the opportunity and the link", async () => {
    await entry(uuid(2), "Ordered the photos");
    await save(uuid(3), uuid(2), "plan", CARD, "Plan your home's photo order", { activity: "Ordered the photos", link: LINK }, [FILE]);
    await as(RACHEL);
    const [r] = await q<{ id: string }>("SELECT public.owner_update_time_entry($1,'{\"mode\":\"edit\",\"activity\":\"Ordered the photos again\"}') id", [uuid(2)]);
    const row = await current(r!.id);
    expect(row.kind).toBe("Added work");
    expect(savedLinks(row)).toEqual([]);
  });

  it("applies the rules and the repair once: hours, dates, wording and sends stay the same", async () => {
    const totals = "SELECT count(*)::int n, sum(minutes)::int m, md5(string_agg(id::text||entry_date||activity,'' ORDER BY id)) h FROM public.owner_time_entries";
    const before = await q(totals);
    expect(FIXES).toHaveLength(23);
    await db.exec(read(`${DIR}/rules.sql`));
    await db.exec(REPAIR);
    expect(await q(totals)).toEqual(before);
    const rows = await history();
    for (const f of FIXES) {
      const r = rows.find((x) => x.entryId === f.entry)!;
      expect(r.title).toBe(f.title);
      expect(r.source).toBe(f.card ? "linked" : f.title === "Added work" ? "work" : "plan");
      if (f.restore || f.own) expect(savedLinks(r)).toEqual([LINK]);
      if (f.title !== "Added work") expect((r.asked ?? "").length > 5).toBe(true);
    }
    expect((await q<{ n: number }>("SELECT count(*)::int n FROM public.owner_notifications"))[0]!.n).toBe(0);
    await expect(db.exec(REPAIR)).rejects.toThrow(/already applied/);
  });

  it("connecting hours to an opportunity keeps the answer already saved on it", async () => {
    const answer = (await history()).find((r) => r.id === REVIEW)!;
    expect(answer.activity).toBe("Looks great, thanks!");
    expect(answer.asked).toBe("Please look at the boards.");
  });

  it("an edit from Your hours keeps the opportunity, link and files, and uses her new words", async () => {
    await entry(uuid(10), "Ordered the pictures");
    await save(uuid(11), uuid(10), "plan", CARD, "Plan your home's photo order", { activity: "Ordered the pictures", link: LINK, more: "x" }, [FILE]);
    await as(RACHEL);
    const [r] = await q<{ id: string }>("SELECT public.owner_update_time_entry($1,'{\"mode\":\"edit\",\"activity\":\"Ordered the pictures twice\",\"note\":\"Logged by Rachel\"}') id", [uuid(10)]);
    const row = await current(r!.id);
    expect(row.title).toBe("Plan your home's photo order");
    expect(row.asked).toBe("Put the photos in the order a guest should see them.");
    expect(savedLinks(row)).toEqual([LINK]);
    expect(row.files).toEqual([FILE]);
    expect(row.values["activity"]).toBe("Ordered the pictures twice");
    expect(row.note).toContain("Logged by Rachel");
  });

  it("the full form writes one record, and a link and file she removes stay removed after the next edit", async () => {
    const row = (await history()).find((r) => r.values["activity"] === "Ordered the pictures twice")!;
    await formEdit(row, { activity: "No link now", values: { activity: "No link now", link: "" }, files: [] });
    const next = (await history()).find((r) => !r.superseded && r.values["activity"] === "No link now")!;
    expect((await q<{ n: number }>("SELECT count(*)::int n FROM public.owner_work_saves WHERE entry_id=$1", [next.entryId]))[0]!.n).toBe(1);
    expect(next.kind).toBe("Card");
    await as(RACHEL);
    const [r] = await q<{ id: string }>("SELECT public.owner_update_time_entry($1,'{\"mode\":\"add\",\"note\":\"One more thing\"}') id", [next.entryId]);
    const last = await current(r!.id);
    expect(last.title).toBe("Plan your home's photo order");
    expect(savedLinks(last)).toEqual([]);
    expect(last.files).toEqual([]);
  });

  it("editing a connected November entry keeps its opportunity and never changes the answer on that opportunity", async () => {
    const f = FIXES.find((x) => x.card && x.own)!;
    const row = await current(f.entry);
    expect(row.cardId).toBeNull();
    const before = await calls();
    await formEdit(row, { activity: "November entry, corrected", values: { ...row.values, activity: "November entry, corrected" } });
    const next = (await history()).find((r) => !r.superseded && r.values["activity"] === "November entry, corrected")!;
    expect(next.title).toBe(f.title);
    expect(next.source).toBe("linked");
    expect(savedLinks(next)).toEqual([LINK]);
    expect(await calls()).toEqual([...before, "record_homeowner_update"].sort());
  });

  it("a made-up connection is saved as her own added work", async () => {
    await entry(uuid(20), "My own work");
    await save(uuid(21), uuid(20), "work", null, "Added work", { activity: "My own work" });
    const row = await current(uuid(20));
    await formEdit({ ...row, source: "linked", cardId: CARD }, { activity: "My own work, edited", values: { activity: "My own work, edited" } });
    const next = (await history()).find((r) => !r.superseded && r.values["activity"] === "My own work, edited")!;
    expect(next.kind).toBe("Added work");
    expect(next.source).toBe("work");
  });

  it("files sent with an earlier version show by name, and only the household and staff can open them", async () => {
    const path = `owner_participation/${PROGRAM}/ca14d0d9-1c69-4488-a96f-4739d941fac0-Events.xlsx`;
    await entry(uuid(30), "Research events", null, [path]);
    await entry(uuid(31), "Research events, longer", uuid(30));
    const row = await current(uuid(31));
    expect(entryFiles(row)).toEqual([{ entryId: uuid(30), index: 0, path, name: "Events.xlsx" }]);
    for (const uid of [RACHEL, MIKE, "98bd6696-4018-4965-b645-0471c5ae3925"]) {
      await as(uid);
      expect((await q<{ p: string }>("SELECT public.owner_entry_file_path($1,0) p", [uuid(30)]))[0]!.p).toBe(path);
    }
    await as(STRANGER);
    await expect(db.query("SELECT public.owner_entry_file_path($1,0)", [uuid(30)])).rejects.toThrow(/no longer on file/);
    await expect(db.query("SELECT public.read_owner_work_history($1)", [PROGRAM])).rejects.toThrow(/Not allowed/);
  });

  it("stops when a homeowner changed one of the entries, and undo stops once she has edited a repaired one", async () => {
    await expect(db.exec(read(`${DIR}/undo.sql`))).rejects.toThrow(/has worked on a repaired entry/);
    await db.exec("BEGIN");
    await db.exec("DELETE FROM public.owner_work_saves WHERE source='linked' OR id IN (SELECT (after_value->>'saveId')::uuid FROM public.audit_log)");
    await expect(db.exec(REPAIR)).rejects.toThrow(/these entries changed/);
    await db.exec("ROLLBACK");
  });
});
