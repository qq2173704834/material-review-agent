import { expect, test, type APIResponse } from "@playwright/test";

async function expectJson(response: APIResponse, label: string): Promise<void> {
  expect(response.status(), `${label} HTTP 状态`).toBe(200);
  expect(response.headers()["content-type"], `${label} Content-Type`).toContain("application/json");
  await expect(response.json(), `${label} JSON 可解析`).resolves.toBeTruthy();
}

test("公网评审三分钟路线与核心 API JSON 冒烟", async ({ page }) => {
  const startedAt = Date.now();
  const landing = await page.goto("/");
  expect(landing?.status(), "首页 HTTP 状态").toBe(200);
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.getByRole("link", { name: "长难句拆解" })).toBeVisible();
  await expect(page.getByRole("link", { name: "报名前检查材料" })).toBeVisible();

  const accountResponse = await page.request.get("/api/auth/me");
  await expectJson(accountResponse, "当前示例账号");
  const { account } = await accountResponse.json();
  expect(typeof account?.id).toBe("string");

  const goalsResponse = await page.request.get("/api/goals");
  await expectJson(goalsResponse, "考试目标");
  const { goals } = await goalsResponse.json();
  expect(Array.isArray(goals)).toBe(true);
  expect(goals.length).toBeGreaterThan(0);
  const goal = goals[0];

  const apiPaths = [
    ["练习与错题", `/api/practice?goal=${encodeURIComponent(goal.id)}`],
    ["学习资源", `/api/learning?goal=${encodeURIComponent(goal.id)}`],
    ["校园通知", "/api/campus"],
    ["材料审查任务", `/api/tasks/${encodeURIComponent(goal.taskId)}`],
  ] as const;
  for (const [label, path] of apiPaths) {
    const response = await page.request.get(path);
    await expectJson(response, label);
  }

  await page.getByRole("button", { name: "问备考助手" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("textarea").fill("听力怎么提分");
  await dialog.getByRole("button", { name: "发送", exact: true }).click();
  const assistantReply = dialog.locator("article").nth(1);
  await expect(assistantReply).toBeVisible({ timeout: 45_000 });
  await expect(assistantReply).not.toContainText("发生错误", { timeout: 45_000 });
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "练 5 题" }).click();
  await page.getByRole("button", { name: "练 5 题" }).click();
  for (let index = 0; index < 10; index++) {
    await page.getByLabel("我的答案").fill("合成错答");
    const next = page.getByRole("button", { name: "下一题" });
    if (!(await next.count())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.getByText("错题本", { exact: true })).toBeVisible();
  expect(Date.now() - startedAt, "评审路线时长").toBeLessThan(180_000);
});
