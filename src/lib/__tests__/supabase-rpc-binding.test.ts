import { describe, expect, it } from "bun:test";
import { createRequire } from "node:module";

// Load the real library file directly. Other test files replace
// "@supabase/supabase-js" with a stand-in for the whole run, and that stand-in
// has no `this.rest`, so importing by package name made this guard fail only
// when the full suite ran.
const realSupabase = createRequire(import.meta.url)(
  "../../../node_modules/@supabase/supabase-js/dist/index.cjs",
) as typeof import("@supabase/supabase-js");
const { createClient } = realSupabase;

/**
 * Regression guard for Help Ticket #62: supabase-js `rpc` reads `this.rest`,
 * so storing `client.rpc` in a variable and calling it detached crashes with
 * "Cannot read properties of undefined (reading 'rest')". Every RPC helper
 * must bind the client first.
 */
describe("supabase rpc binding", () => {
  const client = createClient("https://example.supabase.co", "sb_publishable_test");

  it("a detached rpc reference crashes on this.rest before any network work", () => {
    const detached = client.rpc as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<unknown>;
    // V8: "Cannot read properties of undefined (reading 'rest')";
    // JSC: "undefined is not an object (evaluating 'this.rest')".
    let message = "";
    try {
      detached("any_function", {});
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    expect(message).toContain("rest");
  });

  it("a bound rpc reference gets past the client and only fails on the network", async () => {
    const bound = (client.rpc as unknown as (...a: unknown[]) => unknown).bind(client) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ error: { message: string } | null }>;
    const result = await bound("any_function", {});
    // The unreachable test host fails the fetch; the point is the call itself
    // no longer crashes on `this.rest` before any network work happens.
    expect(result.error?.message ?? "").not.toContain("reading 'rest'");
    expect(result.error).not.toBeNull();
  });
});
