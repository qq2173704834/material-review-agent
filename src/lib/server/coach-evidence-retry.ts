import "server-only";
import { z } from "zod";
import { buildCoachRetryHref, type CoachRetryTarget } from "../coach-retry.ts";
import { platformDb } from "./platform-db.ts";
import { storedQuestionSchema } from "./coach-evidence-store.ts";

/**
 * /practice?goal=&retry= 的服务端只读校验。
 * 只接受本人当前（active）目标下已交卷、答错、未掌握、非拍照且资料仍可用的错题；
 * 题号按原始 practice_sessions.questions[].id 精确匹配，不用数组下标推断对应关系。
 * 任一条件不满足都返回 null（页面统一回错题本，不区分原因、不暴露他人记录）。
 */
const PHOTO_MISTAKE_TOPIC = "学生上传";
const identifierSchema = z.string().trim().min(1).max(100);
const uuidSchema = z.uuid();

const goalPayloadSchema = z
  .object({
    category: z.string().optional(),
    region: z.string().optional(),
    subject: z.string().optional().default(""),
    formats: z.array(z.string()).optional().default([]),
    state: z.string().optional(),
  })
  .passthrough();

const resourcePayloadSchema = z
  .object({
    kind: z.string(),
    disposition: z.string(),
    permission: z.string(),
    category: z.string(),
    region: z.string().default("全国"),
    subject: z.string().default(""),
    format: z.string().default("资料"),
    title: z.string(),
  })
  .passthrough();

const storedGradeSchema = z.object({
  correct: z.boolean(),
});
const responseSchema = z.array(z.string().max(1500)).max(8);

interface SessionRow {
  questions: string;
  responses: string;
  grades: string;
}
interface ResourceRow {
  payload: string;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseArray(value: string): unknown[] | null {
  const parsed = parseJson(value);
  return Array.isArray(parsed) ? parsed : null;
}

function findWrongMistake(
  userId: string,
  goalId: string,
  factId: string,
): { resourceId: string; topic: string } | null {
  const db = platformDb();
  const sessions = db
    .prepare<[string, string], SessionRow>(
      `SELECT questions,responses,grades FROM practice_sessions
       WHERE user_id=? AND goal_id=? AND grades IS NOT NULL AND responses IS NOT NULL
         AND submitted_at IS NOT NULL
       ORDER BY submitted_at DESC, id DESC`,
    )
    .all(userId, goalId);
  for (const session of sessions) {
    const questions = parseArray(session.questions);
    const responses = parseArray(session.responses);
    const grades = parseArray(session.grades);
    if (
      !questions ||
      !responses ||
      !grades ||
      questions.length !== responses.length ||
      questions.length !== grades.length
    )
      continue;
    for (const [index, rawQuestion] of questions.entries()) {
      if (typeof rawQuestion !== "object" || rawQuestion === null || !("id" in rawQuestion))
        continue;
      const id: unknown = (rawQuestion as { id: unknown }).id;
      if (id !== factId) continue;
      const question = storedQuestionSchema.safeParse(rawQuestion);
      const grade = storedGradeSchema.safeParse(grades[index]);
      const response = responseSchema.safeParse(responses[index]);
      if (!question.success || !grade.success || !response.success || grade.data.correct) continue;
      if (question.data.topic === PHOTO_MISTAKE_TOPIC) return null;
      const topic = question.data.topic.trim();
      if (!topic || topic.length > 90 || !question.data.resourceId.trim()) return null;
      return { resourceId: question.data.resourceId, topic };
    }
  }
  return null;
}

function resourceAvailable(
  userId: string,
  goal: z.infer<typeof goalPayloadSchema>,
  resourceId: string,
): boolean {
  const db = platformDb();
  const row = db
    .prepare<[string], ResourceRow>(
      `SELECT v.payload FROM portal_content c
       JOIN portal_content_versions v ON v.content_id=c.id AND v.version=c.published_version
       WHERE c.id=? AND c.status='published'`,
    )
    .get(resourceId);
  if (!row) return false;
  const content = resourcePayloadSchema.safeParse(parseJson(row.payload));
  if (!content.success) return false;
  const value = content.data;
  if (value.kind !== "resource" || value.disposition !== "现行" || value.permission === "仅链接")
    return false;
  if (value.category !== goal.category || (value.region !== "全国" && value.region !== goal.region))
    return false;
  const dismissed = db
    .prepare<[string, string], { dismissed: number }>(
      "SELECT dismissed FROM resource_marks WHERE user_id=? AND content_id=?",
    )
    .get(userId, resourceId)?.dismissed;
  if (dismissed) return false;
  const personalized = db
    .prepare<[string], { personalized: number }>(
      "SELECT personalized FROM portal_preferences WHERE user_id=?",
    )
    .get(userId)?.personalized;
  if (personalized === 0) return true;
  if (
    goal.subject &&
    value.subject &&
    !value.subject.includes(goal.subject) &&
    !goal.subject.includes(value.subject)
  )
    return false;
  if (goal.formats.length && !goal.formats.includes(value.format)) return false;
  return true;
}

export function getCoachRetryTarget(
  userId: string,
  goalId: string,
  factId: string,
): CoachRetryTarget | null {
  if (
    !identifierSchema.safeParse(userId).success ||
    !uuidSchema.safeParse(goalId).success ||
    !uuidSchema.safeParse(factId).success
  )
    return null;
  try {
    const db = platformDb();
    const goalRow = db
      .prepare<[string, string], { category: string; region: string; payload: string }>(
        "SELECT category,region,payload FROM student_goals WHERE id=? AND user_id=? AND state='active'",
      )
      .get(goalId, userId);
    if (!goalRow) return null;
    const parsedGoal = goalPayloadSchema.safeParse(parseJson(goalRow.payload));
    if (!parsedGoal.success) return null;
    if (parsedGoal.data.state && parsedGoal.data.state !== "active") return null;
    const goal = {
      ...parsedGoal.data,
      category: parsedGoal.data.category ?? goalRow.category,
      region: parsedGoal.data.region ?? goalRow.region,
    };

    const mistake = findWrongMistake(userId, goalId, factId);
    if (!mistake) return null;
    const mastered = db
      .prepare<[string, string], { found: number }>(
        "SELECT 1 AS found FROM practice_mastery WHERE user_id=? AND item_id=?",
      )
      .get(userId, factId);
    if (mastered) return null;
    if (!resourceAvailable(userId, goal, mistake.resourceId)) return null;
    const resource = db
      .prepare<[string], ResourceRow>(
        `SELECT v.payload FROM portal_content c
         JOIN portal_content_versions v ON v.content_id=c.id AND v.version=c.published_version
         WHERE c.id=? AND c.status='published'`,
      )
      .get(mistake.resourceId);
    const content = resource ? resourcePayloadSchema.safeParse(parseJson(resource.payload)) : null;
    if (!content?.success) return null;

    return {
      goalId,
      factId,
      resourceId: mistake.resourceId,
      topic: mistake.topic,
      resourceTitle: content.data.title,
      href: buildCoachRetryHref(goalId, factId),
    };
  } catch {
    return null;
  }
}

/** 供诊断入口显式启用：仅对可换题的本人错题返回确认页地址，否则 null。 */
export function getCoachRetryHref(userId: string, goalId: string, factId: string): string | null {
  return getCoachRetryTarget(userId, goalId, factId)?.href ?? null;
}
