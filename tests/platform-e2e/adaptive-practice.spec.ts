import type { APIResponse } from "@playwright/test";
import type { PrepState } from "../../src/domain/preparation";
import type { PracticeItem } from "../../src/domain/practice";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("目标练习反馈驱动真实差异，学生部分采用后可恢复原计划", async ({ page, request }) => {
  const user = {
    username: "adapt_" + randomUUID().slice(0, 8),
    password: "Synthetic-practice-2026!",
  };
  expect((await request.post("/api/auth/register", { data: user })).status()).toBe(201);
  await request.post("/api/auth/login", { data: user });
  const { goal } = await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const assistant = (question: string): Promise<APIResponse> =>
    request.post("/api/assistant", {
      data: {
        question,
        goalId: goal.id,
        useContext: true,
        learning: true,
        planning: true,
        requestId: randomUUID(),
      },
    });
  const seed = (await (await assistant("制定学习计划")).json()).planCard;
  expect(
    (await request.post("/api/assistant/confirm", { data: { ...seed, selected: [0] } })).ok(),
  ).toBeTruthy();
  const getState = async (): Promise<PrepState> =>
    (await (await request.get("/api/preparation?goal=" + goal.id)).json()).state;
  const before = await getState();
  const practice = async (params: object): Promise<{ id: string; items: PracticeItem[] }> =>
    await (
      await request.post("/api/practice?action=start", {
        data: { goalId: goal.id, count: 5, ...params },
      })
    ).json();
  const session = await practice({});
  expect(session.items.length).toBeGreaterThan(0);
  let topicCount = 0;
  const focus = session.items[0]!;
  for (let attempt = 0; attempt < 5 && topicCount < 5; attempt++) {
    const round =
      attempt === 0
        ? session
        : await practice({ resourceId: focus.resourceId, topic: focus.topic });
    const graded = await request.post("/api/practice?action=submit", {
      data: { id: round.id, responses: round.items.map(() => ["合成错误答案"]) },
    });
    expect(graded.ok()).toBeTruthy();
    topicCount += (await graded.json()).questions.filter(
      (q: { topic: string }) => q.topic === focus.topic,
    ).length;
  }
  expect(topicCount).toBeGreaterThanOrEqual(5);
  const again = await practice({
    resourceId: focus.resourceId,
    topic: focus.topic,
    retryItemId: focus.id,
  });
  expect(again.items.length).toBeGreaterThan(0);
  expect(again.items.map((q: { stem: string }) => q.stem)).not.toContain(focus.stem);
  const answer = await (await assistant("根据我的练习调整计划")).json();
  expect(answer.planCard.plan.reason).toContain("答对 0 题");
  expect(answer.planCard.plan.items[0].change).toBe("update");
  expect(answer.planCard.plan.items[0].reason).toContain("最近");
  expect(answer.planCard.plan.items[0].reason).toContain("答对0题");
  expect((await getState()).tasks).toEqual(before.tasks);
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "我的备考航线" })).toBeVisible();
  await page.goto("/me/voyage?goal=" + goal.id);
  await expect(page.getByRole("region", { name: "备考航线" })).toBeVisible();
  await page.goto("/me/preparation?goal=" + goal.id);
  await expect(page.getByRole("heading", { name: "知识点表现" })).toBeVisible();
  const screenshots = resolve("docs/national/review/B5");
  await mkdir(screenshots, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/me/preparation?goal=${goal.id}&view=roadmap`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  await expect(voyage).toBeVisible();
  await voyage.getByRole("button", { name: /项任务/ }).click();
  await expect(voyage.getByRole("heading", { name: /项任务/ })).toBeVisible();
  await page.screenshot({ path: resolve(screenshots, "voyage-1440-before.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: resolve(screenshots, "voyage-390-before.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(
    (
      await request.post("/api/assistant/confirm", { data: { ...answer.planCard, selected: [0] } })
    ).ok(),
  ).toBeTruthy();
  await page.reload();
  await page.screenshot({ path: resolve(screenshots, "voyage-1440-after.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: resolve(screenshots, "voyage-390-after.png"), fullPage: true });
  const saved = await getState();
  expect(saved.tasks[0]!.id).toBe(before.tasks[0]!.id);
  expect(saved.tasks[0]!.title).not.toBe(before.tasks[0]!.title);
  await request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: saved.revision,
      command: { action: "undo", id: saved.history.at(-1)!.id },
    },
  });
  expect((await getState()).tasks).toEqual(before.tasks);
  expect((await request.delete("/api/goals", { data: { id: goal.id } })).ok()).toBeTruthy();
  expect((await (await request.get("/api/practice")).json()).mistakes.length).toBeGreaterThan(0);
});
