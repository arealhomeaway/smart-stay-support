/**
 * Records one run of a scheduled route for the Logic and Automations page.
 * Unauthorized calls are not runs. A 5xx answer or a thrown error is a failed run.
 * Recording never changes the route's answer; it is skipped quietly if it fails.
 */
type Handler<A> = (args: A) => Promise<Response>;

export function jobRunOutcome(status: number | null): "skip" | "ok" | "failed" {
  if (status === null) return "failed";
  if (status === 401 || status === 403) return "skip";
  return status >= 500 ? "failed" : "ok";
}

async function record(job: string, ok: boolean, message: string | null, started: Date) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<unknown> }).rpc("record_job_run", {
      _job: job, _ok: ok, _message: message, _started: started.toISOString(),
    });
  } catch {
    /* recording is best effort */
  }
}

export function withJobLog<A>(job: string, handler: Handler<A>): Handler<A> {
  return async (args: A) => {
    const started = new Date();
    let res: Response;
    try {
      res = await handler(args);
    } catch (e) {
      await record(job, false, e instanceof Error ? e.message : "Run failed", started);
      throw e;
    }
    const outcome = jobRunOutcome(res.status);
    if (outcome !== "skip") await record(job, outcome === "ok", outcome === "ok" ? null : `Answered ${res.status}`, started);
    return res;
  };
}
