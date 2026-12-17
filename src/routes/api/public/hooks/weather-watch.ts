import { createFileRoute } from "@tanstack/react-router";

/**
 * ARHA Weather Watch scheduled scan (every 10 minutes).
 * Only the private scheduler key is accepted. The request body is ignored: nothing in a
 * request can choose a group, a bot or what is sent. While automatic sending is off the
 * scan only refreshes its cache and records what it would have posted.
 */
export const Route = createFileRoute("/api/public/hooks/weather-watch")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        try {
          const { runScan } = await import("@/lib/weather-watch/run.server");
          const { liveDeps } = await import("@/lib/weather-watch/live.server");
          const result = await runScan("scheduled", await liveDeps());
          return Response.json(
            { ok: result.status !== "failed", ran: result.ran, status: result.status ?? null },
            { status: result.status === "failed" ? 502 : 200 },
          );
        } catch {
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
