import { z } from "zod";

export const KINDS = { teaching: "教学偏好", time: "学习时间" };
export const TEXT_LIMIT = 80;

const memorySchema = z.object({
  id: z.guid(),
  goalId: z.guid().nullable(),
  kind: z.enum(["teaching", "time"]),
  text: z
    .string()
    .trim()
    .min(1)
    .refine((text) => Array.from(text).length <= TEXT_LIMIT),
  version: z.int().nonnegative(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Memory = z.infer<typeof memorySchema>;
export type Change =
  | { method: "POST"; goalId: string | null; kind: Memory["kind"]; text: string }
  | { method: "PATCH"; item: Memory; text: string }
  | { method: "DELETE"; item: Memory };

const ENDPOINT = "/api/partner-memory";
const INVALID_RESULT = "暂时无法核对返回的记忆，请刷新后重试。";
const TIMEOUT_MS = 15000;

export class MemoryError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export function failureMessage(reason: unknown): string {
  return reason instanceof MemoryError
    ? reason.message
    : "暂时无法连接记忆海湾，请检查网络后重试。";
}

async function request(signal: AbortSignal, goalId: string, change?: Change): Promise<unknown> {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  signal.addEventListener("abort", abort);
  const timer = window.setTimeout(abort, TIMEOUT_MS);
  try {
    const payload =
      change &&
      (change.method === "POST"
        ? { goalId: change.goalId, kind: change.kind, text: change.text }
        : {
            id: change.item.id,
            version: change.item.version,
            ...(change.method === "PATCH" && { text: change.text }),
          });
    const response = await fetch(
      change ? ENDPOINT : ENDPOINT + "?goalId=" + encodeURIComponent(goalId),
      {
        method: change?.method ?? "GET",
        cache: "no-store",
        signal: controller.signal,
        ...(payload && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, confirmed: true }),
        }),
      },
    );
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = z.object({ error: z.string().trim().min(1).max(160) }).safeParse(result);
      const message =
        response.status === 401
          ? "登录已过期，请重新登录后再试。"
          : response.status === 404
            ? "这条记忆或目标已不存在，或你无权访问。"
            : response.status === 400 && error.success
              ? error.data.error
              : "暂时无法完成操作，请稍后重试。";
      throw new MemoryError(message, response.status);
    }
    return result;
  } catch (reason) {
    if (controller.signal.aborted && !signal.aborted) {
      throw new MemoryError("请求超时，请检查网络后重试。");
    }
    throw reason;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export async function readMemories(goalId: string, signal: AbortSignal): Promise<Memory[]> {
  const result = z
    .object({ items: z.array(memorySchema) })
    .safeParse(await request(signal, goalId));
  if (!result.success) throw new MemoryError(INVALID_RESULT);
  const { items } = result.data;
  if (
    items.some((item) => item.goalId !== null && item.goalId !== goalId) ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    throw new MemoryError(INVALID_RESULT);
  return items;
}

export async function writeMemory(
  goalId: string,
  change: Change,
  signal: AbortSignal,
): Promise<Memory | null> {
  const result = await request(signal, goalId, change);
  if (change.method === "DELETE") {
    if (!z.object({ ok: z.literal(true) }).safeParse(result).success)
      throw new MemoryError(INVALID_RESULT);
    return null;
  }
  const parsed = z.object({ item: memorySchema }).safeParse(result);
  if (!parsed.success) throw new MemoryError(INVALID_RESULT);
  const item = parsed.data.item;
  const expected = change.method === "POST" ? change : change.item;
  if (
    item.kind !== expected.kind ||
    item.goalId !== expected.goalId ||
    (change.method === "PATCH" && item.id !== change.item.id)
  )
    throw new MemoryError(INVALID_RESULT);
  return item;
}
