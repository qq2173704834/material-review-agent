import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("新账号可返回、跳过并重新完成首次设置后获得待确认计划", async ({ page }) => {
  const username = `Student${Date.now()}`;
  const password = "Onboarding-Test-2026!";
  await page.goto("/register");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("昵称").fill("首次设置示例");
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByLabel("确认新密码").fill(password);
  await page.getByRole("button", { name: "创建账号" }).click();
  await expect(page.getByRole("heading", { name: "保存你的账号恢复码" })).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await mkdir("docs/national/review/B7", { recursive: true });
  await page.addStyleTag({
    content:
      ".account-username{font-size:0!important}.account-username::after{content:'示例账号';font-size:14px}",
  });
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/me");
    await expect(page.getByRole("heading", { name: "我的备考" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await page.screenshot({
      path: `docs/national/review/B7/preparation-empty-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  await page.goto("/welcome");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("每周大约能学多久？")).toBeVisible();
  await page.getByRole("button", { name: "上一步" }).click();
  await expect(page.getByText("你准备参加什么考试？")).toBeVisible();
  await page.getByRole("button", { name: "先跳过" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await page.getByRole("link", { name: "完成首次设置" }).click();
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByLabel("听力", { exact: true }).check();
  await page.getByRole("button", { name: "生成我的备考计划" }).click();
  const dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/每周可投入10小时/u)).toBeVisible();
  await expect(dialog.getByText(/自评薄弱项：听力/u)).toBeVisible();
  await expect(page.getByText(/计划|安排|草稿/u).first()).toBeVisible();
  expect((await (await page.request.get("/api/goals")).json()).goals).toHaveLength(1);
});
