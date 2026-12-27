import { expect, test, type Page, type Route } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const PASSWORD = "Synthetic-coach-2026!";
const SHOTS = process.env.ROUND2_SCREENSHOT_DIR
  ? resolve(process.env.ROUND2_SCREENSHOT_DIR)
  : resolve("test-results/coach-round2");

interface GoalBrief {
  id: string;
}
interface StageBrief {
  id: string;
  name: string;
}
interface PrepStateBrief {
  revision: number;
  stages: StageBrief[];
  tasks: Record<string, unknown>[];
}
interface MistakeBrief {
  id: string;
  topic: string;
  resourceId: string;
  mastered: boolean;
  intervalDays: number;
  nextReviewAt: number;
}
interface PracticeHistoryBrief {
  mistakes: MistakeBrief[];
}

async function shot(page: Page, name: string, options: { fullPage?: boolean } = {}): Promise<void> {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({
    path: `${SHOTS}/${name}.png`,
    animations: "disabled",
    fullPage: options.fullPage ?? false,
  });
}

async function registerAndLogin(page: Page, tag: string): Promise<void> {
  const username = `round2_${tag}_${randomUUID().slice(0, 8)}`;
  expect(
    (
      await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } })
    ).status(),
  ).toBe(201);
  expect(
    (await page.request.post("/api/auth/login", { data: { username, password: PASSWORD } })).ok(),
  ).toBeTruthy();
}

async function createGoal(page: Page, category: string, minutesPerDay: number): Promise<GoalBrief> {
  const response = await page.request.post("/api/goals", {
    data: { goal: { category, region: "全国", minutesPerDay } },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { goal } = (await response.json()) as { goal: GoalBrief };
  return goal;
}

function projectToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
}

async function prepState(page: Page, goalId: string): Promise<PrepStateBrief> {
  const response = await page.request.get(`/api/preparation?goal=${goalId}`);
  expect(response.ok(), await response.text()).toBeTruthy();
  return ((await response.json()) as { state: PrepStateBrief }).state;
}

/**
 * 合成真实数据：同一主题「听力转折」全错交卷 → 本人错题；
 * 今日任务命名为该主题（15 分钟）→ 建议、依据、换题、时间试排均可真实触达。
 * 另建第二个空阶段「模考冲刺」，用于验证选岛反馈与任务面板切换。
 */
async function seedRound2Account(
  page: Page,
  tag: string,
  minutesPerDay = 45,
): Promise<{ goal: GoalBrief; topic: string; mistakes: MistakeBrief[] }> {
  await registerAndLogin(page, tag);
  const goal = await createGoal(page, "cet6", minutesPerDay);
  const started = await page.request.post("/api/practice?action=start", {
    data: { goalId: goal.id, count: 5, topic: "听力转折" },
  });
  expect(started.ok(), await started.text()).toBeTruthy();
  const session = (await started.json()) as { id: string; items: unknown[] };
  expect(session.items.length).toBeGreaterThan(0);
  const submitted = await page.request.post("/api/practice?action=submit", {
    data: { id: session.id, responses: session.items.map(() => ["合成错误答案"]) },
  });
  expect(submitted.ok(), await submitted.text()).toBeTruthy();
  const history = (await (
    await page.request.get("/api/practice?goal=" + goal.id)
  ).json()) as PracticeHistoryBrief;
  const mistake = history.mistakes[0];
  expect(mistake?.topic).toBeTruthy();
  if (!mistake) throw new Error("练习提交后没有生成错题记录。");

  let state = await prepState(page, goal.id);
  if (!state.stages[0]) {
    const staged = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "stage",
          stage: { id: randomUUID(), name: "专项训练", start: "", end: "" },
          position: 0,
        },
      },
    });
    expect(staged.ok(), await staged.text()).toBeTruthy();
    state = ((await staged.json()) as { state: PrepStateBrief }).state;
  }
  const stageId = state.stages[0]!.id;
  const tasked = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId,
          title: mistake.topic,
          date: projectToday(),
          minutes: 15,
          actualMinutes: null,
          doneOn: "",
          resourceId: "",
          locked: false,
        },
      },
    },
  });
  expect(tasked.ok(), await tasked.text()).toBeTruthy();
  state = ((await tasked.json()) as { state: PrepStateBrief }).state;

  const secondStage = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        stage: { id: randomUUID(), name: "模考冲刺", start: "", end: "" },
        position: state.stages.length,
      },
    },
  });
  expect(secondStage.ok(), await secondStage.text()).toBeTruthy();
  return { goal, topic: mistake.topic, mistakes: history.mistakes };
}

async function supportsWebGl(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  });
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${label} 不应出现横向溢出`,
  ).toBeTruthy();
}

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test("完整真实链路：3D 世界→建议依据→进一步分析回退→纠正→换题验证→反馈返回", async ({ page }) => {
  test.setTimeout(240000);
  const errors = collectPageErrors(page);
  const { goal, topic, mistakes } = await seedRound2Account(page, "chain");
  const goalsBefore = await (await page.request.get("/api/goals")).json();
  const prepBefore = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const practiceBefore = await (await page.request.get(`/api/practice?goal=${goal.id}`)).json();

  const apiPosts: { url: string; data: string }[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    if (request.url().includes("/api/")) {
      apiPosts.push({ url: request.url(), data: request.postData() ?? "" });
    }
  });
  const evidencePosts = (): typeof apiPosts =>
    apiPosts.filter((item) => item.url.includes("/api/coach-evidence"));
  const startPosts = (): typeof apiPosts =>
    apiPosts.filter((item) => item.url.includes("/api/practice?action=start"));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();

  // 1. 世界视图：标题只出现一次，旧摘要区与重复入口不再渲染。
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toHaveCount(1);
  await expect(page.locator(".bay-summary")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "沉浸世界" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: "今日安排" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "10 分" })).toHaveCount(0);
  const world = page.locator("[data-coach-world]");
  const sceneBox = await world.boundingBox();
  expect(sceneBox).not.toBeNull();
  expect(sceneBox!.width).toBeGreaterThanOrEqual(1000);
  expect(sceneBox!.height).toBeGreaterThanOrEqual(400);

  const webgl = await supportsWebGl(page);
  const canvas = page.locator('[data-testid="voyage-3d-canvas"] canvas');
  if (webgl) {
    await expect(canvas).toHaveAttribute("data-rendered", "true");
    await expect(page.locator("canvas")).toHaveCount(1);
    const mapBox = await canvas.boundingBox();
    expect(mapBox).not.toBeNull();
    expect(Math.round(mapBox!.width)).toBeGreaterThanOrEqual(1000);
    expect(Math.round(mapBox!.height)).toBe(420);
  } else {
    await expect(page.getByTestId("voyage-flat-map")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
  }

  // 2. 阶段（岛）切换有反馈：选第二个岛后面板切到模考冲刺，选回后任务仍可达。
  const stages = page.getByRole("list", { name: "备考阶段" }).getByRole("button");
  await expect(stages).toHaveCount(2);
  await expect(stages.nth(0)).toHaveAttribute("aria-pressed", "true");
  await stages.nth(1).click();
  await expect(stages.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(stages.nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(world.getByText("这个阶段还没有安排任务。")).toBeVisible();
  await expect(world.getByRole("heading", { name: "模考冲刺" })).toBeVisible();
  await stages.nth(0).click();
  await expect(stages.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(world.getByRole("list", { name: "阶段任务" })).toContainText(topic);
  await expect(world.getByText("0/1 项完成")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(webgl ? 1 : 0);

  // 3. 移动端被全局隐藏的助手触发器之外，首页头部有可见可点的助手入口。
  const assistant = page.getByRole("button", { name: "问备考助手" });
  await expect(assistant).toBeVisible();
  await assistant.click();
  const assistantDialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await expect(assistantDialog).toBeVisible();
  await assistantDialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(assistantDialog).toBeHidden();
  await expect(coach.getByText("小鲸鱼的建议")).toBeVisible();
  await expect(coach.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  await shot(page, "round2-world-1440");

  // 4. 切换视图：桌面端只渲染当前视图，世界只有一个画布，无叠加渲染。
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(world).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(webgl ? 1 : 0);
  if (webgl) await expect(canvas).toHaveAttribute("data-rendered", "true");

  // 5. 依据抽屉：每条事实各自独立指向本人当前目标的换题确认页，不依赖 advice.retryHref。
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("小鲸鱼 · 根据练习记录")).toBeVisible();
  const factNodes = dialog.locator("[data-coach-fact]");
  const factCount = await factNodes.count();
  expect(factCount).toBeGreaterThanOrEqual(1);
  expect(factCount).toBeLessThanOrEqual(2);
  const facts: { id: string; href: string }[] = [];
  for (let index = 0; index < factCount; index += 1) {
    const node = factNodes.nth(index);
    const id = await node.getAttribute("data-coach-fact");
    expect(id).toBeTruthy();
    const link = node.getByRole("link", { name: /再练一道同主题的题|用这份资料再练一道/u });
    await expect(link).toHaveCount(1);
    const href = await link.getAttribute("href");
    expect(href).toBe(`/practice?goal=${goal.id}&retry=${id}`);
    await expect(node).not.toContainText("再练原题");
    facts.push({ id: id!, href: href! });
  }
  expect(new Set(facts.map((fact) => fact.href)).size).toBe(factCount);
  expect(evidencePosts()).toHaveLength(0);
  await shot(page, "round2-evidence-1440");

  // 6. 进一步分析：只有显式点击才请求；模拟模式保留规则观察并可重试；双击只发一次。
  const firstAnalysisRequest = page.waitForRequest(
    (request) => request.method() === "POST" && request.url().includes("/api/coach-evidence"),
  );
  await dialog.getByRole("button", { name: "进一步分析" }).click();
  const evidenceRequest = await firstAnalysisRequest;
  expect(JSON.parse(evidenceRequest.postData() ?? "{}")).toEqual({
    goalId: goal.id,
    factIds: facts.map((fact) => fact.id),
  });
  const panel = dialog.getByRole("region", { name: "错题分析" });
  await expect(panel.getByText("分析未完成，仍可查看上方的规则观察。")).toBeVisible();
  await expect(panel.getByRole("button", { name: "重试" })).toBeVisible();
  await expect(panel.getByText("根据练习记录 · 规则观察")).toBeVisible();
  expect(evidencePosts()).toHaveLength(1);
  await shot(page, "round2-analysis-fallback-1440");

  const retryResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && response.url().includes("/api/coach-evidence"),
  );
  await panel.getByRole("button", { name: "重试" }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  expect((await retryResponse).ok()).toBeTruthy();
  await expect(panel.getByText("分析未完成，仍可查看上方的规则观察。")).toBeVisible();
  await page.waitForTimeout(250);
  expect(evidencePosts()).toHaveLength(2);

  // 7. 关闭后状态重置：旧分析结果不残留；重新打开回到“进一步分析”。
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  await expect(dialog).toBeVisible();
  await expect(panel.getByRole("button", { name: "进一步分析" })).toBeVisible();
  await expect(panel.getByText("分析未完成，仍可查看上方的规则观察。")).toHaveCount(0);
  expect(evidencePosts()).toHaveLength(2);

  // 8. 纠正：只在本次会话生效，撤下推断，不写长期记录，也不触发额外分析请求。
  await dialog.getByRole("button", { name: "没听清" }).click();
  await expect(dialog).toBeHidden();
  await expect(coach.getByText(/已按「没听清」纠正/u)).toBeVisible();
  await expect(coach.getByRole("button", { name: "为什么推荐？" })).toHaveCount(0);
  expect(evidencePosts()).toHaveLength(2);
  expect(await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).toEqual(
    prepBefore,
  );
  expect(await (await page.request.get(`/api/practice?goal=${goal.id}`)).json()).toEqual(
    practiceBefore,
  );

  // 9. 刷新恢复默认后接受建议：从事实锚点进入只读换题确认页，确认前不出题。
  await page.reload({ waitUntil: "domcontentloaded" });
  const why = page.getByRole("button", { name: "为什么推荐？" });
  await expect(why).toBeVisible();
  await why.click();
  await expect(dialog).toBeVisible();
  const retryLink = dialog
    .locator(`[data-coach-fact="${facts[0]!.id}"]`)
    .getByRole("link", { name: /再练一道同主题的题|用这份资料再练一道/u });
  await retryLink.click();
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}&retry=${facts[0]!.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  await expect(page.getByRole("button", { name: "换一道题" })).toBeVisible();
  await expect(page.getByRole("button", { name: "返回错题本" })).toBeVisible();
  expect(startPosts()).toHaveLength(0);
  await shot(page, "round2-retry-confirm-1440");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  expect(startPosts()).toHaveLength(0);

  const startResponse = page.waitForRequest(
    (request) =>
      request.method() === "POST" && request.url().includes("/api/practice?action=start"),
  );
  await page.getByRole("button", { name: "换一道题" }).click();
  const startRequest = await startResponse;
  const startBody = JSON.parse(startRequest.postData() ?? "{}") as {
    goalId: string;
    resourceId: string;
    count: number;
    topic: string;
    retryItemId: string;
  };
  expect(startBody.goalId).toBe(goal.id);
  expect(startBody.count).toBe(1);
  expect(startBody.topic).toBe(topic);
  expect(startBody.retryItemId).toBe(facts[0]!.id);
  expect(startBody.resourceId).toBeTruthy();
  expect(startPosts()).toHaveLength(1);
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();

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
    `/learn/${startBody.resourceId}#learning-content`,
  );
  await expect(feedback).toContainText("没有被自动修改");
  await shot(page, "round2-retry-feedback-1440", { fullPage: true });

  await feedback.getByRole("button", { name: "返回错题本" }).click();
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}$`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toHaveCount(0);

  // 10. 返回首页：再次进入建议依据；已有的换题入口仍逐条指向各自事实的确认页。
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeVisible();
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  await expect(dialog).toBeVisible();
  const reopenedFacts = dialog.locator("[data-coach-fact]");
  const reopenedCount = await reopenedFacts.count();
  expect(reopenedCount).toBeGreaterThanOrEqual(1);
  expect(reopenedCount).toBeLessThanOrEqual(2);
  let reopenedLinks = 0;
  for (let index = 0; index < reopenedCount; index += 1) {
    const id = await reopenedFacts.nth(index).getAttribute("data-coach-fact");
    const link = reopenedFacts.nth(index).getByRole("link", { name: /再练一道同主题的题|用这份资料再练一道/u });
    if ((await link.count()) === 0) continue;
    reopenedLinks += 1;
    await expect(link).toHaveAttribute("href", `/practice?goal=${goal.id}&retry=${id}`);
  }
  expect(reopenedLinks).toBeGreaterThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const historyAfter = (await (
    await page.request.get(`/api/practice?goal=${goal.id}`)
  ).json()) as PracticeHistoryBrief;
  const originalBefore = mistakes.find((item) => item.id === facts[0]!.id);
  const originalAfter = historyAfter.mistakes.find((item) => item.id === facts[0]!.id);
  expect(originalBefore, "换题事实应能在练习记录中回查").toBeTruthy();
  expect(originalAfter).toBeTruthy();
  expect(originalAfter!.mastered).toBe(false);
  expect(originalAfter!.intervalDays).toBe(originalBefore!.intervalDays);
  expect(originalAfter!.nextReviewAt).toBe(originalBefore!.nextReviewAt);
  expect(
    apiPosts.filter((item) => /action=(?:mastery|review)/u.test(item.url)),
    "换题验证不应写入原题掌握或复习间隔",
  ).toEqual([]);
  expect(await (await page.request.get("/api/goals")).json()).toEqual(goalsBefore);
  expect(await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).toEqual(
    prepBefore,
  );
  expect(evidencePosts()).toHaveLength(2);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("一句话试排：本地解析、20 分钟自定义应用、视图同步且不写长期记录", async ({ page }) => {
  test.setTimeout(180000);
  const errors = collectPageErrors(page);
  const { goal, topic } = await seedRound2Account(page, "intent");
  const goalsBefore = await (await page.request.get("/api/goals")).json();
  const prepBefore = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const practiceBefore = await (await page.request.get(`/api/practice?goal=${goal.id}`)).json();
  const apiPosts: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" && request.method() !== "PUT") return;
    if (request.url().includes("/api/")) apiPosts.push(request.url());
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "一句话试排今晚的学习" })).toBeVisible();
  await expect(page.getByText("仅本次 · 本地规则")).toBeVisible();
  const summary = page.getByText(/已选 \d+ 项 · 共 /u);
  const budgetLine = coach.locator("p[aria-live='polite']:not([role])");

  await expect(summary).toContainText("已选 1 项 · 共 15 分钟，原计划保持不变");
  await expect(budgetLine).toContainText("本次可用 45 分钟");
  await shot(page, "round2-desk-1440");

  const input = page.getByLabel("用一句话说说这次能学多久");
  const submit = page.getByRole("button", { name: "试排" });
  const preview = coach.getByRole("region", { name: "本次试排预览" });
  const presets = ["10 分", "25 分", "40 分"] as const;

  // 1) “今晚只有20分钟” → 20 分钟预览；25 分不得被误选中，确认前不改预算。
  await input.fill("今晚只有20分钟");
  await submit.click();
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("本次可用 20 分钟");
  await expect(preview.locator("dd").first()).toHaveText("20 分钟");
  await expect(preview.locator("dd").nth(1)).toHaveText("15 分钟");
  await expect(preview.getByRole("list", { name: "已排入的任务" })).toContainText(topic);
  await expect(preview.getByRole("button", { name: "应用到本次" })).toBeEnabled();
  for (const preset of presets) {
    await expect(page.getByRole("button", { name: preset })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await expect(budgetLine).toContainText("本次可用 45 分钟");
  await expect(coach.getByText(/已按 \d+ 分钟试排，仅本次有效/u)).toHaveCount(0);
  await shot(page, "round2-intent-preview-1440");

  // 2) 确认应用 → 20 分钟（自定义），10/25/40 都未选中，说明写明未保存。
  await preview.getByRole("button", { name: "应用到本次" }).click();
  await expect(coach.getByText("已按 20 分钟试排，仅本次有效")).toHaveCount(1);
  await expect(coach.getByText(/不会修改长期每日预算/u)).toHaveCount(0);
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");
  await expect(summary).toContainText("已选 1 项 · 共 15 分钟，原计划保持不变");
  for (const preset of presets) {
    await expect(page.getByRole("button", { name: preset })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await expect(
    coach.getByText("本次已改为 20 分钟试排（未保存，目标设置仍为 45 分钟）"),
  ).toHaveCount(0);
  await expect(preview).toHaveCount(0);
  await shot(page, "round2-intent-applied-20-1440");

  // 3) 世界视图仍读取同一份本次预算与计划；切回工作台状态保留。
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(coach.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "开始学习" })).toBeVisible();
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");
  await expect(summary).toContainText("已选 1 项 · 共 15 分钟");
  for (const preset of presets) {
    await expect(page.getByRole("button", { name: preset })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }

  // 4) “今天已经学了30分钟”是已用时间，拒绝试排且不改预算。
  await input.fill("今天已经学了30分钟");
  await submit.click();
  await expect(coach.getByRole("alert")).toContainText("已经用掉的时间");
  await expect(preview).toHaveCount(0);
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");
  await shot(page, "round2-intent-clarify-1440");

  // 5) “20分钟但别排听力”含额外要求，不静默忽略、不清空已识别时长。
  await input.fill("20分钟但别排听力");
  await submit.click();
  await expect(coach.getByRole("alert")).toContainText("额外要求");
  await expect(preview).toHaveCount(0);
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");

  // 6) “学到21:30”按当前上海时间计算剩余分钟；超出上限或已过则明确说明不顺延。
  const now = new Date();
  const shanghaiNow = new Date(now.getTime() + 8 * 3600_000);
  const target = Date.UTC(
    shanghaiNow.getUTCFullYear(),
    shanghaiNow.getUTCMonth(),
    shanghaiNow.getUTCDate(),
    21,
    30,
    0,
  );
  const expectedRemaining = Math.floor((target - (now.getTime() + 8 * 3600_000)) / 60_000);
  await input.fill("学到21:30");
  await submit.click();
  if (expectedRemaining >= 1 && expectedRemaining <= 720) {
    await expect(preview).toBeVisible();
    const previewText = await preview.innerText();
    const matched = /到 21:30 还剩 (\d+) 分钟/u.exec(previewText);
    expect(matched, previewText).not.toBeNull();
    const shown = Number(matched![1]);
    expect(shown).toBeGreaterThanOrEqual(expectedRemaining - 1);
    expect(shown).toBeLessThanOrEqual(expectedRemaining + 3);
    await expect(preview.locator("dd").first()).toHaveText(`${shown} 分钟`);
    for (const preset of presets) {
      await expect(page.getByRole("button", { name: preset })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
    await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");
    await preview.getByRole("button", { name: "取消" }).click();
    await expect(coach.getByText("已取消本次试排，未修改任务、日期或长期每日预算。")).toBeVisible();
    await expect(preview).toHaveCount(0);
  } else {
    await expect(coach.getByRole("alert")).toContainText(/已经过去|超过单次上限/u);
    await expect(preview).toHaveCount(0);
  }
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");

  // 7) 全程零写接口：目标、计划、练习记录与页面加载前完全一致。
  expect(apiPosts, `不应发起写入请求：${apiPosts.join(", ")}`).toEqual([]);
  expect(await (await page.request.get("/api/goals")).json()).toEqual(goalsBefore);
  expect(await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).toEqual(
    prepBefore,
  );
  expect(await (await page.request.get(`/api/practice?goal=${goal.id}`)).json()).toEqual(
    practiceBefore,
  );
  expect(errors, errors.join("\n")).toEqual([]);
});

test("隔离测试桩：进一步分析成功响应的子集引用与事实定位（模拟，非真实模型）", async ({ page }) => {
  test.setTimeout(180000);
  const errors = collectPageErrors(page);
  const { goal } = await seedRound2Account(page, "stub");

  let intercepted = 0;
  let citedId = "";
  let citedIndex = 0;
  let citedTotal = 0;
  let requestedBody: unknown = null;
  const handler = async (route: Route): Promise<void> => {
    intercepted += 1;
    requestedBody = JSON.parse(route.request().postData() ?? "{}");
    const upstream = await route.fetch();
    const payload = (await upstream.json()) as {
      advice: {
        facts: {
          id: string;
          stem: string;
          response: string;
          correct: string;
          quote: string | null;
        }[];
      };
    };
    const all = payload.advice.facts;
    expect(all.length).toBeGreaterThanOrEqual(1);
    citedTotal = all.length;
    citedIndex = all.length > 1 ? 1 : 0;
    const picked = all[citedIndex]!;
    citedId = picked.id;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        advice: {
          title: "转折词后的结论可能被忽略",
          detail:
            "可能原因：两次都把转折词前的信息当成了结论。验证动作：先圈出转折词，再对照原文核对结论。",
          facts: [
            {
              id: picked.id,
              stem: picked.stem,
              response: picked.response,
              correct: picked.correct,
              quote: picked.quote,
            },
          ],
          retryHref: null,
          source: "model",
        },
        completed: true,
        notice: null,
      }),
    });
  };
  await page.route("**/api/coach-evidence", handler);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const facts = dialog.locator("[data-coach-fact]");
  const drawerFactCount = await facts.count();
  expect(drawerFactCount).toBeGreaterThanOrEqual(1);
  expect(drawerFactCount).toBeLessThanOrEqual(2);
  // 打开抽屉不自动请求。
  await expect(dialog.getByRole("button", { name: "进一步分析" })).toBeVisible();
  expect(intercepted).toBe(0);

  await dialog.getByRole("button", { name: "进一步分析" }).click();
  const panel = dialog.getByRole("region", { name: "错题分析" });
  await expect(panel.getByText("AI 分析", { exact: true })).toBeVisible();
  await expect(panel).toContainText("可能原因");
  await expect(panel).toContainText("两次都把转折词前的信息当成了结论。");
  await expect(panel).toContainText("验证动作");
  await expect(panel).toContainText("先圈出转折词，再对照原文核对结论。");
  expect(intercepted).toBe(1);
  expect(citedTotal).toBe(drawerFactCount);
  expect(requestedBody).toEqual({
    goalId: goal.id,
    factIds: await facts.evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).dataset.coachFact),
    ),
  });
  const reference = panel.getByRole("button", { name: `回看第 ${citedIndex + 1} 题` });
  await expect(reference).toHaveCount(1);

  // 截图必须明确标注为模拟响应，避免被误认为真实模型成功。
  await page.evaluate(() => {
    const banner = document.createElement("div");
    banner.id = "stub-simulation-banner";
    banner.textContent = "测试桩模拟响应（非真实模型输出）· 仅用于验证引用定位";
    banner.style.cssText =
      "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;background:#1F1B3A;color:#fff;padding:10px 18px;border-radius:12px;font:600 14px/20px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.3);pointer-events:none;white-space:nowrap";
    document.body.appendChild(banner);
  });
  await shot(page, "round2-analysis-stub-success-1440-MOCK");
  await reference.click();
  expect(
    await page.evaluate(
      () => (document.activeElement as HTMLElement | null)?.dataset.coachFact ?? null,
    ),
  ).toBe(citedId);
  expect(intercepted).toBe(1);
  await shot(page, "round2-analysis-stub-focus-1440-MOCK");
  await page.evaluate(() => document.getElementById("stub-simulation-banner")?.remove());

  // 关闭再打开：响应不残留，也不自动重发；打开状态下不会被重复调用。
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  await expect(dialog).toBeVisible();
  await expect(panel.getByRole("button", { name: "进一步分析" })).toBeVisible();
  await expect(panel.getByText("两次都把转折词前的信息当成了结论。")).toHaveCount(0);
  await expect(panel.getByText("AI 分析", { exact: true })).toHaveCount(0);
  expect(intercepted).toBe(1);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("移动端 390 实拍六状态、助手键盘可达、断点 375/768/1247/1248 无溢出", async ({ page }) => {
  test.setTimeout(240000);
  const errors = collectPageErrors(page);
  const { goal, topic } = await seedRound2Account(page, "mobile");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  const webgl = await supportsWebGl(page);
  const canvas = page.locator('[data-testid="voyage-3d-canvas"] canvas');
  if (webgl) await expect(canvas).toHaveAttribute("data-rendered", "true");
  await expect(page.locator("canvas")).toHaveCount(webgl ? 1 : 0);
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toHaveCount(1);
  await expectNoOverflow(page, "390 世界");
  const worldMap = page.locator("[data-coach-world]");
  const mapBox = await (webgl ? canvas : worldMap).boundingBox();
  expect(mapBox!.height).toBeGreaterThanOrEqual(250);
  await shot(page, "round2-world-390-viewport");
  await shot(page, "round2-world-390", { fullPage: true });

  // 助手入口：390 下全局触发器被隐藏时，首页头部入口仍可见、触区 ≥44 且键盘可开。
  const assistant = page.getByRole("button", { name: "问备考助手" });
  await expect(assistant).toBeVisible();
  const assistantBox = await assistant.boundingBox();
  expect(assistantBox!.height).toBeGreaterThanOrEqual(44);
  await assistant.focus();
  await expect(assistant).toBeFocused();
  await page.keyboard.press("Enter");
  const assistantDialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await expect(assistantDialog).toBeVisible();
  await assistantDialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(assistantDialog).toBeHidden();
  // 平面模式下入口仍可见可点。
  const voyage = page.getByRole("region", { name: "我的备考航线" });
  await voyage.getByRole("button", { name: "平面", exact: true }).click();
  await expect(page.getByTestId("voyage-flat-map")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(assistant).toBeVisible();
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeVisible();
  await voyage.getByRole("button", { name: "立体", exact: true }).click();
  if (webgl) await expect(canvas).toHaveAttribute("data-rendered", "true");

  // 工作台 + 20 分钟应用。
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expectNoOverflow(page, "390 工作台");
  await shot(page, "round2-desk-390", { fullPage: true });
  const budgetLine = coach.locator("p[aria-live='polite']:not([role])");
  const input = page.getByLabel("用一句话说说这次能学多久");
  await input.fill("今晚只有20分钟");
  await page.getByRole("button", { name: "试排" }).click();
  const preview = coach.getByRole("region", { name: "本次试排预览" });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: "应用到本次" }).click();
  await expect(budgetLine).toContainText("本次可用 20 分钟（自定义）");
  await expect(page.getByRole("button", { name: "25 分" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(coach.getByText("已按 20 分钟试排，仅本次有效")).toHaveCount(1);
  await expectNoOverflow(page, "390 20 分钟应用");
  await shot(page, "round2-intent-applied-20-390", { fullPage: true });

  // 回到世界，打开依据抽屉与模型回退。
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(coach.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  const why = page.getByRole("button", { name: "为什么推荐？" });
  await why.scrollIntoViewIfNeeded();
  await why.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("小鲸鱼 · 根据练习记录")).toBeVisible();
  await expectNoOverflow(page, "390 依据抽屉");
  await shot(page, "round2-evidence-390");
  await dialog.getByRole("button", { name: "进一步分析" }).click();
  const panel = dialog.getByRole("region", { name: "错题分析" });
  await expect(panel.getByText("分析未完成，仍可查看上方的规则观察。")).toBeVisible();
  await shot(page, "round2-analysis-fallback-390");
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).toBeHidden();

  // 换题：确认 → 出题 → 提交 → 反馈（390 实拍）。
  await why.click();
  await expect(dialog).toBeVisible();
  const firstFact = dialog.locator("[data-coach-fact]").first();
  await firstFact.getByRole("link", { name: /再练一道同主题的题|用这份资料再练一道/u }).click();
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}&retry=`));
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();
  const textarea = page.getByLabel("我的答案");
  if (await textarea.count()) await textarea.fill("合成错误答案");
  else await page.locator(".practice-option").first().click();
  await page.getByRole("button", { name: "提交答案" }).click();
  const feedback = page.getByTestId("coach-retry-feedback");
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText("实际原文依据");
  await expectNoOverflow(page, "390 换题反馈");
  await shot(page, "round2-retry-feedback-390", { fullPage: true });

  // 断点检查：375 / 768 / 1247 / 1248。
  for (const [width, height, minMapHeight] of [
    [375, 812, 250],
    [768, 900, 340],
    [1247, 900, 410],
    [1248, 900, 410],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-coach-bridge]")).toBeVisible();
    await expect(page.getByRole("heading", { name: "我的考试进度" })).toHaveCount(1);
    if (webgl) {
      await expect(page.locator('[data-testid="voyage-3d-canvas"] canvas')).toHaveAttribute(
        "data-rendered",
        "true",
      );
      await expect(page.locator("canvas")).toHaveCount(1);
    }
    const box = await (webgl ? canvas : page.locator("[data-coach-world]")).boundingBox();
    expect(box!.height, `${width}px 场景高度`).toBeGreaterThanOrEqual(minMapHeight);
    await expectNoOverflow(page, `${width}px 首页`);
    await shot(page, `round2-world-${width}`);
  }
  expect(errors, errors.join("\n")).toEqual([]);
});
