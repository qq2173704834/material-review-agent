import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import Database from "better-sqlite3";
import { resolve } from "node:path";
const reviewDataDirectory = process.env.REVIEW_DATA_DIR ?? ".local-data/platform-e2e";
test("三种首屏尺寸与六级示例的三分钟体验路线", async ({ page, playwright, baseURL }) => {
  const started = Date.now();
  await page.goto("/");
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.getByRole("link", { name: "长难句拆解" })).toBeVisible();
  await expect(page.getByRole("link", { name: "报名前检查材料" })).toBeVisible();
  const { goals } = await (await page.request.get("/api/goals")).json();
  const second = await playwright.request.newContext({ baseURL });
  try {
    await second.post("/api/auth/sample");
    const other = await (await second.get("/api/goals")).json();
    expect(other.goals[0].id).not.toBe(goals[0].id);
    await mkdir("test-results/national-screens", { recursive: true });
    await mkdir("docs/national/review/B10", { recursive: true });
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBeTruthy();
      await page.screenshot({ path: "test-results/national-screens/home-" + width + ".png" });
      await page.screenshot({
        path: `docs/national/review/B10/home-sample-${width}.png`,
        animations: "disabled",
      });
    }
    await page.getByRole("button", { name: "问备考助手" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("textarea").fill("制定本周学习计划");
    await dialog.getByRole("button", { name: "发送", exact: true }).click();
    await expect(dialog.getByText("本周学习计划", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "练 5 题" }).click();
    await page.getByRole("button", { name: "练 5 题" }).click();
    for (let i = 0; i < 10; i++) {
      await page.getByLabel("我的答案").fill("合成错答");
      const next = page.getByRole("button", { name: "下一题" });
      if (!(await next.count())) break;
      await next.click();
    }
    await page.getByRole("button", { name: "提交答案" }).click();
    await expect(page.getByText("错题本", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "结合本次练习调整计划" }).click();
    await expect(page.getByText("本周学习计划", { exact: true })).toBeVisible();
    await page.goto("/");
    await page.getByRole("link", { name: "报名前检查材料" }).click();
    await expect(page).toHaveURL(/\/tasks\/[a-f0-9-]+/);
    expect((await page.request.get("/api/tasks/" + goals[0].taskId)).ok()).toBeTruthy();
    expect((await second.get("/api/tasks/" + goals[0].taskId)).status()).toBe(404);
    expect((await page.request.post("/api/auth/reset-sample")).ok()).toBeTruthy();
    expect((await (await second.get("/api/goals")).json()).goals[0].id).toBe(other.goals[0].id);
    expect(Date.now() - started).toBeLessThan(180000);
  } finally {
    await second.dispose();
  }
});

test("匿名访客从登录页和评审导览均可一键进入示例", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await mkdir("docs/national/review/B10", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/B10/home-guest-entry.png",
    animations: "disabled",
  });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await page.goto("/about/judges");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
});

test("示例访客超过24小时后会话失效并清理专属任务", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  const { account } = await (await page.request.get("/api/auth/me")).json();
  const { goals } = await (await page.request.get("/api/goals")).json();
  const taskId = goals[0].taskId;
  const database = new Database(resolve(reviewDataDirectory, "platform.sqlite"));
  try {
    database
      .prepare("UPDATE national_samples SET expires_at=? WHERE user_id=? AND kind='guest'")
      .run(Date.now() - 1, account.id);
  } finally {
    database.close();
  }
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
  expect((await page.request.get(`/api/tasks/${taskId}`)).status()).toBe(401);
  const verify = new Database(resolve(reviewDataDirectory, "platform.sqlite"), {
    readonly: true,
  });
  try {
    expect(verify.prepare("SELECT 1 FROM accounts WHERE id=?").get(account.id)).toBeUndefined();
  } finally {
    verify.close();
  }
  const reviewDatabase = new Database(resolve(reviewDataDirectory, "reviews.sqlite"), {
    readonly: true,
  });
  try {
    expect(
      reviewDatabase.prepare("SELECT 1 FROM review_tasks WHERE id=?").get(taskId),
    ).toBeUndefined();
  } finally {
    reviewDatabase.close();
  }
});
