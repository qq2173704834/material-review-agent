import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import {
  practiceHistory,
  savePhotoMistake,
  setPracticeMastery,
  startPractice,
  submitPractice,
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
      case "save-photo":
        savePhotoMistake(account.id, input);
        return Response.json({ ok: true });
      case "mastery":
        setPracticeMastery(account.id, input);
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
