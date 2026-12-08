import { describe, expect, it } from "bun:test";
import { buildTrail, departmentFor, parentOf } from "../shell-nav";

describe("shared shell navigation", () => {
  it('leadership home details return to Home through the shared shell', () => {
    for (const pathname of ['/property/home-id','/onboarding/home-id']) {
      const trail = buildTrail({pathname,search:{from:'/dashboard',tab:'owner'},propertyName:'1 Main St'});
      expect(parentOf(trail)?.to).toBe('/dashboard');
      expect(trail.map(c => c.label)).toEqual(['Home','1 Main St']);
    }
    expect(parentOf(buildTrail({pathname:'/property/home-id',search:{},propertyName:'1 Main St'}))?.to).toBe('/properties');
  });
  it('Guest reviews returns to Routine Work through the same shell',()=>{
    const trail=buildTrail({pathname:'/routines/guest-reviews',search:{},pageLabel:'Guest reviews'});
    expect(parentOf(trail)?.to).toBe('/routines');
    expect(trail.at(-1)?.label).toBe('Guest reviews');
  });
  it("arrival workspace returns to Routine Work without losing the current check", () => {
    const t = buildTrail({pathname:"/routines/check-id",search:{},pageLabel:"1 Maple St"});
    expect(parentOf(t)?.to).toBe("/routines");
    expect(t.at(-1)?.to).toBe("/routines/check-id");
  });
  it("property tab trail links back to the same property", () => {
    const t = buildTrail({ pathname: "/onboarding/abc", search: { tab: "design" }, propertyName: "3915 W 104th" });
    // Part 3: the More tab is gone; an old Design link reads as Files, where its files live now.
    expect(t.map((c) => c.label)).toEqual(["Onboarding", "Homes", "3915 W 104th", "Files"]);
    expect(parentOf(t)?.to).toBe("/onboarding/abc");
  });
  it("department sub-pages get Onboarding > Team", () => {
    const t = buildTrail({ pathname: "/onboarding/team", search: {} });
    expect(t.map((c) => c.label)).toEqual(["Onboarding", "Team"]);
  });
  it("page label extends the trail", () => {
    const t = buildTrail({ pathname: "/onboarding/templates", search: {}, pageLabel: "ARHA Onboarding V2" });
    expect(t.map((c) => c.label)).toEqual(["Onboarding", "Workflow Templates", "ARHA Onboarding V2"]);
  });
  it("Active Owner pages share one department menu", () => {
    expect(departmentFor("/homeowners")?.key).toBe("active-owner");
    expect(departmentFor("/owner-oversight")?.key).toBe("active-owner");
  });
});
