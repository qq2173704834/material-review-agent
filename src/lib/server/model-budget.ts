import "server-only";

import { platformDb, consumeRate } from "./platform-db";

export class ModelBudgetError extends Error {
  readonly code = "daily_budget";
  readonly statusCode = 429;
  constructor() {
    super("今日模型体验额度已用完，当前使用演示模式。明日自动恢复。");
  }
}

export class ModelRateLimitError extends Error {
  readonly code = "rate_limit";
  readonly statusCode = 429;
  constructor() {
    super("模型请求已达到每分钟上限，请稍后重试。");
  }
}

export interface ModelBudgetReservation {
  day: string;
  reservedTokens: number;
}

function shanghaiDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function budgetLimit(): number {
  const value = Number(process.env.AI_DAILY_TOKEN_BUDGET ?? 100000);
  return Number.isSafeInteger(value) && value > 0 ? value : 100000;
}

export function reserveModelBudget(
  prompt: string,
  maxOutputTokens: number,
): ModelBudgetReservation {
  const limit = budgetLimit();
  const reservation = Math.max(1, prompt.length * 2 + maxOutputTokens);
  const day = shanghaiDay();
  if (limit && reservation > limit) throw new ModelBudgetError();
  if (!consumeRate("model-global", Number(process.env.AI_GLOBAL_RPM_LIMIT) || 60))
    throw new ModelRateLimitError();
  const db = platformDb();
  const accepted = db.transaction(() => {
    db.prepare(
      "INSERT INTO model_daily_budget(day,reserved_tokens,actual_tokens,call_count,alerted,blocked,updated_at) VALUES (?,0,0,0,0,0,?) ON CONFLICT(day) DO NOTHING",
    ).run(day, new Date().toISOString());
    const row = db
      .prepare("SELECT reserved_tokens,actual_tokens FROM model_daily_budget WHERE day=?")
      .get(day) as { reserved_tokens: number; actual_tokens: number } | undefined;
    if (!row || (limit > 0 && row.reserved_tokens + row.actual_tokens + reservation > limit)) {
      db.prepare("UPDATE model_daily_budget SET blocked=1,updated_at=? WHERE day=?").run(
        new Date().toISOString(),
        day,
      );
      return false;
    }
    db.prepare(
      "UPDATE model_daily_budget SET reserved_tokens=reserved_tokens+?,call_count=call_count+1,updated_at=? WHERE day=?",
    ).run(reservation, new Date().toISOString(), day);
    return true;
  })();
  if (!accepted) throw new ModelBudgetError();
  return { day, reservedTokens: reservation };
}

export function finishModelBudget(
  reservation: ModelBudgetReservation,
  actualTokens: number | null,
): { usedTokens: number; limit: number; percent: number; alert: boolean } {
  const limit = budgetLimit();
  const db = platformDb();
  const actual = actualTokens === null ? reservation.reservedTokens : Math.max(0, actualTokens);
  return db.transaction(() => {
    const row = db
      .prepare("SELECT reserved_tokens,actual_tokens,alerted FROM model_daily_budget WHERE day=?")
      .get(reservation.day) as
      { reserved_tokens: number; actual_tokens: number; alerted: number } | undefined;
    if (!row) return { usedTokens: actual, limit, percent: limit ? 100 : 0, alert: false };
    const reservedTokens = Math.max(0, row.reserved_tokens - reservation.reservedTokens);
    const usedTokens = row.actual_tokens + actual;
    const percent = limit ? Math.min(100, Math.round((usedTokens / limit) * 100)) : 0;
    const alert = limit > 0 && percent >= 80 && row.alerted === 0;
    db.prepare(
      "UPDATE model_daily_budget SET reserved_tokens=?,actual_tokens=?,alerted=?,updated_at=? WHERE day=?",
    ).run(
      reservedTokens,
      usedTokens,
      alert || row.alerted ? 1 : 0,
      new Date().toISOString(),
      reservation.day,
    );
    return { usedTokens, limit, percent, alert };
  })();
}

export function modelBudgetStatus(): {
  usedTokens: number;
  limit: number;
  percent: number;
  exhausted: boolean;
} {
  const limit = budgetLimit();
  const row = platformDb()
    .prepare("SELECT reserved_tokens,actual_tokens,blocked FROM model_daily_budget WHERE day=?")
    .get(shanghaiDay()) as
    { reserved_tokens: number; actual_tokens: number; blocked: number } | undefined;
  const usedTokens = (row?.reserved_tokens ?? 0) + (row?.actual_tokens ?? 0);
  return {
    usedTokens,
    limit,
    percent: limit ? Math.min(100, Math.round((usedTokens / limit) * 100)) : 0,
    exhausted: !!limit && (usedTokens >= limit || !!row?.blocked),
  };
}
