import { formatPropertyLabel } from "@/lib/property-label";
import { doneRecently, taskSavedMessage, type DoneTask } from "@/lib/task-proof";
import { loadTaskProof } from "@/lib/homeowner-has.data";
import { DoneRecentlySection, taskProofText } from "@/components/onboarding/DoneRecently";
import { archiveOnboardingTaskFn, overrideOnboardingTaskDateFn } from "@/lib/onboarding.functions";
import { planCatchUpViewerFn } from "@/lib/plan-catch-up.functions";
import { canUseCatchUp, catchUpSelectable, type CatchUpTask, type CatchUpViewer } from "@/lib/plan-catch-up";
import { TaskRowActions } from "@/components/onboarding/TaskRowActions";
import { TaskWorkOrderChip, useTaskWorkOrderStatuses } from "@/components/onboarding/TaskWorkOrderChip";
import { ChevronRight } from "lucide-react";
import { restoreAssignedRelease } from "@/lib/onboarding-assigned-context";
import {
  onboardingWorkspaceKey,
  canManageOnboardingProperty,
} from "@/lib/onboarding-workspace-view";
import { canEditHomeUtilities } from "@/lib/utilities-task";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState, LoadingPage, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { TaskRow } from "@/components/onboarding/WorkflowTable";
import { TaskDrawer, type SaveTaskInput } from "@/components/onboarding/TaskDrawer";
import { useRole } from "@/hooks/useRole";
import { viewTask, type WorkflowTask } from "@/lib/onboarding-workflow";
import { projectScope, splitByScope } from "@/lib/onboarding-scope";
import { buildReleaseContext, deriveLifecycle } from "@/lib/onboarding-state";
import {
  myWorkSelection,
  followedHomeTasks,
  FOLLOWED_HOMES,
  matchesWorkFilter,
  validateMyWorkSearch,
  MY_TASKS_DATE_QUICKS,
  MY_TASKS_PREFS_DEFAULTS,
  loadMyTasksPrefs,
  saveMyTasksPrefs,
  matchesMyTasksQuicks,
  matchesMyTasksDueRange,
  sortMyTasks,
  groupMyTasks,
  myTasksGroupStartsOpen,
  type MyTasksPrefs,
  type WorkFilter,
} from "@/lib/onboarding-work-views";
import { matchesTaskSearch, matchesTaskTypes, TASK_SEARCH_PLACEHOLDER } from "@/lib/onboarding-task-search";
import {
  activeFilterCount,
  boardHome,
  clearedFilters,
  openSettings,
  settingsOf,
  type MyTasksAddress,
  type MyTasksSavedView,
} from "@/lib/my-tasks-saved-views";
import { archiveMyTasksViewFn, getMyTasksViewsFn, saveMyTasksPrefsFn, saveMyTasksViewFn } from "@/lib/my-tasks-views.functions";
import { MyTasksCalendar } from "@/components/onboarding/MyTasksCalendar";
import { goLiveDate } from "@/lib/my-tasks-calendar";
import { homeFilterOptions, matchesHomeFilters, type HomeFacts } from "@/lib/my-tasks-home-filters";
import { MyTasksBoard, MyTasksFilterPanel, MyTasksLayoutSwitch, MyTasksViewsMenu } from "@/components/onboarding/MyTasksControls";
import { isTestRecord } from "@/lib/test-data";
import { taskViewsFor } from "@/lib/onboarding-task-views";
import { assignablePeople } from "@/lib/assignable-people";
import { ReviewsWaiting } from "@/components/onboarding/ReviewsWaiting";
import { HomeownerTaskChip, MyHomeownersSection, useAnswerReviews, useHomeownerStatus, type AnswerReviewProps } from "@/components/ao/HomeownerStatus";
import { canReviewAnswers } from "@/lib/homeowner-answer-review";
import { myHomeownerHomes, taskChip, type StatusRow } from "@/lib/homeowner-status";
import {
  getOnboardingWorkspace,
  addOnboardingNoteFn,
  recordTaskExceptionFn,
  reopenOnboardingTaskFn,
  saveOnboardingTaskFn,
  submitOwnerApprovalFn,
  recordOwnerTaskDecisionFn,
} from "@/lib/onboarding.functions";

export const Route = createFileRoute("/_authenticated/onboarding/my-work")({
  validateSearch: validateMyWorkSearch,
  head: () => ({
    meta: [
      { title: "My Tasks: Resolve" },
      {
        name: "description",
        content:
          "Every onboarding task assigned to you across homes, grouped into overdue, today, upcoming, blocked and waiting on review.",
      },
      { property: "og:title", content: "My Tasks: Resolve" },
      {
        property: "og:description",
        content: "Your onboarding tasks across every home in one list.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyWork,
});

const today = () => new Date().toISOString().slice(0, 10);

function MyWork() {
  const load = useServerFn(getOnboardingWorkspace);
  const qc = useQueryClient();
  const { userId, readOnly, can, demoMode, isAdmin, isOnboardingDirector } = useRole();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const linkedTask = (search as { task?: string }).task ?? null;
  const [openTaskId, setOpenTaskId] = useState<string | null>(linkedTask);
  // A Task opened from My homeowners may belong to a teammate on one of this person's homes.
  const [openedFromHomeowners, setOpenedFromHomeowners] = useState(false);
  useEffect(() => {
    if (linkedTask) setOpenTaskId(linkedTask);
  }, [linkedTask]);

  const { data, isLoading } = useQuery({
    queryKey: onboardingWorkspaceKey(userId),
    queryFn: () => load(),
    enabled: Boolean(userId),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["onboarding-workspace"] });
  const onError = (e: Error) => toast.error(e.message);

  const saveDate = useMutation({
    mutationFn: useServerFn(overrideOnboardingTaskDateFn),
    onSuccess: () => {
      toast.success("Date override recorded.");
      void refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveTask = useMutation({
    mutationFn: useServerFn(saveOnboardingTaskFn) as never,
    onSuccess: (_r: unknown, vars: { data?: SaveTaskInput } | undefined) => {
      // Nov 17: the Saved message names the Task, and says when it was marked done.
      const before = ((data?.tasks ?? []) as unknown as WorkflowTask[]).find((t) => t.id === vars?.data?.id);
      toast.success(taskSavedMessage({ title: vars?.data?.title ?? before?.title, status: vars?.data?.status, wasDone: before?.status === "complete" }));
      void refresh();
    },
    onError,
  });
  const submitApproval = useMutation({
    mutationFn: useServerFn(submitOwnerApprovalFn) as never,
    onSuccess: () => {
      toast.success("Sent to the homeowner for approval.");
      void refresh();
    },
    onError,
  });
  const recordOwnerDecision = useMutation({
    mutationFn: useServerFn(recordOwnerTaskDecisionFn) as never,
    onSuccess: () => {
      toast.success("Homeowner's answer recorded.");
      void refresh();
    },
    onError,
  });
  const reopenTask = useMutation({
    mutationFn: useServerFn(reopenOnboardingTaskFn) as never,
    onSuccess: () => {
      toast.success("Task reopened.");
      void qc.invalidateQueries({ queryKey: ["onboarding-workspace"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const addObservation = useMutation({
    mutationFn: useServerFn(addOnboardingNoteFn) as never,
    onSuccess: () => {
      toast.success("Observation recorded.");
      void qc.invalidateQueries({ queryKey: ["onboarding-workspace"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Nov 22: the home page's Not needed, in the task window here too.
  const voidTask = useMutation({
    mutationFn: useServerFn(archiveOnboardingTaskFn) as never,
    onSuccess: () => {
      toast.success("Step voided.");
      void refresh();
    },
    onError,
  });
  const recordException = useMutation({
    mutationFn: useServerFn(recordTaskExceptionFn) as never,
    onSuccess: () => {
      toast.success("Exception recorded.");
      void refresh();
    },
    onError,
  });

  const allTasks = useMemo(() => (data?.tasks ?? []) as unknown as WorkflowTask[], [data?.tasks]);
  const selection = myWorkSelection(
    allTasks,
    userId,
    search.who,
    can("handoff_review"),
    data?.projects ?? [],
  );
  const who = selection.who;
  // Part 3 (3.5): the homes this person added to My homes.
  const follows = useQuery({
    queryKey: ["onboarding-follows-mine", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("onboarding_follows").select("property_id").eq("user_id", userId!);
      if (error) throw new Error(error.message);
      return new Set((rows ?? []).map((r) => r.property_id as string));
    },
  });
  const followedOnly = search.home === FOLLOWED_HOMES;
  // Completed tasks stay in the pool so the Completed quick filter can show them.
  const mine = followedOnly ? followedHomeTasks(allTasks, follows.data ?? new Set<string>(), search.who, userId) : selection.tasks;

  // Homeowner status (Admin, Nov 16): the homes this person works on, for "My homeowners", plus
  // the homes of the listed Tasks for their row chips. Read only.
  const homeownerPerson = who === "me" ? userId : who === "all" || who === "unassigned" ? null : who;
  const homeownerHomes = useMemo(() => {
    const projects = (data?.projects ?? []) as { property_id: string; project_manager: string | null; status: string }[];
    // Everyone's Tasks: the homes this person may see the whole team's work on.
    if (who === "all" || who === "unassigned") {
      return myHomeownerHomes({ person: userId, allHomes: can("handoff_review"), projects, tasks: [] });
    }
    return myHomeownerHomes({
      person: homeownerPerson,
      allHomes: who === "me" && (isOnboardingDirector || isAdmin),
      projects,
      tasks: allTasks as unknown as { property_id: string; assigned_to: string | null; status: string; archived_at?: string | null }[],
    });
  }, [data?.projects, allTasks, who, homeownerPerson, isOnboardingDirector, isAdmin, can, userId]);
  const statusHomes = useMemo(
    () => [...new Set([...homeownerHomes, ...mine.map((t) => t.property_id)])],
    [homeownerHomes, mine],
  );
  // Nov 22: My homeowners reads every homeowner answer, so unreviewed ones never age out.
  const homeownerStatus = useHomeownerStatus(statusHomes, demoMode, Boolean(data), true);
  const answerReviews = useAnswerReviews([...homeownerHomes], Boolean(data));
  const answerReview = useMemo<AnswerReviewProps>(() => {
    const pm = new Map<string, { pm: string | null; at: string }>();
    for (const p of (data?.projects ?? []) as { property_id: string; project_manager: string | null; status: string; created_at?: string | null }[]) {
      if (p.status === "cancelled") continue;
      const at = p.created_at ?? "";
      const cur = pm.get(p.property_id);
      if (!cur || at > cur.at) pm.set(p.property_id, { pm: p.project_manager, at });
    }
    const titles = new Map(allTasks.map((t) => [t.id, t.title] as const));
    return {
      data: answerReviews.data,
      canReview: (propertyId) =>
        !readOnly && canReviewAnswers({ userId, projectManager: pm.get(propertyId)?.pm ?? null, isOnboardingDirector, isAdmin }),
      taskTitle: (taskId) => (taskId ? titles.get(taskId) ?? null : null),
    };
  }, [answerReviews.data, data?.projects, allTasks, readOnly, userId, isOnboardingDirector, isAdmin]);
  const statusNow = useMemo(() => new Date(), [homeownerStatus.data]);

  // Nov 17: the person's own finished Tasks (last 7 days) and the proof on finished rows.
  const doneNow = useMemo(() => new Date(), [data]);
  const recentDone = useMemo(
    () => doneRecently(allTasks as unknown as (DoneTask & { evidence_note?: string | null })[], homeownerPerson, doneNow),
    [allTasks, homeownerPerson, doneNow],
  );
  const proofTasks = useMemo(() => {
    const byId = new Map<string, DoneTask>();
    for (const t of [...recentDone, ...(mine as unknown as DoneTask[]).filter((t) => t.status === "complete")]) byId.set(t.id, t);
    return [...byId.values()];
  }, [recentDone, mine]);
  const proofKey = proofTasks.map((t) => t.id).sort();
  const taskProof = useQuery({
    queryKey: ["task-proof", proofKey],
    enabled: proofKey.length > 0,
    staleTime: 60_000,
    queryFn: () => loadTaskProof({ taskIds: proofKey, completerIds: proofTasks.map((t) => t.completed_by ?? "").filter(Boolean) }),
  });

  // Nov 22: the home page's row actions need the same per-home permission read as its Tasks tab.
  const canEdit = !readOnly && can("handoff_request");
  const homeKey = [...new Set(mine.map((t) => t.property_id))].sort().join(",");
  const homeIds = useMemo(() => (homeKey ? homeKey.split(",") : []), [homeKey]);
  const viewerFn = useServerFn(planCatchUpViewerFn);
  const viewerQueries = useQueries({
    queries: homeIds.map((id) => ({
      queryKey: ["plan-catch-up-viewer", id, userId],
      enabled: Boolean(userId) && canEdit,
      staleTime: 60 * 1000,
      queryFn: () => viewerFn({ data: { propertyId: id } }),
    })),
  });
  const viewers = new Map<string, CatchUpViewer | null>(
    homeIds.map((id, i) => {
      const d = viewerQueries[i]?.data;
      return [id, d && userId ? { ...d, userId } : null];
    }),
  );

  // Each person's last view choices (Group by home included): saved for them once the staged
  // onboarding-task-views change is applied, and always remembered in their own browser too.
  const address: MyTasksAddress = { who: search.who, program: search.program, home: search.home, state: search.state, ...(search.q ? { q: search.q } : {}) };
  const [prefs, setPrefs] = useState<MyTasksPrefs>(MY_TASKS_PREFS_DEFAULTS);
  const touched = useRef(false);
  useEffect(() => {
    if (userId) setPrefs(loadMyTasksPrefs(window.localStorage, userId));
  }, [userId]);
  const loadViews = useServerFn(getMyTasksViewsFn);
  const savedViews = useQuery({ queryKey: ["my-tasks-views", userId], enabled: Boolean(userId), queryFn: () => loadViews() });
  useEffect(() => {
    const server = savedViews.data?.prefs;
    if (server && !touched.current) setPrefs(openSettings(server).prefs);
  }, [savedViews.data?.prefs]);
  const savePrefsFn = useServerFn(saveMyTasksPrefsFn);
  const prefsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rememberOnServer = (next: MyTasksPrefs, addr: MyTasksAddress) => {
    if (savedViews.data?.pending !== false) return;
    if (prefsTimer.current) clearTimeout(prefsTimer.current);
    prefsTimer.current = setTimeout(() => {
      void savePrefsFn({ data: { settings: settingsOf(addr, next) as unknown as Record<string, unknown> } }).catch(() => undefined);
    }, 600);
  };
  const updatePrefs = (patch: Partial<MyTasksPrefs>) => {
    touched.current = true;
    setPrefs((current) => {
      const next = { ...current, ...patch };
      saveMyTasksPrefs(window.localStorage, userId, next);
      rememberOnServer(next, address);
      return next;
    });
  };
  const setAddress = (patch: Partial<MyTasksAddress>) => {
    const next = { ...address, ...patch };
    void navigate({ search: { ...search, ...patch, ...(next.q ? { q: next.q } : { q: undefined }) } as never, replace: true });
    touched.current = true;
    rememberOnServer(prefs, next);
  };
  const saveViewFn = useServerFn(saveMyTasksViewFn);
  const saveView = useMutation({
    mutationFn: (name: string) => saveViewFn({ data: { name, settings: settingsOf(address, prefs) as unknown as Record<string, unknown> } }),
    onSuccess: () => {
      toast.success("View saved.");
      void savedViews.refetch();
    },
    onError,
  });
  const removeViewFn = useServerFn(archiveMyTasksViewFn);
  const removeView = useMutation({
    mutationFn: (id: string) => removeViewFn({ data: { id } }),
    onSuccess: () => void savedViews.refetch(),
    onError,
  });
  const openView = (v: MyTasksSavedView) => {
    const opened = openSettings(v.settings);
    touched.current = true;
    setPrefs(opened.prefs);
    saveMyTasksPrefs(window.localStorage, userId, opened.prefs);
    rememberOnServer(opened.prefs, opened.address);
    void navigate({
      search: { ...(linkedTask ? { task: linkedTask } : {}), ...opened.address, q: opened.address.q || undefined } as never,
      replace: true,
    });
  };

  // One Breezeway status read for every Task this view can list (before the loading return, so hook order holds).
  const workOrders = useTaskWorkOrderStatuses(mine.map((t) => t.id));

  if (isLoading || !data) return <LoadingPage />;

  const propertyName = (id: string) =>
    data.properties.find((p) => p.id === id)?.name ?? "Unknown home";
  // Same reading as Onboarding Home's Today, for me (src/lib/onboarding-task-views.ts).
  const views = taskViewsFor(data as never, allTasks, mine);
  const t0 = today();

  // Active Owner homes are the ones whose live project carries the module.
  const activeOwnerHomes = new Set(
    (data.projects ?? [])
      .filter((p) => p.status !== "cancelled" && (p.modules ?? []).includes("active_owner"))
      .map((p) => p.property_id),
  );
  // Help ticket #87: each home's Onboarding Home database fields, from its live project.
  const homeFacts = new Map<string, HomeFacts>();
  for (const p of data.properties) homeFacts.set(p.id, { property_id: p.id, market: p.market ?? null, planned_closing_on: p.planned_closing_on ?? null });
  for (const p of (data.projects ?? []) as unknown as (HomeFacts & { status?: string })[]) {
    if (p.status === "cancelled") continue;
    const prev = homeFacts.get(p.property_id);
    homeFacts.set(p.property_id, { ...prev, ...p, market: prev?.market ?? null, planned_closing_on: p.planned_closing_on ?? prev?.planned_closing_on ?? null });
  }
  const homeOptions = homeFilterOptions(
    [...new Set(views.map((v) => v.task.property_id))].map((id) => homeFacts.get(id) ?? { property_id: id }),
  );
  // Nov 23: the Filter panel's choices, the Task type and the search bar (text, type, role, tag).
  const base = views
    .filter((v) => matchesHomeFilters(homeFacts.get(v.task.property_id), prefs.homes))
    .filter((v) =>
      search.program === "all"
        ? true
        : search.program === "active_owner"
          ? activeOwnerHomes.has(v.task.property_id)
          : !activeOwnerHomes.has(v.task.property_id),
    )
    .filter((v) => (search.home === "all" || followedOnly ? true : v.task.property_id === search.home))
    .filter((v) => matchesWorkFilter(v, search.state as WorkFilter))
    .filter((v) => matchesTaskTypes(v.task, prefs.types))
    .filter((v) => matchesTaskSearch(v.task, search.q ?? ""))
    .filter((v) => matchesMyTasksDueRange(v, prefs.from, prefs.to));
  const filtered = base.filter((v) => matchesMyTasksQuicks(v, prefs.quick, t0));
  const sorted = sortMyTasks(filtered, prefs.sort, propertyName);
  // The board shows every column (Done included) unless a due date button is on.
  const dateQuickOn = prefs.quick.some((q) => MY_TASKS_DATE_QUICKS.includes(q));
  const boardPool = sortMyTasks(dateQuickOn ? filtered : base, "due", propertyName);
  const boardHomes = [...new Set(boardPool.map((v) => v.task.property_id))]
    .map((id) => ({ id, label: propertyName(id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const boardOn = prefs.layout === "board";
  const calendarOn = prefs.layout === "calendar";
  const shownHome = boardHome(prefs.board, search.home, boardHomes.map((h) => h.id));
  const filterCount = activeFilterCount(address, prefs, selection.canBrowseTeam);
  const groups = groupMyTasks(sorted, prefs.group, t0, propertyName);

  const openTask =
    mine.find((t) => t.id === openTaskId) ??
    (openedFromHomeowners ? allTasks.find((t) => t.id === openTaskId) : undefined) ??
    null;
  const openHomeownerRow = (row: StatusRow) => {
    if (row.taskId && allTasks.some((t) => t.id === row.taskId)) {
      setOpenedFromHomeowners(true);
      setOpenTaskId(row.taskId);
      return;
    }
    void navigate({ to: "/onboarding/$propertyId", params: { propertyId: row.propertyId }, search: { tab: "owner" } as never });
  };
  const assignedDrawerContext = data.assignedWorkContexts.find(
    (context) => context.propertyId === openTask?.property_id,
  );
  const drawerSiblings = assignedDrawerContext
    ? assignedDrawerContext.tasks
    : openTask
      ? splitByScope(
          allTasks.filter((t) => t.property_id === openTask.property_id),
          projectScope(
            data.projects.find(
              (p) => p.property_id === openTask.property_id && p.status !== "cancelled",
            ) ?? null,
          ),
        ).inScope
      : [];
  const drawerProperty = data.properties.find((p) => p.id === openTask?.property_id);
  const drawerRelease = assignedDrawerContext
    ? restoreAssignedRelease(assignedDrawerContext)
    : drawerProperty
      ? buildReleaseContext({
          property: drawerProperty,
          project:
            data.projects.find(
              (p) => p.property_id === drawerProperty.id && p.status !== "cancelled",
            ) ?? null,
          tasks: drawerSiblings,
          handoff:
            data.handoffs.find(
              (h) =>
                h.property_id === drawerProperty.id &&
                ["requested", "accepted_pending_live"].includes(h.status),
            ) ?? null,
          stageCaptures: data.stageCaptures.filter(
            (capture) => capture.propertyId === drawerProperty.id,
          ),
          excludedTaskIds: allTasks
            .filter(
              (task) =>
                task.property_id === drawerProperty.id &&
                !drawerSiblings.some((sibling) => sibling.id === task.id),
            )
            .map((task) => task.id),
        })
      : undefined;
  // A home Operations has accepted keeps its plan as history, as on the home page.
  const lockedHomes = new Map<string, boolean>();
  const homeLocked = (propertyId: string) => {
    if (!lockedHomes.has(propertyId)) {
      const property = data.properties.find((p) => p.id === propertyId);
      lockedHomes.set(
        propertyId,
        !property ||
          deriveLifecycle({
            property: property as never,
            project: (data.projects.find((p) => p.property_id === propertyId && p.status !== "cancelled") ?? null) as never,
            tasks: allTasks.filter((t) => t.property_id === propertyId) as never,
            handoff: (data.handoffs.find(
              (h) => h.property_id === propertyId && ["requested", "accepted_pending_live"].includes(h.status),
            ) ?? null) as never,
          }).locked,
      );
    }
    return lockedHomes.get(propertyId)!;
  };
  const rowActionsOn = (task: WorkflowTask) => {
    const viewer = viewers.get(task.property_id) ?? null;
    return Boolean(
      canEdit && viewer && canUseCatchUp(viewer) && catchUpSelectable(viewer, task as unknown as CatchUpTask) && !homeLocked(task.property_id),
    );
  };

  const asides = (
    <>
      <ReviewsWaiting propertyName={propertyName} />

      <MyHomeownersSection
        data={homeownerStatus.data}
        homes={homeownerHomes}
        loading={homeownerStatus.isLoading}
        failed={homeownerStatus.isError}
        onRetry={() => void homeownerStatus.refetch()}
        onOpen={openHomeownerRow}
        review={answerReview}
      />

      {homeownerPerson ? (
        <DoneRecentlySection
          tasks={recentDone}
          proof={taskProof.data}
          propertyName={propertyName}
          onOpen={(id) => {
            setOpenedFromHomeowners(!mine.some((t) => t.id === id));
            setOpenTaskId(id);
          }}
        />
      ) : null}
    </>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Onboarding"
        title="My Tasks"
        description="Onboarding tasks assigned to you across every home, in the order they need attention."
      />

      <div className="flex flex-wrap items-center gap-2" aria-label="My Tasks view">
        <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search tasks"
            placeholder={TASK_SEARCH_PLACEHOLDER}
            maxLength={120}
            value={search.q ?? ""}
            onChange={(e) => setAddress({ q: e.target.value })}
            className="min-h-11 pl-9"
          />
        </div>
        <MyTasksFilterPanel
          address={address}
          prefs={prefs}
          count={filterCount}
          canBrowseTeam={selection.canBrowseTeam}
          people={assignablePeople(data.people)}
          homes={data.properties.filter((p) => !isTestRecord(p)).map((p) => ({ id: p.id, label: formatPropertyLabel(p).primary }))}
          followsCount={follows.data?.size ?? 0}
          homeOptions={homeOptions}
          onAddress={setAddress}
          onPrefs={updatePrefs}
          onClear={() => {
            const c = clearedFilters(prefs);
            updatePrefs(c.prefs);
            setAddress({ ...c.address, q: "" });
          }}
        />
        <MyTasksViewsMenu
          views={savedViews.data?.views ?? []}
          pending={savedViews.data?.pending !== false}
          saving={saveView.isPending}
          onSave={(name) => saveView.mutate(name)}
          onOpen={openView}
          onRemove={(v) => removeView.mutate(v.id)}
        />
        <MyTasksLayoutSwitch layout={prefs.layout} onLayout={(layout) => updatePrefs({ layout })} />
      </div>

      {boardOn ? (
        <MyTasksBoard
          views={boardPool}
          homes={boardHomes}
          home={shownHome}
          onHome={(board) => updatePrefs({ board })}
          people={data.people}
          onOpen={(t) => {
            setOpenedFromHomeowners(false);
            setOpenTaskId(t.id);
          }}
        />
      ) : null}

      {calendarOn ? (
        <MyTasksCalendar
          views={sorted}
          goLives={[...new Set(sorted.map((v) => v.task.property_id))].flatMap((id) => {
            const proj = (data.projects ?? []).find((x) => x.property_id === id && x.status !== "cancelled") as
              | { committed_handoff_on?: string | null; target_handoff_on?: string | null }
              | undefined;
            const date = proj ? goLiveDate(proj) : null;
            return date ? [{ propertyId: id, date, label: propertyName(id) }] : [];
          })}
          homeName={propertyName}
          today={t0}
          canMove={canEdit}
          saving={saveDate.isPending}
          onOpen={(t) => {
            setOpenedFromHomeowners(false);
            setOpenTaskId(t.id);
          }}
          onMove={(t, dueOn, reason) =>
            saveDate.mutate({ data: { taskId: t.id, expectedUpdatedAt: (t as { updated_at?: string | null }).updated_at ?? "", dueOn, reason } })
          }
        />
      ) : null}

      {!boardOn && !calendarOn && filtered.length === 0 && (
        <EmptyState
          title="Nothing matches"
          hint="No onboarding task matches this view right now."
        />
      )}

      {(boardOn || calendarOn ? [] : groups)
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <details key={`${prefs.group}:${g.key}`} open={myTasksGroupStartsOpen(prefs.group, g.key)} className="group surface overflow-hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden="true" />
              <span className="min-w-0">
              <p className="text-sm font-semibold">
                {g.label} <span className="numeric text-muted-foreground">({g.items.length})</span>
              </p>
              <p className="text-xs text-muted-foreground">{g.hint}</p>
              </span>
            </summary>
            {g.items
              .map((v) => (
                <div key={v.task.id} className="flex items-center border-b border-border/60 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <TaskRow
                      view={v}
                      people={data.people}
                      selected={openTaskId === v.task.id}
                      onSelect={(t) => {
                        setOpenedFromHomeowners(false);
                        setOpenTaskId(t.id);
                      }}
                      showProperty={propertyName(v.task.property_id)}
                      linkProperty
                      extra={(() => {
                        const chip = homeownerStatus.data
                          ? taskChip(
                              { id: v.task.id, done: v.task.status === "complete", completedAt: (v.task as { completed_at?: string | null }).completed_at ?? null },
                              homeownerStatus.data,
                              statusNow,
                            )
                          : null;
                        const done = v.task.status === "complete" ? (
                          <span className="mt-1 block text-xs text-muted-foreground" data-task-proof={v.task.id}>
                            {taskProofText(v.task as unknown as DoneTask, taskProof.data)}
                          </span>
                        ) : null;
                        const wo = workOrders.data?.[v.task.id];
                        return chip || done || wo ? <>{chip ? <HomeownerTaskChip chip={chip} /> : null}{wo ? <span className="mt-1 block"><TaskWorkOrderChip status={wo} /></span> : null}{done}</> : null;
                      })()}
                    />
                  </div>
                  <span className="flex w-12 shrink-0 justify-center">
                    {rowActionsOn(v.task) ? (
                      <TaskRowActions
                        propertyId={v.task.property_id}
                        homeName={propertyName(v.task.property_id)}
                        task={v.task}
                        onChanged={() => void qc.invalidateQueries()}
                      />
                    ) : null}
                  </span>
                </div>
              ))}
          </details>
        ))}

      {asides}

      <TaskDrawer
        task={openTask}
        tasks={drawerSiblings}
        {...(drawerRelease ? { release: drawerRelease } : {})}
        people={data.people}
        propertyName={openTask ? propertyName(openTask.property_id) : ""}
        disabled={!canEdit || !drawerRelease || drawerRelease.locked}
        canRecordException={can("handoff_review")}
        canManageTask={canManageOnboardingProperty(
          userId,
          can("handoff_review"),
          openTask?.property_id,
          data.projects,
        )}
        canEditUtilities={canEditHomeUtilities(userId, can("handoff_review"), openTask?.property_id, data.projects)}
        onClose={() => {
          setOpenTaskId(null);
          setOpenedFromHomeowners(false);
        }}
        onAdvance={(id) => setOpenTaskId(mine.some((t) => t.id === id) ? id : null)}
        linkProperty
        onVoid={(taskId: string, reason: string) => {
          voidTask.mutate({ data: { taskId, reason } } as never);
          setOpenTaskId(null);
        }}
        onSave={(input: SaveTaskInput) => saveTask.mutate({ data: input } as never)}
        onSaveDate={(taskId, expectedUpdatedAt, dueOn, reason) =>
          saveDate.mutate({ data: { taskId, expectedUpdatedAt, dueOn, reason } })
        }
        onSubmitApproval={(taskId, version, note) =>
          submitApproval.mutate({ data: { taskId, version, note } } as never)
        }
        onReopen={(taskId, reason) => reopenTask.mutate({ data: { taskId, reason } } as never)}
        onAddObservation={(taskId, body) =>
          addObservation.mutate({
            data: { propertyId: openTask?.property_id ?? "", taskId, body, mentions: [] },
          } as never)
        }
        onRecordOwnerDecision={(taskId, approved, note, evidenceUrl) =>
          recordOwnerDecision.mutate({
            data: { taskId, approved, note, ...(evidenceUrl ? { evidenceUrl } : {}) },
          } as never)
        }
        onRecordException={(taskId, reason) =>
          recordException.mutate({ data: { taskId, reason } } as never)
        }
      />
    </div>
  );
}
