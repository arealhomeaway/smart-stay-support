import { Link, useRouterState } from "@tanstack/react-router";
import { FolderOpen, Handshake, KeyRound, Sparkles, History, Wrench, CalendarDays } from "lucide-react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

/**
 * Homeowner navigation: Home, Opportunities, Documents & Photos, My Team. The home chosen in
 * the page's "Viewing" filter travels with every link.
 */
const items: { view: undefined | "opportunities" | "documents" | "team" | "history" | "work" | "stays"; label: string; icon: typeof KeyRound }[] = [
  { view: undefined, label: "Home", icon: KeyRound },
  { view: "opportunities", label: "Opportunities", icon: Sparkles },
  { view: "history", label: "My history", icon: History },
  { view: "work", label: "Work at your home", icon: Wrench },
  { view: "stays", label: "Stay records", icon: CalendarDays },
  { view: "documents", label: "Documents & Photos", icon: FolderOpen },
  { view: "team", label: "My Team", icon: Handshake },
];

const buttonClass =
  "h-10 rounded-lg font-medium data-[active=true]:bg-sidebar-primary data-[active=true]:font-semibold data-[active=true]:text-sidebar-primary-foreground data-[active=true]:shadow-sm data-[active=true]:[&>svg]:text-sidebar-primary-foreground";

export function OwnerSidebarNav() {
  const search = useRouterState({
    select: (s) => s.location.search as { home?: string; view?: string },
  });
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onOwner = path === "/owner";

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/50">
        My homes
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.label}>
              <SidebarMenuButton
                asChild
                isActive={item.view === "history" ? !onOwner && path === "/owner/history" : item.view === "work" ? path === "/owner/work" : item.view === "stays" ? path === "/owner/stays" : onOwner && search.view === item.view}
                tooltip={item.label}
                className={buttonClass}
              >
                {item.view === "history" ? <Link to="/owner/history" search={{ ...(search.home ? { home: search.home } : {}) }}><item.icon aria-hidden="true" /><span>{item.label}</span></Link> : item.view === "work" || item.view === "stays" ? <Link to={item.view === "work" ? "/owner/work" : "/owner/stays"} search={{ ...(search.home ? { home: search.home } : {}) }}><item.icon aria-hidden="true" /><span>{item.label}</span></Link> : <Link
                  to="/owner"
                  search={{ ...(search.home ? { home: search.home } : {}), ...(item.view ? { view: item.view } : {}) }}
                  {...(item.view ? {} : { "data-tour": "owner" })}
                >
                  <item.icon aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
