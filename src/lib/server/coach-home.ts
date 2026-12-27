import "server-only";
import { createHash } from "node:crypto";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { PrepTask } from "@/domain/preparation";
import {
  ENTRY_PRIORITY,
  isInternalEntryHref,
  isValidBudgetMinutes,
  type Entry,
} from "@/lib/today-plan";
import { toTodayEntries } from "@/lib/today-entries";
import { getCoachAdvice, getCoachRetryHref } from "./coach-evidence";

/**
 * 首页小鲸鱼的只读适配层（固定协作接口 v1）。
 *
 * - 任务条目来自当前账户、当前目标的今日未完成 PrepTask（C 的 toTodayEntries）。
 * - 错题复习 / 薄弱专项条目只从本人当前目标的真实练习记录构造，时长无可靠字段时为 null，
 *   由 C 的 buildTodayPlan 放入 deferred，不估算、不占预算。
 * - 建议来自 B 的 getCoachAdvice，读取失败或字段不合法时降级为 null，不阻断首页。
 * - 只返回必要的可序列化数据，不包含其他目标、不持久化任何状态。
 */

export interface CoachHomeFact {
  id: string;
  stem: string;
  response: string;
  correct: string;
  quote: string | null;
  /** 每条事实单独由服务端校验的换题确认页地址；不可靠时固定为 null。 */
  retryHref: string | null;
}

export interface CoachHomeAdvice {
  title: string;
  detail: string;
  facts: CoachHomeFact[];
  retryHref: string | null;
  source: "rule" | "model";
}

export interface CoachPracticeMistake {
  id: string;
  mastered: boolean;
  nextReviewAt: number;
  topic: string;
  resourceId: string;
}

export interface CoachTopicProgress {
  topic: string;
  count: number;
  correct: number;
}

export interface CoachHistory {
  mistakes: readonly CoachPracticeMistake[];
  topics: readonly CoachTopicProgress[];
}

export interface CoachHomeData {
  stateKey: string;
  goalTitle: string;
  dateLabel: string;
  weekDone: number;
  weekTotal: number;
  entries: Entry[];
  initialBudget: number;
  budgetKnown: boolean;
  advice: CoachHomeAdvice | null;
  relatedEntryIds: string[];
}

export interface CoachHomeInput {
  userId: string;
  goalId: string;
  goalCategory: string;
  minutesPerDay: number;
  today: string;
  now: number;
  weekDone: number;
  weekTotal: number;
  tasks: readonly PrepTask[];
  history?: CoachHistory;
  advice?: CoachHomeAdvice | null;
}

/** 未设置每日可用时长时的试排初始值；界面必须显式标明“试排”。 */
export const TRIAL_BUDGET_MINUTES = 25;
/** 与 C 的快捷值一致，保证界面可切换。 */
export const COACH_BUDGET_PRESETS = [10, 25, 40] as const;

const PREPARATION_PATH = "/me/preparation";
const PRACTICE_PATH = "/practice";
const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"] as const;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const QUOTED_TOPIC_PATTERN = /「([^」\r\n]{1,30})」/gu;
const MAX_ADVICE_TITLE = 80;
const MAX_ADVICE_DETAIL = 500;
const MAX_FACT_TEXT = 600;
const MAX_QUOTE_TEXT = 240;

function internalUrl(pathname: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** 12 月 26 日 · 星期六（today 为项目时区 YYYY-MM-DD）。 */
export function formatCoachDateLabel(today: string): string {
  if (typeof today !== "string") return "";
  const match = DATE_PATTERN.exec(today);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return "";
  return `${month} 月 ${day} 日 · 星期${WEEKDAY_LABELS[date.getUTCDay()] ?? ""}`;
}

/** 已知可用时长（目标每日时长 1–720 整数）优先，否则试排 25 分钟并标记为未知。 */
export function resolveInitialBudget(minutesPerDay: unknown): { budget: number; known: boolean } {
  return isValidBudgetMinutes(minutesPerDay)
    ? { budget: minutesPerDay, known: true }
    : { budget: TRIAL_BUDGET_MINUTES, known: false };
}

/** 仅接受当前目标本人的真实站内练习地址，否则返回 null。 */
export function safePracticeRetryHref(value: unknown, goalId: string): string | null {
  if (typeof goalId !== "string" || goalId.trim() === "") return null;
  if (!isInternalEntryHref(value)) return null;
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.origin !== "https://local.invalid") return null;
    if (url.pathname !== PRACTICE_PATH) return null;
    if (url.hash !== "") return null;
    if (url.searchParams.getAll("goal").length !== 1) return null;
    if (url.searchParams.get("goal") !== goalId) return null;
    return value;
  } catch {
    return null;
  }
}

/**
 * 换题确认页地址校验：必须是指向当前目标、当前事实的只读确认页
 * （仅含 goal 与 retry 两个参数，无 hash、无其他参数）。
 */
export function safeCoachRetryHref(
  value: unknown,
  goalId: string,
  factId: string,
): string | null {
  if (typeof goalId !== "string" || goalId.trim() === "") return null;
  if (typeof factId !== "string" || factId.trim() === "") return null;
  if (!isInternalEntryHref(value)) return null;
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.origin !== "https://local.invalid") return null;
    if (url.pathname !== PRACTICE_PATH) return null;
    if (url.hash !== "") return null;
    if (url.searchParams.getAll("goal").length !== 1) return null;
    if (url.searchParams.get("goal") !== goalId) return null;
    if (url.searchParams.getAll("retry").length !== 1) return null;
    if (url.searchParams.get("retry") !== factId) return null;
    if (url.searchParams.size !== 2) return null;
    return value;
  } catch {
    return null;
  }
}

function cleanText(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "") return null;
  return text.length > maximum ? text.slice(0, maximum) : text;
}

function sanitizeFact(raw: unknown, goalId: string): CoachHomeFact | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const id = cleanText(record.id, 100);
  const stem = cleanText(record.stem, MAX_FACT_TEXT);
  const response = cleanText(record.response, MAX_FACT_TEXT);
  const correct = cleanText(record.correct, MAX_FACT_TEXT);
  if (!id || !stem || !response || !correct) return null;
  const quote = typeof record.quote === "string" ? cleanText(record.quote, MAX_QUOTE_TEXT) : null;
  const retryHref = safeCoachRetryHref(record.retryHref, goalId, id);
  return { id, stem, response, correct, quote, retryHref };
}

/** 以 unknown 校验 B 的输出；任何关键字段缺失时整体返回 null，避免残缺推断上屏。 */
export function sanitizeCoachAdvice(raw: unknown, goalId: string): CoachHomeAdvice | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const title = cleanText(record.title, MAX_ADVICE_TITLE);
  const detail = cleanText(record.detail, MAX_ADVICE_DETAIL);
  if (!title || !detail) return null;
  const source = record.source === "rule" || record.source === "model" ? record.source : null;
  if (!source) return null;
  if (!Array.isArray(record.facts)) return null;
  const facts = record.facts
    .slice(0, 2)
    .map((fact) => sanitizeFact(fact, goalId))
    .filter((fact): fact is CoachHomeFact => fact !== null);
  if (facts.length === 0) return null;
  const retryHref = safePracticeRetryHref(record.retryHref, goalId);
  return { title, detail, facts, retryHref, source };
}

/** 为每条事实单独向服务端校验换题入口；单条失败或异常只把该条置为 null。 */
export function attachCoachRetryHrefs(
  advice: CoachHomeAdvice,
  userId: string,
  goalId: string,
): CoachHomeAdvice {
  const facts = advice.facts.map((fact) => {
    try {
      return {
        ...fact,
        retryHref: safeCoachRetryHref(getCoachRetryHref(userId, goalId, fact.id), goalId, fact.id),
      };
    } catch {
      return { ...fact, retryHref: null };
    }
  });
  return { ...advice, facts };
}

/** 读取 B 的规则建议并做安全校验；读取失败或数据缺失返回 null，不阻断首页。 */
export function loadCoachAdvice(
  userId: string,
  goalId: string,
  now: number,
): CoachHomeAdvice | null {
  try {
    const advice = sanitizeCoachAdvice(getCoachAdvice(userId, goalId, now), goalId);
    return advice ? attachCoachRetryHrefs(advice, userId, goalId) : null;
  } catch {
    return null;
  }
}

/**
 * 把当前目标的今日真实任务与本人错题/薄弱记录映射为排程条目。
 * 错题复习与薄弱专项没有可信分钟数，minutes 固定为 null。
 */
export function buildCoachEntries(input: {
  goalId: string;
  today: string;
  now: number;
  tasks: readonly PrepTask[];
  history?: CoachHistory;
}): Entry[] {
  const { goalId, today, now } = input;
  if (typeof goalId !== "string" || goalId.trim() === "") return [];
  const tasks = Array.isArray(input.tasks) ? input.tasks : [];
  const history = input.history;
  const preparationHref = internalUrl(PREPARATION_PATH, { goal: goalId });
  const entries = toTodayEntries([...tasks], today, () => preparationHref);

  const openTodayTasks = tasks.filter(
    (task) => task && task.date === today && !task.doneOn && typeof task.title === "string",
  );
  const coveredTitles = openTodayTasks.map((task) => task.title);
  const coveredResourceIds = new Set(
    openTodayTasks.map((task) => task.resourceId).filter((id) => !!id),
  );
  const mistakes = Array.isArray(history?.mistakes) ? history.mistakes : [];
  const topics = Array.isArray(history?.topics) ? history.topics : [];

  const dueMistakes = mistakes.filter(
    (mistake) =>
      mistake &&
      mistake.mastered !== true &&
      typeof mistake.nextReviewAt === "number" &&
      Number.isFinite(mistake.nextReviewAt) &&
      mistake.nextReviewAt <= now,
  );
  const dueHref = internalUrl(PRACTICE_PATH, { goal: goalId, due: "1" });
  if (dueMistakes.length > 0 && !entries.some((entry) => entry.href === dueHref)) {
    entries.push({
      id: `review:${goalId}:due`,
      title: `${dueMistakes.length} 道错题待复习`,
      minutes: null,
      href: dueHref,
      reason: `今天到期，${dueMistakes.length} 道错题待复习`,
      locked: false,
      kind: "review",
      priority: ENTRY_PRIORITY.dueReview,
    });
  }

  const weak = topics.find(
    (topic) =>
      topic &&
      typeof topic.topic === "string" &&
      topic.topic.trim().length > 0 &&
      topic.topic.length <= 90 &&
      typeof topic.count === "number" &&
      typeof topic.correct === "number" &&
      topic.count >= 5 &&
      topic.correct / topic.count < 0.75,
  );
  if (weak) {
    const coveredByTask =
      coveredTitles.some((title) => title.includes(weak.topic) || weak.topic.includes(title)) ||
      dueMistakes.some(
        (mistake) =>
          mistake.topic === weak.topic &&
          !!mistake.resourceId &&
          coveredResourceIds.has(mistake.resourceId),
      );
    const practiceHref = internalUrl(PRACTICE_PATH, { goal: goalId, topic: weak.topic });
    if (!coveredByTask && !entries.some((entry) => entry.href === practiceHref)) {
      entries.push({
        id: `practice:${goalId}:${weak.topic}`,
        title: `${weak.topic}专项`,
        minutes: null,
        href: practiceHref,
        reason: `近期专项：${weak.topic} ${weak.correct}/${weak.count} 题答对`,
        locked: false,
        kind: "practice",
        priority: ENTRY_PRIORITY.recentPractice,
      });
    }
  }
  return entries;
}

/** 提取建议文案中「」引用的主题名，用于判断建议是否对应当前所选任务。 */
export function extractQuotedTopics(text: string): string[] {
  if (typeof text !== "string") return [];
  const topics: string[] = [];
  for (const match of text.matchAll(QUOTED_TOPIC_PATTERN)) {
    const topic = (match[1] ?? "").trim();
    if (topic.length >= 2 && !topics.includes(topic)) topics.push(topic);
  }
  return topics;
}

function decodedParam(href: string, key: string): string {
  try {
    return new URL(href, "https://local.invalid").searchParams.get(key) ?? "";
  } catch {
    return "";
  }
}

/**
 * 建议是否与这一条所选任务相关。
 * - 错题复习条目对应本人错题，与错题诊断相关。
 * - 专项/任务条目需要同主题（建议文案引用的主题出现在标题/理由/专项参数中）或同一已验证入口。
 * - 不相关时调用方必须改用计划理由，不能把不相关错题挂到任务上。
 */
export function adviceRelatesToEntry(advice: CoachHomeAdvice, entry: Entry): boolean {
  if (!advice || !entry) return false;
  if (entry.kind === "review") return true;
  const adviceText = `${advice.title}\n${advice.detail}`;
  const adviceLower = adviceText.toLowerCase();
  if (advice.retryHref) {
    if (entry.href === advice.retryHref) return true;
    try {
      const retry = new URL(advice.retryHref, "https://local.invalid");
      const target = new URL(entry.href, "https://local.invalid");
      if (retry.origin === target.origin && retry.pathname === target.pathname) {
        const retryTopic = retry.searchParams.get("topic");
        const entryTopic = target.searchParams.get("topic");
        if (retryTopic && entryTopic && retryTopic === entryTopic) return true;
        if (retry.searchParams.get("due") === "1" && target.searchParams.get("due") === "1")
          return true;
      }
    } catch {
      // 非法链接不参与相关判断。
    }
  }
  const topicParam = decodedParam(entry.href, "topic");
  const haystacks = [entry.title, entry.reason, topicParam].map((value) => value.toLowerCase());
  for (const topic of extractQuotedTopics(adviceText)) {
    const needle = topic.toLowerCase();
    if (haystacks.some((value) => value.includes(needle))) return true;
  }
  if (entry.kind === "practice") {
    const rawTopic = entry.title.endsWith("专项") ? entry.title.slice(0, -2) : entry.title;
    const needle = rawTopic.trim().toLowerCase();
    if (needle.length >= 2 && adviceLower.includes(needle)) return true;
  }
  return false;
}

export function relatedCoachEntryIds(advice: CoachHomeAdvice | null, entries: Entry[]): string[] {
  if (!advice) return [];
  return entries.filter((entry) => adviceRelatesToEntry(advice, entry)).map((entry) => entry.id);
}

function stateDigest(userId: string, goalId: string, today: string): string {
  return createHash("sha256")
    .update(`${userId}\u0000${goalId}\u0000${today}`)
    .digest("hex")
    .slice(0, 16);
}

function safeCount(value: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/** 组装首页客户端所需的全部可序列化数据（不含用户原始记录）。 */
export function buildCoachHomeData(input: CoachHomeInput): CoachHomeData {
  const goalId = typeof input.goalId === "string" ? input.goalId : "";
  const today = typeof input.today === "string" ? input.today : "";
  const budget = resolveInitialBudget(input.minutesPerDay);
  const entries = buildCoachEntries({
    goalId,
    today,
    now: typeof input.now === "number" && Number.isFinite(input.now) ? input.now : 0,
    tasks: input.tasks,
    history: input.history,
  });
  const advice = input.advice ? sanitizeCoachAdvice(input.advice, goalId) : null;
  const category = typeof input.goalCategory === "string" ? input.goalCategory.trim() : "";
  return {
    stateKey: stateDigest(String(input.userId ?? ""), goalId, today),
    goalTitle: CATEGORY_LABELS[category] ?? (category || "当前备考目标"),
    dateLabel: formatCoachDateLabel(today),
    weekDone: safeCount(input.weekDone),
    weekTotal: safeCount(input.weekTotal),
    entries,
    initialBudget: budget.budget,
    budgetKnown: budget.known,
    advice,
    relatedEntryIds: relatedCoachEntryIds(advice, entries),
  };
}
