import { formatPropertyLabel, matchesPropertySearch, propertySearchText } from "@/lib/property-label";
import { ticketHash } from "@/lib/ticket-number";
import { readCountedRows } from "@/lib/read-all-rows";
import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { notionBadge } from "@/lib/notion-ticket-display";
import { useServerFn } from "@tanstack/react-start";
import { useRole } from "@/hooks/useRole";
import { searchOnboardingTasksFn } from "@/lib/onboarding-search.functions";
import { onboardingTaskHref } from "@/lib/onboarding-search";

export type SearchTarget = { to: string; label: string; group: string; keywords?: string };

/**
 * Search Resolve.
 *
 * Two things live here, and both are what the name promises: the destinations
 * the signed-in person may open, and the actual work — tickets by reference,
 * title or guest, and homes by name or address. Typing a ticket number should
 * open that ticket, not send the employee to a queue to search again.
 */
export function GlobalSearch({ targets }: { targets: SearchTarget[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const q = term.trim();
  // Nov 12 item 30: onboarding Tasks by title and home name, for people who open Onboarding.
  const { can } = useRole();
  const searchTasks = useServerFn(searchOnboardingTasksFn);
  const onboardingOn = can("onboarding_workspace");
  const { data: taskHits, isFetching: tasksFetching } = useQuery({
    queryKey: ["global-search-onboarding-tasks", q],
    enabled: open && onboardingOn && q.length >= 2,
    staleTime: 15_000,
    queryFn: () => searchTasks({ data: { term: q.slice(0, 80) } }),
  });
  const { data: records, isFetching } = useQuery({
    queryKey: ["global-search", q],
    enabled: open && q.length >= 2,
    staleTime: 15_000,
    queryFn: async () => {
      const like = `%${q}%`;
      const asRef = Number.parseInt(q.replace(/^#/, ""), 10);
      const ticketFilter = [
        `title.ilike.${like}`,
        `guest_name.ilike.${like}`,
        ...(Number.isFinite(asRef) ? [`ref.eq.${asRef}`] : []),
      ].join(",");

      const [tickets, properties] = await Promise.all([
        supabase
          .from("tickets")
          .select("id, ref, title, status, reported_at, external_source, external_status, properties(name, nickname, address_line1, unit, city, state, postal_code, ownerrez_property_id)")
          .is("archived_at", null)
          .or(ticketFilter)
          .order("reported_at", { ascending: false })
          .limit(6),
        readCountedRows(supabase
          .from("properties")
          .select("id, name, nickname, listing_alias, address_line1, city, unit, state, postal_code, ownerrez_property_id", { count: "exact" })
          .order("id")),
      ]);

      return {
        tickets: tickets.data ?? [],
        properties: (properties.data ?? []).filter(p => matchesPropertySearch(p, q)).slice(0, 6),
      };
    },
  });

  const go = (to: string) => {
    setOpen(false);
    setTerm("");
    void router.navigate({ to });
  };

  const groups = [...new Set(targets.map((t) => t.group))];

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="min-h-11 w-full justify-start gap-2 text-muted-foreground sm:w-64"
      >
        <Search className="size-4" aria-hidden="true" />
        <span className="truncate">Search Resolve</span>
        <kbd className="ml-auto hidden rounded border px-1.5 text-[0.65rem] sm:inline">⌘K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput
          placeholder={onboardingOn ? "Search tickets, homes, onboarding tasks and sections…" : "Search tickets, homes and sections…"}
          value={term}
          onValueChange={setTerm}
        />
        <CommandList>
          <CommandEmpty>{isFetching || tasksFetching ? "Searching…" : "Nothing matches that."}</CommandEmpty>

          {(records?.tickets.length ?? 0) > 0 && (
            <CommandGroup heading="Tickets">
              {records?.tickets.map((t) => (
                <CommandItem
                  key={t.id}
                  value={`ticket ${t.ref} ${t.title}`}
                  onSelect={() => go(`/tickets/${t.id}`)}
                >
                  <span className="numeric mr-2 text-xs text-muted-foreground">{ticketHash(t)}</span>
                  <span className="truncate">{t.title}</span>
                  {notionBadge(t) && (
                    <span className="ml-2 shrink-0 rounded border border-border px-1.5 text-xs text-muted-foreground">
                      {notionBadge(t)}
                    </span>
                  )}
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">
                    {formatPropertyLabel(t.properties).primary}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {(records?.properties.length ?? 0) > 0 && (
            <CommandGroup heading="Homes">
              {records?.properties.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`home ${propertySearchText(p)} ${q}`}
                  onSelect={() => go(`/property/${p.id}`)}
                >
                  <span className="truncate">{formatPropertyLabel(p).primary}</span>
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">
                    {formatPropertyLabel(p).secondary}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {onboardingOn && (taskHits?.hits.length ?? 0) > 0 && (
            <CommandGroup heading="Onboarding Tasks">
              {taskHits?.hits.map((t) => (
                <CommandItem
                  key={t.id}
                  value={`onboarding task ${t.id} ${t.title} ${t.homeName} ${q}`}
                  onSelect={() => {
                    setOpen(false);
                    setTerm("");
                    void router.navigate({ href: onboardingTaskHref(t) });
                  }}
                >
                  <span className="truncate">{t.title}</span>
                  <span className="ml-auto truncate pl-3 text-xs text-muted-foreground">{t.homeName}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {groups.map((group) => (
            <CommandGroup key={group} heading={group}>
              {targets
                .filter((t) => t.group === group)
                .map((t) => (
                  <CommandItem
                    key={t.to}
                    value={`${t.label} ${t.keywords ?? ""}`}
                    onSelect={() => go(t.to)}
                  >
                    {t.label}
                  </CommandItem>
                ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
