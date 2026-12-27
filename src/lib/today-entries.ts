import type { PrepTask } from "../domain/preparation.ts";
import {
  ENTRY_PRIORITY,
  MAXIMUM_BUDGET_MINUTES,
  MINIMUM_BUDGET_MINUTES,
  isInternalEntryHref,
} from "./today-plan.ts";
import type { Entry } from "./today-plan.ts";

const TASK_ENTRY_ID_PREFIX = "task:";
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !CALENDAR_DATE.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function taskReason(locked: boolean, minutes: number | null): string {
  if (minutes === null) return locked ? "已锁定，时长待确认" : "今日计划任务，时长待确认";
  if (locked) return `已锁定，优先保障，预计 ${minutes} 分钟`;
  return `今日计划任务，预计 ${minutes} 分钟`;
}

/**
 * Maps today's unfinished preparation tasks to plan entries.
 *
 * - Only tasks dated exactly `today` are kept; an empty (or other day's) date never
 *   pretends to be today, and an invalid `today` yields no entries.
 * - Completed tasks (`doneOn` non-empty) are skipped before resolving a link.
 * - Tasks without a valid same-origin absolute path from `hrefFor` are skipped.
 * - `minutes` is passed through as stored (`null` when not a finite number); the plan
 *   decides whether it is trustworthy instead of treating it as zero.
 */
export function toTodayEntries(
  tasks: PrepTask[],
  today: string,
  hrefFor: (task: PrepTask) => string | null,
): Entry[] {
  if (!isCalendarDate(today) || !Array.isArray(tasks) || typeof hrefFor !== "function") return [];
  const entries: Entry[] = [];
  for (const task of tasks) {
    if (!task || typeof task !== "object") continue;
    if (task.date !== today) continue;
    if (task.doneOn) continue;
    if (typeof task.id !== "string" || task.id.trim() === "") continue;
    let href: unknown;
    try {
      href = hrefFor(task);
    } catch {
      continue;
    }
    if (!isInternalEntryHref(href)) continue;
    const minutes =
      typeof task.minutes === "number" && Number.isFinite(task.minutes) ? task.minutes : null;
    const locked = task.locked === true;
    entries.push({
      id: `${TASK_ENTRY_ID_PREFIX}${task.id}`,
      title: typeof task.title === "string" ? task.title : "",
      minutes,
      href,
      reason: taskReason(
        locked,
        minutes !== null &&
          Number.isInteger(minutes) &&
          minutes >= MINIMUM_BUDGET_MINUTES &&
          minutes <= MAXIMUM_BUDGET_MINUTES
          ? minutes
          : null,
      ),
      locked,
      kind: "task",
      priority: ENTRY_PRIORITY.normal,
    });
  }
  return entries;
}
