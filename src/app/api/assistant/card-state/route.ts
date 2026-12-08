import { NextResponse } from "next/server";
import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { persistAssistantCardAction } from "@/lib/server/assistant-card-store";

export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return NextResponse.json({ error: "请登录。" }, { status: 401 });
  try {
    const input = await readSmallJson(request, 4000);
    persistAssistantCardAction(account.id, input);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "卡片状态保存失败。" },
      { status: 400 },
    );
  }
}
