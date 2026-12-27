import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const PASSWORD = "Synthetic-coach-a3!";
const SHOTS = process.env.ROUND3_SCREENSHOT_DIR
  ? resolve(process.env.ROUND3_SCREENSHOT_DIR)
  : resolve("test-results/coach-a3");

interface GoalBrief {
  id: string;
}
interface PrepStateBrief {
  revision: number;
  stages: Array<{ id: string; name: string }>;
  tasks: Record<string, unknown>[];
}
interface MistakeBrief {
  id: string;
  topic: string;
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

async function seedAccount(page: Page, tag: string): Promise<{ goal: GoalBrief; topic: string }> {
  const username = `a3_${tag}_${randomUUID().slice(0, 8)}`;
  expect(
    (
      await page.request.post("/api/auth/register", { data: { username, password: PASSWORD } })
    ).status(),
  ).toBe(201);
  expect(
    (await page.request.post("/api/auth/login", { data: { username, password: PASSWORD } })).ok(),
  ).toBeTruthy();
  const goalResponse = await page.request.post("/api/goals", {
    data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
  });
  expect(goalResponse.ok(), await goalResponse.text()).toBeTruthy();
  const { goal } = (await goalResponse.json()) as { goal: GoalBrief };

  const started = await page.request.post("/api/practice?action=start", {
    data: { goalId: goal.id, count: 5, topic: "听力转折" },
  });
  expect(started.ok(), await started.text()).toBeTruthy();
  const session = (await started.json()) as { id: string; items: unknown[] };
  expect(
    (
      await page.request.post("/api/practice?action=submit", {
        data: { id: session.id, responses: session.items.map(() => ["合成错误答案"]) },
      })
    ).ok(),
  ).toBeTruthy();
  const history = (await (
    await page.request.get("/api/practice?goal=" + goal.id)
  ).json()) as PracticeHistoryBrief;
  const topic = history.mistakes[0]?.topic;
  expect(topic).toBeTruthy();

  const getPrep = async (): Promise<PrepStateBrief> =>
    (
      (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()) as {
        state: PrepStateBrief;
      }
    ).state;
  let state = await getPrep();
  if (!state.stages[0]) {
    const staged = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "stage",
          position: 0,
          stage: { id: randomUUID(), name: "专项训练", start: "", end: "" },
        },
      },
    });
    expect(staged.ok(), await staged.text()).toBeTruthy();
    state = ((await staged.json()) as { state: PrepStateBrief }).state;
  }
  const stageId = state.stages[0]!.id;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
  const tasked = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId,
          title: topic!,
          date: today,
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
  const second = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 1,
        stage: { id: randomUUID(), name: "模考冲刺", start: "", end: "" },
      },
    },
  });
  expect(second.ok(), await second.text()).toBeTruthy();
  return { goal, topic: topic! };
}

/** 核验中心与内侧四角均命中自身而非浮动助手，再执行真实点击（不用 force）。 */
async function expectUnobstructed(page: Page, locator: Locator, label: string): Promise<void> {
  await expect(locator, label).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} 应有可见矩形`).toBeTruthy();
  const points: Array<[number, number]> = [
    [0.5, 0.5],
    [0.12, 0.2],
    [0.88, 0.2],
    [0.12, 0.8],
    [0.88, 0.8],
  ];
  for (const [rx, ry] of points) {
    const x = box!.x + box!.width * rx;
    const y = box!.y + box!.height * ry;
    const hit = await page.evaluate(
      ({ px, py }: { px: number; py: number }) => {
        const el = document.elementFromPoint(px, py);
        return el
          ? {
              tag: el.tagName,
              text: (el.textContent ?? "").trim().slice(0, 50),
              inAssistant: Boolean(el.closest(".assistant-widget")),
              inControl: Boolean(el.closest("button, a")),
            }
          : null;
      },
      { px: x, py: y },
    );
    expect(hit, `${label} 点 (${x.toFixed(0)},${y.toFixed(0)}) 应有命中`).toBeTruthy();
    expect(hit!.inAssistant, `${label} 点 (${x.toFixed(0)},${y.toFixed(0)}) 被浮动助手遮挡`).toBe(
      false,
    );
    expect(hit!.inControl, `${label} 点 (${x.toFixed(0)},${y.toFixed(0)}) 未命中控件`).toBe(true);
  }
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label} 不应有横向溢出`).toBeLessThanOrEqual(0);
}

test("A3-1 桌面无滚动首屏按钮不被浮动助手遮挡，滚动与 200% 缩放仍可点", async ({ page }) => {
  const { goal } = await seedAccount(page, "desktop");
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const coach = page.locator("[data-coach-bridge]");
    await expect(coach).toBeVisible();
    await expect(page.locator('[data-testid="voyage-3d-canvas"] canvas')).toHaveAttribute(
      "data-rendered",
      "true",
    );
    const why = page.getByRole("button", { name: "为什么推荐？" });
    const start = page.getByRole("link", { name: "开始学习" });
    for (const [label, locator] of [
      ["为什么推荐？", why],
      ["开始学习", start],
    ] as const) {
      const box = await locator.boundingBox();
      expect(box, `${width} ${label} 应在首屏`).toBeTruthy();
      expect(box!.y + box!.height, `${width} ${label} 应在 ${height} 首屏内`).toBeLessThanOrEqual(
        height,
      );
      await expectUnobstructed(page, locator, `${width} ${label}`);
    }
    await shot(page, `a3-world-${width}-firstscreen`);
    await expectNoOverflow(page, `${width} 首屏`);

    // 真实点击核验：抽屉打开/Esc 关闭，主按钮导航到真实任务页。
    await why.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await start.click();
    await expect(page).toHaveURL(new RegExp(`/me/preparation\\?goal=${goal.id}`));

    // 200% 缩放（等效 CSS 视口减半）下仍有清晰可见可键盘操作的助手入口。
    await page.setViewportSize({ width: Math.round(width / 2), height: Math.round(height / 2) });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const assistant = page.getByRole("button", { name: "问备考助手" });
    await expect(assistant).toBeVisible();
    await assistant.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeHidden();
  }

  // 1440 滚动后建议区按钮仍不被浮动助手遮挡。
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const why = page.getByRole("button", { name: "为什么推荐？" });
  await why.scrollIntoViewIfNeeded();
  await expectUnobstructed(page, why, "1440 滚动后为什么推荐？");
  await shot(page, "a3-world-1440-scrolled");
});

test("A3-2 手机首屏先展示建议与主行动，助手入口与键盘、选岛、平面降级均可用", async ({ page }) => {
  await seedAccount(page, "mobile");
  for (const [width, height] of [
    [390, 844],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const coach = page.locator("[data-coach-bridge]");
    await expect(coach).toBeVisible();
    const start = page.getByRole("link", { name: "开始学习" });
    const why = page.getByRole("button", { name: "为什么推荐？" });
    const stage = page.getByRole("button", { name: /专项训练/u }).first();
    const bottomNavTop = height - 64;
    for (const [label, locator] of [
      ["开始学习", start],
      ["为什么推荐？", why],
      ["当前阶段", stage],
    ] as const) {
      const box = await locator.boundingBox();
      expect(box, `${width} ${label} 应在首屏`).toBeTruthy();
      expect(box!.y + box!.height, `${width} ${label} 不应被固定底栏遮挡`).toBeLessThanOrEqual(
        bottomNavTop,
      );
    }
    const suggestion = coach.locator("section").filter({ hasText: "小鲸鱼的建议" });
    await expect(suggestion.getByText(/本次练习有 \d+ 道错题/u)).toBeVisible();
    await expect(suggestion.getByText("观察：")).toHaveCount(0);
    await expect(suggestion.getByText("你的作答与参考答案不一致")).toHaveCount(0);
    await expectNoOverflow(page, `${width} 首屏`);
    await shot(page, `a3-world-${width}-firstscreen`);

    // 手机助手入口：头部按钮键盘 Enter 打开真实助手并恢复焦点；底栏 AI 助手同样可达。
    const assistant = page.getByRole("button", { name: "问备考助手" });
    await expect(assistant).toBeVisible();
    await assistant.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
    await expect(dialog).toBeVisible();
    if (width === 390) await shot(page, "a3-assistant-390");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    const returnedFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
    expect(["问备考助手", "AI 助手"]).toContain(returnedFocus);
    await page.getByRole("button", { name: "打开 AI 助手" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // 选岛自动显示详情，阶段键盘按钮保留完整任务入口。
    await page
      .getByRole("button", { name: /模考冲刺/u })
      .first()
      .click();
    await expect(page.getByText("这个阶段还没有安排任务。")).toBeVisible();
    await stage.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "开始学习" })).toBeVisible();
    if (width === 390) await shot(page, "a3-island-selected-390");

    // 平面降级后助手入口仍可见可点。
    await page.getByRole("button", { name: "平面", exact: true }).click();
    await expect(page.getByTestId("voyage-flat-map")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(assistant).toBeVisible();
    await assistant.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    if (width === 390) await shot(page, "a3-flat-390");
  }
});

test("A3-3 精简文案与一次试排提示，换题入口按同主题口径展示", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { goal } = await seedAccount(page, "copy");
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  const suggestion = coach.locator("section").filter({ hasText: "小鲸鱼的建议" });
  await expect(suggestion.getByText("观察：")).toHaveCount(0);

  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByText("仅本次 · 本地规则")).toBeVisible();
  await page.getByLabel("用一句话说说这次能学多久").fill("今晚只有20分钟");
  await page.getByRole("button", { name: "试排" }).click();
  await page.getByRole("button", { name: "应用到本次" }).click();
  await expect(coach.getByText("已按 20 分钟试排，仅本次有效")).toHaveCount(1);
  await expect(coach.getByText(/不会修改长期每日预算/u)).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "a3-desk-20-1440");

  await page.getByRole("button", { name: "沉浸世界" }).click();
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("你的作答与参考答案不一致")).toHaveCount(0);
  await expect(dialog.getByText("是否掌握由你核对后自行标记")).toBeVisible();
  const adviceTitle = await dialog.locator("h2").innerText();
  const expectedLabel = /同主题「/u.test(adviceTitle) ? "再练一道同主题的题" : "用这份资料再练一道";
  const facts = dialog.locator("[data-coach-fact]");
  const factCount = await facts.count();
  expect(factCount).toBeGreaterThan(0);
  const hrefs: string[] = [];
  for (let index = 0; index < factCount; index += 1) {
    const retry = facts.nth(index).getByRole("link", { name: expectedLabel });
    await expect(retry).toHaveCount(1);
    const href = await retry.getAttribute("href");
    expect(href).toMatch(/^\/practice\?goal=[^&]+&retry=[^&]+$/u);
    hrefs.push(href!);
  }
  expect(new Set(hrefs).size).toBe(factCount);
  const retry = facts.first().getByRole("link", { name: expectedLabel });
  await shot(page, "a3-evidence-1440");
  await retry.click();
  await expect(page.getByRole("heading", { name: "换一道同主题题" })).toBeVisible();
  await page.getByRole("button", { name: "换一道题" }).click();
  await expect(page.getByText("第 1 / 1 题", { exact: false })).toBeVisible();
  const textarea = page.getByLabel("我的答案");
  if (await textarea.count()) await textarea.fill("合成错误答案");
  else await page.locator(".practice-option").first().click();
  await page.getByRole("button", { name: "提交答案" }).click();
  const feedback = page.getByTestId("coach-retry-feedback");
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText("本次换题验证");
  await expect(feedback).toContainText("实际原文依据");
  await shot(page, "a3-retry-feedback-1440");
  await expect(page).toHaveURL(new RegExp(`/practice\\?goal=${goal.id}&retry=`));
});

test("A3-4 手机 3D 代码真实延时超过 4 秒后回退平面，阶段与助手入口保留", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedAccount(page, "fallback");
  let delayed = 0;
  await page.route("**/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes("webglcontextlost")) {
      delayed += 1;
      await new Promise((done) => setTimeout(done, 5000));
    }
    await route.fulfill({ response, body });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("voyage-flat-map")).toBeVisible({ timeout: 20000 });
  expect(delayed, "应真实延迟 3D 代码 chunk").toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "平面", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "专项训练" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "开始学习" })).toBeVisible();
  const assistant = page.getByRole("button", { name: "问备考助手" });
  await assistant.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await page.keyboard.press("Escape");
  await shot(page, "a3-flat-fallback-390");
});
