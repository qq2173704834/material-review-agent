import { z } from "zod";
import { requestOrigin } from "@/lib/public-origin";
import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { changeMemory, listMemories, MemoryError } from "@/lib/server/partner-memory";

export const runtime = "nodejs";
function reply(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
async function handle(
  request: Request,
  method: "GET" | "POST" | "PATCH" | "DELETE",
): Promise<Response> {
  try {
    const account = sessionAccount(request);
    if (!account) return reply({ error: "请登录。" }, 401);
    const query = new URL(request.url).searchParams;
    let body: unknown;
    if (method !== "GET") {
      if (request.headers.get("origin") !== requestOrigin(request))
        return reply({ error: "请从本站操作。" }, 400);
      if (
        query.size ||
        request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
          "application/json"
      )
        return reply({ error: "请提交 JSON 数据。" }, 400);

      try {
        body = await readSmallJson(request, 2048);
      } catch {
        return reply({ error: "内容过大或格式有误。" }, 400);
      }
    }
    if (method !== "GET" && sessionAccount(request)?.id !== account.id)
      return reply({ error: "请重新登录。" }, 401);
    if (method === "GET") {
      if (query.size > 1 || (query.size && !query.has("goalId")))
        return reply({ error: "请检查考试目标。" }, 400);
      return reply({ items: listMemories(account.id, query.get("goalId")) });
    }
    return reply(changeMemory(account.id, method, body));
  } catch (error) {
    if (error instanceof MemoryError) return reply({ error: error.message }, error.status);
    if (error instanceof z.ZodError)
      return reply({ error: "请核对信息并确认，偏好需为 1–80 个字。" }, 400);
    return reply({ error: "记忆服务暂不可用，请刷新后重试。" }, 500);
  }
}
export function GET(request: Request): Promise<Response> {
  return handle(request, "GET");
}
export function POST(request: Request): Promise<Response> {
  return handle(request, "POST");
}
export function PATCH(request: Request): Promise<Response> {
  return handle(request, "PATCH");
}
export function DELETE(request: Request): Promise<Response> {
  return handle(request, "DELETE");
}
