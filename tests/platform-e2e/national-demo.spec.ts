import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
test("三种首屏尺寸与六级示例的三分钟体验路线", async ({ page, playwright, baseURL }) => {
  const started = Date.now();
  await page.goto("/login");
  await page.getByRole("button", { name: "一键体验六级备考示例" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  const { goals } = await (await page.request.get("/api/goals")).json();
  const second = await playwright.request.newContext({ baseURL });
  try {
    await second.post("/api/auth/sample");
    const other = await (await second.get("/api/goals")).json();
    expect(other.goals[0].id).not.toBe(goals[0].id);
    await mkdir("test-results/national-screens", { recursive: true });
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      ).toBeTruthy();
      await page.screenshot({ path: "test-results/national-screens/home-" + width + ".png" });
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
