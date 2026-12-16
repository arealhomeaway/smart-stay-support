import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { can, type AppRole } from "../permissions";
import { canOpenPath } from "../route-access";
import { operationsMenu, PAGE_TAB_GROUPS } from "../shell-nav";

/**
 * Menu cleanup (approved by Emily, Nov 8 2026) replaced Simplification Pass 1:
 * the Operations menu is My day / Team / Homes and owners / Insight / Admin.
 * Grouped destinations (Routine Work, Refunds & Credits, Supervisor check...)
 * still live as top-of-page tabs (PAGE_TAB_GROUPS in lib/shell-nav.ts).
 * Checked through the real permission model, not the file text.
 */
const menuFor = (roles: AppRole[]) =>
  operationsMenu({ can: (c) => can(roles, c), canOpen: (p) => canOpenPath(p, { roles }) });
const myDay = (roles: AppRole[]) => menuFor(roles).find((g) => g.label === "My day")?.items ?? [];

describe("AppShell menu: My day and tab pages", () => {
  it("My day keeps Home and Team Queue first, and Record work stays in the top bar only", () => {
    const items = myDay(["tech"]);
    expect(items.slice(0, 2).map((i) => i.to)).toEqual(["/dashboard", "/direct-bookings"]);
    expect(menuFor(['tech']).find(g=>g.label==='Team B')?.items.map(i=>({to:i.to,search:i.search}))).toEqual([{to:'/team-queue',search:{team:'b'}}]);
    expect(items.map((i) => i.to)).not.toContain("/tickets/new");
  });

  it("grouped destinations stay out of the menu and on the tab bars", () => {
    const all = menuFor(["admin"]).flatMap((g) => g.items.map((i) => i.to));
    for (const gone of ["/map", "/availability-finder", "/recovery", "/str-dispatch-check"])
      expect(all).not.toContain(gone);
    expect(menuFor(['admin']).find(g=>g.label==='Team A')?.items.map(i=>i.to)).toEqual(['/routines','/team-queue']);
    const tabs = PAGE_TAB_GROUPS.flatMap((g) => g.tabs.map((t) => t.to));
    for (const tab of ["/map", "/routines", "/recovery", "/vendors"]) expect(tabs).toContain(tab);
  });

  // Change 5 of 5, item 5: Guest Claims & Refunds shows in My day after Oversight for
  // everyone with claims_work, with no switch; onboarding-only people still never see it.
  it("Guest Claims & Refunds shows in My day after Oversight without a switch, gated on claims_work", () => {
    const on = operationsMenu({ can: (c) => can(["tech"], c), canOpen: (p) => canOpenPath(p, { roles: ["tech"] }), flagEnabled: () => false })
      .find((g) => g.label === "Both teams")?.items ?? [];
    const paths = on.map((i) => i.to);
    expect(paths).toEqual(['/breezeway-review','/claims','/prepare-handoffs']);
    const sup = operationsMenu({ can: (c) => can(["manager"], c), canOpen: (p) => canOpenPath(p, { roles: ["manager"] }), flagEnabled: () => false })
      .find((g) => g.label === "Both teams")?.items.map((i) => i.to);
    expect(sup).toEqual(['/breezeway-review','/claims','/prepare-handoffs']);
    const claims = on.find((i) => i.to === "/claims");
    expect(claims?.label).toBe("Claims");
    expect(claims?.capability).toBe("claims_work");
    expect(on[0]?.to).toBe("/breezeway-review");
    expect(on[0]?.search).toEqual({ scope: "operations" });
    expect(canOpenPath("/claims", { roles: ["tech"] })).toBe(true);
    expect(myDay(["onboarding"]).map((i) => i.to)).not.toContain("/claims");
  });

  it("Ask the Coach and Help left the menu for the Help & Feedback menu", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, "../../components/AppShell.tsx"), "utf8");
    expect(src).not.toContain('to: "/coach"');
    expect(src).not.toContain('to: "/welcome"');
    const help = readFileSync(join(here, "../../components/HelpFeedback.tsx"), "utf8");
    expect(help).toContain('to="/coach"');
    expect(help).not.toContain('to="/welcome"');
  });
});
