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
  const sentenceInput = page.getByLabel("输入一个英文长句");
  const originalSentence = await sentenceInput.inputValue();
  await page.getByRole("button", { name: "空间拆解" }).click();
  const spatialView = page.getByLabel("句子空间结构");
  await expect(spatialView).toBeVisible();
  await expect(spatialView).toContainText("Although many students believe that cramming");
  await page.screenshot({
    path: "docs/national/review/voyage-3d/sentence-spatial-1440.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await expect(spatialView).toBeVisible();
  await page.screenshot({
    path: "docs/national/review/voyage-3d/sentence-spatial-390.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "合并回原句" }).click();
  await expect(page.getByRole("button", { name: "原句" })).toBeVisible();
  await expect(sentenceInput).toHaveValue(originalSentence);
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

test("重复词的空间片段按原文位置切分", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  const sentence = "We saw blue birds and blue flowers because blue skies were clear.";
  await page.route("**/api/learn/sentence", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      json: {
        mode: "live",
        valid: true,
        explanation: {
          tokens: sentence.split(/\s+/u),
          components: [
            { id: "main", label: "主干", start: 0, end: 3 },
            { id: "modifier", label: "其他修饰", start: 4, end: 7 },
            { id: "ending", label: "宾语从句", start: 8, end: 11 },
          ],
          steps: [
            { title: "主干", componentIds: ["main"], narration: "识别句子主干。" },
            { title: "修饰", componentIds: ["modifier"], narration: "查看并列内容。" },
            { title: "补充", componentIds: ["ending"], narration: "读出句子结尾。" },
          ],
          translation: "我们看见了蓝色的鸟、花和晴朗的天空。",
        },
      },
    });
  });
  await page.goto("/learn/sentence");
  await page.getByLabel("输入一个英文长句").fill(sentence);
  await page.getByRole("button", { name: "开始拆解" }).click();
  await expect(page.getByRole("button", { name: "空间拆解" })).toBeVisible();
  await page.getByRole("button", { name: "空间拆解" }).click();
  const spatialView = page.getByLabel("句子空间结构");
  await expect(spatialView.getByText("blue skies were clear.", { exact: true })).toBeVisible();
});

test("八十词长句在窄屏分层展示并能逐字合并，切换不再次请求分析", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.request.post("/api/auth/sample");
  const sentence =
    "Although many students who are preparing for several important examinations often believe that studying longer hours each night will guarantee stronger results, the research team which followed learners across an entire academic year found that participants who spaced practice sessions reviewed mistakes and adjusted their weekly plans remembered key ideas more accurately during later assessments, because retrieval practice combined with regular feedback helped them notice gaps before misunderstandings became habits and teachers who explained why each strategy worked helped students.";
  const words = sentence.split(/\s+/u);
  expect(words).toHaveLength(80);
  let analyzeRequests = 0;
  await page.route("**/api/learn/sentence", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    analyzeRequests++;
    const explanation = {
      tokens: words,
      components: [
        { id: "opening", label: "让步状语从句", start: 0, end: 11, modifies: 24 },
        { id: "result-clause", label: "宾语从句", start: 12, end: 21 },
        { id: "relative", label: "定语从句", start: 22, end: 32, modifies: 24 },
        { id: "main", label: "主干", start: 33, end: 55 },
        { id: "reason", label: "其他修饰", start: 56, end: 79, modifies: 34 },
      ],
      steps: [
        { title: "先看让步", componentIds: ["opening"], narration: "学生的常见看法。" },
        { title: "确认主干", componentIds: ["main", "relative"], narration: "研究团队给出发现。" },
        {
          title: "读出原因",
          componentIds: ["reason", "result-clause"],
          narration: "练习与反馈帮助记忆。",
        },
      ],
      translation: "合成验收长句的参考译文。",
    };
    await route.fulfill({
      json: { mode: "mock", valid: true, explanation },
    });
  });

  await page.goto("/learn/sentence");
  const sentenceInput = page.getByLabel("输入一个英文长句");
  await sentenceInput.fill(sentence);
  await page.getByRole("button", { name: "开始拆解" }).click();
  await expect(page.getByRole("button", { name: "空间拆解" })).toBeVisible();
  expect(analyzeRequests).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "空间拆解" }).click();
  const spatialView = page.getByLabel("句子空间结构");
  await expect(spatialView).toBeVisible();
  await expect(spatialView).toContainText("Although many students");
  await expect(spatialView).toContainText("helped students.");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "docs/national/review/voyage-3d/sentence-spatial-80-390.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "合并回原句" }).click();
  await expect(sentenceInput).toHaveValue(sentence);
  expect(analyzeRequests).toBe(1);
});

test("模拟自定义句子缺少有效结构时回到原句视图", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/learn/sentence");
  await page
    .getByLabel("输入一个英文长句")
    .fill("Repeated words appear in this repeated phrase and repeat again.");
  await page.getByRole("button", { name: "开始拆解" }).click();
  await expect(page.getByText(/自定义句子的结构与译文待分析/)).toBeVisible();
  await expect(page.getByText("句子空间结构")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "空间拆解" })).toHaveCount(0);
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
  const eightyWords = await request.post("/api/learn/sentence", {
    data: { sentence: Array.from({ length: 80 }, (_, index) => `word${index + 1}`).join(" ") },
  });
  const long = await request.post("/api/learn/sentence", {
    data: {
      sentence: Array.from({ length: 81 }, () => "students").join(" "),
    },
  });

  expect(short.status()).toBe(400);
  expect(eightyWords.ok()).toBeTruthy();
  expect((await eightyWords.json()).explanation.tokens).toHaveLength(80);
  expect(long.status()).toBe(400);
});
