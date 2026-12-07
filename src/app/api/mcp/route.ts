import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { readTokenOwner } from "@/lib/server/mcp-tokens";
import { consumeRate } from "@/lib/server/platform-db";
import { listNotices } from "@/lib/server/exam-store";
import { learningEntries } from "@/lib/server/learning-store";
import { studentGoals } from "@/lib/server/student-goals";
import { personalSchedule } from "@/lib/server/personal-schedule";
import { practiceHistory } from "@/lib/server/practice-store";
import { readSmallJson } from "@/lib/server/request-json";

export async function POST(request: Request): Promise<Response> {
  const owner = readTokenOwner(request.headers.get("authorization"));
  if (!owner)
    return Response.json(
      { error: "只读令牌无效或已撤销。" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  if (!consumeRate("mcp:" + owner.id, 60, 60000))
    return Response.json({ error: "访问过于频繁。" }, { status: 429 });
  const server = new McpServer({ name: "exam-study", version: "1.0.0" });
  const tools = {
    searchExams: () =>
      listNotices().map((n) => ({ title: n.content.title, url: "/exams/" + n.id })),
    myGoals: () =>
      studentGoals(owner.user_id).map((g) => ({
        title: g.subject || g.category,
        region: g.region,
        edition: g.edition,
      })),
    mySchedule: () =>
      personalSchedule(owner.user_id).map((n) => ({
        title: n.title,
        date: n.value,
        status: n.done ? "已完成" : "待完成",
      })),
    searchResources: () =>
      learningEntries()
        .filter((r) => r.content.kind === "resource")
        .map((r) => ({ title: r.content.title, url: "/learn/" + r.id })),
    myMistakes: () =>
      practiceHistory(owner.user_id)
        .mistakes.filter((q) => !q.mastered)
        .map((q) => ({ title: q.stem, topic: q.topic })),
  };
  for (const [name, read] of Object.entries(tools))
    server.registerTool(
      name,
      {
        description: {
          searchExams: "查询公开考试",
          myGoals: "查询本人的考试目标",
          mySchedule: "查询本人日程",
          searchResources: "查询学习资料",
          myMistakes: "查询本人错题",
        }[name],
        annotations: { readOnlyHint: true },
        inputSchema: z.strictObject({ query: z.string().max(100).optional() }),
      },
      ({ query }) => ({
        content: [
          {
            type: "text",
            text: JSON.stringify(
              read()
                .filter((i) => !query || JSON.stringify(i).includes(query))
                .slice(0, 25),
            ),
          },
        ],
      }),
    );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    const parsed = await readSmallJson(request, 16000);
    if (Array.isArray(parsed)) return Response.json({ error: "请逐项调用。" }, { status: 400 });
    await server.connect(transport);
    return await transport.handleRequest(request, { parsedBody: parsed });
  } catch {
    return Response.json({ error: "MCP 请求无效。" }, { status: 400 });
  } finally {
    await server.close();
  }
}
