/**
 * 学习跟进与成长日志的纯函数层：无数据库、无会话、无模型调用。
 * 所有文案只陈述原始记录中可回查的事实；跨次换题验证缺少稳定关联字段，
 * 因此不产出“已解决 / 能力掌握 / 成绩提高 / 昨天约定”等推断。
 */

export const PARTNER_TIME_ZONE_OFFSET_MS = 8 * 3600_000;
export const PARTNER_MAX_MILESTONES = 10;
export const PARTNER_MAX_TITLE_CHARS = 60;
export const PARTNER_MAX_REASON_CHARS = 160;
export const PARTNER_SYNTHETIC_LABEL = "合成示例 · ";
export const PARTNER_PHOTO_TOPIC = "学生上传";

/** 一条有证据的待跟进错题候选；href 必须来自本人换题链接校验结果。 */
export interface PartnerFollowupCandidate {
  sessionId: string;
  questionId: string;
  topic: string;
  resourceTitle: string;
  nextReviewAt: number;
  submittedAt: number;
  href: string | null;
  mastered: boolean;
}

/** 一条已交卷练习会话，用于构造里程碑；submittedAt 为 null 表示未交卷。 */
export interface PartnerSubmittedSession {
  sessionId: string;
  submittedAt: number | null;
  questionIds: string[];
  topics: string[];
}

export interface PartnerNextTask {
  title: string;
  reason: string;
  /** [sessionId, questionId]，用于定位原始已交卷批次与对应错题。 */
  sourceIds: string[];
  href: string | null;
}

export interface PartnerMilestone {
  /** 稳定使用已交卷批次 ID，重复输入可去重。 */
  id: string;
  title: string;
  at: number;
  /** [sessionId]，用于定位原始已交卷批次。 */
  sourceIds: string[];
}

export interface PartnerJourney {
  next: PartnerNextTask | null;
  milestones: PartnerMilestone[];
}

/**
 * 项目时区为 Asia/Shanghai（UTC+8），与日程、日期显示保持一致。
 * 不使用运行环境的本地时区，避免服务端与浏览器 hydration 日期不一致。
 */
export function partnerShanghaiDate(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "";
  return new Date(timestamp + PARTNER_TIME_ZONE_OFFSET_MS).toISOString().slice(0, 10);
}

/** 在项目时区下展示简洁中文日期，如「12 月 24 日」；跨年时补年份。 */
export function partnerChineseDate(timestamp: number, referenceNow = timestamp): string {
  const date = partnerShanghaiDate(timestamp);
  if (!date) return "";
  const [yearText, monthText, dayText] = date.split("-");
  const referenceYear = partnerShanghaiDate(referenceNow).slice(0, 4);
  if (!yearText || !monthText || !dayText) return "";
  const month = Number(monthText);
  const day = Number(dayText);
  return yearText !== referenceYear
    ? `${yearText} 年 ${month} 月 ${day} 日`
    : `${month} 月 ${day} 日`;
}

/** 沿用现有复习时间语义：到期时间小于等于当前时刻即已到复习时间。 */
export function isPartnerReviewDue(nextReviewAt: number, now: number): boolean {
  return (
    Number.isFinite(nextReviewAt) &&
    Number.isFinite(now) &&
    now > 0 &&
    nextReviewAt > 0 &&
    nextReviewAt <= now
  );
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").trim();
}

function reliableTopic(value: string): string | null {
  const text = normalizeText(value);
  if (!text || text.length > 90 || text === PARTNER_PHOTO_TOPIC) return null;
  return text;
}

function truncateText(value: string, maximum: number): string {
  return value.length > maximum ? value.slice(0, maximum - 1) + "…" : value;
}

function isValidIdentifier(value: string): boolean {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100;
}

function isValidTimestamp(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * 只选一条已有证据的待跟进任务。
 * 排序：到期未掌握错题优先（最早到期在前）→ 未到期错题按复习时间由近到远；
 * 同档按交卷时间早的在前，最后以 questionId 字典序稳定打破平局。
 */
export function selectPartnerNext(
  candidates: readonly PartnerFollowupCandidate[],
  now: number,
  options: { isSynthetic?: boolean } = {},
): PartnerNextTask | null {
  if (!isValidTimestamp(now) || !candidates.length) return null;
  const seenIds = new Set<string>();
  const valid: PartnerFollowupCandidate[] = [];
  for (const candidate of candidates) {
    if (!candidate || candidate.mastered) continue;
    if (!isValidIdentifier(candidate.sessionId) || !isValidIdentifier(candidate.questionId))
      continue;
    if (seenIds.has(candidate.questionId)) continue;
    if (!candidate.href || normalizeText(candidate.topic) === PARTNER_PHOTO_TOPIC) continue;
    if (!isValidTimestamp(candidate.nextReviewAt) || !isValidTimestamp(candidate.submittedAt))
      continue;
    seenIds.add(candidate.questionId);
    valid.push(candidate);
  }
  if (!valid.length) return null;

  const due = valid.filter((item) => isPartnerReviewDue(item.nextReviewAt, now));
  const pool = due.length ? due : valid;
  pool.sort(
    (left, right) =>
      left.nextReviewAt - right.nextReviewAt ||
      left.submittedAt - right.submittedAt ||
      left.questionId.localeCompare(right.questionId),
  );
  const chosen = pool[0]!;
  const topic = reliableTopic(chosen.topic);
  const dateLabel = partnerChineseDate(chosen.nextReviewAt, now);
  const dueNow = isPartnerReviewDue(chosen.nextReviewAt, now);
  const prefix = options.isSynthetic ? PARTNER_SYNTHETIC_LABEL : "";

  const title = truncateText(
    prefix + (topic ? `换一道「${truncateText(topic, 24)}」同主题题` : "换一道同主题题"),
    PARTNER_MAX_TITLE_CHARS,
  );
  const reason = truncateText(
    dueNow
      ? `已到复习时间${dateLabel ? `（${dateLabel}）` : ""}`
      : dateLabel
        ? `${dateLabel}为复习时间`
        : "尚未到复习时间",
    PARTNER_MAX_REASON_CHARS,
  );
  return {
    title,
    reason,
    sourceIds: [chosen.sessionId, chosen.questionId],
    href: chosen.href,
  };
}

/**
 * 仅由真实已交卷会话形成里程碑；按时间降序、按 sessionId 稳定去重，最多 10 项。
 * 标题只陈述「完成一次已交卷练习」与题量/可靠主题，不推断能力或成绩变化。
 */
export function buildPartnerMilestones(
  sessions: readonly PartnerSubmittedSession[],
  options: { isSynthetic?: boolean; maxItems?: number } = {},
): PartnerMilestone[] {
  const limit = options.maxItems ?? PARTNER_MAX_MILESTONES;
  if (!Number.isInteger(limit) || limit <= 0 || !sessions.length) return [];
  const seenIds = new Set<string>();
  const milestones: PartnerMilestone[] = [];
  for (const session of sessions) {
    if (!session || !isValidIdentifier(session.sessionId)) continue;
    if (session.submittedAt === null || !isValidTimestamp(session.submittedAt)) continue;
    if (seenIds.has(session.sessionId)) continue;
    const questionIds = new Set((session.questionIds ?? []).filter((id) => isValidIdentifier(id)));
    if (!questionIds.size) continue;
    seenIds.add(session.sessionId);
    const topics = [
      ...new Set(
        (session.topics ?? [])
          .map(reliableTopic)
          .filter((topic): topic is string => topic !== null),
      ),
    ];
    const prefix = options.isSynthetic ? PARTNER_SYNTHETIC_LABEL : "";
    const title = truncateText(
      prefix +
        (topics.length === 1
          ? `完成「${truncateText(topics[0]!, 24)}」练习 · ${questionIds.size} 题`
          : `完成一次已交卷练习 · ${questionIds.size} 题`),
      PARTNER_MAX_TITLE_CHARS,
    );
    milestones.push({
      id: session.sessionId,
      title,
      at: session.submittedAt,
      sourceIds: [session.sessionId],
    });
  }
  milestones.sort((left, right) => right.at - left.at || left.id.localeCompare(right.id));
  return milestones.slice(0, limit);
}
