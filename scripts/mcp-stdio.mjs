import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import Database from "better-sqlite3";
import { z } from "zod";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const username = process.env.MCP_ACCOUNT_USERNAME?.trim().toLowerCase();
if (!username) {
  process.stderr.write("请设置 MCP_ACCOUNT_USERNAME，指定本机已有账号。\n");
  process.exit(1);
}

const dataDirectory = resolve(process.env.REVIEW_DATA_DIR?.trim() || ".local-data");
const databasePath = resolve(dataDirectory, "platform.sqlite");
let database;
try {
  database = new Database(databasePath, { readonly: true, fileMustExist: true });
} catch {
  process.stderr.write("找不到本机平台数据库，请先启动一次网站并确认 REVIEW_DATA_DIR。\n");
  process.exit(1);
}

const account = database
  .prepare("SELECT id FROM accounts WHERE lower(username)=? AND disabled=0")
  .get(username);
if (!account) {
  database.close();
  process.stderr.write("指定账号不存在或已停用，请检查 MCP_ACCOUNT_USERNAME。\n");
  process.exit(1);
}

const ownerId = account.id;
const querySchema = z.strictObject({ query: z.string().trim().max(100).optional() });
const server = new McpServer({ name: "exam-study-local", version: "1.0.0" });

function matchesQuery(item, query) {
  return !query || JSON.stringify(item).toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

function contentRows(sql, params = []) {
  return database
    .prepare(sql)
    .all(...params)
    .map((row) => JSON.parse(row.payload));
}

function registerReadTool(name, description, read) {
  server.registerTool(
    name,
    {
      description,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      inputSchema: querySchema,
    },
    ({ query }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(
            read()
              .filter((item) => matchesQuery(item, query))
              .slice(0, 25),
          ),
        },
      ],
    }),
  );
}

registerReadTool("searchExams", "查询已发布的考试公告", () =>
  database
    .prepare(
      `SELECT n.id,v.payload FROM exam_notices n
       JOIN exam_notice_versions v ON v.notice_id=n.id AND v.version=n.published_version
       WHERE n.status='published' ORDER BY n.created_at DESC LIMIT 200`,
    )
    .all()
    .map((row) => {
      const content = JSON.parse(row.payload);
      return {
        id: row.id,
        title: content.title,
        category: content.category,
        region: content.region,
        examDate: content.examDate ?? content.examDates ?? null,
        registrationStart: content.registrationStart ?? null,
        registrationEnd: content.registrationEnd ?? null,
      };
    }),
);

registerReadTool("myGoals", "查询指定账号本人的考试目标", () =>
  contentRows(
    "SELECT payload FROM student_goals WHERE user_id=? ORDER BY updated_at DESC LIMIT 50",
    [ownerId],
  ).map((goal) => ({
    category: goal.category,
    region: goal.region,
    edition: goal.edition,
    subject: goal.subject,
    state: goal.state,
  })),
);

registerReadTool("mySchedule", "查询指定账号本人的日程", () => {
  const table = database
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='personal_schedule_nodes'")
    .get();
  if (!table) return [];
  return contentRows(
    "SELECT payload FROM personal_schedule_nodes WHERE user_id=? ORDER BY node_id LIMIT 200",
    [ownerId],
  ).map((node) => ({
    title: node.title,
    date: node.value ?? node.date ?? null,
    status: node.done ? "已完成" : "待完成",
  }));
});

registerReadTool("searchResources", "查询已发布的学习资源", () =>
  database
    .prepare(
      `SELECT v.payload FROM portal_content c
       JOIN portal_content_versions v ON v.content_id=c.id AND v.version=c.published_version
       WHERE c.status='published' AND c.kind='resource' ORDER BY c.updated_at DESC LIMIT 200`,
    )
    .all()
    .map((row) => {
      const content = JSON.parse(row.payload);
      return { title: content.title, summary: content.summary ?? "", category: content.category };
    }),
);

const transport = new StdioServerTransport();
let closing = false;
try {
  await server.connect(transport);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : "MCP 服务启动失败。"}\n`);
  database.close();
  process.exitCode = 1;
}

transport.onclose = () => {
  if (closing) return;
  closing = true;
  void server.close().finally(() => database.close());
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.on("SIGINT", () => void transport.close());
}
