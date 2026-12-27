/** 只向确认页发送每批换题的计数，不传练习题、答卷、解析或会话标识。 */
interface RetryBatch {
  createdAt: number;
  questionCount: number;
  differentTopicCount: number;
  differentResourceCount: number;
  revisedResourceCount: number;
}
export type RetryTraceEntry =
  | (RetryBatch & { status: "submitted"; submittedAt: number; correctCount: number })
  | (RetryBatch & { status: "pending" })
  | { status: "deleted"; createdAt: number };

export type RetryTrace =
  { status: "ready"; entries: RetryTraceEntry[] } | { status: "unavailable" };
