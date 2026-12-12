import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Building2, CircleAlert, HeartHandshake, RefreshCw, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDemo } from "@/components/DemoProvider";
import { useRole } from "@/hooks/useRole";
import { supabase } from "@/integrations/supabase/client";
import { readCountedRows } from "@/lib/read-all-rows";
import { getOnboardingHomeFn } from "@/lib/onboarding-home.functions";
import { ownerPrograms } from "@/lib/owner-program.functions";
import { ownerAttention } from "@/lib/owner-attention";
import { PROGRAM_STATUS_META } from "@/lib/owner-participation";
import {
  leadershipOperations,
  leadershipOnboarding,
  type LeadershipTicket,
} from "@/lib/leadership-home";
import { formatPropertyLabel } from "@/lib/property-label";
import { centralToday } from "@/lib/central-today";
import { OPEN_STATUSES } from "@/lib/tickets";
import { useHomeBannerPhotos } from "@/hooks/useHomeBannerPhotos";
import { bannerCaption, dailyHomePhoto } from "@/lib/daily-home-photo";
import heroImage from "@/assets/hero-arha-property.jpg";
import { Progress } from "@/components/ui/progress";
import { ticketHash } from "@/lib/ticket-number";

const dateLabel = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "America/Chicago",
      }).format(new Date(value.length === 10 ? `${value}T18:00:00Z` : value))
    : "Not recorded";
const updated = (at: number) =>
  at
    ? `Updated ${new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }).format(at)} Central`
    : "";

function Metric({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: number | undefined;
  alert?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p
        className={
          alert && value
            ? "text-3xl font-semibold tabular-nums text-state-blocked"
            : value === undefined ? "text-sm font-medium text-muted-foreground" : "text-3xl font-semibold tabular-nums text-foreground"
        }
      >
        {value ?? "Unavailable"}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{label}</p>
    </div>
  );
}
function SourceState({
  failed,
  loading,
  children,
  retry,
}: {
  failed: boolean;
  loading: boolean;
  children: ReactNode;
  retry: () => void;
}) {
  if (failed)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-2 py-4 text-sm text-state-blocked"
      >
        This information could not be loaded.
        <Button variant="outline" size="sm" className="min-h-11" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  if (loading)
    return (
      <p className="py-5 text-sm text-muted-foreground" role="status">
        Loading current information…
      </p>
    );
  return children;
}

/** Read-only leadership lens. Existing work pages own every action and business rule. */
export function LeadershipHome() {
  const role = useRole();
  const photos = useHomeBannerPhotos();
  const [photoFailed, setPhotoFailed] = useState(false);
  const banner = photoFailed ? null : dailyHomePhoto(photos.data ?? [], new Date());
  const { demoMode, demoReady } = useDemo();
  const loadOnboarding = useServerFn(getOnboardingHomeFn);
  const loadOwners = useServerFn(ownerPrograms);
  const operationsAllowed = role.canOpen("/team-queue");
  const onboardingAllowed = role.canOpen("/onboarding");
  const ownersAllowed = role.canOpen("/owner-programs");
  const ready = Boolean(role.userId) && demoReady;
  const operations = useQuery({
    queryKey: ["leadership-operations", role.userId, demoMode],
    enabled: ready && operationsAllowed,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const [tickets, teams] = await Promise.all([
        readCountedRows<LeadershipTicket>(
          supabase
            .from("tickets")
            .select(
              "*, properties(name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id, lifecycle_status), work_types(name, functional_role_code), handoff_carryovers(ticket_id)",
              { count: "exact" },
            )
            .eq("is_demo", demoMode)
            .is("archived_at", null)
            .in("status", OPEN_STATUSES)
            .order("id") as unknown as Parameters<typeof readCountedRows<LeadershipTicket>>[0],
        ),
        supabase.from("functional_roles").select("team, current_seat_holder").eq("active", true),
      ]);
      if (teams.error) throw teams.error;
      const byUser = new Map(
        (teams.data ?? [])
          .filter((r) => r.current_seat_holder)
          .map((r) => [r.current_seat_holder, r.team]),
      );
      return leadershipOperations(
        tickets.data,
        centralToday(),
        (id) => (id ? (byUser.get(id) ?? null) : null),
        demoMode,
      );
    },
  });
  const onboarding = useQuery({
    queryKey: ["leadership-onboarding", role.userId, demoMode],
    enabled: ready && onboardingAllowed,
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: async () =>
      leadershipOnboarding((await loadOnboarding()).rows, demoMode, centralToday()),
  });
  const owners = useQuery({
    queryKey: ["leadership-owners", role.userId, demoMode],
    enabled: ready && ownersAllowed,
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: () => loadOwners({ data: { demo: demoMode } }),
  });
  const pending = useQuery({
    queryKey: ["leadership-approvals", role.userId, demoMode],
    enabled: ready && role.canOpen("/oversight"),
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const id = role.userId;
      if (!id) return [];
      const result = await readCountedRows<{
        id: string;
        title: string;
        entity_type: string;
        entity_id: string | null;
      }>(
        supabase
          .from("approvals")
          .select("id, title, entity_type, entity_id", { count: "exact" })
          .eq("is_demo", demoMode)
          .eq("status", "pending")
          .eq("approver_id", id)
          .order("created_at")
          .order("id"),
      );
      return result.data;
    },
  });
  const ops = operations.isError ? undefined : operations.data;
  const ob = onboarding.isError ? undefined : onboarding.data;
  const ownerRows = owners.isError
    ? []
    : (owners.data?.rows ?? []).filter(
        (r) => !["closed", "complete", "completed"].includes(r.status),
      );
  const activeOwners = ownerRows.filter((r) => ["active", "target_reached"].includes(r.status));
  const ownerNeeds = activeOwners
    .map((row) => ({ row, flag: ownerAttention(row) }))
    .filter((r) => r.flag);
  const ownerSorted = [...ownerRows].sort(
    (a, b) =>
      (ownerAttention(a)?.rank ?? 99) - (ownerAttention(b)?.rank ?? 99) ||
      a.daysLeft - b.daysLeft ||
      a.id.localeCompare(b.id),
  );
  const refreshing =
    operations.isFetching || onboarding.isFetching || owners.isFetching || pending.isFetching;
  const refresh = () => {
    if (operationsAllowed) void operations.refetch();
    if (onboardingAllowed) void onboarding.refetch();
    if (ownersAllowed) void owners.refetch();
    if (role.canOpen("/oversight")) void pending.refetch();
  };
  const approvals = pending.isError ? [] : (pending.data ?? []);

  return (
    <div data-page-guide="leadership-home" className="min-w-0 space-y-6 pb-8">
      <header className="relative isolate min-h-[160px] overflow-hidden rounded-2xl bg-plate sm:min-h-[156px]">
        <img src={banner?.photo ?? heroImage} alt="" aria-hidden="true" className="absolute inset-0 size-full object-cover" onError={() => setPhotoFailed(true)} />
        <div className="absolute inset-0 bg-gradient-to-r from-plate/90 via-plate/65 to-plate/5" />
        <div className="relative grid min-h-[160px] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-6 sm:min-h-[156px] sm:px-7">
        <div className="min-w-0 text-primary-foreground">
          <p className="text-xs font-medium opacity-80">
            {new Intl.DateTimeFormat("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              timeZone: "America/Chicago",
            }).format(new Date())}
            {demoMode ? " · Practice" : ""}
          </p>
          <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">Leadership Home</h1>
          <p className="mt-1 text-sm opacity-90">Team health. Homes moving forward.</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0 border-card/50 bg-card text-foreground hover:bg-card/90"
          aria-label="Refresh leadership information"
          title="Refresh information"
          disabled={refreshing || !ready}
          onClick={refresh}
        >
          <RefreshCw
            className={refreshing ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"}
          />
        </Button>
        </div>
        {banner && <p className="col-span-2 text-right text-xs text-primary-foreground/80 sm:absolute sm:bottom-3 sm:right-7">{bannerCaption(banner)}</p>}
        </div>
      </header>

      <section aria-label="Team health" className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Users className="size-5 text-primary" />
          Team health
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {operationsAllowed && (
            <div className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5">
              <Button asChild variant="link" className="min-h-11 w-full justify-start px-0 text-base font-semibold text-primary">
                <Link to="/oversight">
                  <span className="mr-3 grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10"><CircleAlert className="size-5" /></span>
                  Operations <ArrowRight className="ml-auto size-4" />
                </Link>
              </Button>
              <div className="grid grid-cols-3 gap-2">
                <Metric label="Open tickets" value={ops?.open.length} />
                <Metric label="Right now" value={ops?.urgent} alert />
                <Metric label="Past due" value={ops?.overdue} alert />
              </div>
              <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                {ops
                  ? `${ops.unclaimed} unclaimed · ${ops.escalated} escalated`
                  : operations.isError
                    ? "Information unavailable"
                    : "Loading…"}
              </p>
            </div>
          )}
          {onboardingAllowed && (
            <div className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5">
              <Button asChild variant="link" className="min-h-11 w-full justify-start px-0 text-base font-semibold text-module-onboarding">
                <Link to="/onboarding">
                  <span className="mr-3 grid size-10 shrink-0 place-items-center rounded-lg bg-module-onboarding/10"><Building2 className="size-5" /></span>
                  Onboarding <ArrowRight className="ml-auto size-4" />
                </Link>
              </Button>
              <div className="grid grid-cols-3 gap-2">
                <Metric label="Current homes" value={ob?.active.length} />
                <Metric label="Behind schedule" value={ob?.behind} alert />
                <Metric label="Handoffs in 14 days" value={ob?.handoffs.length} />
              </div>
              <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                {ob
                  ? `${ob.missing} homes missing setup`
                  : onboarding.isError
                    ? "Information unavailable"
                    : "Loading…"}
              </p>
            </div>
          )}
          {ownersAllowed && (
            <div className="min-w-0 space-y-4 rounded-lg border border-border bg-card p-5">
              <Button asChild variant="link" className="min-h-11 w-full justify-start px-0 text-base font-semibold text-module-owner">
                <Link to="/owner-programs">
                  <span className="mr-3 grid size-10 shrink-0 place-items-center rounded-lg bg-module-owner/10"><HeartHandshake className="size-5" /></span>
                  Active Owner <ArrowRight className="ml-auto size-4" />
                </Link>
              </Button>
              <div className="grid grid-cols-3 gap-2">
                <Metric
                  label="Active programs"
                  value={owners.data && !owners.isError ? activeOwners.length : undefined}
                />
                <Metric
                  label="Need attention"
                  value={owners.data && !owners.isError ? ownerNeeds.length : undefined}
                  alert
                />
                <Metric
                  label="Goal met"
                  value={
                    owners.data && !owners.isError
                      ? activeOwners.filter((r) => r.goalMet).length
                      : undefined
                  }
                />
              </div>
              <p className="border-t border-border pt-3 text-xs text-muted-foreground">
                {owners.data && !owners.isError
                  ? `${ownerRows.length - activeOwners.length} programs in setup or paused`
                  : owners.isError
                    ? "Information unavailable"
                    : "Loading…"}
              </p>
            </div>
          )}
        </div>
      </section>

      {role.canOpen("/oversight") && (pending.isError || approvals.length > 0) && (
        <section aria-label="Your approvals" className="border-l-2 border-state-blocked bg-sunken px-5 py-4">
          <h2 className="text-lg font-semibold">
            Your approvals{approvals.length ? ` (${approvals.length})` : ""}
          </h2>
          <SourceState
            failed={pending.isError}
            loading={pending.isPending}
            retry={() => void pending.refetch()}
          >
            {approvals.slice(0, 5).map((a) => (
              <Button
                asChild
                key={a.id}
                variant="ghost"
                className="h-auto min-h-11 w-full justify-between whitespace-normal px-0 text-left"
              >
                <Link to="/oversight">
                  <span>{a.title}</span>
                  <ArrowRight className="ml-2 size-4 shrink-0" />
                </Link>
              </Button>
            ))}
          </SourceState>
        </section>
      )}

      {operationsAllowed && (
        <section aria-label="Operations detail" className="space-y-4 border-t border-border pt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <CircleAlert className="size-5 text-state-blocked" />
              Important Operations issues
            </h2>
            <span className="shrink-0 text-right text-xs text-muted-foreground">
              {updated(operations.dataUpdatedAt)}
            </span>
          </div>
          <SourceState
            failed={operations.isError}
            loading={!ops}
            retry={() => void operations.refetch()}
          >
            <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="divide-y divide-border">
                  {ops?.important.slice(0, 6).map((t) => (
                    <Button
                      asChild
                      key={t.id}
                      variant="ghost"
                      className="h-auto min-h-11 w-full justify-start whitespace-normal rounded-none px-2 py-4 text-left"
                    >
                      <Link
                        to="/tickets/$ticketId"
                        params={{ ticketId: t.id }}
                        search={{ from: "/dashboard" }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold [overflow-wrap:anywhere]">
                            {t.title || "Ticket"}
                            {t.ref ? ` ${ticketHash(t)}` : ""}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {formatPropertyLabel(t.properties).primary}
                          </span>
                          <span className="mt-1 block text-xs text-state-blocked">
                            {ops.reason(t)}
                          </span>
                          {t.next_action && (
                            <span className="mt-1 block text-sm text-muted-foreground">
                              Next: {t.next_action}
                            </span>
                          )}
                        </span>
                        <ArrowRight className="ml-3 size-4 shrink-0" />
                      </Link>
                    </Button>
                  ))}
                </div>
                {ops?.important.length === 0 && (
                  <p className="py-4 text-sm text-muted-foreground">
                    No urgent, escalated, past-due or unclaimed tickets.
                  </p>
                )}
                <Button asChild variant="link" className="min-h-11 px-0">
                  <Link to="/oversight">
                    View Oversight
                    {ops && ops.important.length > 6
                      ? ` (${ops.important.length} important tickets)`
                      : ""}
                    <ArrowRight className="ml-2 size-4" />
                  </Link>
                </Button>
              </div>
              <div className="min-w-0 space-y-2 border-l-2 border-primary bg-sunken px-5 py-4">
                <h3 className="text-sm font-semibold">By team</h3>
                {ops?.teams
                  .filter((t) => t.team !== null || t.open > 0)
                  .map((t) => (
                    <div key={t.team ?? "other"} className="border-b border-border py-3">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                        <span className="text-sm font-medium">
                          {t.team === "guest_experience"
                            ? "Team A"
                            : t.team === "property_operations"
                              ? "Team B"
                              : "Other / no team"}
                        </span>
                        <span className="text-sm tabular-nums">{t.open} open</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.urgent} right now · {t.overdue} past due · {t.unclaimed} unclaimed
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{t.waiting} waiting</p>
                      {t.team && (
                        <Button asChild variant="link" className="min-h-11 px-0 text-xs">
                          <Link
                            to="/team-queue"
                            search={{ team: t.team === "guest_experience" ? "a" : "b" }}
                          >
                            Open {t.team === "guest_experience" ? "Team A" : "Team B"}
                            <ArrowRight className="ml-2 size-3" />
                          </Link>
                        </Button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          </SourceState>
        </section>
      )}

      <div className="grid min-w-0 gap-8 xl:grid-cols-2">
      {onboardingAllowed && (
        <section aria-label="Onboarding detail" className="min-w-0 space-y-4 border-t border-border pt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Building2 className="size-5 text-module-onboarding" />
              Onboarding homes
            </h2>
            <span className="text-xs text-muted-foreground">
              {updated(onboarding.dataUpdatedAt)}
            </span>
          </div>
          <SourceState
            failed={onboarding.isError}
            loading={!ob}
            retry={() => void onboarding.refetch()}
          >
            <div className="divide-y divide-border">
              {ob &&
                [
                  ...ob.attention,
                  ...ob.active
                    .filter((h) => !ob.attention.some((a) => a.propertyId === h.propertyId))
                    .sort((a, b) => (a.handoffOn ?? "9999").localeCompare(b.handoffOn ?? "9999")),
                ]
                  .slice(0, 6)
                  .map((h) => (
                    <Button
                      asChild
                      key={h.propertyId}
                      variant="ghost"
                      className="h-auto min-h-11 w-full justify-start whitespace-normal rounded-none px-2 py-4 text-left"
                    >
                      <Link
                        to="/onboarding/$propertyId"
                        params={{ propertyId: h.propertyId }}
                        search={{ from: "/dashboard" }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{h.name}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {h.status ||
                              (h.lifecycle === "upcoming" ? "Upcoming" : `Stage ${h.stage}`)}{" "}
                            ·{" "}
                            {h.percentComplete == null
                              ? "No plan yet"
                              : `${h.percentComplete}% complete`}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Handoff: {dateLabel(h.handoffOn)} ·{" "}
                            {h.team.pm ? "Project Manager assigned" : "No Project Manager"}
                          </span>
                          {ob.reason(h) && (
                            <span className="mt-1 block text-xs text-state-blocked">
                              {ob.reason(h)}
                            </span>
                          )}
                          {h.percentComplete != null && <Progress value={h.percentComplete} aria-label={`${h.name} completion`} className="mt-3 h-1.5 max-w-56" />}
                        </span>
                        <ArrowRight className="ml-3 size-4 shrink-0" />
                      </Link>
                    </Button>
                  ))}
            </div>
            {ob?.active.length === 0 && (
              <p className="text-sm text-muted-foreground">No current onboarding homes.</p>
            )}
            <Button asChild variant="link" className="min-h-11 px-0">
              <Link to="/onboarding">
                View all onboarding homes
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </SourceState>
        </section>
      )}

      {ownersAllowed && (
        <section aria-label="Active Owner detail" className="min-w-0 space-y-4 border-t border-border pt-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <HeartHandshake className="size-5 text-module-owner" />
              Active Owner details
            </h2>
            <span className="text-xs text-muted-foreground">{updated(owners.dataUpdatedAt)}</span>
          </div>
          <SourceState
            failed={owners.isError}
            loading={!owners.data}
            retry={() => void owners.refetch()}
          >
            <div className="divide-y divide-border">
              {ownerSorted.slice(0, 6).map((r) => (
                <div key={r.id} className="min-w-0 space-y-2 border-b border-border py-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <h3 className="min-w-0 text-sm font-semibold">{r.ownerName || "Homeowner"}</h3>
                    <Badge variant="outline" className="shrink-0">
                      {PROGRAM_STATUS_META[r.status]?.label ?? r.status}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {r.properties.map((p) => p.name).join(" · ") || "No included home"}
                  </div>
                  <p className="text-sm">
                    {r.reportedHours} logged hours · {r.goalMet ? "Goal met" : "Goal not yet met"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.startedOn
                      ? `${r.daysLeft} days left · Ends ${dateLabel(r.endsOn)}`
                      : "Not started"}{" "}
                    · Last activity: {dateLabel(r.lastOwnerActivityAt)}
                  </p>
                  {ownerAttention(r) && (
                    <p className="text-xs text-state-blocked">{ownerAttention(r)?.reason}</p>
                  )}
                  {r.properties.slice(0, 2).map((p) => (
                    <Button
                      asChild
                      variant="link"
                      key={p.id}
                      className="h-auto min-h-11 max-w-full justify-start whitespace-normal px-0 text-left text-xs"
                    >
                      <Link
                        to="/property/$propertyId"
                        params={{ propertyId: p.id }}
                        search={{ tab: "owner", from: "/dashboard" }}
                      >
                        Open {p.name}
                        <ArrowRight className="ml-2 size-3 shrink-0" />
                      </Link>
                    </Button>
                  ))}
                </div>
              ))}
            </div>
            {ownerRows.length === 0 && (
              <p className="text-sm text-muted-foreground">No current Active Owner programs.</p>
            )}
            <Button asChild variant="link" className="min-h-11 px-0">
              <Link to="/owner-programs">
                View all Active Owner programs
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </SourceState>
        </section>
      )}
      </div>
    </div>
  );
}
