import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

test("从原错题确认换题、提交，再进错题本核对本次答对数", async ({ page, request }) => {
  test.setTimeout(180000);
  const credentials = {
    username: "trace_" + randomUUID().replaceAll("-", "").slice(0, 10),
    password: "Trace-Mock-2026!",
  };
  expect((await request.post("/api/auth/register", { data: credentials })).status()).toBe(201);
  expect((await request.post("/api/auth/login", { data: credentials })).ok()).toBeTruthy();
  const { goal } = (await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
    })
  ).json()) as { goal: { id: string } };
  const start = await request.post("/api/practice?action=start", {
    data: { goalId: goal.id, count: 1, topic: "听力转折" },
  });
  const original = (await start.json()) as { id: string; items: { id: string }[] };
  const item = original.items[0];
  if (!item) throw new Error("合成练习未出题");
  expect(
    (
      await request.post("/api/practice?action=submit", {
        data: { id: original.id, responses: [["合成错答"]] },
      })
    ).ok(),
  ).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);
  await page.setViewportSize({ width: 1440, height: 900 });
  const book = "/practice?goal=" + goal.id;
  const originalRow = page
    .locator(".practice-mistake-item")
    .filter({ has: page.locator(`a[href="${book}&retry=${item.id}"]`) });
  const trace = page.getByRole("region", { name: "后续练习" });
  const itemId = item.id;
  async function viewOriginal(): Promise<void> {
    await originalRow.locator("summary").click();
    const link = originalRow.getByRole("link", { name: "查看后续练习" });
    expect(
      await link.evaluate((node) => node.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(new RegExp("retry=" + itemId + "$"));
    await expect(trace).toBeVisible();
  }
  await page.goto(book);
  await viewOriginal();
  await expect(trace).toContainText("暂无可核对");
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.locator(".practice-stem")).toBeVisible();
  await expect(trace).toHaveCount(0);
  const textarea = page.getByLabel("我的答案");
  if (await textarea.count()) await textarea.fill("合成练习回答");
  else await page.locator(".practice-option").first().click();
  const submitted = page.waitForResponse(
    (response) =>
      response.url().includes("/api/practice?action=submit") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "提交答案" }).click();
  const result = (await (await submitted).json()) as { grades: { correct: boolean }[] };
  const correct = result.grades.filter((g) => g.correct).length;
  const feedback = page.getByTestId("coach-retry-feedback");
  await expect(feedback).toBeVisible();
  await expect(trace).toHaveCount(0);
  await feedback.getByRole("button", { name: "返回错题本" }).click();
  await viewOriginal();
  const summary = "1 题 · 答对 " + correct + " 题";
  await expect(trace).toContainText(summary);
  await page.reload();
  await expect(trace).toContainText(summary);
  await expect(trace.locator("time")).toHaveCount(1);
  await expect(trace).not.toContainText(/合成练习回答|原文依据|已掌握|提分/);
  await expect(page.getByText("正在读取账号…")).toHaveCount(0);
  const dir = process.env.RETRY_TRACE_SCREENSHOT_DIR;
  if (dir) await mkdir(dir, { recursive: true });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [375, 812],
    [768, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await trace.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await expect(trace).toBeInViewport({ ratio: 0.98 });
    expect(
      await trace.evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft)),
    ).toBeGreaterThanOrEqual(12);
    await expect(trace.locator("h2")).toHaveCSS("font-size", "18px");
    await expect(trace.locator("time")).toHaveCSS("line-height", "24px");
    if (dir)
      await page.screenshot({
        path: resolve(dir, "mock-trace-" + width + "x" + height + ".png"),
        animations: "disabled",
      });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.locator(".practice-stem")).toBeVisible();
  await page.reload();
  await expect(trace).toContainText("未交卷");
  const older = trace.locator("summary");
  expect(
    await older.evaluate((node) => node.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);
  await older.focus();
  await page.keyboard.press("Enter");
  await expect(trace.getByText(summary)).toBeVisible();
  await expect(trace.locator("time")).toHaveCount(2);
});
