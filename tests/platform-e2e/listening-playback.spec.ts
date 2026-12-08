import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const reviewDirectory = resolve("docs/national/review/B4");
mkdirSync(reviewDirectory, { recursive: true });

async function createAccount(page: Page): Promise<void> {
  const user = {
    username: "listen_" + randomUUID().replaceAll("-", "").slice(0, 12),
    password: "Practice-listening-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
}

async function listeningResourceId(page: Page): Promise<string> {
  const response = await page.request.get("/api/learning");
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as {
    resources: Array<{ id: string; content: { title: string } }>;
  };
  const resource = payload.resources.find((item) => item.content.title === "听出转折之后的决定");
  expect(resource, "原创听力课程应出现在已审核学习资料中").toBeDefined();
  if (!resource) throw new Error("未找到原创听力课程。");
  return resource.id;
}

async function listeningQuestionIndex(page: Page, resourceId: string): Promise<number> {
  const response = await page.request.post("/api/practice?action=start", {
    data: { resourceId, count: 10, topic: "Mia" },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const session = (await response.json()) as {
    items: Array<{ audioScript?: string }>;
  };
  const index = session.items.findIndex((item) => !!item.audioScript);
  expect(index, "含说话人脚本的原文应生成可朗读练习题").toBeGreaterThanOrEqual(0);
  return index;
}

async function openListeningQuestion(page: Page, index: number): Promise<void> {
  await page.getByRole("button", { name: "练 10 题" }).click();
  for (let current = 0; current < index; current++)
    await page.getByRole("button", { name: "下一题" }).click();
}

async function finishPractice(page: Page): Promise<void> {
  while (await page.getByRole("button", { name: "下一题" }).isVisible()) {
    const choices = page.getByRole("radio");
    if (await choices.count()) await choices.first().check();
    else await page.getByLabel("我的答案").fill("合成练习答案");
    await page.getByRole("button", { name: "下一题" }).click();
  }
  const choices = page.getByRole("radio");
  if (await choices.count()) await choices.first().check();
  else await page.getByLabel("我的答案").fill("合成练习答案");
  await page.getByRole("button", { name: "提交答案" }).click();
  const confirm = page.getByRole("button", { name: "确认提交" });
  if (await confirm.isVisible()) await confirm.click();
}

test("浏览器英文朗读支持双说话人、暂停、重播和语速", async ({ page }) => {
  await page.addInitScript(() => {
    type FakeUtterance = {
      text: string;
      lang: string;
      rate: number;
      voice?: { name: string; lang: string };
      onend: (() => void) | null;
      onerror: (() => void) | null;
    };
    const utterances: Array<{ text: string; rate: number; voice: string; onend: () => void }> = [];
    class TestUtterance {
      text: string;
      lang = "";
      rate = 1;
      voice?: { name: string; lang: string };
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const firstVoice = { name: "English A", lang: "en-US" };
    const secondVoice = { name: "English B", lang: "en-GB" };
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: TestUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [firstVoice, secondVoice],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        cancel: () => undefined,
        pause: () => undefined,
        resume: () => undefined,
        speak: (utterance: FakeUtterance) => {
          utterances.push({
            text: utterance.text,
            rate: utterance.rate,
            voice: utterance.voice?.name ?? "",
            onend: () => utterance.onend?.(),
          });
        },
      },
    });
    Object.assign(window, { __spokenTurns: utterances });
  });
  await createAccount(page);
  const resourceId = await listeningResourceId(page);
  const index = await listeningQuestionIndex(page, resourceId);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/practice?resource=${resourceId}&count=10&topic=${encodeURIComponent("Mia")}`);
  await openListeningQuestion(page, index);
  const player = page.getByRole("region", { name: "听力朗读" });
  await expect(player).toBeVisible();
  await page.screenshot({
    path: resolve(reviewDirectory, "listening-390.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({
    path: resolve(reviewDirectory, "listening-1440.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(player.getByRole("button", { name: "播放听力原文", exact: true })).toBeVisible();
  await player.getByRole("button", { name: "播放听力原文", exact: true }).click();
  await expect(player.getByRole("status")).toContainText("正在朗读");
  await player.getByRole("button", { name: "暂停朗读" }).click();
  await expect(player.getByRole("status")).toContainText("已暂停");
  await player.getByRole("button", { name: "继续朗读" }).click();
  await player.getByLabel("朗读语速").selectOption("0.8");
  await player.getByRole("button", { name: "从头播放听力原文" }).click();
  await page.evaluate(() => {
    const turns = (window as unknown as { __spokenTurns: Array<{ onend: () => void }> })
      .__spokenTurns;
    turns.at(-1)?.onend();
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __spokenTurns: unknown[] }).__spokenTurns.length),
    )
    .toBeGreaterThan(2);
  const voices = await page.evaluate(() =>
    (window as unknown as { __spokenTurns: Array<{ voice: string }> }).__spokenTurns
      .slice(-2)
      .map((turn) => turn.voice),
  );
  expect(voices[0]).not.toBe(voices[1]);
});

test("没有英文语音时保留答题，并在作答后显示听力原文", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        cancel: () => undefined,
      },
    });
  });
  await createAccount(page);
  const resourceId = await listeningResourceId(page);
  const index = await listeningQuestionIndex(page, resourceId);
  await page.goto(`/practice?resource=${resourceId}&count=10&topic=${encodeURIComponent("Mia")}`);
  await openListeningQuestion(page, index);
  const player = page.getByRole("region", { name: "听力朗读" });
  await expect(player).toContainText("当前浏览器无法朗读");
  await expect(page.getByRole("heading", { level: 2 })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(4);
  await finishPractice(page);
  await expect(page.getByText("本次得分")).toBeVisible();
  const resultCard = page
    .locator("main section")
    .filter({ has: page.getByRole("heading", { name: /本次得分/u }) });
  const listeningResult = resultCard.locator("details").filter({ hasText: "Mia:" }).first();
  await listeningResult.locator("summary").first().click();
  const source = listeningResult.getByText("查看听力原文", { exact: true });
  await source.click();
  await expect(listeningResult).toContainText("Mia:");
});
