import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";

const SHOTS = "test-results/coach-home";
const PASSWORD = "Synthetic-coach-2026!";

interface GoalBrief {
  id: string;
}
interface PrepStateBrief {
  revision: number;
  stages: { id: string }[];
  tasks: Record<string, unknown>[];
}
interface PracticeHistoryBrief {
  mistakes: { id: string; topic: string; mastered: boolean; nextReviewAt: number }[];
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
  const username = `coach_${tag}_${randomUUID().slice(0, 8)}`;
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

/**
 * 真实数据场景：同一主题「听力转折」完成一次全错练习 → 产生本人错题；
 * 再把今日任务命名为该错题主题 → 计划首选任务与错题诊断建议真实相关。
 */
async function seedRelatedAccount(
  page: Page,
): Promise<{ goal: GoalBrief; topic: string; history: PracticeHistoryBrief }> {
  await registerAndLogin(page, "rel");
  const goal = await createGoal(page, "cet6", 45);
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

  let state = (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()) as {
    state: PrepStateBrief;
  };
  if (!state.state.stages[0]) {
    const staged = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.state.revision,
        command: {
          action: "stage",
          stage: { id: randomUUID(), name: "专项训练", start: "", end: "" },
          position: 0,
        },
      },
    });
    expect(staged.ok(), await staged.text()).toBeTruthy();
    state = (await staged.json()) as { state: PrepStateBrief };
  }
  const stageId = state.state.stages[0]!.id;
  const tasked = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.state.revision,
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
  return { goal, topic: mistake.topic, history };
}

async function supportsWebGl(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  });
}

test("世界→依据→纠正→刷新：建议与所选任务相关时才展示，纠正仅本次生效且不写长期记录", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { goal, topic } = await seedRelatedAccount(page);
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (url.includes("/api/coach-evidence") || url.includes("/api/model")) requests.push(url);
  });

  const historyBefore = await (await page.request.get("/api/practice?goal=" + goal.id)).json();
  const prepBefore = await (await page.request.get("/api/preparation?goal=" + goal.id)).json();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  await expect(page.getByRole("button", { name: "沉浸世界" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toHaveCount(1);
  await expect(page.getByText("大学英语六级").first()).toBeVisible();

  const why = page.getByRole("button", { name: "为什么推荐？" });
  await expect(why).toBeVisible();
  const suggestion = coach.locator("section").filter({ hasText: "小鲸鱼的建议" });
  await expect(suggestion.getByRole("heading", { name: topic })).toBeVisible();
  await expect(suggestion.getByText("15 分钟 · 今日计划任务，预计 15 分钟")).toBeVisible();
  await expect(suggestion.getByText(/本次练习|近期/)).toBeVisible();
  await expect(page.getByRole("link", { name: "开始学习" })).toHaveAttribute(
    "href",
    `/me/preparation?goal=${goal.id}`,
  );
  const supports = await supportsWebGl(page);
  if (supports) {
    await expect(page.locator('[data-testid="voyage-3d-canvas"] canvas')).toHaveAttribute(
      "data-rendered",
      "true",
    );
  }
  await expect(page.locator("canvas")).toHaveCount(supports ? 1 : 0);
  await shot(page, "coach-world-1440");

  // 依据抽屉：只展示规则建议与可核对事实，不出现未经校验的“再练原题”深链。
  await why.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("小鲸鱼 · 根据练习记录")).toBeVisible();
  const adviceTitle = await dialog.locator("h2").innerText();
  expect(adviceTitle).toMatch(/本次练习|近期/u);
  await expect(dialog.getByText("原文", { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText(/你的选择/u).first()).toBeVisible();
  await expect(dialog.getByText(/正确答案/u).first()).toBeVisible();
  await expect(dialog.getByText(/错题本/u)).toBeVisible();
  await expect(dialog.getByText(/再练一道同主题的题|用这份资料再练一道/u).first()).toBeVisible();
  await expect(dialog.getByRole("link", { name: "再练原题" })).toHaveCount(0);
  await shot(page, "coach-drawer-1440");

  // 纠正：点错不视为知识薄弱，立即撤下同一推断，不重复展示。
  await dialog.getByRole("button", { name: "点错了", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByText(
      "已按「点错了」纠正：点错不视为知识薄弱，本次会话不再重复这条推断，也不会写入长期学习记录。",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toHaveCount(0);
  await expect(page.getByText(adviceTitle)).toHaveCount(0);
  await expect(suggestion.getByText("15 分钟 · 今日计划任务，预计 15 分钟")).toBeVisible();
  await shot(page, "coach-corrected-1440");

  // 纠正只在当前会话生效：刷新后建议回来，长期记录与目标计划都未变化。
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeVisible();
  await expect(suggestion.getByText(adviceTitle)).toBeVisible();
  const historyAfter = await (await page.request.get("/api/practice?goal=" + goal.id)).json();
  const prepAfter = await (await page.request.get("/api/preparation?goal=" + goal.id)).json();
  expect(historyAfter).toEqual(historyBefore);
  expect(prepAfter).toEqual(prepBefore);

  // 时间切换：工作台 10/25/40 同步两视图，原计划不被改写。
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("button", { name: "学习工作台" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  const summary = page.getByText(/已选 \d+ 项 · 共 /u);
  await expect(summary).toContainText("已选 1 项 · 共 15 分钟，原计划保持不变");
  await page.getByRole("button", { name: "25 分" }).click();
  await expect(page.getByRole("button", { name: "25 分" })).toHaveAttribute("aria-pressed", "true");
  await expect(coach.getByText("已按 25 分钟试排，仅本次有效")).toBeVisible();
  await expect(summary).toContainText("已选 1 项 · 共 15 分钟");
  await shot(page, "coach-desk-1440");

  await page.getByRole("button", { name: "10 分" }).click();
  await expect(page.getByRole("button", { name: "10 分" })).toHaveAttribute("aria-pressed", "true");
  await expect(summary).toContainText("已选 0 项 · 共 0 分钟");
  await expect(page.getByText("当前没有入选任务。")).toBeVisible();
  await expect(page.getByText("本次暂缓")).toBeVisible();
  await expect(page.getByRole("button", { name: "25 分" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // 回到世界：临时预算在两视图保持一致，且桌面端只渲染当前视图（无双画布）。
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(page.getByRole("button", { name: "沉浸世界" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator("canvas")).toHaveCount((await supportsWebGl(page)) ? 1 : 0);
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("button", { name: "10 分" })).toHaveAttribute("aria-pressed", "true");
  await expect(
    coach.getByText("已按 10 分钟试排，仅本次有效"),
  ).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);

  const historyFinal = await (await page.request.get("/api/practice?goal=" + goal.id)).json();
  const prepFinal = await (await page.request.get("/api/preparation?goal=" + goal.id)).json();
  expect(historyFinal).toEqual(historyBefore);
  expect(prepFinal).toEqual(prepBefore);
  expect(requests).toEqual([]);
});

test("建议与所选任务无关时改用计划理由，保留原有首页入口", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.request.post("/api/auth/sample")).ok()).toBeTruthy();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.getByRole("link", { name: "练 5 题" })).toBeVisible();
  await expect(page.getByRole("link", { name: "长难句拆解" })).toBeVisible();
  await expect(page.getByRole("link", { name: "报名前检查材料" })).toBeVisible();
  await expect(page.getByRole("button", { name: "问备考助手" })).toBeVisible();
  await expect(page.getByText("选择学校").first()).toBeVisible();

  const suggestion = coach.locator("section").filter({ hasText: "小鲸鱼的建议" });
  await expect(suggestion.getByRole("heading", { name: "听力训练" })).toBeVisible();
  await expect(suggestion.getByText("15 分钟 · 今日计划任务，预计 15 分钟")).toBeVisible();
  // 示例错题主题与今日「听力训练」不对应：不把不相关错题挂上，也不显示依据入口。
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toHaveCount(0);
  await expect(suggestion.getByText(/不归为同类|错题/u)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "我的备考航线" })).toBeVisible();
  const supports = await supportsWebGl(page);
  if (supports) {
    await expect(page.locator('[data-testid="voyage-3d-canvas"] canvas')).toHaveAttribute(
      "data-rendered",
      "true",
    );
  }
  await expect(page.locator("canvas")).toHaveCount(supports ? 1 : 0);
  await shot(page, "coach-sample-1440");
});

test("访客与无目标账号保持原首屏，不挂建议桥接", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await expect(page.locator("[data-coach-bridge]")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);

  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.locator("[data-coach-bridge]")).toHaveCount(1);

  await registerAndLogin(page, "nogoal");
  await page.goto("/", { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname === "/welcome") {
    await page.getByRole("button", { name: "先跳过" }).click();
  }
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.getByRole("link", { name: "完成首次设置" })).toBeVisible();
  await expect(page.locator("[data-coach-bridge]")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("有目标但今日无任务时引导查看工作台，不伪造任务或时长", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerAndLogin(page, "notask");
  await createGoal(page, "cet6", 45);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  const suggestion = coach.locator("section").filter({ hasText: "小鲸鱼的建议" });
  await expect(suggestion.getByRole("heading", { name: "本次暂无可开始的任务" })).toBeVisible();
  await expect(suggestion.getByText("可以查看学习工作台，确认任务和可用时间。")).toBeVisible();
  await expect(page.getByRole("link", { name: "开始学习" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toHaveCount(0);
  await suggestion.getByRole("button", { name: "查看工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await expect(page.getByText("当前没有入选任务。")).toBeVisible();
  await expect(page.getByText(/已选 0 项 · 共 0 分钟/u)).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(page.getByRole("button", { name: "沉浸世界" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("跨目标切换后按新目标重新适配，不泄露旧目标任务与建议状态", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { topic } = await seedRelatedAccount(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  const firstKey = await coach.getAttribute("data-coach-bridge");
  expect(firstKey).toMatch(/^[0-9a-f]{16}$/u);
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeVisible();
  await expect(coach.getByText(topic).first()).toBeVisible();

  await page.getByRole("button", { name: "学习工作台" }).click();
  await page.getByRole("button", { name: "40 分" }).click();
  await expect(page.getByRole("button", { name: "40 分" })).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText("已按 40 分钟试排，仅本次有效"),
  ).toBeVisible();

  await createGoal(page, "cet4", 30);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-coach-bridge]")).toBeVisible();
  const secondKey = await page.locator("[data-coach-bridge]").getAttribute("data-coach-bridge");
  expect(secondKey).toMatch(/^[0-9a-f]{16}$/u);
  expect(secondKey).not.toBe(firstKey);
  await expect(page.getByText("大学英语四级").first()).toBeVisible();
  await expect(page.getByText(topic)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toHaveCount(0);
  const suggestion = page
    .locator("[data-coach-bridge] section")
    .filter({ hasText: "小鲸鱼的建议" });
  await expect(suggestion.getByRole("heading", { name: "本次暂无可开始的任务" })).toBeVisible();
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByText(/已按 \d+ 分钟试排，仅本次有效/u)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "40 分" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("button", { name: "25 分" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("键盘可打开依据抽屉并退出，减少动态时保持静止画面", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { topic } = await seedRelatedAccount(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: topic }).first()).toBeVisible();
  if (await supportsWebGl(page)) {
    const canvas = page.locator('[data-testid="voyage-3d-canvas"] canvas');
    await expect(canvas).toHaveAttribute("data-rendered", "true");
    const stillFrame = await canvas.screenshot();
    await page.waitForTimeout(350);
    expect((await canvas.screenshot()).equals(stillFrame)).toBeTruthy();
  }

  const why = page.getByRole("button", { name: "为什么推荐？" });
  await why.focus();
  await expect(why).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "关闭", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.activeElement?.closest("dialog") !== null),
  ).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(why).toBeFocused();

  await why.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("低性能持续低帧时先降分辨率再回退平面，保留阶段与任务", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (frame: number): void => window.clearTimeout(frame);
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.request.post("/api/auth/sample")).ok()).toBeTruthy();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  const voyage = page.getByRole("region", { name: "我的备考航线" });
  const canvas = voyage.getByTestId("voyage-3d-canvas").locator("canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const cssWidth = await canvas.evaluate((element) => element.clientWidth);
  await expect
    .poll(() => canvas.evaluate((element) => (element as HTMLCanvasElement).width), {
      timeout: 6000,
      message: "低帧持续 3 秒后应降低像素比例",
    })
    .toBeLessThanOrEqual(cssWidth);
  await expect(voyage.getByRole("button", { name: "平面", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
    { timeout: 7000 },
  );
  await expect(voyage.getByTestId("voyage-flat-map")).toBeVisible();
  await expect(voyage.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  await expect(page.getByRole("button", { name: "问备考助手" })).toBeVisible();
  await shot(page, "coach-low-fps-flat-1440");
});

test("锁定任务超出可用时间时先提示硬冲突，不静默丢弃或超预算强排", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerAndLogin(page, "locked");
  const goal = await createGoal(page, "cet6", 45);
  let state = (
    (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()) as {
      state: PrepStateBrief;
    }
  ).state;
  const staged = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        stage: { id: randomUUID(), name: "模考冲刺", start: "", end: "" },
        position: 0,
      },
    },
  });
  expect(staged.ok(), await staged.text()).toBeTruthy();
  state = ((await staged.json()) as { state: PrepStateBrief }).state;
  const tasked = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId: state.stages[0]!.id,
          title: "锁定模考",
          date: projectToday(),
          minutes: 20,
          actualMinutes: null,
          doneOn: "",
          resourceId: "",
          locked: true,
        },
      },
    },
  });
  expect(tasked.ok(), await tasked.text()).toBeTruthy();

  await page.goto("/");
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await page.getByRole("button", { name: "10 分" }).click();
  await expect(coach.getByRole("alert")).toContainText(
    "锁定任务合计 20 分钟，超出可用 10 分钟，请增加可用时间或解除部分锁定。",
  );
  await expect(page.getByText(/已选 0 项 · 共 0 分钟/u)).toBeVisible();
  await expect(
    coach.getByText("已锁定，但锁定任务整体存在冲突，需调整可用时间或解锁后安排"),
  ).toBeVisible();
  await expect(coach.getByText("本次暂缓")).toBeVisible();
  await page.getByRole("button", { name: "25 分" }).click();
  await expect(coach.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/已选 1 项 · 共 20 分钟/u)).toBeVisible();
  await expect(page.getByRole("link", { name: "开始：锁定模考" })).toBeVisible();
});

test("手机 390 与 375/768 无横向溢出，工作台隐藏时不留第二个画布", async ({ page }) => {
  const { topic } = await seedRelatedAccount(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const coach = page.locator("[data-coach-bridge]");
  await expect(coach).toBeVisible();
  await expect(page.getByRole("heading", { name: topic }).first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  const supports = await supportsWebGl(page);
  if (supports) {
    await expect(page.locator('[data-testid="voyage-3d-canvas"] canvas')).toHaveAttribute(
      "data-rendered",
      "true",
    );
  }
  await expect(page.locator("canvas")).toHaveCount(supports ? 1 : 0);
  await shot(page, "coach-world-390", { fullPage: true });

  // 手机上仍可找到原有截止入口与建议依据入口。
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeVisible();
  await page.getByRole("button", { name: "为什么推荐？" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("小鲸鱼 · 根据练习记录")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await shot(page, "coach-drawer-390");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "为什么推荐？" })).toBeFocused();

  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.getByRole("heading", { name: "今日安排" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  await expect(page.getByRole("button", { name: "10 分" })).toBeVisible();
  await expect(page.getByRole("button", { name: "40 分" })).toBeVisible();
  await shot(page, "coach-desk-390", { fullPage: true });
  await page.getByRole("button", { name: "沉浸世界" }).click();
  await expect(page.locator("canvas")).toHaveCount((await supportsWebGl(page)) ? 1 : 0);
  await page.getByRole("button", { name: "学习工作台" }).click();
  await expect(page.locator("canvas")).toHaveCount(0);

  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-coach-bridge]")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${width}px 首页不应出现横向溢出`,
    ).toBeTruthy();
  }
});
