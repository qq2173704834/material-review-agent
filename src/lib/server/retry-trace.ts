import "server-only";
import { z } from "zod";
import { platformDb } from "./platform-db";
import { getCoachRetryTarget } from "./coach-evidence-retry";
import { storedQuestionSchema } from "./coach-evidence-store";
import type { RetryTrace, RetryTraceEntry } from "@/lib/retry-trace";

type PracticeDb = ReturnType<typeof platformDb>;
const TRACE_LIMIT = 10;
const questionSchema = storedQuestionSchema.extend({ id: z.uuid() });
const questionsSchema = z.array(questionSchema).min(1).max(10);
const gradesSchema = z.array(z.object({ correct: z.boolean() })).max(10);
const timestamp = z.int().positive().max(8640000000000000);
type Question = z.infer<typeof questionSchema>;

// 一次 startPractice 仅接受一个 retryItemId。新会话的整批题目均来自该次换题，
// 题号直接由不可变的 questions[].id 给出，不为每题复制一份会话或成绩。
function ensureTraceTable(db: PracticeDb): void {
  db.exec(`
 CREATE TABLE IF NOT EXISTS retry_trace_sessions (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES student_goals(id) ON DELETE CASCADE,
  original_session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  original_item_id TEXT NOT NULL,
  retry_session_id TEXT UNIQUE REFERENCES practice_sessions(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL CHECK(created_at>0),
  CHECK(original_session_id<>retry_session_id)
 );
 CREATE INDEX IF NOT EXISTS retry_trace_lookup ON retry_trace_sessions(
  user_id, goal_id, original_item_id, created_at DESC, id DESC
 );
 CREATE INDEX IF NOT EXISTS retry_trace_parent ON retry_trace_sessions(original_session_id);
 CREATE INDEX IF NOT EXISTS retry_trace_goal ON retry_trace_sessions(goal_id);`);
}

interface Source {
  sessionId: string;
  question: Question;
}
// 原题号是业务标识，数组位置只用于在同一份试卷中对齐判分。拒绝歧义题号。
export function findRetrySource(
  db: PracticeDb,
  userId: string,
  goalId: string,
  itemId: string,
): Source | null {
  const matches = db
    .prepare<
      [string, string, string],
      { id: string; question: string; correct: string; response: string }
    >(
      `SELECT s.id,q.value AS question,
 json_type(s.grades,'$['||q.key||'].correct') AS correct,
 json_type(s.responses,'$['||q.key||']') AS response
 FROM practice_sessions s JOIN json_each(CASE WHEN json_valid(s.questions) THEN s.questions ELSE '[]' END) q
 WHERE s.user_id=? AND s.goal_id=? AND s.submitted_at IS NOT NULL
 AND json_valid(s.responses) AND json_valid(s.grades) AND s.submitted_at>0
 AND json_array_length(s.responses)=json_array_length(s.questions)
 AND json_array_length(s.grades)=json_array_length(s.questions)
 AND q.type='object' AND json_extract(q.value,'$.id')=? LIMIT 2`,
    )
    .all(userId, goalId, itemId);
  const row = matches[0];
  if (matches.length !== 1 || !row || row.correct !== "false" || row.response !== "array")
    return null;
  const parsed = questionSchema.safeParse(JSON.parse(row.question));
  return parsed.success && parsed.data.topic !== "学生上传"
    ? { sessionId: row.id, question: parsed.data }
    : null;
}

interface RetryOrigin {
  userId: string;
  goalId: string;
  goalUpdatedAt: string;
  itemId: string;
  original: Source;
  resourceId: string;
  resourceVersion: number;
  topic: string;
}
export function saveRetrySession(
  db: PracticeDb,
  origin: RetryOrigin,
  sessionId: string,
  createdAt: number,
  insertSession: () => void,
  signal: AbortSignal,
): void {
  const { userId, goalId, itemId, original, resourceId, resourceVersion, topic } = origin;
  try {
    db.transaction(() => {
      signal.throwIfAborted();
      const current = findRetrySource(db, userId, goalId, itemId);
      const target = getCoachRetryTarget(userId, goalId, itemId);
      const valid = db
        .prepare(
          `SELECT 1 FROM student_goals g JOIN portal_content c ON c.id=?
 WHERE g.id=? AND g.user_id=? AND g.updated_at=? AND g.state='active'
 AND c.status='published' AND c.published_version=?`,
        )
        .get(resourceId, goalId, userId, origin.goalUpdatedAt, resourceVersion);
      if (
        !valid ||
        !current ||
        current.sessionId !== original.sessionId ||
        JSON.stringify(current.question) !== JSON.stringify(original.question) ||
        target?.resourceId !== resourceId ||
        target.topic !== topic
      )
        throw new Error();
      ensureTraceTable(db);
      insertSession();
      const result = db
        .prepare(
          `INSERT INTO retry_trace_sessions
 (user_id,goal_id,original_session_id,original_item_id,retry_session_id,created_at)
 VALUES (?,?,?,?,?,?)`,
        )
        .run(userId, goalId, original.sessionId, itemId, sessionId, createdAt);
      if (result.changes !== 1) throw new Error();
      signal.throwIfAborted();
    }).immediate();
  } catch {
    signal.throwIfAborted();
    throw new Error("未能保存这次换题，请刷新错题本后重试。");
  }
}

interface TraceRow {
  createdAt: number;
  retryId: string | null;
  questions: string | null;
  grades: string | null;
  submittedAt: number | null;
  responseCount: number | null;
}

function summarize(row: TraceRow, original: Question): RetryTraceEntry {
  const createdAt = timestamp.parse(row.createdAt);
  if (row.retryId === null) return { status: "deleted", createdAt };
  if (!row.questions) throw new Error();
  const questions = questionsSchema.parse(JSON.parse(row.questions));
  if (new Set(questions.map((q) => q.id)).size !== questions.length) throw new Error();
  const batch = {
    createdAt,
    questionCount: questions.length,
    differentTopicCount: questions.filter((q) => q.topic !== original.topic).length,
    differentResourceCount: questions.filter((q) => q.resourceId !== original.resourceId).length,
    revisedResourceCount: questions.filter(
      (q) => q.resourceId === original.resourceId && q.version !== original.version,
    ).length,
  };
  if (row.submittedAt === null) return { ...batch, status: "pending" };
  if (!row.grades || row.responseCount !== questions.length) throw new Error();
  const grades = gradesSchema.parse(JSON.parse(row.grades));
  if (grades.length !== questions.length) throw new Error();
  return {
    ...batch,
    status: "submitted",
    submittedAt: timestamp.parse(row.submittedAt),
    correctCount: grades.filter((grade) => grade.correct).length,
  };
}

/** 只读本人当前目标。旧库未建表、无来源、无权时均不推断历史。 */
export function getRetryTrace(userId: string, goalId: string, originalItemId: string): RetryTrace {
  const empty: RetryTrace = { status: "ready", entries: [] };
  if (!userId || !z.uuid().safeParse(goalId).success || !z.uuid().safeParse(originalItemId).success)
    return empty;
  try {
    const db = platformDb();
    return db.transaction((): RetryTrace => {
      if (
        !db
          .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='retry_trace_sessions'")
          .get() ||
        !db
          .prepare("SELECT 1 FROM student_goals WHERE user_id=? AND id=? AND state='active'")
          .get(userId, goalId)
      )
        return empty;
      const source = findRetrySource(db, userId, goalId, originalItemId);
      if (!source) return empty;
      const rows = db
        .prepare<[string, string, string, string, number], TraceRow>(
          `SELECT t.created_at AS createdAt, t.retry_session_id AS retryId,
 s.questions,s.submitted_at AS submittedAt,
 CASE WHEN s.submitted_at IS NOT NULL THEN s.grades END AS grades,
 CASE WHEN s.submitted_at IS NOT NULL AND json_type(s.responses)='array'
 AND NOT EXISTS (SELECT 1 FROM json_each(s.responses) WHERE type<>'array')
 THEN json_array_length(s.responses) END AS responseCount
 FROM retry_trace_sessions t
 LEFT JOIN practice_sessions s ON s.id=t.retry_session_id AND s.user_id=t.user_id AND s.goal_id=t.goal_id
 WHERE t.user_id=? AND t.goal_id=? AND t.original_item_id=? AND t.original_session_id=?
 AND (s.id IS NOT NULL OR t.retry_session_id IS NULL)
 ORDER BY t.created_at DESC,t.id DESC LIMIT ?`,
        )
        .all(userId, goalId, originalItemId, source.sessionId, TRACE_LIMIT);
      return { status: "ready", entries: rows.map((row) => summarize(row, source.question)) };
    })();
  } catch {
    return { status: "unavailable" };
  }
}
