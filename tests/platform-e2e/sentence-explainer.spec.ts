import { expect, test } from "@playwright/test";

test("长难句拆解模拟流程可逐步操作、朗读并保存个人句子", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/learn/sentence");
  await page.getByRole("heading", { name: "长难句拆解" }).waitFor();
  await page.getByRole("button", { name: "开始拆解" }).click();

  await expect(page.getByRole("heading", { name: "第 1 步 · 先找主干" })).toBeVisible();
  await page.getByRole("button", { name: "跳到第 2 步：看让步部分" }).click();
  await expect(page.getByRole("heading", { name: "第 2 步 · 看让步部分" })).toBeVisible();
  await expect(page.getByText(/Although 引出让步内容/)).toBeVisible();
  await expect(page.getByText(/虽然许多学生认为考前/)).toBeVisible();
  await page.getByRole("button", { name: "用这个句型练一道翻译" }).click();
  await page.getByLabel("你的翻译").fill("Although many students believe ...");
  await page.getByRole("button", { name: "查看对照" }).click();
  await expect(page.getByRole("status").getByText(/参考句：Although many students/)).toBeVisible();
  await page.getByRole("button", { name: "收进我的句子本" }).click();
  await expect(page.getByRole("button", { name: "已收进句子本" })).toBeDisabled();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "docs/national/review/B6/sentence-1440.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileWidth = await page.locator("body").evaluate((element) => element.scrollWidth);
  expect(mobileWidth).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "docs/national/review/B6/sentence-390.png", fullPage: true });
  await page.reload();
  await expect(page.getByRole("heading", { name: "我的句子本" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Although many students believe/ })).toBeVisible();
});

test("Agent 能提供长难句拆解入口", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  await page.getByRole("button", { name: "问备考助手" }).click();
  const dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await dialog.getByLabel("你的问题").fill("帮我拆解一个英文长难句");
  await dialog.getByRole("button", { name: "发送" }).click();
  await expect(dialog.getByRole("link", { name: "打开长难句拆解" })).toHaveAttribute(
    "href",
    "/learn/sentence",
  );
});

test("长难句接口限制单句长度与词数", async ({ request }) => {
  await request.post("/api/auth/sample");
  const short = await request.post("/api/learn/sentence", {
    data: { sentence: "Students should plan study tasks before exams." },
  });
  const long = await request.post("/api/learn/sentence", {
    data: {
      sentence: Array.from({ length: 81 }, () => "students").join(" "),
    },
  });

  expect(short.status()).toBe(400);
  expect(long.status()).toBe(400);
});
