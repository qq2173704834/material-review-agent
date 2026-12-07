import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { confirmAgentPlan, confirmAgentSchedule, undoAgentSchedule } from "@/lib/server/agent-plan";

export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    const input = await readSmallJson(request, 40000);
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind === "schedule") confirmAgentSchedule(account.id, input);
    else if (kind === "undo-schedule") undoAgentSchedule(account.id, input);
    else confirmAgentPlan(account.id, input);
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "采用失败。" },
      { status: 400 },
    );
  }
}
