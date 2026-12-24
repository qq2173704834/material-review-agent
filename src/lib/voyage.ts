import type { AgentPlan } from "@/domain/agent-plan";
import type { PrepStage, PrepTask } from "@/domain/preparation";

export interface VoyageTopicProgress {
  topic: string;
  count: number;
  correct: number;
}

export function paginateVoyageTopics<T extends VoyageTopicProgress>(
  topics: T[],
  query: string,
  page: number,
  pageSize = 20,
): { pageCount: number; pageIndex: number; visibleTopics: T[] } {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredTopics = normalizedQuery
    ? topics.filter((topic) => topic.topic.toLocaleLowerCase().includes(normalizedQuery))
    : topics;
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(filteredTopics.length / safePageSize));
  const pageIndex = Math.min(Math.max(0, Math.floor(page)), pageCount - 1);
  return {
    pageCount,
    pageIndex,
    visibleTopics: filteredTopics.slice(pageIndex * safePageSize, (pageIndex + 1) * safePageSize),
  };
}

export type VoyageDayPhase = "dawn" | "day" | "sunset" | "night";

export function voyageDayPhase(hour: number): VoyageDayPhase {
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 17) return "day";
  if (hour >= 17 && hour < 19) return "sunset";
  return "night";
}

export interface VoyageStage {
  stage: PrepStage;
  stageIds: string[];
  tasks: PrepTask[];
  complete: boolean;
  current: boolean;
  selected: boolean;
}

export function stageForDate(stages: PrepStage[], date: string): PrepStage | undefined {
  return (
    stages.find(
      (stage) => (!stage.start || date >= stage.start) && (!stage.end || date <= stage.end),
    ) ?? stages[0]
  );
}

export function weakestTopic(topics: VoyageTopicProgress[]): VoyageTopicProgress | undefined {
  return topics.find((topic) => topic.count >= 5 && topic.correct / topic.count < 0.75);
}

export interface VoyageEventMarker {
  date: string;
  label: string;
  href: string;
}

export function upcomingVoyageEvents<T extends VoyageEventMarker>(events: T[], today: string): T[] {
  return events
    .filter(
      (event) =>
        /^\d{4}-\d{2}-\d{2}/u.test(event.date) &&
        event.date.slice(0, 10) >= today &&
        /报名|截止|作业|考试|提交/u.test(event.label),
    )
    .sort((left, right) => left.date.localeCompare(right.date))
    .slice(0, 3);
}

export function buildVoyageStages(
  stages: PrepStage[],
  tasks: PrepTask[],
  today: string,
  selectedId?: string,
): VoyageStage[] {
  const fullStages = stages.map((stage) => {
    const stageTasks = tasks.filter((task) => task.stageId === stage.id);
    return {
      stage,
      stageIds: [stage.id],
      tasks: stageTasks,
      complete: stageTasks.length > 0 && stageTasks.every((task) => !!task.doneOn),
      current:
        stageTasks.some((task) => !task.doneOn) &&
        (!stage.start || stage.start <= today) &&
        (!stage.end || today <= stage.end),
      selected: stage.id === selectedId,
    };
  });
  const active =
    fullStages.find((item) => item.current) ?? fullStages.find((item) => !item.complete);
  if (active) active.current = true;

  const visibleStages =
    fullStages.length <= 12
      ? fullStages
      : [
          ...fullStages.slice(0, 11),
          {
            stage: {
              ...fullStages[11]!.stage,
              id: "merged-future-stages",
              name: "后续阶段",
              end: fullStages[fullStages.length - 1]!.stage.end,
            },
            stageIds: fullStages.slice(11).map((item) => item.stage.id),
            tasks: fullStages.slice(11).flatMap((item) => item.tasks),
            complete: fullStages.slice(11).every((item) => item.complete),
            current: fullStages.slice(11).some((item) => item.current),
            selected: fullStages.slice(11).some((item) => item.selected),
          },
        ];
  return visibleStages;
}

export function applyPlanPreview(
  tasks: PrepTask[],
  stages: PrepStage[],
  plan: AgentPlan | undefined,
  selectedIndices: number[],
): PrepTask[] {
  if (!plan || selectedIndices.length === 0) return tasks;
  const next = tasks.map((task) => ({ ...task }));
  for (const index of [...new Set(selectedIndices)].sort((a, b) => a - b)) {
    const item = plan.items[index];
    if (!item) continue;
    const taskIndex = item.taskId ? next.findIndex((task) => task.id === item.taskId) : -1;
    if (item.change === "remove") {
      if (taskIndex >= 0) next.splice(taskIndex, 1);
      continue;
    }
    if (taskIndex >= 0) {
      next[taskIndex] = {
        ...next[taskIndex]!,
        title: item.title,
        date: item.date,
        minutes: item.minutes,
      };
      continue;
    }
    if (next.some((task) => task.title === item.title && task.date === item.date)) continue;
    const stage = stageForDate(stages, item.date);
    if (!stage) continue;
    next.push({
      id: `proposal-${plan.id}-${index}`,
      stageId: stage.id,
      title: item.title,
      date: item.date,
      minutes: item.minutes,
      actualMinutes: null,
      doneOn: "",
      resourceId: item.resourceId,
      locked: false,
    });
  }
  return next;
}
