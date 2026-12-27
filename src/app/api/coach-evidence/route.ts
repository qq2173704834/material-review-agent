import { z } from "zod";
import { readSmallJson } from "@/lib/server/request-json";
import { getCoachAdvice } from "@/lib/server/coach-evidence";
import {
  analyzeCoachAdvice,
  coachAnalysisInputSchema,
  CoachEvidenceInputError,
  projectCoachEvidence,
} from "@/lib/server/coach-evidence-analysis";
import { openTeachingRequest, teachingJson } from "@/lib/server/teaching-permission";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const gate = openTeachingRequest(request, "coach");
  if (gate instanceof Response) return gate;
  try {
    const input = coachAnalysisInputSchema.parse(await readSmallJson(request, 4000));
    const expired = gate.authenticationError();
    if (expired) return expired;
    const now = Date.now();
    const original = getCoachAdvice(gate.userId, input.goalId, now);
    if (!original) return teachingJson({ error: "暂无可分析的错题记录。" }, 404);
    if (
      new Set(input.factIds).size !== input.factIds.length ||
      !input.factIds.every((id) => original.facts.some((fact) => fact.id === id))
    )
      return teachingJson({ error: "请重新选择当前目标的错题。" }, 400);

    const result = gate.allowed
      ? await analyzeCoachAdvice(gate.userId, input, {
          now,
          signal: request.signal,
          generate: async (options) => ({
            value: await gate.generate(projectCoachEvidence(options)),
          }),
        })
      : null;
    const latest = result ? getCoachAdvice(gate.userId, input.goalId, Date.now()) : original;
    const unchanged = latest && JSON.stringify(latest.facts) === JSON.stringify(original.facts);
    const receipt = gate.receipt(
      !!unchanged && result?.completed === true && result.advice.source === "model",
    );
    const invalid = gate.authenticationError();
    if (invalid) return invalid;
    if (!unchanged) return teachingJson({ error: "记录已变化，请刷新后核对。", receipt }, 409);
    if (receipt.state === "adopted" && result) return teachingJson({ ...result, receipt });
    return teachingJson({
      advice: original,
      completed: false,
      notice: "未采用模型结果，已显示规则观察。",
      receipt,
    });
  } catch (error) {
    const invalid = gate.authenticationError();
    if (invalid) return invalid;
    const badInput =
      error instanceof z.ZodError ||
      error instanceof CoachEvidenceInputError ||
      error instanceof SyntaxError;
    return teachingJson(
      {
        error: badInput ? "请核对错题后重试。" : "暂时无法分析，请查看规则观察。",
        receipt: gate.receipt(false),
      },
      badInput ? 400 : 503,
    );
  }
}
