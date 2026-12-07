import { sessionAccount } from "@/lib/server/account-auth";
import { issueReadToken, revokeReadToken, listReadTokens } from "@/lib/server/mcp-tokens";
import { readSmallJson } from "@/lib/server/request-json";
import { z } from "zod";
export async function GET(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  return account
    ? Response.json(
        { tokens: listReadTokens(account.id) },
        { headers: { "Cache-Control": "no-store" } },
      )
    : Response.json({ error: "请登录。" }, { status: 401 });
}
export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    const input = z
      .discriminatedUnion("action", [
        z.strictObject({ action: z.literal("issue") }),
        z.strictObject({ action: z.literal("revoke"), id: z.uuid() }),
      ])
      .parse(await readSmallJson(request, 500));
    if (input.action === "issue")
      return Response.json(
        { token: issueReadToken(account.id) },
        { headers: { "Cache-Control": "no-store" } },
      );
    revokeReadToken(account.id, input.id);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "操作失败，请核对现有令牌数量。" }, { status: 400 });
  }
}
