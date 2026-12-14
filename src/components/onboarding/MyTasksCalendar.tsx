/** My Tasks calendar (help ticket #87): the filtered Tasks by due date, handoff dates, drag to move a due date. */
import { useState } from "react";
import { ChevronLeft, ChevronRight, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { byDay, isReschedule, monthGrid, monthOf, shiftMonth } from "@/lib/my-tasks-calendar";
import type { TaskView, WorkflowTask } from "@/lib/onboarding-workflow";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthLabel = (m: string) =>
  new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export function MyTasksCalendar(p: {
  views: TaskView[];
  goLives: { propertyId: string; date: string; label: string }[];
  homeName: (id: string) => string;
  today: string;
  canMove: boolean;
  saving: boolean;
  onOpen: (task: WorkflowTask) => void;
  onMove: (task: WorkflowTask, dueOn: string, reason: string) => void;
}) {
  const [month, setMonth] = useState(monthOf(p.today));
  const [moving, setMoving] = useState<{ task: WorkflowTask; to: string } | null>(null);
  const [reason, setReason] = useState("");
  const [over, setOver] = useState<string | null>(null);
  const tasks = byDay(p.views, (v) => v.task.due_on);
  const lives = byDay(p.goLives, (g) => g.date);
  const undated = p.views.filter((v) => !v.task.due_on).length;
  const weeks = monthGrid(month);

  const drop = (date: string, id: string) => {
    setOver(null);
    const v = p.views.find((x) => x.task.id === id);
    if (!v || !isReschedule(v.task.due_on, date)) return;
    setReason("");
    setMoving({ task: v.task, to: date });
  };

  return (
    <section className="surface overflow-hidden" aria-label="Calendar">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <Button variant="ghost" size="icon" className="size-11" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft className="size-4" />
        </Button>
        <div className="text-center">
          <p className="font-semibold">{monthLabel(month)}</p>
          <button type="button" className="min-h-6 text-xs text-primary" onClick={() => setMonth(monthOf(p.today))}>Today</button>
        </div>
        <Button variant="ghost" size="icon" className="size-11" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight className="size-4" />
        </Button>
      </div>

      {/* Phone: one list of days with something on them. */}
      <ol className="divide-y divide-border sm:hidden" aria-label="Days">
        {weeks.flat().filter((d) => d.inMonth && (tasks.has(d.date) || lives.has(d.date))).map((d) => (
          <li key={d.date} className="px-3 py-2">
            <p className={cn("text-xs font-semibold", d.date === p.today && "text-primary")}>{dayLabel(d.date)}</p>
            <DayItems date={d.date} {...{ tasks, lives, p }} />
          </li>
        ))}
      </ol>

      {/* Larger screens: the month grid. */}
      <div className="hidden sm:block">
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((w) => <div key={w} className="px-2 py-1">{w}</div>)}
        </div>
        {weeks.map((week) => (
          <div key={week[0]!.date} className="grid grid-cols-7 border-b border-border last:border-b-0">
            {week.map((d) => (
              <div
                key={d.date}
                data-date={d.date}
                aria-label={dayLabel(d.date)}
                onDragOver={p.canMove ? (e) => { e.preventDefault(); setOver(d.date); } : undefined}
                onDragLeave={() => setOver((o) => (o === d.date ? null : o))}
                onDrop={p.canMove ? (e) => { e.preventDefault(); drop(d.date, e.dataTransfer.getData("text/task")); } : undefined}
                className={cn(
                  "min-h-28 min-w-0 border-r border-border p-1 last:border-r-0",
                  !d.inMonth && "bg-muted/30 text-muted-foreground",
                  over === d.date && "bg-primary/10",
                )}
              >
                <p className={cn("mb-1 text-xs", d.date === p.today && "font-bold text-primary")}>{Number(d.date.slice(8))}</p>
                <DayItems date={d.date} {...{ tasks, lives, p }} />
              </div>
            ))}
          </div>
        ))}
      </div>
      {undated ? <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{undated} with no due date are in the list only.</p> : null}

      <Dialog open={Boolean(moving)} onOpenChange={(o) => !o && setMoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move to {moving ? dayLabel(moving.to) : ""}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm">{moving?.task.title}</p>
          <div className="space-y-1">
            <Label htmlFor="cal-reason">Reason</Label>
            <Textarea id="cal-reason" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" className="min-h-11" onClick={() => setMoving(null)}>Cancel</Button>
            <Button
              className="min-h-11"
              disabled={reason.trim().length < 3 || p.saving}
              onClick={() => {
                if (moving) p.onMove(moving.task, moving.to, reason.trim());
                setMoving(null);
              }}
            >
              Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function DayItems({ date, tasks, lives, p }: {
  date: string;
  tasks: Map<string, TaskView[]>;
  lives: Map<string, { propertyId: string; date: string; label: string }[]>;
  p: { homeName: (id: string) => string; canMove: boolean; today: string; onOpen: (t: WorkflowTask) => void };
}) {
  return (
    <ul className="space-y-1">
      {(lives.get(date) ?? []).map((g) => (
        <li key={`gl-${g.propertyId}`} className="flex items-center gap-1 rounded bg-emerald-100 px-1 py-0.5 text-xs font-medium text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
          <Flag className="size-3 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">Handoff: {g.label}</span>
        </li>
      ))}
      {(tasks.get(date) ?? []).map((v) => {
        const late = v.task.status !== "complete" && date < p.today;
        return (
          <li key={v.task.id}>
            <button
              type="button"
              draggable={p.canMove}
              onDragStart={(e) => e.dataTransfer.setData("text/task", v.task.id)}
              onClick={() => p.onOpen(v.task)}
              className={cn(
                "block min-h-11 w-full min-w-0 rounded border px-1 py-0.5 text-left text-xs sm:min-h-0",
                v.task.status === "complete" ? "border-border text-muted-foreground line-through" : late ? "border-destructive/50 bg-destructive/5" : "border-border bg-card",
                p.canMove && "cursor-grab",
              )}
            >
              <span className="block truncate font-medium">{v.task.title}</span>
              <span className="block truncate text-muted-foreground">{p.homeName(v.task.property_id)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
