import "server-only";
import { readCoachSnapshot } from "./coach-evidence-store.ts";
import { getCoachRetryTarget } from "./coach-evidence-retry.ts";
import { platformDb } from "./platform-db.ts";
import {
  buildPartnerMilestones,
  selectPartnerNext,
  type PartnerFollowupCandidate,
  type PartnerJourney,
  type PartnerSubmittedSession,
} from "../partner-timeline.ts";

/**
 * 学习跟进与成长日志的只读服务端入口。
 *
 * 跨次换题验证关联核查结论：startPractice 每次换题都生成新的 questionId，
 * practice_sessions 仅保存 questions/responses/grades，不含 retryItemId 或父题号；
 * practice_mastery 与 practice_review_schedule 只按 item_id 记录，无事件时间与来源关联。
 * 因此仅凭同主题、同资料或相似题干无法确证「某一道次次题对应哪一道原错题」，
 * 本模块不生成任何跨次验证成功、已解决、能力掌握或成绩提高的结论。
 *
 * 来源复用：
 * - 已交卷记录与现有复习时间：readCoachSnapshot（practice_review_schedule.due_at）
 * - 本人换题链接与资料有效性：getCoachRetryTarget（B2 换题校验）
 */

const ONE_DAY_MS = 86_400_000;
const IDENTIFIER_MAX_CHARS = 100;

function isIdentifier(value: string): boolean {
  return (
    typeof value === "string" && value.trim().length > 0 && value.length <= IDENTIFIER_MAX_CHARS
  );
}

/** 只读识别合成示例账号，不调用 sampleKind()，避免触发建表或回填写入。 */
function isSyntheticPartnerAccount(userId: string): boolean {
  const db = platformDb();
  const table = db
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='national_samples'",
    )
    .get();
  if (!table) return false;
  const row = db
    .prepare<[string], { kind: string; expires_at: number | null }>(
      "SELECT kind, expires_at FROM national_samples WHERE user_id=?",
    )
    .get(userId);
  if (row && (row.expires_at === null || row.expires_at > Date.now())) return true;
  const account = db
    .prepare<[string], { username: string }>("SELECT username FROM accounts WHERE id=?")
    .get(userId);
  return account?.username.startsWith("sample_") ?? false;
}

/**
 * 只读获取本人当前（active）目标的学习跟进与成长日志。
 * 任何无效入参、跨人/跨目标/非当前目标或读取异常均返回空结果，不抛出到页面。
 *
 * @param userId 从会话取得的本人账号 ID
 * @param goalId 本人的当前目标 ID
 * @param now 当前时间戳（毫秒）
 */
export function getPartnerJourney(userId: string, goalId: string, now: number): PartnerJourney {
  const empty: PartnerJourney = { next: null, milestones: [] };
  if (!isIdentifier(userId) || !isIdentifier(goalId)) return empty;
  if (typeof now !== "number" || !Number.isFinite(now) || now <= 0) return empty;
  try {
    // readCoachSnapshot 与 getCoachRetryTarget 均校验本人的 active 目标；
    // goalActive=false 时直接返回空结果，不暴露他人或非当前目标记录。
    const snapshot = readCoachSnapshot(userId, goalId);
    if (!snapshot.goalActive) return empty;

    const isSynthetic = isSyntheticPartnerAccount(userId);
    const candidates = new Map<string, PartnerFollowupCandidate>();
    const sessions = new Map<string, PartnerSubmittedSession>();

    // readCoachSnapshot 已限定：本人当前目标、已交卷（responses/grades/submitted_at 非空）、
    // 字段结构合法的最近 20 次会话，未交卷会话不会出现在这里。
    for (const record of snapshot.records) {
      let session = sessions.get(record.sessionId);
      if (!session) {
        session = {
          sessionId: record.sessionId,
          submittedAt: record.submittedAt,
          questionIds: [],
          topics: [],
        };
        sessions.set(record.sessionId, session);
      }
      session.questionIds.push(record.questionId);
      session.topics.push(record.topic);

      if (record.mastered || record.grade.correct || candidates.has(record.questionId)) continue;
      const target = getCoachRetryTarget(userId, goalId, record.questionId);
      if (!target) continue;
      candidates.set(record.questionId, {
        sessionId: record.sessionId,
        questionId: record.questionId,
        topic: target.topic,
        resourceTitle: target.resourceTitle,
        nextReviewAt: record.nextReviewAt ?? record.submittedAt + ONE_DAY_MS,
        submittedAt: record.submittedAt,
        href: target.href,
        mastered: false,
      });
    }

    return {
      next: selectPartnerNext([...candidates.values()], now, { isSynthetic }),
      milestones: buildPartnerMilestones([...sessions.values()], { isSynthetic }),
    };
  } catch {
    return empty;
  }
}
