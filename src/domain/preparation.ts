import { z } from "zod";
import { CATEGORY_LABELS } from "./exam-catalog.ts";

/** 计划专用上限：前端、域层与服务端共用，避免多套数字漂移。 */
export const DAYS_MAX = 31;
export const ITEMS_MAX = 35;
export const TASKS_MAX = 200;
export const STAGES_MAX = 20;
export const ASSESSMENTS_MAX = 200;
export const DAILY_MIN = 5;
export const DAILY_MAX = 720;
export const TASK_MINUTES_MAX = 720;
export const ACTUAL_MINUTES_MAX = 1440;

export const prepDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) =>
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
    "日期无效",
  );
const optionalDate = z.union([prepDate, z.literal("")]);
export const prepStageSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    start: optionalDate,
    end: optionalDate,
  })
  .strict()
  .refine(
    (stage) => !stage.start || !stage.end || stage.start <= stage.end,
    "阶段结束日期早于开始日期",
  );
export const prepTaskSchema = z
  .object({
    id: z.string().uuid(),
    stageId: z.string().uuid(),
    title: z.string().trim().min(1).max(200),
    date: optionalDate,
    minutes: z.number().int().min(0).max(TASK_MINUTES_MAX),
    actualMinutes: z.number().int().min(0).max(ACTUAL_MINUTES_MAX).nullable(),
    doneOn: optionalDate,
    resourceId: z.string().max(100),
    resourceVersion: z.number().int().positive().optional(),
    locked: z.boolean(),
    updatedAt: z.string().datetime().optional(),
  })
  .strict();
export const prepAssessmentSchema = z
  .object({
    id: z.string().uuid(),
    date: prepDate,
    name: z.string().trim().min(1).max(100),
    source: z.string().trim().min(1).max(200),
    system: z.string().trim().min(1).max(100),
    scores: z
      .array(
        z
          .object({
            dimension: z.string().trim().min(1).max(60),
            score: z.number().min(0),
            maximum: z.number().positive().max(10000),
          })
          .strict()
          .refine((score) => score.score <= score.maximum, "得分不能超过满分"),
      )
      .min(1)
      .max(12)
      .refine(
        (scores) => new Set(scores.map((item) => item.dimension)).size === scores.length,
        "维度不能重复",
      ),
  })
  .strict();
export const planItemSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    date: prepDate,
    minutes: z.number().int().min(1).max(TASK_MINUTES_MAX),
    resourceId: z.string().max(100).default(""),
  })
  .strict();
export const planOutputSchema = z
  .object({ reason: z.string().max(1000), items: z.array(planItemSchema).min(1).max(ITEMS_MAX) })
  .strict();
export type PrepStage = z.infer<typeof prepStageSchema>;
export type PrepTask = z.infer<typeof prepTaskSchema>;
export type PrepAssessment = z.infer<typeof prepAssessmentSchema>;
export type PlanItem = z.infer<typeof planItemSchema>;
export interface PrepDraft extends z.infer<typeof planOutputSchema> {
  id: string;
  mode: "mock" | "live";
  minutes: number;
  dates: string[];
  createdAt: string;
  adopted: boolean;
}
export interface PrepState {
  revision: number;
  stages: PrepStage[];
  tasks: PrepTask[];
  assessments: PrepAssessment[];
  drafts: PrepDraft[];
  history: { id: string; at: string; tasks: PrepTask[]; afterTasks: PrepTask[]; undone: boolean }[];
}
export const prepMutationSchema = z
  .object({
    goalId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    command: z.discriminatedUnion("action", [
      z
        .object({
          action: z.literal("template"),
          start: prepDate.optional(),
          end: prepDate.optional(),
        })
        .strict(),
      z
        .object({
          action: z.literal("stage"),
          stage: prepStageSchema,
          position: z.number().int().min(0).max(STAGES_MAX),
        })
        .strict(),
      z.object({ action: z.literal("removeStage"), id: z.string().uuid() }).strict(),
      z.object({ action: z.literal("task"), task: prepTaskSchema }).strict(),
      z.object({ action: z.literal("removeTask"), id: z.string().uuid() }).strict(),
      z.object({ action: z.literal("assessment"), assessment: prepAssessmentSchema }).strict(),
      z.object({ action: z.literal("removeAssessment"), id: z.string().uuid() }).strict(),
      z
        .object({
          action: z.literal("draft"),
          draft: z
            .object({
              id: z.string().uuid(),
              items: z.array(planItemSchema).min(1).max(ITEMS_MAX),
            })
            .strict(),
        })
        .strict(),
      z
        .object({
          action: z.literal("adopt"),
          draftId: z.string().uuid(),
          replace: z.boolean(),
          selected: z
            .array(
              z
                .number()
                .int()
                .min(0)
                .max(ITEMS_MAX - 1),
            )
            .min(1)
            .max(ITEMS_MAX),
        })
        .strict(),
      z.object({ action: z.literal("undo"), id: z.string().uuid() }).strict(),
    ]),
  })
  .strict();
export const prepPlanSchema = z
  .object({
    goalId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    requestId: z.string().uuid(),
    minutes: z.number().int().min(DAILY_MIN).max(DAILY_MAX),
    dates: z
      .array(prepDate)
      .min(1)
      .max(DAYS_MAX)
      .refine((dates) => new Set(dates).size === dates.length, "日期不能重复"),
    preference: z.string().trim().max(1000),
  })
  .strict();

export interface MockPlanGoal {
  category: string;
  subject?: string;
}

/**
 * 模拟分支的可执行学习建议：只使用目标已有字段，不虚构教材、考纲或错题。
 * 同一天只安排一项，任务按学习顺序递进，长计划分段变换任务要求并在最后一天回顾。
 */
export function buildMockPlan(
  goal: MockPlanGoal,
  dates: readonly string[],
  minutes: number,
): { reason: string; items: PlanItem[] } {
  const days = sortPlanDays(dates);
  const raw = goal.subject?.trim() || CATEGORY_LABELS[goal.category]?.trim() || "当前复习内容";
  const subject = Array.from(raw).slice(0, 24).join("");
  const steps = minutes < 15 ? 1 : minutes < 45 ? 2 : 3;
  const short = minutes < 15;
  const base = short
    ? [
        `写下${subject}的 1 个疑问`,
        `解释${subject}的 1 个概念`,
        `试做 1 道${subject}题`,
        `核对${subject}的 1 个步骤`,
        `合上资料复述${subject}的 1 个要点`,
        `换个${subject}例子验证`,
        `记下${subject}下次重点`,
      ]
    : [
        `梳理${subject}，列出 ${steps} 个疑问`,
        `用自己的话解释${subject}，举 1 个例子`,
        `试做 ${steps} 道${subject}题，圈出卡住的步骤`,
        `逐步核对${subject}答案，标明错误原因`,
        `合上资料复述${subject}思路，再检查遗漏`,
        `换一个${subject}例子重做，比较两种思路`,
        `归纳${subject}易错点，选出下一次要练的内容`,
      ];
  const longCycles = [
    `补${subject}最薄弱的一点，重做对应例题`,
    `对比${subject}的两个相近概念，写下区别`,
    `限时完成一组${subject}练习并核对`,
    `闭卷复述${subject}的要点，对照资料补漏`,
    `整理${subject}的错题，标出反复出错的原因`,
    `把${subject}的要点讲给同学听，记录卡住处`,
    `换一种题型检验${subject}，先写思路再作答`,
    `合上资料默写${subject}的步骤，再对照修正`,
    `用一道综合题串联${subject}的两处要点，检查衔接`,
    `给${subject}的每个易错点配一个反例，说明何时不适用`,
    `只做上次卡住的${subject}步骤，直到独立完成`,
    `用三句话总结今日${subject}所学，并列出明日重点`,
    `把${subject}的易混概念做成对照表，遮住一侧自测`,
    `重新做${subject}错题，比较两次思路差异`,
    `限时自测一组${subject}题，统计正确率并标出错因`,
    `复述${subject}的解题步骤，请同学指出遗漏`,
    `挑一道${subject}难题拆成小问，逐问核对`,
    `回看前几天的${subject}疑问，逐条写出答案`,
    `用新例子检验${subject}的旧结论，写下成立条件`,
    `把${subject}易错点改写成判断题，说明理由`,
    `只凭记忆列${subject}要点清单，再对照补漏`,
    `将两类${subject}题型对比作答，总结取舍顺序`,
    `限时重做${subject}错题，确认是否独立完成`,
    `整理最后一份${subject}疑问清单，安排下一次练习`,
  ];
  const reviewDay = short
    ? `回顾${subject}，写下下次重点`
    : `回顾全部学习日，整理${subject}的疑问与下一步重点`;
  const items = days.map((date, index) => {
    let title: string;
    if (days.length > 1 && index === days.length - 1) title = reviewDay;
    else if (index < 7) title = base[index]!;
    else title = longCycles[(index - 7) % longCycles.length]!;
    return { date, title, minutes, resourceId: "" };
  });
  return { reason: "模拟学习建议，可编辑后采用。", items };
}

/** 计划日期按 YYYY-MM-DD 升序去重，避免依赖字符串以外的时间解析。 */
export function sortPlanDays(dates: Iterable<string>): string[] {
  return [...new Set(dates)].sort();
}

export interface PlanDayTotals {
  totals: Record<string, number>;
  total: number;
  missingDays: string[];
}

export function planDayTotals(
  items: readonly { date: string; minutes: number }[],
  dates: readonly string[],
): PlanDayTotals {
  const totals: Record<string, number> = {};
  let total = 0;
  for (const item of items) {
    totals[item.date] = (totals[item.date] ?? 0) + item.minutes;
    total += item.minutes;
  }
  return {
    totals,
    total,
    missingDays: sortPlanDays(dates).filter((day) => !((totals[day] ?? 0) > 0)),
  };
}

export interface PlanValidationOptions {
  /** 新生成和完整草稿全量保存要求每个选中日至少 1 项；部分采用与旧漏日草稿不要求。 */
  requireEveryDay: boolean;
}

export type PlanValidation =
  | { ok: true; missingDays: string[]; dayTotals: Record<string, number>; total: number }
  | { ok: false; error: string; missingDays: string[]; dayTotals: Record<string, number> };

/** 草稿日期归属、逐日预算与合计预算的共用校验；调用方决定是否额外要求逐日覆盖。 */
export function validatePlanItems(
  items: readonly { date: string; minutes: number }[],
  dates: readonly string[],
  minutes: number,
  options: PlanValidationOptions,
): PlanValidation {
  const days = sortPlanDays(dates);
  const { totals, total, missingDays } = planDayTotals(items, days);
  if (!items.length) {
    return { ok: false, error: "计划至少需要安排 1 项任务。", missingDays, dayTotals: totals };
  }
  if (items.length > ITEMS_MAX) {
    return {
      ok: false,
      error: `计划最多安排 ${ITEMS_MAX} 项任务。`,
      missingDays,
      dayTotals: totals,
    };
  }
  if (items.some((item) => !days.includes(item.date))) {
    return { ok: false, error: "计划包含未选择的学习日期。", missingDays, dayTotals: totals };
  }
  for (const day of days) {
    const dayTotal = totals[day] ?? 0;
    if (dayTotal > minutes) {
      return {
        ok: false,
        error: `${day} 已安排 ${dayTotal} 分钟，超过每天 ${minutes} 分钟。`,
        missingDays,
        dayTotals: totals,
      };
    }
  }
  if (total > days.length * minutes) {
    return {
      ok: false,
      error: `计划合计 ${total} 分钟，超过 ${days.length} 天 × ${minutes} 分钟。`,
      missingDays,
      dayTotals: totals,
    };
  }
  if (options.requireEveryDay && missingDays.length) {
    return {
      ok: false,
      error: `计划没有覆盖全部 ${days.length} 个学习日，缺少 ${missingDays.length} 天。`,
      missingDays,
      dayTotals: totals,
    };
  }
  return { ok: true, missingDays, dayTotals: totals, total };
}

export interface PlanImpactTask {
  id: string;
  stageId: string;
  title: string;
  date: string;
  minutes: number;
  doneOn: string;
  locked: boolean;
}

export interface PlanImpactDraft {
  minutes: number;
  items: readonly PlanItem[];
}

export interface PlanBudgetIssue {
  date: string;
  total: number;
  limit: number;
}

export interface PlanImpact<T extends PlanImpactTask = PlanImpactTask> {
  indices: number[];
  items: PlanItem[];
  affected: string[];
  removed: T[];
  kept: T[];
  added: PlanItem[];
  skipped: PlanItem[];
  protectedRows: T[];
  budgetIssues: PlanBudgetIssue[];
  countAfter: number;
  /** 供界面直接展示的首个阻断原因；空串表示可提交。 */
  error: string;
}

/**
 * 合并 / 替换的统一影响计算：界面预览与服务端事务使用同一套规则。
 * 不修改传入的任务数组，保持原有顺序。
 */
export function planImpact<T extends PlanImpactTask>(
  tasks: readonly T[],
  draft: PlanImpactDraft,
  selected: readonly number[],
  replace: boolean,
): PlanImpact<T> {
  const limit = draft.items.length;
  const indices = [...new Set(selected)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < limit)
    .sort((a, b) => a - b);
  const items = indices.map((index) => draft.items[index]!);
  const affected = sortPlanDays(items.map((item) => item.date));
  const affectedSet = new Set(affected);
  const removed = replace
    ? tasks.filter(
        (task) => !task.doneOn && !task.locked && !!task.date && affectedSet.has(task.date),
      )
    : [];
  const removedSet = new Set(removed.map((task) => task.id));
  const kept = tasks.filter((task) => !removedSet.has(task.id));
  const added: PlanItem[] = [];
  const skipped: PlanItem[] = [];
  const seen = new Set(kept.map((task) => `${task.date}\u0000${task.title}`));
  for (const item of items) {
    const key = `${item.date}\u0000${item.title}`;
    if (seen.has(key)) skipped.push(item);
    else {
      seen.add(key);
      added.push(item);
    }
  }
  const protectedRows = kept.filter(
    (task) => !!task.date && affectedSet.has(task.date) && (!!task.locked || !!task.doneOn),
  );
  const budgetIssues: PlanBudgetIssue[] = [];
  for (const day of affected) {
    const planned =
      kept
        .filter((task) => !task.doneOn && task.date === day)
        .reduce((sum, task) => sum + task.minutes, 0) +
      added.filter((item) => item.date === day).reduce((sum, item) => sum + item.minutes, 0);
    if (planned > draft.minutes) {
      budgetIssues.push({ date: day, total: planned, limit: draft.minutes });
    }
  }
  const countAfter = kept.length + added.length;
  let error = "";
  if (!items.length) error = "请至少勾选一项任务。";
  else if (budgetIssues.length) {
    const issue = budgetIssues[0]!;
    error = `${issue.date} 合计 ${issue.total} 分钟，超过当天 ${issue.limit} 分钟。请减少时长或调整合并方式。`;
  } else if (countAfter > TASKS_MAX) {
    error = `采用后将超过 ${TASKS_MAX} 项任务，请减少勾选或先整理现有任务。`;
  } else if (!added.length) error = "所选项目均已存在，不重复加入。";
  return {
    indices,
    items,
    affected,
    removed,
    kept,
    added,
    skipped,
    protectedRows,
    budgetIssues,
    countAfter,
    error,
  };
}
