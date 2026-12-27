import { consentHeaders, receiptText, teachingReceiptSchema } from "./teaching-receipt.ts";
export type AnalysisFact = {
  id: string;
  stem: string;
  response: string;
  correct: string;
  quote: string | null;
};
export type AnalysisResult = (
  | { kind: "model"; reason: string; action: string; references: number[]; preview?: boolean }
  | { kind: "failure"; message: string; canRetry: boolean }
) & { status?: string };

const UUID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validText(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
}

export function canAnalyze(goalId: string, facts: readonly AnalysisFact[]): boolean {
  return (
    typeof goalId === "string" &&
    UUID.test(goalId) &&
    Array.isArray(facts) &&
    facts.length >= 1 &&
    facts.length <= 2 &&
    facts.every(
      (fact) =>
        isRecord(fact) &&
        typeof fact.id === "string" &&
        UUID.test(fact.id) &&
        validText(fact.stem, 1, 600) &&
        validText(fact.response, 1, 600) &&
        validText(fact.correct, 1, 600) &&
        (fact.quote === null || validText(fact.quote, 0, 240)),
    ) &&
    new Set(facts.map((fact) => fact.id.toLowerCase())).size === facts.length
  );
}

export function analysisFailure(status: number): AnalysisResult {
  switch (status) {
    case 401:
      return { kind: "failure", message: "请重新登录后再分析。", canRetry: false };
    case 403:
      return { kind: "failure", message: "当前没有分析权限。", canRetry: false };
    case 400:
    case 404:
    case 409:
      return { kind: "failure", message: "错题记录可能已变化，请刷新后核对。", canRetry: false };
    case 408:
    case 504:
      return { kind: "failure", message: "分析超时，请稍后重试。", canRetry: true };
    case 429:
      return { kind: "failure", message: "分析次数已达上限，请稍后再试。", canRetry: true };
    case 503:
      return { kind: "failure", message: "分析服务暂不可用，请稍后再试。", canRetry: true };
    default:
      return { kind: "failure", message: "分析未完成，仍可查看上方的规则观察。", canRetry: true };
  }
}

// The endpoint may cite a subset, in a different order. Keep the drawer's numbering.
export function parseAnalysis(payload: unknown, facts: readonly AnalysisFact[]): AnalysisResult {
  const fallback = analysisFailure(0);
  if (!isRecord(payload)) return fallback;
  if (payload.completed === false && payload.notice === "进一步分析超时，已显示规则观察。")
    return analysisFailure(408);
  const advice = payload.advice;
  if (
    payload.completed !== true ||
    payload.notice !== null ||
    !isRecord(advice) ||
    advice.source !== "model" ||
    advice.retryHref !== null ||
    !validText(advice.title, 2, 60) ||
    !validText(advice.detail, 4, 360) ||
    !Array.isArray(advice.facts) ||
    advice.facts.length < 1 ||
    advice.facts.length > 2
  )
    return fallback;
  const references: number[] = [];
  for (const cited of advice.facts) {
    if (!isRecord(cited)) return fallback;
    const index = facts.findIndex(
      (fact) =>
        fact.id === cited.id &&
        fact.stem === cited.stem &&
        fact.response === cited.response &&
        fact.correct === cited.correct &&
        fact.quote === cited.quote,
    );
    if (index < 0 || references.includes(index)) return fallback;
    references.push(index);
  }
  // Only split explicit, unambiguous labels from the server prompt.
  const detail = advice.detail.trim();
  if (
    /https?:|www\.|:\/\/|<[^>]+>|\]\s*\(|javascript:/iu.test(detail) ||
    detail.match(/(?:可能原因|验证动作)\s*[:：]/gu)?.length !== 2
  )
    return fallback;
  const match = /^可能原因\s*[:：]([\s\S]+?)验证动作\s*[:：]([\s\S]+)$/u.exec(detail);
  const reason = match?.[1]?.trim();
  const action = match?.[2]?.trim();
  return reason && action ? { kind: "model", reason, action, references } : fallback;
}

export async function requestAnalysis(
  goalId: string,
  facts: readonly AnalysisFact[],
  signal: AbortSignal,
  confirmed = false,
): Promise<AnalysisResult> {
  if (!canAnalyze(goalId, facts)) return analysisFailure(400);
  try {
    const response = await fetch("/api/coach-evidence", {
      method: "POST",
      mode: "same-origin",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...consentHeaders("coach", confirmed) },
      body: JSON.stringify({ goalId, factIds: facts.map((fact) => fact.id) }),
      signal,
    });
    const raw: unknown = await response.json();
    const receipt = teachingReceiptSchema.safeParse(isRecord(raw) ? raw.receipt : null);
    const result = response.ok ? parseAnalysis(raw, facts) : analysisFailure(response.status);
    if (!receipt.success) {
      // Legacy responses may be inspected only after full local fact matching.
      if (!confirmed && isRecord(raw) && !("receipt" in raw) && result.kind === "model")
        return { ...result, preview: true, status: "未核实外发状态 · 仅供对照" };
      return analysisFailure(response.ok ? 0 : response.status);
    }
    const evidence = receipt.data;
    if (evidence.state === "adopted") {
      return confirmed && result.kind === "model"
        ? { ...result, status: receiptText(evidence) }
        : { ...analysisFailure(0), status: "结果未核实 · 未采纳" };
    }
    return {
      ...(result.kind === "failure" ? result : analysisFailure(0)),
      status: receiptText(evidence),
    };
  } catch {
    return analysisFailure(0);
  }
}
