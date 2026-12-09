import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

test("评审导览公开可读，示例账号可打开全部评分入口与三分钟路线", async ({ page }) => {
  const landing = await page.goto("/about/judges");
  expect(landing?.status()).toBe(200);
  await expect(page.getByText("国赛评审导览", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI 技术深度" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "体验路线" })).toBeVisible();
  await expect(page.getByText("当前运行状态")).toBeVisible();
  await expect(page.getByRole("heading", { name: "端云检索" })).toBeVisible();
  const sample = await page.request.post("/api/auth/sample");
  expect(sample.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText("本机语义搜索：未启用", { exact: true })).toBeVisible();
  await mkdir("docs/national/review/B9", { recursive: true });
  await page.screenshot({ path: "docs/national/review/B9/judges-1440.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "AI 技术深度" })).toBeVisible();
  const mobileWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(mobileWidth).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "docs/national/review/B9/judges-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const sampleSession = await page.request.get("/api/practice/search-status");
  const { accountId } = (await sampleSession.json()) as { accountId: string };
  await page.evaluate(
    (id) => localStorage.setItem(`mistake-semantic-search:${id}`, "enabled"),
    accountId,
  );
  await page.reload();
  await expect(page.getByText("本机语义搜索：已启用", { exact: true })).toBeVisible();

  const otherUser = {
    username: `status_${Math.random().toString(36).slice(2, 10)}`,
    password: `Pass-${Math.random().toString(36).slice(2)}-2026`,
  };
  const registered = await page.request.post("/api/auth/register", {
    data: {
      ...otherUser,
    },
  });
  expect(registered.status()).toBe(201);
  await page.request.post("/api/auth/logout");
  const login = await page.request.post("/api/auth/login", { data: otherUser });
  expect(login.status()).toBe(200);
  await page.reload();
  await expect(page.getByText("本机语义搜索：未启用", { exact: true })).toBeVisible();

  const links = await page
    .locator('a[href^="/"]')
    .evaluateAll((anchors) =>
      [
        ...new Set(anchors.map((anchor) => (anchor as HTMLAnchorElement).getAttribute("href"))),
      ].filter((href): href is string => !!href && !href.startsWith("/api/")),
    );
  for (const href of links) {
    if (href === "/login") continue;
    const response = await page.goto(href);
    expect(response?.status(), `${href} should load`).toBe(200);
    await expect(page).not.toHaveURL(/\/login/u);
  }
});

test("NAT-19 五个隔离评审账号并发打开导览路线", async ({ playwright }) => {
  const runs = await Promise.all(
    Array.from({ length: 5 }, async (_, index) => {
      const context = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3130" });
      const startedAt = Date.now();
      try {
        const user = {
          username: `judge${index}_${Math.random().toString(36).slice(2, 9)}`,
          password: `Pass-${Math.random().toString(36).slice(2)}-2026`,
        };
        const registered = await context.post("/api/auth/register", { data: user });
        expect(registered.status()).toBe(201);
        const pages = ["/about/judges", "/", "/practice?count=5", "/me/voyage", "/tasks/new"];
        const statuses: number[] = [];
        for (const path of pages) statuses.push((await context.get(path)).status());
        return { index, durationMs: Date.now() - startedAt, statuses };
      } finally {
        await context.dispose();
      }
    }),
  );
  expect(runs.every((run) => run.statuses.every((status) => status === 200))).toBeTruthy();
  const durationMs = runs.map((run) => run.durationMs).sort((a, b) => a - b);
  const report = [
    "# B9 本地并发路线检查",
    "",
    "运行环境：本机生产构建，模拟模式，5个隔离账号并发；未连接公网、外部模型或真实账号。每个账号依次请求评审导览、首页、练习、备考航线、材料自检入口。",
    "",
    `账号数：${runs.length}；HTTP失败：${runs.flatMap((run) => run.statuses).filter((status) => status !== 200).length}；单账号耗时：${runs.map((run) => `${run.index + 1}=${run.durationMs}ms`).join("，")}；中位数：${durationMs[2]}ms。`,
    "",
    "此为本机并发冒烟检查，不等价于云端资源、网络条件或真实模型并发容量验收。",
    "",
  ].join("\n");
  await mkdir("docs/national/review/B9", { recursive: true });
  await writeFile("docs/national/review/B9/并发路线检查.md", report);
});
