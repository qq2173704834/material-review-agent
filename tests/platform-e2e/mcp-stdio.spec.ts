import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";

function readTextResult(result: unknown): string {
  if (typeof result !== "object" || result === null || !("content" in result))
    throw new Error("MCP 响应缺少内容。");
  if (!Array.isArray(result.content)) throw new Error("MCP 响应缺少内容。");
  const item: unknown = result.content[0];
  if (typeof item !== "object" || item === null || !("text" in item))
    throw new Error("MCP 响应不是文本结果。");
  const text: unknown = item.text;
  if (typeof text !== "string") throw new Error("MCP 文本结果格式无效。");
  return text;
}

test("本机 stdio MCP 只提供只读工具并按环境账号隔离", async ({ page }) => {
  const tempRoot = resolve(process.cwd(), ".local-data", "test-tmp");
  await mkdir(tempRoot, { recursive: true });
  const dataDirectory = await mkdtemp(join(tempRoot, "mcp-stdio-"));
  const database = new Database(resolve(dataDirectory, "platform.sqlite"));
  database.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, username TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE exam_notices(id TEXT PRIMARY KEY, status TEXT NOT NULL, published_version INTEGER, created_at TEXT NOT NULL);
    CREATE TABLE exam_notice_versions(notice_id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE student_goals(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE personal_schedule_nodes(user_id TEXT NOT NULL, node_id TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE portal_content(id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL, published_version INTEGER, updated_at TEXT NOT NULL);
    CREATE TABLE portal_content_versions(content_id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL);
  `);
  database
    .prepare("INSERT INTO accounts(id,username,disabled) VALUES (?,?,0),(?,?,0)")
    .run("user-a", "alpha", "user-b", "beta");
  database
    .prepare("INSERT INTO exam_notices(id,status,published_version,created_at) VALUES (?,?,?,?)")
    .run("exam-1", "published", 1, "2026-12-10");
  database
    .prepare("INSERT INTO exam_notice_versions(notice_id,version,payload) VALUES (?,?,?)")
    .run("exam-1", 1, JSON.stringify({ title: "公开考试", category: "英语", region: "全国" }));
  database
    .prepare("INSERT INTO student_goals(id,user_id,payload,updated_at) VALUES (?,?,?,?),(?,?,?,?)")
    .run(
      "goal-a",
      "user-a",
      JSON.stringify({
        category: "英语",
        region: "全国",
        edition: "示例期",
        subject: "alpha-only",
        state: "active",
      }),
      "2026-12-10",
      "goal-b",
      "user-b",
      JSON.stringify({
        category: "计算机",
        region: "全国",
        edition: "示例期",
        subject: "beta-private",
        state: "active",
      }),
      "2026-12-10",
    );
  database
    .prepare("INSERT INTO personal_schedule_nodes(user_id,node_id,payload) VALUES (?,?,?)")
    .run(
      "user-a",
      "schedule-a",
      JSON.stringify({ title: "本人的日程", value: "2026-12-20", done: false }),
    );
  database
    .prepare(
      "INSERT INTO portal_content(id,kind,status,published_version,updated_at) VALUES (?,?,?,?,?)",
    )
    .run("resource-1", "resource", "published", 1, "2026-12-10");
  database
    .prepare("INSERT INTO portal_content_versions(content_id,version,payload) VALUES (?,?,?)")
    .run(
      "resource-1",
      1,
      JSON.stringify({ title: "公开学习资料", summary: "原创样例", category: "英语" }),
    );
  database.close();

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(process.cwd(), "scripts/mcp-stdio.mjs")],
    env: {
      ...process.env,
      MCP_ACCOUNT_USERNAME: "alpha",
      REVIEW_DATA_DIR: dataDirectory,
    },
  });
  const client = new Client({ name: "national-mcp-test", version: "1.0.0" }, { capabilities: {} });

  try {
    await client.connect(transport);
    const listed = await client.listTools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
      "myGoals",
      "mySchedule",
      "searchExams",
      "searchResources",
    ]);
    expect(listed.tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);

    const goals = await client.callTool({ name: "myGoals", arguments: {} });
    const goalText = readTextResult(goals);
    expect(goalText).toContain("alpha-only");
    expect(goalText).not.toContain("beta-private");

    const exams = await client.callTool({ name: "searchExams", arguments: { query: "公开" } });
    const examText = readTextResult(exams);
    expect(examText).toContain("公开考试");

    const invalid = await client.callTool({
      name: "myGoals",
      arguments: { query: "alpha", write: true },
    });
    expect(invalid.isError).toBe(true);

    await page.setViewportSize({ width: 1280, height: 760 });
    await page.setContent(`
      <main style="font-family:Segoe UI,sans-serif;color:#24213b;background:#f7f5ff;padding:56px;height:100%;box-sizing:border-box">
        <section style="max-width:940px;margin:auto;background:white;border:1px solid #e7e2fa;border-radius:24px;padding:36px;box-shadow:0 16px 48px #30235a12">
          <p style="color:#704fe0;font-size:14px">EXAM & LEARNING · LOCAL MCP</p>
          <h1 style="font-size:32px">MCP 本机只读服务已连接</h1>
          <p>环境账号：alpha | stdio | 只读</p>
          <pre style="background:#211d39;color:#f5f1ff;padding:20px;border-radius:16px;line-height:1.6">${JSON.stringify({ tools: listed.tools.map((tool) => tool.name), myGoals: JSON.parse(goalText), searchExams: JSON.parse(examText) }, null, 2)}</pre>
        </section>
      </main>
    `);
    await page.screenshot({ path: "docs/national/review/B10/nat12-mcp-stdio.png", fullPage: true });
  } finally {
    await client.close();
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
