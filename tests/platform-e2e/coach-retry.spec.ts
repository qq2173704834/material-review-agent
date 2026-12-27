import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

async function registerAndLogin(
  request: {
    post: (
      url: string,
      options: { data: unknown },
    ) => Promise<{ status: () => number; ok: () => boolean }>;
  },
  prefix: string,
): Promise<{ username: string; password: string }> {
  const credentials = {
    username: `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 10)}`,
    password: "Coach-retry-2026!",
  };
  expect((await request.post("/api/auth/register", { data: credentials })).status()).toBe(201);
  expect((await request.post("/api/auth/login", { data: credentials })).ok()).toBeTruthy();
  return credentials;
}

async function createMistake(
  request: {
    post: (
      url: string,
      options: { data: unknown },
    ) => Promise<{
      ok: () => boolean;
      json: () => Promise<unknown>;
    }>;
    get: (url: string) => Promise<{ json: () => Promise<unknown> }>;
  },
  goalId: string,
): Promise<{
  mistake: {
    id: string;
    stem: string;
    topic: string;
    resourceId: string;
    mastered: boolean;
    intervalDays: number;
    nextReviewAt: number;
  };
}> {
  const started = await request.post("/api/practice?action=start", {
    data: { goalId, count: 5, topic: "听力转折" },
  });
  expect(started.ok()).toBeTruthy();
  const session = (await started.json()) as { id: string; items: { id: string }[] };
  expect(session.items.length).toBeGreaterThan(0);
  const submitted = await request.post("/api/practice?action=submit", {
    data: { id: session.id, responses: session.items.map(() => ["合成错误答案"]) },
  });
  expect(submitted.ok()).toBeTruthy();
  const history = (await (await request.get("/api/practice?goal=" + goalId)).json()) as {
    mistakes: {
      id: string;
      stem: string;
      topic: string;
      resourceId: string;
      mastered: boolean;
      intervalDays: number;
      nextReviewAt: number;
    }[];
  };
  const mistake = history.mistakes.find(
    (item) => item.resourceId && item.topic !== "学生上传" && !item.mastered,
  );
  expect(mistake).toBeTruthy();
  return { mistake: mistake! };
}

async function snapshotAt(
  page: {
    setViewportSize: (size: { width: number; height: number }) => Promise<void>;
    evaluate: (fn: () => number) => Promise<number>;
    screenshot: (options: { path: string; fullPage: boolean }) => Promise<unknown>;
  },
  width: number,
  height: number,
  name: string,
): Promise<void> {
  const directory = process.env.COACH_RETRY_SCREENSHOT_DIR;
  await page.setViewportSize({ width, height });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  if (!directory) return;
  await mkdir(resolve(directory), { recursive: true });
  await page.screenshot({
    path: resolve(directory, `${name}-${width}x${height}.png`),
    fullPage: true,
  });
}

test("真实错题进入只读确认态，点击换一道题完成单题验证且不改原题掌握", async ({
  page,
  request,
}) => {
  test.setTimeout(240000);
  await registerAndLogin(request, "retry_main");
  const { goal } = (await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
    })
  ).json()) as { goal: { id: string } };
  const { mistake } = await createMistake(request, goal.id);
  await page.context().addCookies((await request.storageState()).cookies);

  const retryPath = `/practice?goal=${encodeURIComponent(goal.id)}&retry=${encodeURIComponent(mistake.id)}`;
  const startRequests: string[] = [];
  const otherPosts: string[] = [];
  page.on("request", (event) => {
    if (event.method() !== "POST") return;
    if (event.url().includes("/api/practice?action=start"))
      startRequests.push(event.postData() ?? "");
    else if (event.url().includes("/api/")) otherPosts.push(event.url());
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(retryPath);
  await expect(page).toHaveURL(new RegExp(`retry=${mistake.id}`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "专项练习" })).toBeVisible();
  await expect(page.getByText(mistake.topic, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "换一道题" })).toBeVisible();
  await expect(page.getByRole("button", { name: "返回错题本" })).toBeVisible();
  expect(page.url()).not.toContain(encodeURIComponent(mistake.stem));
  expect(page.url()).not.toContain("answer=");
  expect(startRequests).toHaveLength(0);
  expect(otherPosts).toHaveLength(0);

  // 刷新与 RSC 预取都只读确认，不出题也不调用模型。
  await page.reload();
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  expect(startRequests).toHaveLength(0);
  expect(otherPosts).toHaveLength(0);
  const prefetch = await request.get(retryPath, {
    headers: { RSC: "1", "Next-Router-Prefetch": "1" },
  });
  expect(prefetch.status()).toBeLessThan(400);
  expect(startRequests).toHaveLength(0);

  await snapshotAt(page, 1440, 900, "coach-retry-confirm");
  await snapshotAt(page, 390, 844, "coach-retry-confirm");
  await snapshotAt(page, 375, 812, "coach-retry-confirm");
  await snapshotAt(page, 768, 900, "coach-retry-confirm");
  expect(startRequests).toHaveLength(0);

  // Esc 键盘取消回错题本（普通练习页），再返回确认态。
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /练 \d 题/ })).toBeVisible();

  await page.goto(retryPath);
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();

  // 连续点击只发出一次 start 请求，且参数来自服务端确认态。
  const startResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/api/practice?action=start"),
  );
  await page.getByRole("button", { name: "换一道题" }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  const started = await startResponse;
  expect(started.ok()).toBeTruthy();
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();
  expect(startRequests).toHaveLength(1);
  expect(JSON.parse(startRequests[0]!)).toEqual({
    goalId: goal.id,
    resourceId: mistake.resourceId,
    count: 1,
    topic: mistake.topic,
    retryItemId: mistake.id,
  });
  const newStem = await page.locator(".practice-stem").innerText();
  expect(newStem.replace(/\s+/gu, "")).not.toBe(mistake.stem.replace(/\s+/gu, ""));

  const textarea = page.getByLabel("我的答案");
  if (await textarea.count()) await textarea.fill("合成错误答案");
  else await page.locator(".practice-option").first().click();
  await page.getByRole("button", { name: "提交答案" }).click();

  const feedback = page.getByTestId("coach-retry-feedback");
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText(/答对了|答错了/);
  await expect(feedback).toContainText("实际原文依据");
  await expect(feedback).toContainText("下一步");
  await expect(feedback.locator("blockquote")).not.toBeEmpty();
  await expect(feedback.getByRole("link", { name: "查看资料原文" })).toHaveAttribute(
    "href",
    `/learn/${mistake.resourceId}#learning-content`,
  );
  await expect(feedback).toContainText("没有被自动修改");
  const feedbackQuote = (await feedback.locator("blockquote").innerText()).trim();
  expect(feedbackQuote.length).toBeGreaterThan(0);
  const resultText = await page.locator(".practice-result-item").first().textContent();
  expect(resultText).toContain(feedbackQuote);
  expect(resultText).toContain("查看资料原文");

  const afterHistory = (await (await request.get("/api/practice?goal=" + goal.id)).json()) as {
    mistakes: {
      id: string;
      mastered: boolean;
      intervalDays: number;
      nextReviewAt: number;
    }[];
  };
  const original = afterHistory.mistakes.find((item) => item.id === mistake.id);
  expect(original).toBeTruthy();
  expect(original!.mastered).toBe(false);
  expect(original!.intervalDays).toBe(mistake.intervalDays);
  expect(original!.nextReviewAt).toBe(mistake.nextReviewAt);
  expect(otherPosts.filter((url) => /action=(?:mastery|review)/u.test(url))).toEqual([]);

  await snapshotAt(page, 1440, 900, "coach-retry-feedback");
  await snapshotAt(page, 390, 844, "coach-retry-feedback");
  await snapshotAt(page, 375, 812, "coach-retry-feedback");
  await snapshotAt(page, 768, 900, "coach-retry-feedback");
});

test("无效/跨人/跨目标/已掌握错题回错题本，普通练习不展示关联反馈", async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  test.setTimeout(240000);
  await registerAndLogin(request, "retry_guard");
  const { goal } = (await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
    })
  ).json()) as { goal: { id: string } };
  const { goal: secondGoal } = (await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 30 } },
    })
  ).json()) as { goal: { id: string } };
  const { mistake } = await createMistake(request, goal.id);
  await page.context().addCookies((await request.storageState()).cookies);

  // 非法 id 与同用户跨目标错题：统一重定向回本人错题本，不返回确认入口。
  await page.goto(`/practice?goal=${goal.id}&retry=${randomUUID()}`);
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /练 \d 题/ })).toBeVisible();

  await page.goto(`/practice?goal=${secondGoal.id}&retry=${mistake.id}`);
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${secondGoal.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);

  // 已掌握错题不再返回确认入口。
  await request.post("/api/practice?action=mastery", {
    data: { id: mistake.id, mastered: true },
  });
  await page.goto(`/practice?goal=${goal.id}&retry=${mistake.id}`);
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);
  await request.post("/api/practice?action=mastery", {
    data: { id: mistake.id, mastered: false },
  });

  // 跨人：他人目标直接 404；他人用本人目标拼他人错题 id 也重定向回其错题本。
  const other = await playwright.request.newContext({ baseURL });
  try {
    await registerAndLogin(other, "retry_outsider");
    const { goal: otherGoal } = (await (
      await other.post("/api/goals", {
        data: { goal: { category: "cet6", region: "全国", minutesPerDay: 30 } },
      })
    ).json()) as { goal: { id: string } };
    const foreignGoal = await other.get(`/practice?goal=${goal.id}&retry=${mistake.id}`);
    expect(foreignGoal.ok()).toBeTruthy();
    expect(new URL(foreignGoal.url()).pathname).toBe("/practice");
    expect(foreignGoal.url()).not.toContain("retry=");
    expect(await foreignGoal.text()).not.toContain(mistake.stem);
    const foreignMistake = await other.get(`/practice?goal=${otherGoal.id}&retry=${mistake.id}`);
    expect(foreignMistake.ok()).toBeTruthy();
    expect(foreignMistake.url()).toContain(`/practice?goal=${otherGoal.id}`);
    expect(foreignMistake.url()).not.toContain("retry=");
    const body = await foreignMistake.text();
    expect(body).not.toContain("换一道同主题题");
    expect(body).not.toContain(mistake.stem);
  } finally {
    await other.dispose();
  }

  // 普通专项练习保持原行为：交卷后不出现换题关联反馈。
  await page.goto(`/practice?goal=${goal.id}`);
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);
  await page.locator(".practice-entry select").selectOption("1");
  await page.getByRole("button", { name: "练 1 题" }).click();
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();
  const textarea = page.getByLabel("我的答案");
  if (await textarea.count()) await textarea.fill("合成错误答案");
  else await page.locator(".practice-option").first().click();
  await page.getByRole("button", { name: "提交答案" }).click();
  await expect(page.locator(".practice-result")).toBeVisible();
  await expect(page.getByTestId("coach-retry-feedback")).toHaveCount(0);

  // 到期复习仍按原规则更新间隔。
  expect(
    (
      await request.post("/api/practice?action=review", {
        data: { id: mistake.id, correct: true },
      })
    ).ok(),
  ).toBeTruthy();
  const reviewed = (await (await request.get("/api/practice?goal=" + goal.id)).json()) as {
    mistakes: { id: string; intervalDays: number }[];
  };
  expect(reviewed.mistakes.find((item) => item.id === mistake.id)?.intervalDays).toBe(2);
});

test("无有效候选时提示可重试并返回错题本，不杜撰结果，重试后可继续换题", async ({
  page,
  request,
}) => {
  test.setTimeout(240000);
  await registerAndLogin(request, "retry_empty");
  const { goal } = (await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
    })
  ).json()) as { goal: { id: string } };
  const { mistake } = await createMistake(request, goal.id);
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto(`/practice?goal=${goal.id}&retry=${mistake.id}`);
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();

  let intercepted = 0;
  const emptyHandler = async (route: {
    fulfill: (options: { status: number; contentType: string; body: string }) => Promise<void>;
  }): Promise<void> => {
    intercepted += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: "", items: [], mode: "mock" }),
    });
  };
  await page.route("**/api/practice?action=start", emptyHandler);
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.getByRole("status")).toContainText("未找到可换的新题");
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  await expect(page.getByRole("button", { name: "换一道题" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "返回错题本" })).toBeVisible();
  await expect(page.getByTestId("coach-retry-feedback")).toHaveCount(0);
  await expect(page.locator(".practice-result")).toHaveCount(0);
  expect(intercepted).toBe(1);

  await page.unroute("**/api/practice?action=start", emptyHandler);
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);
});
