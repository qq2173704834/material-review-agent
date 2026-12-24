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
    await expect(page.locator('.assistant-mascot[data-mood="adjusted"] .mascot-body')).toHaveCSS(
      "animation-duration",
      "0.56s",
    );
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

test("登录与注册表单不显示示例体验或评审导览", async ({ page }) => {
  await page.goto("/login");
  for (const action of ["登录", "创建账号"]) {
    await expect(page.getByRole("button", { name: action, exact: true })).toBeVisible();
    await expect(page.getByText(/直接体验|示例进度|评审导览/)).toHaveCount(0);
    await expect(page.locator('a[href="/about/judges"]')).toHaveCount(0);
    if (action === "登录") await page.getByRole("link", { name: "注册", exact: true }).click();
  }
});

test("匿名访客从首页和评审导览均可一键进入示例", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await mkdir("docs/national/review/B10", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/B10/home-guest-entry.png",
    animations: "disabled",
  });
  await page.goto("/about/judges");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  const stats = page.locator("[data-public-content-stats]");
  await expect(stats.getByRole("heading", { name: "已收录的公开与原创内容" })).toBeVisible();
  await expect(stats).toContainText("统计时间：");
  await expect(stats).toContainText("合成评测样本");
  const counts = JSON.parse((await stats.getAttribute("data-public-content-stats")) ?? "null");
  expect(counts).toMatchObject({
    exams: expect.any(Number),
    schools: expect.any(Number),
    campusNotices: expect.any(Number),
    learning: expect.any(Number),
    evaluation: { materials: 30, practice: 30, retrievalQuestions: 30 },
  });
  expect(counts.exams).toBeGreaterThanOrEqual(0);
  expect(counts.schools).toBeGreaterThanOrEqual(0);
  expect(counts.campusNotices).toBeGreaterThanOrEqual(counts.schools);
});

test("原创首屏插画追随光标，密码输入触发闭眼游动且支持减少动效", async ({ page }) => {
  await mkdir("docs/national/review/B10", { recursive: true });
  await page.goto("/");
  const whale = page.locator(".study-hero-whale .assistant-mascot");
  await expect(whale).toBeVisible();
  await mkdir("test-results/national-screens", { recursive: true });
  const bounds = await whale.boundingBox();
  expect(bounds).not.toBeNull();
  if (!bounds) throw new Error("首屏小鲸鱼没有可见区域。");
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 375) {
      const copyBounds = await page.locator(".home-hero-copy").boundingBox();
      const sceneBounds = await page.locator(".home-hero-art").boundingBox();
      expect(copyBounds).not.toBeNull();
      expect(sceneBounds).not.toBeNull();
      if (!copyBounds || !sceneBounds) throw new Error("手机首屏布局未完整显示。");
      expect(sceneBounds.y).toBeGreaterThanOrEqual(copyBounds.y + copyBounds.height - 1);
    }
    await page.screenshot({
      path: `docs/national/review/B10/nat14-home-guest-${width}.png`,
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/national-screens/nat14-motion-01.png" });
  const desktopBounds = await whale.boundingBox();
  if (!desktopBounds) throw new Error("桌面首屏小鲸鱼没有可见区域。");
  await page.mouse.move(
    desktopBounds.x + desktopBounds.width * 0.9,
    desktopBounds.y + desktopBounds.height * 0.2,
  );
  await expect
    .poll(() => whale.evaluate((element) => element.style.getPropertyValue("--gaze-x")))
    .not.toBe("0px");
  await page.screenshot({ path: "test-results/national-screens/nat14-motion-02.png" });

  await page.goto("/login");
  await page.screenshot({
    path: "docs/national/review/B10/nat14-login-1440.png",
    animations: "disabled",
  });
  const password = page.locator('input[name="password"]');
  await password.fill("synthetic-password");
  await expect(page.locator(".study-hero-whale .assistant-mascot")).toHaveClass(
    /is-password-active/,
  );
  await page.screenshot({ path: "test-results/national-screens/nat14-motion-03.png" });
  await expect(page.locator(".study-hero-whale .assistant-mascot")).toHaveCSS(
    "animation-duration",
    "0.5s",
  );
  await page.waitForTimeout(560);
  await page.screenshot({ path: "test-results/national-screens/nat14-motion-04.png" });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator('input[name="password"]').fill("synthetic-password");
  await expect(page.locator(".study-hero-whale .assistant-mascot")).not.toHaveClass(
    /is-password-active/,
  );
  await expect(page.locator(".study-hero-whale .assistant-mascot")).toHaveCSS(
    "animation-name",
    "none",
  );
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
