import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { confirmAgentPlan } from "@/lib/server/agent-plan";

export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    confirmAgentPlan(account.id, await readSmallJson(request, 12000));
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "采用失败。" },
      { status: 400 },
    );
  }
}
