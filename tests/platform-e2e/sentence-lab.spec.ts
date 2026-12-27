import { expect, test, type Locator, type Page } from "@playwright/test";
import { join } from "node:path";
import { SENTENCE_DEMO } from "../../src/domain/sentence-explanation";
import { TRANSFER } from "../../src/lib/sentence-lab";

function lab(page: Page): Locator {
  return page.getByRole("region", { name: "互动课堂" });
}
function button(scope: Page | Locator, name: string | RegExp): Locator {
  return scope.getByRole("button", { name, exact: typeof name === "string" });
}
async function open(page: Page): Promise<void> {
  expect((await page.request.post("/api/auth/sample")).ok()).toBeTruthy();
  await page.goto("/learn/sentence");
  await expect(page.getByLabel("输入一个英文长句")).toHaveValue(SENTENCE_DEMO);
}

async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  const dir = process.env.T2_EVIDENCE;
  if (!dir) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({ path: join(dir, name + ".png"), animations: "disabled", fullPage });
}
async function layout(page: Page): Promise<void> {
  const stats = await lab(page).evaluate((root) => ({
    overflow:
      document.documentElement.scrollWidth > innerWidth || root.scrollWidth > root.clientWidth + 1,
    small: [...root.querySelectorAll("button")]
      .filter((button) => button.offsetWidth < 44 || button.offsetHeight < 44)
      .map((button) => button.textContent),
  }));
  expect(stats).toEqual({ overflow: false, small: [] });
}

test("固定课堂可断网使用，逐词定位、分级提示、换句及回顾不提交成绩", async ({ page, context }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/learn/sentence") || url.pathname.includes("teachback"))
      requests.push(url.pathname);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const classroom = lab(page);
  const original = classroom.getByLabel("练习原文");
  const feedback = classroom.getByRole("status");
  const enter = button(page, "我先试试");
  await shot(page, "entry");
  await enter.focus();
  await context.setOffline(true);
  await page.keyboard.press("Enter");
  await expect(original).toHaveText(SENTENCE_DEMO);
  expect(await original.textContent()).toBe(SENTENCE_DEMO);
  await expect(classroom.locator("[data-state],mark")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "整句译文" })).toHaveCount(0);
  await expect(classroom.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await layout(page);
  await expect
    .poll(() =>
      classroom
        .getByText("主句骨架")
        .evaluate((element) => getComputedStyle(element.parentElement!).animationDuration),
    )
    .toBe("0.22s");
  await shot(page, "lesson-1440x900");
  await button(original, /^has，/).press("Enter");
  await expect(feedback).toContainText("has 是助动词");
  await expect(feedback).toContainText("has followed");
  expect(
    await feedback
      .locator("div")
      .first()
      .evaluate((node) => getComputedStyle(node).animationDuration),
  ).toBe("0.16s");
  await button(classroom, "给我一个提示").click();
  await expect(feedback).toContainText("提示 1");
  await button(classroom, "再给一个提示").click();
  await expect(feedback).toContainText("提示 2");
  await shot(page, "retry-hints");
  await button(classroom, "再试一次").press("Space");
  await expect(button(original, /^believe，/)).toBeFocused();
  await expect(feedback).toContainText("提示 2");
  await button(original, /^suggests，/).click();
  await expect(feedback).toContainText("看过提示后答对");
  await expect(feedback).not.toContainText("首次答对");
  await button(classroom, "下一步").click();
  await expect(classroom.getByText(/修饰 research/)).toHaveCount(0);
  await expect(classroom.locator("[data-state]")).toHaveCount(0);
  await button(original, /^research，/).press("Space");
  await expect(feedback).toContainText("先行词");
  await shot(page, "relative-1440x900");
  await button(classroom, "下一步").click();
  await button(classroom, "考前一晚突击复习更有效").click();
  await expect(feedback).toContainText("学生的看法");
  await button(classroom, "分散练习有助于长期记忆").click();
  await expect(feedback).toContainText("重试后答对");
  await shot(page, "conclusion");
  await button(classroom, "换句验证").click();
  expect(await original.textContent()).toBe(TRANSFER);
  await expect(classroom).not.toContainText("suggests");
  await expect(classroom.locator("[data-state]")).toHaveCount(0);
  await expect(button(original, /^disagree，/)).toContainText("disagree");
  await button(original, /^was，/).click();
  await expect(feedback).toContainText("被动语态");
  await button(classroom, "给我一个提示").click();
  await button(original, /^shows，/).click();
  await expect(feedback).toContainText("the report shows");
  await shot(page, "transfer");
  await button(classroom, "查看结果").click();
  const list = classroom.getByRole("listitem");
  await expect(list).toHaveCount(4);
  await expect(list.nth(0)).toContainText("首次选择 has");
  await expect(list.nth(0)).toContainText("共尝试 2 次");
  await expect(list.nth(0)).toContainText("看过 2 级提示");
  await expect(list.nth(1)).toContainText("首次答对");
  await expect(list.nth(2)).toContainText("首次选择 考前一晚");
  await expect(list.nth(3)).toContainText("看过提示后答对");
  await shot(page, "recap");
  await button(classroom, "教会小鲸鱼").click();
  expect(await original.textContent()).toBe(SENTENCE_DEMO);
  await button(classroom, "返回回顾").click();
  await button(classroom, "重新开始").click();
  await expect(classroom.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await expect(feedback).toBeEmpty();
  await button(classroom, "返回拆解").click();
  await expect(enter).toBeFocused();
  await expect(page.getByLabel("输入一个英文长句")).toHaveValue(SENTENCE_DEMO);
  expect(requests).toEqual([]);
  await context.setOffline(false);
});

test("本地复述不上传，否定反例不误判，超长不提交，证据定位和清空", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const calls: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" || req.url().includes("/teachback")) calls.push(req.url());
  });
  const classroom = lab(page);
  await button(page, "教会小鲸鱼").click();
  await expect(classroom).toContainText("本地规则自查");
  const box = classroom.getByLabel("你的讲解");
  const compare = button(classroom, "对照要点");
  await expect(compare).toBeDisabled();
  await box.fill("   ");
  await expect(compare).toBeDisabled();
  await box.fill("鲸".repeat(301));
  await expect(compare).toBeDisabled();
  await expect(classroom.getByRole("alert")).toContainText("删减 1 字");
  await box.fill("has 是主句谓语，suggests 不是");
  await compare.click();
  await expect(classroom.getByText("已提到")).toHaveCount(0);
  await expect(classroom.getByText("再核对")).toHaveCount(1);
  await expect(classroom.getByText("无法判断")).toHaveCount(2);
  await shot(page, "teachback-negative");
  const text = "research 是主句主语，suggests 是主句谓语。中间的定语从句修饰 research。";
  await box.fill(text);
  await expect(classroom.getByText("再核对")).toHaveCount(0);
  await compare.press("Enter");
  await expect(classroom.getByText("已提到")).toHaveCount(3);
  await button(classroom, /第 14 词/).click();
  await expect(classroom.locator("mark")).toHaveText("research");
  await button(classroom, /第 22 词/).click();
  await expect(classroom.locator("mark")).toHaveText("suggests");
  await button(classroom, /第 15–21 词/).click();
  await expect(classroom.locator("mark")).toHaveText([
    "that",
    "has",
    "followed",
    "learners",
    "over",
    "several",
    "months",
  ]);
  await expect(box).toHaveValue(text);
  await shot(page, "teachback");
  await button(classroom, "返回拆解").click();
  await expect(button(page, "教会小鲸鱼")).toBeFocused();
  await button(page, "教会小鲸鱼").click();
  await expect(box).toHaveValue("");
  await expect(classroom.locator("mark")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test.describe("手机", () => {
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  test("移动端四步与复述支持减少动态和触控", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await button(page, "我先试试").tap();
    const classroom = lab(page);
    await expect(classroom.getByRole("heading", { name: "找出主句谓语" })).toBeVisible();
    for (const width of [375, 768, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await layout(page);
      await shot(page, `lesson-${width}x844`);
    }
    await shot(page, "lesson-mobile-full", true);
    expect(await classroom.evaluate((root) => root.getAnimations({ subtree: true }).length)).toBe(
      0,
    );
    for (const answer of [/^suggests，/, /^research，/, "分散练习有助于长期记忆", /^shows，/]) {
      await button(classroom, answer).tap();
      await expect(classroom.getByRole("status")).toContainText("首次答对");
      await layout(page);
      if (String(answer).includes("shows")) await shot(page, "transfer-mobile");
      await button(classroom, /^(下一步|换句验证|查看结果)$/).click();
    }
    await button(classroom, "教会小鲸鱼").click();
    await classroom
      .getByLabel("你的讲解")
      .fill("主句是 research suggests，定语从句修饰 research。");
    await button(classroom, "对照要点").click();
    await layout(page);
    await shot(page, "teachback-mobile");
  });
});

test("旧拆解、朗读、讲解位置、合并、译文与翻译草稿回归", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let calls = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/learn/sentence")) calls++;
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speak(utterance: SpeechSynthesisUtterance) {
          document.body.dataset.speech = utterance.lang + " " + utterance.text;
        },
        cancel() {
          delete document.body.dataset.speech;
        },
      },
    });
  });
  await open(page);
  await button(page, "开始拆解").click();
  await button(page, "空间拆解").click();
  const view = page.getByLabel("句子空间结构");
  const clause = view.getByRole("button", { name: /定语从句/ });
  await expect(clause).toContainText("修饰 research");
  await clause.click();
  await expect(page.getByRole("heading", { name: /第 3 步 · 补上修饰语/ })).toBeVisible();
  await button(page, "朗读这一步").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-speech",
    /^zh-CN that has followed.*修饰 research/,
  );
  await clause.scrollIntoViewIfNeeded();
  await shot(page, "reader-spatial");
  await button(page, "用这个句型练一道翻译").click();
  await page.getByLabel("你的翻译").fill("Although many students believe …");
  await button(page, "从头播放").click();
  await expect(button(page, "暂停")).toBeVisible();
  await button(page, "暂停").click();
  await button(page, /跳到第 3 步/).click();
  await button(page, "我先试试").click();
  await expect(page.locator("body")).not.toHaveAttribute("data-speech", /.+/);
  await expect(view).toHaveCount(0);
  await button(lab(page), "返回拆解").click();
  await expect(clause).toHaveAttribute("aria-pressed", "true");
  await button(page, "合并回原句").click();
  await expect(view).toHaveCount(0);
  await expect(page.getByLabel("输入一个英文长句")).toHaveValue(SENTENCE_DEMO);
  await expect(page.getByLabel("你的翻译")).toHaveValue("Although many students believe …");
  await button(page, "查看对照").click();
  await expect(page.getByText(/参考句：Although/)).toBeVisible();
  await shot(page, "reader-translation");
  expect(calls).toBe(1);
});

test("自定义定位题仅从可信区间生成，重复词、空格、无效与迟到响应", async ({ page }) => {
  await open(page);
  const custom = "  The  book that you bought  explains the book well.  ";
  const input = page.getByLabel("输入一个英文长句");
  const tryIt = button(page, "我先试试");
  const analyze = button(page, "开始拆解");
  const value = {
    tokens: custom.trim().split(/\s+/u),
    components: [
      { id: "head", label: "主干", start: 0, end: 1 },
      { id: "detail", label: "定语从句", start: 2, end: 4, modifies: 1 },
      { id: "tail", label: "主干", start: 5, end: 8 },
    ],
    steps: ["head", "detail", "tail"].map((id) => ({
      title: id,
      componentIds: [id],
      narration: id,
    })),
    translation: "合成示例",
  };
  let count = 0;
  let release = (): void => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/learn/sentence", async (route) => {
    count++;
    if (count === 2)
      return route.fulfill({
        json: {
          mode: "mock",
          valid: true,
          explanation: {
            ...value,
            components: value.components.map((part) =>
              part.id === "detail" ? { ...part, modifies: 2 } : part,
            ),
          },
        },
      });
    if (count === 3)
      return route.fulfill({
        json: { mode: "mock", valid: true, explanation: { ...value, tokens: ["invalid"] } },
      });
    if (count === 4) await pending;
    if (count === 5) return route.continue();
    return route.fulfill({ json: { mode: "mock", valid: true, explanation: value } });
  });
  await input.fill(custom);
  await expect(tryIt).toHaveCount(0);
  await analyze.click();
  await tryIt.click();
  const classroom = lab(page);
  const original = classroom.getByLabel("练习原文");
  expect(await original.textContent()).toBe(custom);
  await expect(classroom).not.toContainText("research");
  await expect(classroom).not.toContainText("suggests");
  await button(original, "book，第 8 个词").click();
  await expect(classroom.getByRole("status")).toContainText("第 8 个词");
  await button(original, "book，第 2 个词").click();
  await expect(classroom.getByRole("status")).toContainText("指向第 2 个词");
  await button(classroom, "返回拆解").click();
  await analyze.click();
  await expect(button(page, "空间拆解")).toBeVisible();
  await expect(tryIt).toHaveCount(0);
  await analyze.click();
  await expect(page.getByText(/拆解结构无法对应/)).toBeVisible();
  await expect(tryIt).toHaveCount(0);
  await expect(input).toHaveValue(custom);
  const request = page.waitForRequest("**/api/learn/sentence");
  await analyze.click();
  await request;
  await input.fill("Repeated words appear in this repeated phrase and repeat again.");
  release();
  await expect(analyze).toBeEnabled();
  await analyze.click();
  await expect(page.getByText(/自定义句子的结构与译文待分析/)).toBeVisible();
  await expect(button(page, "空间拆解")).toHaveCount(0);
  await expect(tryIt).toHaveCount(0);
  await expect(button(page, "教会小鲸鱼")).toHaveCount(0);
  await input.fill(SENTENCE_DEMO);
  await tryIt.click();
  await expect(classroom.getByRole("status")).toBeEmpty();
  expect(count).toBe(5);
});
