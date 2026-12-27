import "server-only";
import { z } from "zod";
import { platformDb } from "./platform-db.ts";

/**
 * 本模块只读本人当前目标下已经交卷的练习记录，用于错题诊断。
 * 不读取 photo_mistakes（拍照错题含照片与自由文本，列为隐私排除），
 * 不写入掌握状态、复习间隔或任何请求日志。
 */

const COACH_RECENT_SESSION_LIMIT = 20;

export const storedQuestionSchema = z.object({
  kind: z.enum(["单选", "多选", "判断", "填空", "简答"]),
  stem: z.string().trim().min(1).max(600),
  options: z.array(z.string().trim().min(1).max(600)).max(8),
  answers: z.array(z.string().trim().min(1).max(600)).min(1).max(8),
  explanation: z.string().trim().min(1).max(600),
  topic: z.string().trim().min(1).max(90),
  resourceId: z.string().min(1).max(100),
  version: z.number().int().positive(),
  quote: z.string().max(600).optional(),
  audioScript: z.string().trim().min(1).max(2000).optional(),
});
export type CoachStoredQuestion = z.infer<typeof storedQuestionSchema>;

const storedGradeSchema = z.object({
  correct: z.boolean(),
  points: z.number().default(0),
  reason: z.string().max(600).default(""),
  evidence: z.string().max(600).default(""),
});
export type CoachStoredGrade = z.infer<typeof storedGradeSchema>;

export interface CoachEvidenceRecord {
  sessionId: string;
  questionId: string;
  submittedAt: number;
  topic: string;
  question: CoachStoredQuestion;
  response: string[];
  grade: CoachStoredGrade;
  mastered: boolean;
  nextReviewAt: number | null;
}

export interface CoachEvidenceSnapshot {
  goalActive: boolean;
  records: CoachEvidenceRecord[];
}

interface SessionRow {
  id: string;
  submitted_at: number | null;
  questions: string | null;
  responses: string | null;
  grades: string | null;
}

const responseSchema = z.array(z.string().max(1500)).max(8);

function parseJsonArray(text: string | null): unknown[] | null {
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 只查询本人且当前状态为 active 的目标下、已交卷（responses 与 grades 均存在）的最近会话。
 * 任一 JSON 字段损坏或长度不一致时跳过该题，不以猜测补全。
 */
export function readCoachSnapshot(userId: string, goalId: string): CoachEvidenceSnapshot {
  const db = platformDb();
  const goal = db
    .prepare<[string, string], { found: number }>(
      "SELECT 1 AS found FROM student_goals WHERE id=? AND user_id=? AND state='active'",
    )
    .get(goalId, userId);
  if (!goal) return { goalActive: false, records: [] };

  const sessions = db
    .prepare<[string, string, number], SessionRow>(
      `SELECT id,submitted_at,questions,responses,grades FROM practice_sessions
       WHERE user_id=? AND goal_id=? AND grades IS NOT NULL AND responses IS NOT NULL
         AND submitted_at IS NOT NULL
       ORDER BY submitted_at DESC, id DESC LIMIT ?`,
    )
    .all(userId, goalId, COACH_RECENT_SESSION_LIMIT);

  const masteredIds = new Set(
    db
      .prepare<[string], { item_id: string }>(
        "SELECT item_id FROM practice_mastery WHERE user_id=?",
      )
      .all(userId)
      .map((row) => row.item_id),
  );
  const reviewDue = new Map(
    db
      .prepare<[string], { item_id: string; due_at: number }>(
        "SELECT item_id,due_at FROM practice_review_schedule WHERE user_id=?",
      )
      .all(userId)
      .map((row) => [row.item_id, row.due_at]),
  );

  const records: CoachEvidenceRecord[] = [];
  for (const session of sessions) {
    const questionsRaw = parseJsonArray(session.questions);
    const responsesRaw = parseJsonArray(session.responses);
    const gradesRaw = parseJsonArray(session.grades);
    const submittedAt = session.submitted_at;
    if (
      !questionsRaw ||
      !responsesRaw ||
      !gradesRaw ||
      typeof submittedAt !== "number" ||
      !Number.isFinite(submittedAt) ||
      questionsRaw.length !== responsesRaw.length ||
      questionsRaw.length !== gradesRaw.length
    )
      continue;
    for (const [index, rawQuestion] of questionsRaw.entries()) {
      const question = storedQuestionSchema.safeParse(rawQuestion);
      const response = responseSchema.safeParse(responsesRaw[index]);
      const grade = storedGradeSchema.safeParse(gradesRaw[index]);
      if (!question.success || !response.success || !grade.success) continue;
      const questionId =
        typeof rawQuestion === "object" &&
        rawQuestion !== null &&
        "id" in rawQuestion &&
        typeof rawQuestion.id === "string"
          ? rawQuestion.id.trim()
          : "";
      if (!questionId || questionId.length > 100) continue;
      records.push({
        sessionId: session.id,
        questionId,
        submittedAt,
        topic: question.data.topic,
        question: question.data,
        response: response.data,
        grade: grade.data,
        mastered: masteredIds.has(questionId),
        nextReviewAt: reviewDue.get(questionId) ?? null,
      });
    }
  }
  return { goalActive: true, records };
}
