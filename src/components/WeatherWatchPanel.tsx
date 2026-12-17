import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRole } from "@/hooks/useRole";
import {
  loadWeatherWatch,
  verifyWeatherWatchGroup,
  sendWeatherWatchTest,
  refreshWeatherWatchTestPreview,
  setWeatherWatchAutoSend,
  saveWeatherWatchContact,
  runWeatherWatchPractice,
} from "@/lib/weather-watch.functions";
import { plainText } from "@/lib/weather-watch/plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const central = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(iso)) + " Central"
    : "Not yet";
const RUN_STATUS: Record<string, string> = {
  ok: "Complete",
  partial: "Complete with gaps",
  failed: "Failed",
  running: "Running",
  abandoned: "Stopped early",
};
const MESSAGE_STATUS: Record<string, string> = {
  dry_run: "Practice only",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  uncertain: "Result unknown",
};
type Result = { ok: true } | { ok: false; error: string };

export function WeatherWatchPanel() {
  const { isAdmin, readOnly } = useRole();
  const load = useServerFn(loadWeatherWatch),
    verify = useServerFn(verifyWeatherWatchGroup),
    test = useServerFn(sendWeatherWatchTest),
    refreshTest = useServerFn(refreshWeatherWatchTestPreview);
  const auto = useServerFn(setWeatherWatchAutoSend),
    contact = useServerFn(saveWeatherWatchContact),
    practice = useServerFn(runWeatherWatchPractice);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["weather-watch"], queryFn: () => load(), enabled: isAdmin });
  const [note, setNote] = useState<string | null>(null),
    [draftContact, setDraftContact] = useState<string | null>(null);
  const action = useMutation({
    mutationFn: async (run: () => Promise<Result | { ok: boolean; error?: string }>) => run(),
    onSuccess: async (r) => {
      setNote(r.ok ? "Done." : ("error" in r && r.error) || "That did not work.");
      setDraftContact(null);
      await client.invalidateQueries({ queryKey: ["weather-watch"] });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : "That did not work."),
  });
  if (!isAdmin) return null;
  const d = query.data,
    busy = readOnly || action.isPending;
  return (
    <section
      className="space-y-4 border-t border-border py-6"
      aria-labelledby="weather-watch-title"
    >
      <h2 id="weather-watch-title" className="text-lg font-semibold">
        ARHA Weather Watch
      </h2>
      {query.isPending && <p>Loading Weather Watch...</p>}
      {query.error && (
        <p role="alert" className="text-destructive">
          {query.error.message}
        </p>
      )}
      {d && (
        <>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Bot token</dt>
              <dd>{d.tokenSaved ? "Saved" : "Not saved yet"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Bot and group</dt>
              <dd>
                {d.verified
                  ? `@${d.botUsername} in ${d.groupTitle} (${d.groupType}), verified ${central(d.verifiedAt)}`
                  : "Not verified"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Test message</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span>{d.testSentAt ? `Sent ${central(d.testSentAt)}` : "Not sent"}</span>
                {d.canRefreshTest && (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => action.mutate(() => refreshTest())}
                  >
                    Refresh test preview
                  </Button>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Automatic sending</dt>
              <dd>{d.autoSend ? "On" : "Off"}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy || !d.tokenSaved}
              onClick={() => action.mutate(() => verify())}
            >
              Verify bot and group
            </Button>
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy || !d.verified || Boolean(d.testSentAt)}
              onClick={() => action.mutate(() => test())}
            >
              Send test message
            </Button>
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy}
              onClick={() => action.mutate(() => practice())}
            >
              Run practice scan
            </Button>
            {d.autoSend ? (
              <Button
                className="min-h-11"
                variant="destructive"
                disabled={busy}
                onClick={() => action.mutate(() => auto({ data: { on: false } }))}
              >
                Turn sending off
              </Button>
            ) : (
              <Button
                className="min-h-11"
                disabled={busy || !d.tokenSaved || !d.verified || !d.testSentAt}
                onClick={() => action.mutate(() => auto({ data: { on: true } }))}
              >
                Turn sending on
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            A practice scan sends nothing to Telegram.
          </p>
          {note && (
            <p role="status" className="text-sm">
              {note}
            </p>
          )}
          <div className="flex max-w-xl flex-wrap items-end gap-2">
            <label className="grow text-sm">
              NWS contact email
              <Input
                className="mt-1"
                value={draftContact ?? d.nwsContact}
                disabled={busy}
                onChange={(e) => setDraftContact(e.target.value)}
              />
            </label>
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy || draftContact === null}
              onClick={() =>
                action.mutate(() => contact({ data: { contact: draftContact ?? "" } }))
              }
            >
              Save contact
            </Button>
          </div>
          <h3 className="font-medium">Recent scans</h3>
          {d.runs.length === 0 && <p className="text-sm text-muted-foreground">No scans yet.</p>}
          {d.runs.map((r) => {
            const s = JSON.parse(r.summary) as {
              homes?: number;
              alerts?: number;
              planned?: unknown[];
              sent?: number;
              gaps?: string[];
            };
            return (
              <div key={r.id} className="border-b border-border py-2 text-sm">
                <div>
                  {central(r.startedAt)} ·{" "}
                  {r.mode === "dry_run"
                    ? "Practice"
                    : r.sending
                      ? "Scheduled, sending on"
                      : "Scheduled, sending off"}{" "}
                  · {RUN_STATUS[r.status] ?? r.status}
                </div>
                <div className="text-muted-foreground">
                  {s.homes ?? 0} homes · {s.alerts ?? 0} active NWS alerts ·{" "}
                  {s.planned?.length ?? 0} messages planned · {s.sent ?? 0} sent
                </div>
                {(s.gaps ?? []).map((g) => (
                  <div key={g} className="text-destructive">
                    {g}
                  </div>
                ))}
              </div>
            );
          })}
          <h3 className="font-medium">Recent messages</h3>
          {d.deliveries.length === 0 && (
            <p className="text-sm text-muted-foreground">No messages yet.</p>
          )}
          {d.deliveries.map((m) => (
            <details key={m.id} className="border-b border-border py-2 text-sm">
              <summary className="min-h-11 cursor-pointer content-center">
                {central(m.createdAt)} · {MESSAGE_STATUS[m.status] ?? m.status} ·{" "}
                {plainText(m.body).split("\n")[0]}
                {m.parts > 1 ? ` (part ${m.part} of ${m.parts})` : ""}
              </summary>
              {m.error && <p className="text-destructive">{m.error}</p>}
              <pre className="whitespace-pre-wrap font-sans">{plainText(m.body)}</pre>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
