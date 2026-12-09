import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { z } from "zod";
import { assistantCardStates, persistAssistantCardAction } from "@/lib/server/assistant-card-store";
import {
  practiceHistory,
  savePhotoMistake,
  setPracticeMastery,
  startPractice,
  answerPracticeItem,
  submitPractice,
  recordMistakeReview,
} from "@/lib/server/practice-store";
export async function GET(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    return Response.json(
      practiceHistory(account.id, new URL(request.url).searchParams.get("goal") || undefined),
    );
  } catch {
    return Response.json({ error: "目标不存在。" }, { status: 404 });
  }
}
export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    const input = await readSmallJson(request, 48000);
    switch (new URL(request.url).searchParams.get("action")) {
      case "start":
        return Response.json(await startPractice(account.id, input, request.signal));
      case "submit":
        return Response.json(await submitPractice(account.id, input, request.signal));
      case "answer": {
        const wrapper = z.record(z.string(), z.unknown()).parse(input);
        const conversationId = z.uuid().optional().parse(wrapper.conversationId);
        const payload = Object.fromEntries(
          Object.entries(wrapper).filter(([key]) => key !== "conversationId"),
        );
        const result = answerPracticeItem(account.id, payload);
        if (conversationId) {
          const current = assistantCardStates(account.id, conversationId)[payloadId(payload)]
            ?.state;
          const answers = {
            ...(current?.answers ?? {}),
            [result.item.id]: {
              response: z.array(z.string()).parse((payload as { response?: unknown }).response),
              expected: result.item.answers,
              correct: result.grade.correct,
              reason: result.grade.reason,
              evidence: result.grade.evidence,
            },
          };
          persistAssistantCardAction(account.id, {
            conversationId,
            cardId: payloadId(payload),
            type: "practice",
            state: {
              status: result.answeredCount >= 1 ? "answered" : "pending",
              answers,
            },
            eventType: "answer-" + result.item.id,
            eventText: `完成一道练习，选择：${answers[result.item.id]!.response.join("、").slice(0, 260)}`,
            acknowledgement: result.grade.correct
              ? "答对了，已显示依据和解析。"
              : "这题需要再看一下，解析已显示在卡片里。",
          });
        }
        return Response.json(result);
      }
      case "save-photo":
        savePhotoMistake(account.id, input);
        return Response.json({ ok: true });
      case "mastery":
        setPracticeMastery(account.id, input);
        return Response.json({ ok: true });
      case "review":
        recordMistakeReview(account.id, input);
        return Response.json({ ok: true });
      default:
        return Response.json({ error: "操作不存在。" }, { status: 400 });
    }
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "练习操作失败，请重试。" },
      { status: 400 },
    );
  }
}

function payloadId(payload: Record<string, unknown>): string {
  return z.uuid().parse(payload.id);
}
