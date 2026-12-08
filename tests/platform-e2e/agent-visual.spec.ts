import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

test("Agent安全卡、步骤结果预览、快捷提问与桌面手机布局", async ({ page }) => {
  const user = {
    username: "agentui" + randomUUID().replaceAll("-", "").slice(0, 10),
    password: "Synthetic-agent-ui-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const created = await page.request.post("/api/goals", {
    data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
  });
  expect(created.ok()).toBeTruthy();
  const { goal } = await created.json();

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/me");
  await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
  const panel = page.getByRole("dialog", { name: "考试学习AI助手" });
  await panel.getByText("回答设置", { exact: true }).click();
  await panel.getByRole("combobox", { name: "考试目标", exact: true }).selectOption(goal.id);
  await panel.getByLabel("本次使用所选目标的考试、地区、考期").check();
  await panel.getByLabel("你的问题").fill("请帮我安排本周听力复习计划");
  const planResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/assistant") && response.request().method() === "POST",
  );
  await panel.getByRole("button", { name: "发送", exact: true }).click();
  expect((await planResponse).ok()).toBeTruthy();
  await expect(panel.getByRole("complementary", { name: "安全护栏" })).toContainText(
    "问题属于考试与学习范围",
  );
  const panelBounds = await panel.boundingBox();
  const safetyBounds = await panel.getByRole("complementary", { name: "安全护栏" }).boundingBox();
  expect(panelBounds).not.toBeNull();
  expect(safetyBounds).not.toBeNull();
  expect(safetyBounds!.x).toBeGreaterThan(panelBounds!.x + panelBounds!.width * 0.65);
  await expect(
    panel.getByRole("complementary", { name: "安全护栏" }).getByText("有待你确认的计划草稿"),
  ).toBeVisible();

  const review = "docs/national/review/B3";
  await mkdir(review, { recursive: true });
  const completed = panel.locator("summary").filter({ hasText: /^已完成 \d+ 步$/ });
  await completed.last().click();
  await expect(panel.getByText("计划草稿", { exact: true })).toBeVisible();
  await expect(panel.getByText("准备学习计划")).toBeVisible();
  await page.screenshot({ path: `${review}/agent-1440.png`, fullPage: true });

  const quickResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/assistant") && response.request().method() === "POST",
  );
  await panel.getByRole("button", { name: "听力怎么提分" }).click();
  expect((await quickResponse).ok()).toBeTruthy();
  await expect(panel.getByLabel("你的问题")).toHaveValue("");

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileGuard = panel.locator("details").filter({ hasText: "本次检查" }).last();
  await mobileGuard.locator("summary").click();
  await expect(mobileGuard).toContainText("输出检查");
  await expect(
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).resolves.toBe(true);
  await page.screenshot({ path: `${review}/agent-390.png`, fullPage: true });
});
