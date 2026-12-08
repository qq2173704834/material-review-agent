import type { AgentPlan } from "@/domain/agent-plan";
import type { PrepTask } from "@/domain/preparation";
type Item = AgentPlan["items"][number];

export function adaptStudyItems(
  items: Item[],
  tasks: PrepTask[],
  topic: string,
  evidence: string,
): Item[] {
  const used = new Set<string>();
  const changes: Item[] = [];
  for (const item of items) {
    const next = { ...item, title: topic + " · " + item.title, reason: evidence };
    const available = tasks.filter(
      (t) => t.date === item.date && !t.locked && !t.doneOn && !used.has(t.id),
    );
    const original = available.find((t) => t.title !== next.title);
    if (!original) {
      if (!available.some((t) => t.title === next.title)) changes.push(next);
      continue;
    }
    used.add(original.id);
    changes.push({
      ...next,
      change: "update",
      taskId: original.id,
      previousTitle: original.title,
      previousMinutes: original.minutes,
        reason: evidence,
    });
    // 只建议移除同日相同内容的重复任务，学生可逐项保留。
    const duplicate = available.find(
      (t) =>
        t.id !== original.id && t.title === original.title && t.resourceId === original.resourceId,
    );
    if (duplicate) {
      used.add(duplicate.id);
      changes.push({
        title: duplicate.title,
        date: duplicate.date,
        minutes: Math.max(1, duplicate.minutes),
        resourceId: duplicate.resourceId,
        change: "remove",
        taskId: duplicate.id,
        previousTitle: duplicate.title,
        previousMinutes: duplicate.minutes,
        reason: "同一天已有相同标题和资料的任务，建议移除重复项。",
      });
    }
  }
  return changes.slice(0, 7);
}

/** 预览和部分采用共享相同预算核算，勾选子集后仍需重新计算。 */
export function checkStudyChanges(
  tasks: PrepTask[],
  items: Item[],
  start: string,
  minutes: number,
): void {
  const end = new Date(Date.parse(start) + 7 * 86400000).toISOString().slice(0, 10);
  const daily = new Map<string, number>();
  const add = (day: string, amount: number): void => {
    daily.set(day, (daily.get(day) || 0) + amount);
  };
  for (const task of tasks) if (task.date >= start && task.date < end) add(task.date, task.minutes);
  const changed = new Set<string>();
  for (const item of items) {
    if (item.date < start || item.date >= end) throw new Error("草稿超出未来七天。");
    if (item.change) {
      const original = tasks.find((t) => t.id === item.taskId);
      if (!original || original.doneOn || original.locked || changed.has(original.id))
        throw new Error("任务已变化，请重新生成计划。");
      changed.add(original.id);
      add(original.date, -original.minutes);
    }
    if (item.change !== "remove") add(item.date, item.minutes);
  }
  if (
    [...daily.values()].reduce((a, b) => a + b, 0) > 7 * minutes ||
    [...new Set(items.map((i) => i.date))].some((day) => (daily.get(day) || 0) > minutes)
  )
    throw new Error("所选任务超过学习时间预算，请减少任务或重新规划。");
}
