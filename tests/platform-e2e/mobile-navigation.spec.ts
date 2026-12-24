import { expect, test } from "@playwright/test";

test("手机底部导航可在一键内打开助手并到达主要页面", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "手机主导航" });
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole("link", { name: "首页" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await navigation.getByRole("button", { name: "打开 AI 助手" }).click();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await page.keyboard.press("Escape");
  await navigation.getByRole("link", { name: "考试" }).click();
  await expect(page).toHaveURL(/\/exams$/);
  await expect(page.getByRole("navigation", { name: "手机主导航" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});
