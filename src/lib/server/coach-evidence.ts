import "server-only";
import { readCoachSnapshot } from "./coach-evidence-store.ts";
import type {
  CoachEvidenceRecord,
  CoachEvidenceSnapshot,
  CoachStoredGrade,
  CoachStoredQuestion,
} from "./coach-evidence-store.ts";
import {
  COACH_DETAIL_MAX_CHARS,
  COACH_MAX_FACTS,
  COACH_QUOTE_MAX_CHARS,
  COACH_TITLE_MAX_CHARS,
} from "./coach-evidence-types.ts";
import type { Advice, Fact } from "./coach-evidence-types.ts";

export type { Advice, Fact } from "./coach-evidence-types.ts";
export { getCoachRetryHref } from "./coach-evidence-retry.ts";

/**
 * 错题诊断的零模型规则部分：同步、只读，只陈述原始记录内可核对的内容。
 * 观察与建议分开表述；不推断漏听、心理动机或答案顺序，不修改掌握状态与复习间隔。
 */

const PHOTO_MISTAKE_TOPIC = "学生上传";
const ONE_DAY_MS = 86_400_000;
const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" });

export interface CoachAdviceContext {
  advice: Advice;
  /** 仅当所选事实全部来自本人当前目标下最新一次已交卷练习时为 true，此时才可使用“本次”。 */
  currentBatch: boolean;
  newestSessionId: string | null;
  /** 所选事实题号 → 所属练习批次 ID，供进一步分析校验批次表述。 */
  factSessions: Record<string, string>;
  /** 所选事实题号 → 可靠主题；无可靠主题时为 null。 */
  factTopics: Record<string, string | null>;
}

export interface BuildCoachAdviceInput {
  goalId: string;
  records: readonly CoachEvidenceRecord[];
  now: number;
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").trim();
}

function truncateText(value: string, maximum: number): string {
  return value.length > maximum ? value.slice(0, maximum - 1) + "…" : value;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100;
}

/** 主题必须是非空且不是拍照错题占位主题，才可用于“同主题”归类。 */
function reliableTopic(topic: string): string | null {
  const text = normalizeText(topic);
  if (!text || text.length > 90 || text === PHOTO_MISTAKE_TOPIC) return null;
  return text;
}

function shanghaiDate(timestamp: number): string {
  return DATE_FORMATTER.format(new Date(timestamp));
}

function isCoachRecord(value: CoachEvidenceRecord): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    isIdentifier(value.sessionId) &&
    isIdentifier(value.questionId) &&
    typeof value.submittedAt === "number" &&
    Number.isFinite(value.submittedAt) &&
    Array.isArray(value.response) &&
    typeof value.grade === "object" &&
    value.grade !== null &&
    typeof value.grade.correct === "boolean" &&
    typeof value.question === "object" &&
    value.question !== null &&
    typeof value.question.stem === "string" &&
    value.question.stem.trim().length > 0 &&
    Array.isArray(value.question.options) &&
    Array.isArray(value.question.answers)
  );
}

/**
 * 把记录中的作答/参考答案映射成可读选项文本。
 * 先按原文精确匹配选项；再兼容旧记录中的 A-H 字母或 1-8 序号映射；
 * 映射不到时保留记录原值，不猜测选项含义。
 */
function mapAnswerValue(question: CoachStoredQuestion, value: string): string {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  const options = question.options.map(normalizeText);
  const exact = options.indexOf(normalized);
  if (exact >= 0) return question.options[exact]!.trim();
  if (options.length) {
    const letterIndex = /^[A-Ha-h]$/u.test(normalized)
      ? normalized.toUpperCase().charCodeAt(0) - 65
      : -1;
    if (letterIndex >= 0 && letterIndex < options.length)
      return question.options[letterIndex]!.trim();
    const numberIndex = /^[1-8]$/u.test(normalized) ? Number(normalized) - 1 : -1;
    if (numberIndex >= 0 && numberIndex < options.length)
      return question.options[numberIndex]!.trim();
  }
  return value.trim();
}

function formatAnswer(
  question: CoachStoredQuestion,
  values: readonly string[],
  emptyLabel: string,
): string {
  const parts: string[] = [];
  for (const raw of values) {
    if (typeof raw !== "string") continue;
    const text = mapAnswerValue(question, raw);
    if (text) parts.push(text);
  }
  return parts.length ? parts.join("、").slice(0, 600) : emptyLabel;
}

/**
 * 引文只从该题原始记录内取：
 * 1) 评分证据（逐字来自作答或原文）必须能在题干/解析/原引文中回查；
 * 2) 否则使用记录的 quote 字段本身；
 * 3) 都没有则返回 null，不补造。
 */
function resolveQuote(question: CoachStoredQuestion, grade: CoachStoredGrade): string | null {
  const evidence = grade.evidence.trim();
  const sourceQuote = (question.quote ?? "").trim();
  if (
    evidence &&
    [sourceQuote, question.explanation, question.stem].some((text) => text.includes(evidence))
  )
    return evidence.slice(0, COACH_QUOTE_MAX_CHARS);
  if (sourceQuote) return sourceQuote.slice(0, COACH_QUOTE_MAX_CHARS);
  return null;
}

/** 沿用错题本默认复习到期规则：无显式间隔安排时按提交后 1 天到期。 */
function reviewDueAt(record: CoachEvidenceRecord): number {
  return record.nextReviewAt ?? record.submittedAt + ONE_DAY_MS;
}

function buildFact(record: CoachEvidenceRecord): Fact {
  const question = record.question;
  return {
    id: record.questionId,
    stem: question.stem.trim().slice(0, 600),
    response: formatAnswer(question, record.response, "未作答"),
    correct: formatAnswer(question, question.answers, "未记录"),
    quote: resolveQuote(question, record.grade),
  };
}

function buildTitle(
  count: number,
  grouped: boolean,
  topic: string | null,
  currentBatch: boolean,
  distinctTopicCount: number,
): string {
  const scopeLabel = currentBatch ? "本次练习" : "近期";
  let title: string;
  if (grouped && topic) {
    title = `${currentBatch ? "本次" : "近期"}同主题「${truncateText(topic, 20)}」有 ${count} 道错题`;
  } else if (count === 1) {
    title = `${scopeLabel}有 1 道错题待巩固`;
  } else if (distinctTopicCount > 1) {
    title = `${scopeLabel}有 ${count} 道错题，主题不同`;
  } else {
    title = `${scopeLabel}有 ${count} 道错题`;
  }
  return truncateText(title, COACH_TITLE_MAX_CHARS);
}

function buildDetail(options: {
  selected: readonly CoachEvidenceRecord[];
  grouped: boolean;
  topic: string | null;
  distinctTopics: readonly string[];
  sameSession: boolean;
  currentBatch: boolean;
  now: number;
}): string {
  const { selected, grouped, topic, distinctTopics, sameSession, currentBatch, now } = options;
  const count = selected.length;
  const scopeLabel = currentBatch ? "本次练习" : "近期";
  const first = selected[0]!;
  const observed: string[] = [
    `${scopeLabel}${sameSession ? `（${shanghaiDate(first.submittedAt)}）` : ""}记录到 ${count} 道未掌握错题`,
  ];
  if (grouped && topic) observed.push(`主题同为「${truncateText(topic, 24)}」`);
  else if (count > 1 && distinctTopics.length > 1)
    observed.push(
      `主题分别为「${distinctTopics.map((item) => truncateText(item, 16)).join("」「")}」，不归为同类`,
    );
  else if (count > 1) observed.push("部分题目缺少可靠主题，不归为同类");
  observed.push("记录显示你的作答与参考答案不一致");
  const dueCount = selected.filter((record) => reviewDueAt(record) <= now).length;
  if (dueCount > 0) observed.push(`其中 ${dueCount} 道已到复习时间`);

  const suggestion =
    grouped && topic
      ? `建议：先回看「${truncateText(topic, 16)}」对应的资料原文，再到错题本对未掌握的错题点“再练一次”换一道同主题题；是否掌握由你核对后自行标记，复习间隔沿用现有安排。`
      : "建议：先核对下方题干、作答与参考答案并回看资料原文，再到错题本点“再练一次”用这份资料再练一道；是否掌握由你核对后自行标记，复习间隔沿用现有安排。";

  return truncateText(`观察：${observed.join("；")}。${suggestion}`, COACH_DETAIL_MAX_CHARS);
}

export function buildCoachAdviceContext(input: BuildCoachAdviceInput): CoachAdviceContext | null {
  if (!isIdentifier(input.goalId)) return null;
  if (typeof input.now !== "number" || !Number.isFinite(input.now) || input.now <= 0) return null;
  const records = input.records.filter(isCoachRecord);
  if (!records.length) return null;

  // 最新在前；输入顺序作为同一时间的稳定次序。
  const ordered = [...records].sort((left, right) => right.submittedAt - left.submittedAt);
  const newestSessionId = ordered[0]!.sessionId;

  // 去重：同一题号或同一题干+主题只保留最近一次作答，避免重试重复计数。
  const seenIds = new Set<string>();
  const seenContent = new Set<string>();
  const uniqueWrong: CoachEvidenceRecord[] = [];
  for (const record of ordered) {
    if (record.mastered || record.grade.correct) continue;
    if (!isIdentifier(record.questionId) || !isIdentifier(record.sessionId)) continue;
    const contentKey = `${normalizeText(record.question.stem)}\u0000${normalizeText(record.topic)}`;
    if (seenIds.has(record.questionId) || seenContent.has(contentKey)) continue;
    seenIds.add(record.questionId);
    seenContent.add(contentKey);
    uniqueWrong.push(record);
  }
  const primary = uniqueWrong[0];
  if (!primary) return null;

  const primaryTopic = reliableTopic(primary.topic);
  const sameTopic = primaryTopic
    ? uniqueWrong.filter((record) => reliableTopic(record.topic) === primaryTopic)
    : [];
  const grouped = primaryTopic !== null && sameTopic.length >= COACH_MAX_FACTS;
  const selected = grouped
    ? sameTopic.slice(0, COACH_MAX_FACTS)
    : uniqueWrong.slice(0, Math.min(COACH_MAX_FACTS, uniqueWrong.length));

  const selectedTopics = selected.map((record) => reliableTopic(record.topic));
  const distinctTopics = [...new Set(selectedTopics.filter((item): item is string => !!item))];
  const selectedSessionId = selected[0]!.sessionId;
  const sameSession = selected.every((record) => record.sessionId === selectedSessionId);
  const currentBatch = sameSession && selectedSessionId === newestSessionId;

  const facts = selected.map(buildFact);
  const title = buildTitle(
    facts.length,
    grouped,
    primaryTopic,
    currentBatch,
    distinctTopics.length,
  );
  const detail = buildDetail({
    selected,
    grouped,
    topic: primaryTopic,
    distinctTopics,
    sameSession,
    currentBatch,
    now: input.now,
  });

  return {
    advice: { title, detail, facts, retryHref: null, source: "rule" },
    currentBatch,
    newestSessionId,
    factSessions: Object.fromEntries(
      selected.map((record) => [record.questionId, record.sessionId]),
    ),
    factTopics: Object.fromEntries(
      selected.map((record) => [record.questionId, reliableTopic(record.topic)]),
    ),
  };
}

export function buildCoachAdvice(input: BuildCoachAdviceInput): Advice | null {
  return buildCoachAdviceContext(input)?.advice ?? null;
}

/** 只读快照，缺数据、目标非本人/非当前或读取失败时返回 null，不会抛出到页面。 */
function readSnapshotSafely(userId: string, goalId: string): CoachEvidenceSnapshot | null {
  try {
    return readCoachSnapshot(userId, goalId);
  } catch {
    return null;
  }
}

/**
 * 服务端入口：userId 由调用方从会话取得，goalId 必须是本人的当前（active）目标。
 * 只读取已交卷、未掌握、最近的本人错题；无可用数据返回 null。
 */
export function getCoachAdviceContext(
  userId: string,
  goalId: string,
  now: number,
): CoachAdviceContext | null {
  if (!isIdentifier(userId) || !isIdentifier(goalId)) return null;
  if (typeof now !== "number" || !Number.isFinite(now) || now <= 0) return null;
  const snapshot = readSnapshotSafely(userId, goalId);
  if (!snapshot?.goalActive) return null;
  return buildCoachAdviceContext({ goalId, records: snapshot.records, now });
}

/** 协作接口 v1 要求：同步、只读、零模型。 */
export function getCoachAdvice(userId: string, goalId: string, now: number): Advice | null {
  return getCoachAdviceContext(userId, goalId, now)?.advice ?? null;
}
