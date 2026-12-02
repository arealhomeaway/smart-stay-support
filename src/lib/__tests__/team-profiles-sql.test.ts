// @ts-nocheck: isolated SQL fixture; values are checked by assertions.
import { beforeEach, describe, expect, it } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(`docs/pending/team-profiles/${name}`, "utf8");
let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec("CREATE TABLE public.profiles(id uuid PRIMARY KEY, full_name text, phone text, email text);");
  await db.exec("INSERT INTO public.profiles VALUES ('00000000-0000-4000-8000-000000000001', 'Team member', '405-555-0101', 'person@example.com');");
});

describe("team profile contact preference staged package", () => {
  it("preflight requires an absent field and apply accepts only Email or Phone values", async () => {
    await db.exec(read("00-preflight.sql"));
    await db.exec(read("01-apply.sql"));
    await db.query("UPDATE profiles SET preferred_contact_method='email'");
    expect((await db.query("SELECT preferred_contact_method FROM profiles")).rows[0].preferred_contact_method).toBe("email");
    await db.query("UPDATE profiles SET preferred_contact_method='phone'");
    expect((await db.query("SELECT preferred_contact_method FROM profiles")).rows[0].preferred_contact_method).toBe("phone");
    await db.query("UPDATE profiles SET preferred_contact_method=NULL");
    expect((await db.query("SELECT preferred_contact_method FROM profiles")).rows[0].preferred_contact_method).toBeNull();
    await expect(db.query("UPDATE profiles SET preferred_contact_method='text'")).rejects.toThrow();
    await expect(db.exec(read("00-preflight.sql"))).rejects.toThrow("already exists");
  });

  it("undo retains the saved choice and every existing profile field", async () => {
    await db.exec(read("01-apply.sql"));
    await db.query("UPDATE profiles SET preferred_contact_method='phone'");
    await db.exec(read("99-undo.sql"));
    expect((await db.query("SELECT full_name, phone, email, preferred_contact_method FROM profiles")).rows[0]).toEqual({
      full_name: "Team member", phone: "405-555-0101", email: "person@example.com", preferred_contact_method: "phone",
    });
  });
});
