import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("B7关键页面三种宽度截图与溢出检查", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await page.addStyleTag({
    content:
      ".account-username{font-size:0!important}.account-username::after{content:'示例账号';font-size:14px}",
  });

  const routes = [
    ["home", "/"],
    ["exams", "/exams"],
    ["learn", "/learn"],
    ["preparation", "/me"],
    ["practice", "/practice"],
    ["materials", "/tasks"],
  ] as const;
  const directory = "docs/national/review/B7";
  await mkdir(directory, { recursive: true });
  for (const [name, route] of routes) {
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${name} ${width}px 不应出现横向溢出`,
      ).toBeTruthy();
      await page.screenshot({
        path: `${directory}/${name}-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/tasks");
  await page.getByText("体验独立示例").click();
  await page.getByRole("button", { name: "创建并审查竞赛提交演示" }).click();
  await expect(page).toHaveURL(/\/tasks\/[a-f0-9-]+\?view=results&mode=mock$/);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await expect(page.getByRole("heading", { name: /项需要处理/ })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await page.screenshot({
      path: `${directory}/review-result-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/");
    if (width < 768) await page.getByRole("button", { name: "打开 AI 助手" }).click();
    else await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
    await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await page.screenshot({
      path: `${directory}/assistant-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
});
