import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { resolve } from "node:path";
import * as THREE from "three";

test("首页展示三维备考群岛并保留可访问的平面航线", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const sampleButton = page.getByRole("button", { name: "直接体验（无需注册）" });
  await sampleButton.click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible({
    timeout: 30_000,
  });
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: "退出登录" })).toBeVisible();
  await expect(header.getByRole("link", { name: "注册" })).toHaveCount(0);
  const weakLink = page.getByRole("link", { name: /开始专项/ });
  const taskRow = page.getByRole("list", { name: "阶段任务" }).getByRole("listitem").first();
  const taskGap = await taskRow.evaluate((row) => {
    const [icon, title] = row.children;
    return title!.getBoundingClientRect().left - icon!.getBoundingClientRect().right;
  });
  expect(taskGap).toBeGreaterThan(0);
  expect(taskGap).toBeLessThan(24);
  await page.setViewportSize({ width: 1536, height: 975 });
  await page
    .getByRole("region", { name: "我的备考航线" })
    .locator("canvas[data-rendered], [data-testid=voyage-flat-map]")
    .waitFor();
  await page.screenshot({
    path: "docs/national/review/voyage-3d/home-actions-1536.png",
    animations: "disabled",
  });
  const weakScore = await weakLink.locator("small").innerText();
  const weakScoreParts = weakScore.match(/^(\d+)\/(\d+) 题答对/u);
  expect(weakScoreParts).not.toBeNull();
  expect(Number(weakScoreParts![2])).toBeGreaterThanOrEqual(5);
  expect(Number(weakScoreParts![1]) / Number(weakScoreParts![2])).toBeLessThan(0.75);
  const weakTopic = await weakLink.locator("strong").innerText();
  const weakTarget = new URL((await weakLink.getAttribute("href"))!, "http://localhost");
  expect(weakTarget.searchParams.get("goal")).toBeTruthy();
  expect(weakTarget.searchParams.get("topic")).toBe(weakTopic);
  const history = await (
    await page.request.get(`/api/practice?goal=${weakTarget.searchParams.get("goal")}`)
  ).json();
  const dueMistakes = history.mistakes.filter(
    (mistake: { mastered: boolean; nextReviewAt: number }) =>
      !mistake.mastered && mistake.nextReviewAt <= Date.now(),
  );
  expect(dueMistakes.length).toBeGreaterThanOrEqual(2);
  for (const mistake of dueMistakes.slice(0, dueMistakes.length - 2)) {
    const response = await page.request.post("/api/practice?action=mastery", {
      data: { id: mistake.id, mastered: true },
    });
    expect(response.ok()).toBeTruthy();
  }
  await page.reload();
  const reviewLink = page.getByRole("link", { name: /2 道错题待复习/ });
  await expect(reviewLink).toBeVisible();
  const reviewTarget = new URL((await reviewLink.getAttribute("href"))!, "http://localhost");
  expect(reviewTarget.searchParams.get("goal")).toBe(weakTarget.searchParams.get("goal"));
  expect(reviewTarget.searchParams.get("due")).toBe("1");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileMarkers = page.getByLabel("学习与截止入口");
  await expect(mobileMarkers.getByRole("link", { name: /薄弱项/ })).toBeVisible();
  await expect(mobileMarkers.getByRole("link", { name: /最近截止/ })).toHaveCount(0);
  await expect(mobileMarkers.getByRole("link", { name: /待复习 · 2/ })).toBeVisible();
  await mobileMarkers.getByRole("link", { name: /待复习 · 2/ }).click();
  await expect(page).toHaveURL(/\/practice\?[^#]*due=1/u);
  for (const mistake of dueMistakes.slice(-2)) {
    const response = await page.request.post("/api/practice?action=mastery", {
      data: { id: mistake.id, mastered: true },
    });
    expect(response.ok()).toBeTruthy();
  }
  await page.goBack();
  await page.reload();
  await expect(page.getByRole("link", { name: /道错题待复习/ })).toHaveCount(0);
  await expect(page.getByLabel("学习与截止入口").getByRole("link", { name: /待复习/ })).toHaveCount(
    0,
  );
  const voyage = page.getByRole("region", { name: "我的备考航线" });
  await expect(voyage).toBeVisible();
  await expect(voyage.getByRole("button", { name: "立体" })).toBeVisible();
  await expect(voyage.getByRole("button", { name: "平面" })).toBeVisible();
  await expect(
    voyage.getByRole("list", { name: "备考阶段" }).getByRole("button").first(),
  ).toBeVisible();
  const canvas = voyage.getByTestId("voyage-3d-canvas").locator("canvas");
  const supportsWebGL = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  });
  if (supportsWebGL) {
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute("data-rendered", "true");
    expect(
      await canvas.evaluate((element) => (element as HTMLCanvasElement).width),
    ).toBeGreaterThan(100);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(100);
    const stillFrameA = await canvas.screenshot();
    await page.waitForTimeout(500);
    const stillFrameB = await canvas.screenshot();
    expect(stillFrameA.equals(stillFrameB)).toBeTruthy();
  } else {
    await expect(voyage.getByRole("button", { name: "平面" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }

  const assistantTrigger = page.getByRole("button", { name: "打开考试学习AI助手" });
  await assistantTrigger.click();
  const assistantDialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await expect(assistantDialog).toBeVisible();
  await expect(voyage.getByText("本周", { exact: true })).toBeVisible();
  await expect(assistantTrigger).not.toBeVisible();
  await expect(assistantDialog.locator(".assistant-mascot")).toHaveAttribute("width", "56");
  await assistantDialog.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(assistantTrigger).toBeVisible();
  await expect(voyage.getByText("本周", { exact: true })).toHaveCount(0);

  const campus = await (await page.request.get("/api/campus")).json();
  const campusResponse = await page.request.post("/api/campus", {
    data: {
      action: "preferences",
      expectedRevision: campus.state.revision,
      preferences: { schoolId: "sspu", department: "", grade: "", interests: [] },
    },
  });
  expect(campusResponse.ok()).toBeTruthy();
  await page.reload();
  const campusPort = page.locator('details[class*="campusPort"]');
  await expect(campusPort.locator("summary")).toContainText("上海第二工业大学");
  await campusPort.locator("summary").click();
  await expect(campusPort.locator("strong")).toHaveText("上海第二工业大学");
  await expect(page.getByTestId("voyage-3d-canvas").locator("canvas")).toHaveAttribute(
    "data-rendered",
    "true",
  );
  let shanghaiTechScene = await page.getByTestId("voyage-3d-canvas").locator("canvas").screenshot();
  await campusPort.locator("summary").click();
  await page.screenshot({
    path: "docs/national/review/voyage-3d/home-sspu-1440.png",
    animations: "disabled",
  });

  const selectCampus = async (schoolId: string): Promise<void> => {
    const current = await (await page.request.get("/api/campus")).json();
    const response = await page.request.post("/api/campus", {
      data: {
        action: "preferences",
        expectedRevision: current.state.revision,
        preferences: { schoolId, department: "", grade: "", interests: [] },
      },
    });
    expect(response.ok()).toBeTruthy();
    const { notices } = await response.json();
    await page.reload();
    const campusCanvas = page.getByTestId("voyage-3d-canvas").locator("canvas");
    await expect(campusCanvas).toHaveAttribute("data-rendered", "true");
    const sceneFrame = await campusCanvas.screenshot();
    if (schoolId === "sspu") {
      shanghaiTechScene = sceneFrame;
    } else if (schoolId) {
      expect(shanghaiTechScene).toBeTruthy();
      expect(sceneFrame.equals(shanghaiTechScene!)).toBe(false);
    } else if (shanghaiTechScene) {
      expect(sceneFrame.equals(shanghaiTechScene)).toBe(false);
    }
    const port = page.locator('details[class*="campusPort"]');
    if (schoolId) {
      await port.locator("summary").click();
      const noticeLinks = port.locator("ul li a");
      await expect(noticeLinks).toHaveCount(Math.min(3, notices.length));
      for (const [index, notice] of notices.slice(0, 3).entries()) {
        await expect(noticeLinks.nth(index)).toContainText(notice.title);
        await expect(noticeLinks.nth(index)).toContainText(notice.publishedAt.slice(0, 10));
        await expect(noticeLinks.nth(index)).toHaveAttribute("href", "/campus");
      }
      await port.locator("summary").click();
    } else {
      await port.locator("summary").click();
      await expect(port.getByText("选择学校后，可以在港口查看本校通知。")).toBeVisible();
      await expect(port.locator("ul li")).toHaveCount(0);
      await port.locator("summary").click();
    }
  };
  await selectCampus("moe-4111010001");
  await expect(page.locator('details[class*="campusPort"] summary')).toContainText("北京大学");
  await selectCampus("");
  await expect(page.locator('details[class*="campusPort"] summary')).toContainText("选择学校");
  await selectCampus("sspu");

  for (const width of [375, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const school = campusPort.locator("summary");
    const switcher = voyage.getByRole("group", { name: "航线显示方式" });
    const schoolBox = await school.boundingBox();
    const switcherBox = await switcher.boundingBox();
    expect(schoolBox).not.toBeNull();
    expect(switcherBox).not.toBeNull();
    expect(schoolBox!.x + schoolBox!.width).toBeLessThan(switcherBox!.x);
    expect(Math.abs(schoolBox!.y - switcherBox!.y)).toBeLessThan(5);
    expect(
      await school.evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft)),
    ).toBeGreaterThanOrEqual(8);
    for (const button of await switcher.getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    if (width === 375) {
      await voyage.evaluate((element) => element.scrollIntoView({ block: "start" }));
      await page.screenshot({
        path: "docs/national/review/voyage-3d/home-actions-375.png",
        animations: "disabled",
      });
    }
  }

  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "docs/national/review/voyage-3d/home-1440.png",
    animations: "disabled",
  });
  await voyage.getByRole("button", { name: "平面" }).click();
  await expect(voyage.getByTestId("voyage-flat-map")).toBeVisible();
  await page.screenshot({
    path: "docs/national/review/voyage-3d/home-flat-1440.png",
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "docs/national/review/voyage-3d/home-390.png",
    fullPage: true,
    animations: "disabled",
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: /全景/ }).click();
  const fullVoyage = page.getByRole("region", { name: "备考航线" });
  await expect(fullVoyage).toBeVisible();
  const secondStage = fullVoyage.getByRole("list", { name: "备考阶段" }).getByRole("button").nth(1);
  if (await secondStage.count()) {
    await secondStage.click();
    await expect(secondStage).toHaveAttribute("aria-pressed", "true");
  }
  await page.screenshot({
    path: "docs/national/review/voyage-3d/full-voyage-1440.png",
    fullPage: true,
    animations: "disabled",
  });
  if (supportsWebGL) {
    await fullVoyage
      .getByTestId("voyage-3d-canvas")
      .locator("canvas")
      .dispatchEvent("webglcontextlost", { cancelable: true });
    await expect(fullVoyage.getByTestId("voyage-flat-map")).toBeVisible();
    await expect(fullVoyage.getByRole("button", { name: "平面" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(secondStage).toHaveAttribute("aria-pressed", "true");
    await fullVoyage.getByRole("button", { name: "立体" }).click();
    await expect(fullVoyage.getByTestId("voyage-3d-canvas").locator("canvas")).toHaveAttribute(
      "data-rendered",
      "true",
    );
    await expect(secondStage).toHaveAttribute("aria-pressed", "true");
  }
});

test("T4 手机端展示有效的报名截止入口并跳转至来源公告", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();

  const now = Date.now();
  const deadline = new Date(now + 5 * 86400000).toISOString().slice(0, 10);
  const year = Number(deadline.slice(0, 4));
  const sourceId = randomUUID();
  const noticeId = randomUUID();
  const content = {
    title: "合成报名截止入口验收公告",
    category: "cet4",
    region: "全国",
    edition: `${year}年合成测试考期`,
    year,
    stage: "招考报名",
    organizer: "合成测试组织方",
    publishedAt: new Date(now).toISOString().slice(0, 10),
    text: `合成数据：报名截止日期为${deadline}。`,
    textScope: "全文",
    summary: "仅用于手机截止入口的合成验收。",
    audience: "合成测试账号",
    timeline: [{ label: "报名截止", value: deadline, quote: `报名截止日期为${deadline}。` }],
    attachments: [],
    disposition: "正常",
  };
  const databasePath = resolve(
    process.cwd(),
    process.env.REVIEW_DATA_DIR ?? ".local-data/platform-e2e",
    "platform.sqlite",
  );
  const db = new Database(databasePath);
  try {
    db.prepare("INSERT INTO exam_sources(id,name,url,category,region) VALUES (?,?,?,?,?)").run(
      sourceId,
      "合成手机截止测试来源",
      `https://synthetic-${sourceId}.example.test/`,
      "cet4",
      "全国",
    );
    db.prepare(
      "INSERT INTO exam_notices(id,source_id,canonical_url,status,published_version,created_at) VALUES (?,?,?,'published',1,?)",
    ).run(
      noticeId,
      sourceId,
      `https://synthetic-${sourceId}.example.test/deadline`,
      new Date(now).toISOString(),
    );
    const payload = JSON.stringify(content);
    const digest = createHash("sha256").update(payload).digest("hex");
    db.prepare(
      "INSERT INTO exam_notice_versions(notice_id,version,payload,digest,actor,created_at) VALUES (?,1,?,?,?,?)",
    ).run(noticeId, payload, digest, "synthetic-e2e", new Date(now).toISOString());
  } finally {
    db.close();
  }

  const goalResponse = await page.request.post("/api/goals", {
    data: {
      goal: {
        category: "cet4",
        region: "全国",
        edition: content.edition,
        noticeId,
        minutesPerDay: 30,
      },
    },
  });
  expect(goalResponse.ok(), await goalResponse.text()).toBeTruthy();
  const { goal } = await goalResponse.json();
  const { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const stageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: randomUUID(), name: "手机截止入口验收阶段", start: "", end: "" },
      },
    },
  });
  expect(stageResponse.ok()).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const deadlineLink = page.locator('[aria-label="学习与截止入口"]').getByRole("link", {
    name: new RegExp(`最近截止.*报名截止.*${deadline.slice(5)}`),
  });
  await expect(deadlineLink).toBeVisible();
  await expect(deadlineLink).toContainText("报名截止");
  expect(await deadlineLink.getAttribute("href")).toContain(`/me/schedule?goal=${goal.id}`);
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/voyage-3d/t4-mobile-deadline-390.png",
    animations: "disabled",
  });
  await deadlineLink.focus();
  await expect(deadlineLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/me/schedule\\?goal=${goal.id}$`));
  await expect(page.getByRole("heading", { name: "我的日程" })).toBeVisible();
  await expect(page.getByRole("heading", { name: content.title })).toBeVisible();
  expect((await page.request.post("/api/auth/reset-sample", { data: {} })).ok()).toBeTruthy();
  const cleanupDb = new Database(databasePath);
  try {
    cleanupDb.prepare("DELETE FROM exam_notice_versions WHERE notice_id=?").run(noticeId);
    cleanupDb.prepare("DELETE FROM exam_notices WHERE id=?").run(noticeId);
    cleanupDb.prepare("DELETE FROM exam_sources WHERE id=?").run(sourceId);
  } finally {
    cleanupDb.close();
  }
});

test("航线覆盖访客、无目标、无阶段、空阶段和全部完成状态", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.goto("/me/voyage");
  await expect(page).toHaveURL(/\/login\?/u);

  const account = {
    username: "voyage_states_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: account })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: account })).ok()).toBeTruthy();
  await page.goto("/me/voyage");
  await expect(page.getByText("添加考试目标后，航线会根据你的计划和学习记录生成。")).toBeVisible();

  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const voyageUrl = `/me/voyage?goal=${goal.id}`;
  await page.goto(voyageUrl);
  const voyage = page.getByRole("region", { name: "备考航线" });
  await expect(voyage.getByText("先建立备考阶段，航线就会从这里出发。")).toBeVisible();
  await expect(voyage.locator("canvas")).toHaveCount(0);

  let { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const stageId = randomUUID();
  const addStage = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: stageId, name: "基础阶段", start: "", end: "" },
      },
    },
  });
  expect(addStage.ok()).toBeTruthy();
  ({ state } = await addStage.json());
  await page.reload();
  await expect(voyage.getByText("这个阶段还没有安排任务。")).toBeVisible();

  const addCompletedTask = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId,
          title: "完成模拟练习",
          date: "2026-12-13",
          minutes: 30,
          actualMinutes: 30,
          doneOn: "2026-12-13",
          resourceId: "",
          locked: false,
        },
      },
    },
  });
  expect(addCompletedTask.ok()).toBeTruthy();
  await page.reload();
  await expect(voyage.getByRole("list", { name: "备考阶段" })).toContainText("1/1");
  await expect(voyage.getByText("当前备考阶段 已完成")).toBeVisible();
});

test("昼夜海景在清晨、白天、傍晚和夜间切换", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 12, 4, 59) });
  await page.request.post("/api/auth/sample");
  const sampleGoal = (await (await page.request.get("/api/goals")).json()).goals[0];
  const initialPreparation = (
    await (await page.request.get(`/api/preparation?goal=${sampleGoal.id}`)).json()
  ).state;
  await page.goto("/");
  const voyage = page.getByRole("region", { name: "我的备考航线" });
  const scene = voyage.getByTestId("voyage-3d-canvas");
  await expect(voyage).toBeVisible();
  await expect(scene).toHaveAttribute("data-phase", "night");
  const canvas = scene.locator("canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await canvas.screenshot({ path: "docs/national/review/voyage-3d/day-0459.png" });
  const stageList = voyage.getByRole("list", { name: "备考阶段" });
  const stagesBeforeDawn = await stageList.innerText();
  await page.setViewportSize({ width: 390, height: 844 });
  const deadlineMarkers = page.getByLabel("学习与截止入口");
  const deadlineBeforeDawn = (await deadlineMarkers.innerText()).replace(/\s+/gu, " ").trim();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.fastForward(60_000);
  await expect(scene).toHaveAttribute("data-phase", "dawn");
  expect((await stageList.innerText()).replace(/\s+/gu, " ").trim()).toBe(
    stagesBeforeDawn.replace(/\s+/gu, " ").trim(),
  );
  const preparationAfterDawn = (
    await (await page.request.get(`/api/preparation?goal=${sampleGoal.id}`)).json()
  ).state;
  expect(preparationAfterDawn.stages).toEqual(initialPreparation.stages);
  expect(
    preparationAfterDawn.tasks.map((task: { id: string; title: string; date: string }) => [
      task.id,
      task.title,
      task.date,
    ]),
  ).toEqual(
    initialPreparation.tasks.map((task: { id: string; title: string; date: string }) => [
      task.id,
      task.title,
      task.date,
    ]),
  );

  for (const checkpoint of [
    { hour: 5, minute: 0, phase: "dawn", name: "0500" },
    { hour: 8, minute: 0, phase: "day", name: "0800" },
    { hour: 17, minute: 0, phase: "sunset", name: "1700" },
    { hour: 19, minute: 0, phase: "night", name: "1900" },
  ]) {
    await page.clock.setFixedTime(new Date(2026, 11, 12, checkpoint.hour, checkpoint.minute));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(scene).toHaveAttribute("data-phase", checkpoint.phase);
    await expect(canvas).toHaveAttribute("data-rendered", "true");
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await deadlineMarkers.innerText()).replace(/\s+/gu, " ").trim()).toBe(
      deadlineBeforeDawn,
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await stageList.innerText()).replace(/\s+/gu, " ").trim()).toBe(
      stagesBeforeDawn.replace(/\s+/gu, " ").trim(),
    );
    await page.waitForTimeout(120);
    await canvas.screenshot({
      path: `docs/national/review/voyage-3d/day-${checkpoint.name}.png`,
    });
  }
});

test("助手请求等待与失败时鲸鱼显示对应状态", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
  const dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await expect(dialog).toBeVisible();
  let assistantPosts = 0;
  await page.route("**/api/assistant", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    assistantPosts++;
    if (assistantPosts > 1) {
      const answer = {
        answer: "重试成功",
        kind: "学习建议",
        mode: "mock",
        citations: [],
        conversationId: null,
        warning: "",
        agentSteps: [],
      };
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream; charset=utf-8",
        body: `data: ${JSON.stringify({ type: "done", answer })}\n\n`,
      });
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({ status: 503, json: { error: "合成服务错误" } });
  });
  await dialog.getByLabel("你的问题").fill("帮我制定本周阅读计划");
  await dialog.getByRole("button", { name: "发送" }).click();
  await expect(dialog.locator(".assistant-mascot")).toHaveAttribute("data-mood", "thinking");
  await expect(dialog.locator(".assistant-mascot")).toHaveAttribute("data-mood", "error");
  await expect(dialog.getByText("合成服务错误")).toBeVisible();
  const mascotMotion = await dialog
    .locator(".assistant-mascot")
    .evaluate((element) =>
      [element, ...element.querySelectorAll("*")].map(
        (node) => getComputedStyle(node).animationName,
      ),
    );
  expect(mascotMotion.every((name) => name === "none")).toBeTruthy();
  await dialog.getByRole("button", { name: "发送" }).click();
  await expect(dialog.getByText("重试成功", { exact: true })).toBeVisible();
  expect(assistantPosts).toBe(2);
});

test("助手检索和规划事件驱动鲸鱼状态，开合面板不重复提问", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "打开考试学习AI助手" });
  await trigger.click();
  let dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await dialog.getByLabel("你的问题").fill("尚未发送的草稿");
  await page.evaluate(() => {
    const originalFetch = window.fetch.bind(window);
    document.documentElement.dataset.assistantPostCount = "0";
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/assistant") && init?.method === "POST") {
        const count = Number(document.documentElement.dataset.assistantPostCount ?? "0");
        document.documentElement.dataset.assistantPostCount = String(count + 1);
      }
      return originalFetch(input, init);
    };
  });
  for (let count = 0; count < 3; count++) {
    await dialog.getByRole("button", { name: "关闭", exact: true }).click();
    await trigger.click();
    dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("你的问题")).toHaveValue("尚未发送的草稿");
  }
  await page.evaluate(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.endsWith("/api/assistant") || init?.method !== "POST")
        return originalFetch(input, init);
      const count = Number(document.documentElement.dataset.assistantPostCount ?? "0");
      document.documentElement.dataset.assistantPostCount = String(count + 1);
      const encoder = new TextEncoder();
      const answer = {
        answer: "本周计划已整理。",
        kind: "学习建议",
        mode: "mock",
        citations: [],
        conversationId: null,
        warning: "",
        agentSteps: [],
      };
      const events = [
        { type: "waiting" },
        {
          type: "step",
          running: true,
          step: {
            name: "searchResources",
            label: "查找学习资料",
            kind: "read",
            elapsedMs: 0,
            summary: "",
            failed: false,
          },
        },
        {
          type: "step",
          running: false,
          step: {
            name: "searchResources",
            label: "查找学习资料",
            kind: "read",
            elapsedMs: 12,
            summary: "已找到相关资料",
            failed: false,
          },
        },
        {
          type: "step",
          running: true,
          step: {
            name: "buildStudyPlan",
            label: "安排学习计划",
            kind: "proposal",
            elapsedMs: 0,
            summary: "",
            failed: false,
          },
        },
        {
          type: "step",
          running: false,
          step: {
            name: "buildStudyPlan",
            label: "安排学习计划",
            kind: "proposal",
            elapsedMs: 15,
            summary: "计划已准备",
            failed: false,
          },
        },
        { type: "done", answer },
      ];
      return new Response(
        new ReadableStream({
          start(controller) {
            void (async () => {
              for (const [index, event] of events.entries()) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
                if (index < events.length - 1)
                  await new Promise((resolve) => setTimeout(resolve, 900));
              }
              controller.close();
            })();
          },
        }),
        { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
      );
    };
  });
  await dialog.getByLabel("你的问题").fill("帮我整理本周学习计划");
  await dialog.getByRole("button", { name: "发送" }).click();
  await expect(dialog.locator(".assistant-mascot")).toHaveAttribute("data-mood", "reading");
  await expect(dialog.locator(".assistant-mascot")).toHaveAttribute("data-mood", "planning");
  await expect(dialog.getByText("本周计划已整理。", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-assistant-post-count", "1");
});

test("确认学习计划后把新任务保存到日期所属阶段", async ({ request }) => {
  const user = {
    username: "voyage_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let { state } = await (await request.get("/api/preparation?goal=" + goal.id)).json();
  const firstStageId = randomUUID();
  const datedStageId = randomUUID();
  for (const [position, stage] of [
    {
      id: firstStageId,
      name: "已结束阶段",
      start: "2000-01-01",
      end: "2000-12-31",
    },
    {
      id: datedStageId,
      name: "当前阶段",
      start: "2001-01-01",
      end: "2099-12-31",
    },
  ].entries()) {
    const response = await request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: { action: "stage", stage, position },
      },
    });
    expect(response.ok()).toBeTruthy();
    ({ state } = await response.json());
  }
  const answer = await (
    await request.post("/api/assistant", {
      data: {
        question: "制定本周学习计划",
        goalId: goal.id,
        useContext: true,
        learning: true,
        planning: true,
        requestId: randomUUID(),
      },
    })
  ).json();
  expect(answer.planCard).toBeTruthy();
  const confirmation = await request.post("/api/assistant/confirm", {
    data: { ...answer.planCard, selected: [0] },
  });
  expect(confirmation.ok()).toBeTruthy();
  const saved = await (await request.get("/api/preparation?goal=" + goal.id)).json();
  expect(saved.state.tasks.length).toBeGreaterThan(0);
  expect(saved.state.tasks[0].stageId).toBe(datedStageId);
  expect(saved.state.tasks[0].stageId).not.toBe(firstStageId);
  await request.delete("/api/goals", { data: { id: goal.id } });
});

test("从助手卡片点再想想后学习任务保持不变", async ({ page }) => {
  const user = {
    username: "voyage_plan_dismiss_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let state = (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).state;
  const stageId = randomUUID();
  const stageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: stageId, name: "固定复习阶段", start: "", end: "" },
      },
    },
  });
  expect(stageResponse.ok()).toBeTruthy();
  state = (await stageResponse.json()).state;
  const taskResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId,
          title: "复习核心题型",
          date: "",
          minutes: 30,
          actualMinutes: null,
          doneOn: "",
          resourceId: "",
          locked: false,
        },
      },
    },
  });
  expect(taskResponse.ok()).toBeTruthy();
  await page.goto("/");
  const readTasks = async (): Promise<unknown> =>
    (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).state.tasks;
  const before = await readTasks();
  await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
  const dialog = page.getByRole("dialog", { name: "考试学习AI助手" });
  await dialog.getByText("回答设置", { exact: true }).click();
  await dialog.getByRole("combobox", { name: "考试目标", exact: true }).selectOption(goal.id);
  await dialog.getByLabel("本次使用所选目标的考试、地区、考期").check();
  await dialog.getByLabel("你的问题").fill("请帮我安排本周复习计划");
  await dialog.getByRole("button", { name: "发送" }).click();
  const card = dialog.getByRole("group", { name: "本周学习计划" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "再想想" }).click();
  await expect(card.getByText("已跳过这份计划。")).toBeVisible();
  expect(await readTasks()).toEqual(before);
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("1至13阶段航线完整入镜并可展开选择第十二和第十三阶段", async ({ page }) => {
  const user = {
    username: "voyage_many_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let { state } = await (await page.request.get("/api/preparation?goal=" + goal.id)).json();
  for (let position = 0; position < 13; position++) {
    const response = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "stage",
          position,
          stage: {
            id: randomUUID(),
            name: `阶段 ${position + 1}`,
            start: "",
            end: "",
          },
        },
      },
    });
    expect(response.ok()).toBeTruthy();
    ({ state } = await response.json());
    const count = position + 1;
    if ([1, 2, 5, 6, 12, 13].includes(count)) {
      await page.goto(`/me/voyage?goal=${goal.id}`);
      const stageList = page.getByRole("list", { name: "备考阶段" });
      await expect(stageList.getByRole("button")).toHaveCount(count > 12 ? 12 : count);
      const sceneCanvas = page.getByTestId("voyage-3d-canvas").locator("canvas");
      await expect(sceneCanvas).toHaveAttribute("data-rendered", "true");
      await mkdir("docs/national/review/voyage-3d", { recursive: true });
      await sceneCanvas.screenshot({
        path: `docs/national/review/voyage-3d/stages-${count}-1440.png`,
      });
    }
  }

  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  await expect(voyage).toBeVisible();
  await voyage.getByRole("list", { name: "备考阶段" }).getByRole("button").last().click();
  await voyage.getByRole("button", { name: "展开后续阶段（2）" }).click();
  const finalStage = voyage.getByRole("button", { name: /阶段 13/ });
  await expect(finalStage).toBeVisible();
  await finalStage.click();
  await expect(finalStage).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByRole("heading", { name: "后续阶段 · 阶段 13" })).toBeVisible();
});

test("T11 点击立体岛屿、切换平面后仍保留阶段和任务选择", async ({ page }) => {
  const user = {
    username: "voyage_interaction_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const today = new Date().toISOString().slice(0, 10);
  let { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const firstStageId = randomUUID();
  const secondStageId = randomUUID();
  for (const [position, stage] of [
    {
      id: firstStageId,
      name: "阶段一：基础",
      start: "",
      end: "",
    },
    {
      id: secondStageId,
      name: "阶段二：强化",
      start: "",
      end: "",
    },
  ].entries()) {
    const response = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: { action: "stage", stage, position },
      },
    });
    expect(response.ok()).toBeTruthy();
    ({ state } = await response.json());
  }
  for (const [stageId, title] of [
    [firstStageId, "阶段一待复习任务"],
    [secondStageId, "阶段二专项训练任务"],
  ]) {
    const response = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "task",
          task: {
            id: randomUUID(),
            stageId,
            title,
            date: today,
            minutes: 20,
            actualMinutes: null,
            doneOn: "",
            resourceId: "",
            locked: false,
          },
        },
      },
    });
    expect(response.ok()).toBeTruthy();
    ({ state } = await response.json());
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  const stages = voyage.getByRole("list", { name: "备考阶段" });
  const first = stages.getByRole("button", { name: /阶段一：基础/ });
  const second = stages.getByRole("button", { name: /阶段二：强化/ });
  await expect(first).toHaveAttribute("aria-pressed", "true");
  const canvasHost = voyage.getByTestId("voyage-3d-canvas");
  const canvas = canvasHost.locator("canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width * 0.65, box!.y + box!.height * 0.68);
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByText("阶段二专项训练任务", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await voyage.getByRole("button", { name: "平面" }).click();
  await expect(voyage.getByTestId("voyage-flat-map")).toBeVisible();
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByText("阶段二专项训练任务", { exact: true })).toBeVisible();
  await voyage.getByRole("button", { name: "立体" }).click();
  const restoredCanvas = voyage.getByTestId("voyage-3d-canvas").locator("canvas");
  await expect(restoredCanvas).toHaveAttribute("data-rendered", "true");
  await expect(second).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByText("阶段二专项训练任务", { exact: true })).toBeVisible();
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await restoredCanvas.screenshot({
    path: "docs/national/review/voyage-3d/t11-selected-island-1440.png",
  });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("T12 WebGL 不可用时自动回退平面并保留阶段和任务", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      contextId: string,
      ...args: unknown[]
    ) {
      if (contextId === "webgl" || contextId === "webgl2" || contextId === "experimental-webgl") {
        return null;
      }
      return Reflect.apply(getContext, this, [contextId, ...args]) as RenderingContext | null;
    } as typeof getContext;
  });
  const user = {
    username: "voyage_no_webgl_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const stageId = randomUUID();
  const response = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: stageId, name: "平面保障阶段", start: "", end: "" },
      },
    },
  });
  expect(response.ok()).toBeTruthy();

  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  const flatButton = voyage.getByRole("button", { name: "平面", exact: true });
  await expect(flatButton).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByTestId("voyage-flat-map")).toBeVisible();
  const stage = voyage.getByRole("list", { name: "备考阶段" }).getByRole("button").first();
  await expect(stage).toHaveAttribute("aria-pressed", "true");
  await expect(voyage.getByRole("heading", { name: "平面保障阶段" })).toBeVisible();
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/voyage-3d/t12-webgl-unavailable-1440.png",
    animations: "disabled",
  });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("T12 三维场景代码加载超过4秒后回退平面且保留选择", async ({ page }) => {
  await page.route("**/static/chunks/5503.*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });
  const user = {
    username: "voyage_load_timeout_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const stageName = "三维超时回退阶段";
  const response = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: randomUUID(), name: stageName, start: "", end: "" },
      },
    },
  });
  expect(response.ok()).toBeTruthy();

  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  const flatButton = voyage.getByRole("button", { name: "平面", exact: true });
  await expect(flatButton).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });
  await expect(voyage.getByTestId("voyage-flat-map")).toBeVisible();
  await expect(voyage.getByRole("heading", { name: stageName })).toBeVisible();
  await expect(voyage.locator("canvas")).toHaveCount(0);
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/voyage-3d/t12-load-timeout-flat-1440.png",
    animations: "disabled",
  });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("T12 持续低帧时先降画布分辨率再回退平面并保留选择", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      window.setTimeout(() => callback(performance.now()), 50);
    window.cancelAnimationFrame = (frame: number): void => window.clearTimeout(frame);
  });
  const user = {
    username: "voyage_low_fps_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  const { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const response = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: randomUUID(), name: "低帧回退阶段", start: "", end: "" },
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  const canvas = voyage.getByTestId("voyage-3d-canvas").locator("canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const initialCanvasWidth = await canvas.evaluate(
    (element) => (element as HTMLCanvasElement).width,
  );
  const cssWidth = await canvas.evaluate((element) => element.clientWidth);
  expect(initialCanvasWidth).toBeGreaterThan(cssWidth);
  await expect
    .poll(() => canvas.evaluate((element) => (element as HTMLCanvasElement).width), {
      timeout: 6000,
      message: "低帧持续3秒后应降低像素比例",
    })
    .toBeLessThanOrEqual(cssWidth);
  await expect(voyage.getByRole("button", { name: "平面", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
    { timeout: 7000 },
  );
  await expect(voyage.getByRole("heading", { name: "低帧回退阶段" })).toBeVisible();
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await page.screenshot({
    path: "docs/national/review/voyage-3d/t12-low-fps-flat-1440.png",
    animations: "disabled",
  });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("T12 场景离屏时暂停动画，回到视口后恢复，卸载后停止", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  const canvas = page.getByTestId("voyage-3d-canvas").locator("canvas");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const host = page.getByTestId("voyage-3d-canvas");
  await expect(host).toHaveAttribute("data-animation-state", "running");
  await host.evaluate((element) => {
    (element as HTMLElement).style.display = "none";
  });
  await expect(host).toHaveAttribute("data-animation-state", "paused");

  await host.evaluate((element) => {
    (element as HTMLElement).style.display = "";
  });
  await expect(host).toHaveAttribute("data-animation-state", "running");
  await page.goto("/me/preparation");
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("T13 键盘和减少动态效果可操作，往返页面五次不残留画布", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const user = {
    username: "voyage_keyboard_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  for (const name of ["键盘验收阶段", "键盘第二阶段"]) {
    const response = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "stage",
          position: state.stages.length,
          stage: { id: randomUUID(), name, start: "", end: "" },
        },
      },
    });
    expect(response.ok()).toBeTruthy();
    ({ state } = await response.json());
  }
  const voyageUrl = `/me/voyage?goal=${goal.id}`;

  for (let cycle = 0; cycle < 5; cycle++) {
    await page.goto(voyageUrl);
    const voyage = page.getByRole("region", { name: "备考航线" });
    const canvas = voyage.getByTestId("voyage-3d-canvas").locator("canvas");
    await expect(canvas).toHaveAttribute("data-rendered", "true");
    const stillFrame = await canvas.screenshot();
    await page.waitForTimeout(350);
    expect((await canvas.screenshot()).equals(stillFrame)).toBeTruthy();
    const flatButton = voyage.getByRole("button", { name: "平面", exact: true });
    await flatButton.focus();
    await expect(flatButton).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(flatButton).toHaveAttribute("aria-pressed", "true");
    const stage = voyage.getByRole("list", { name: "备考阶段" }).getByRole("button").first();
    await stage.focus();
    await expect(stage).toBeFocused();
    await page.keyboard.press("Space");
    await expect(stage).toHaveAttribute("aria-pressed", "true");
    await expect(voyage.getByRole("heading", { name: "键盘验收阶段" })).toBeVisible();
    await page.keyboard.press("Tab");
    const nextStage = voyage
      .getByRole("list", { name: "备考阶段" })
      .getByRole("button", { name: /键盘第二阶段/u });
    await expect(nextStage).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(nextStage).toHaveAttribute("aria-pressed", "true");
    await expect(voyage.getByRole("heading", { name: "键盘第二阶段" })).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(stage).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(stage).toHaveAttribute("aria-pressed", "true");
    await expect(voyage.getByRole("heading", { name: "键盘验收阶段" })).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);

    await page.goto(`/me/preparation?goal=${goal.id}`);
    await expect(page.locator("canvas")).toHaveCount(0);
  }
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("T14 切换账号和目标保持数据隔离，切换航线显示不调用助手", async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const firstUser = {
    username: "voyage_account_a_" + suffix,
    password: "Synthetic-voyage-2026!",
  };
  const secondUser = {
    username: "voyage_account_b_" + suffix,
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: firstUser })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: firstUser })).ok()).toBeTruthy();
  const firstGoal = (
    await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
      })
    ).json()
  ).goal;
  const firstState = (
    await (await page.request.get(`/api/preparation?goal=${firstGoal.id}`)).json()
  ).state;
  const firstStageId = randomUUID();
  const firstStageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: firstGoal.id,
      expectedRevision: firstState.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: firstStageId, name: "账号甲的阶段", start: "", end: "" },
      },
    },
  });
  expect(firstStageResponse.ok()).toBeTruthy();
  const firstOtherGoal = (
    await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "ncre", region: "全国", minutesPerDay: 45 } },
      })
    ).json()
  ).goal;
  const firstOtherInitial = (
    await (await page.request.get(`/api/preparation?goal=${firstOtherGoal.id}`)).json()
  ).state;
  const firstOtherStageId = randomUUID();
  const firstOtherStageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: firstOtherGoal.id,
      expectedRevision: firstOtherInitial.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: firstOtherStageId, name: "账号甲的第二目标阶段", start: "", end: "" },
      },
    },
  });
  expect(firstOtherStageResponse.ok()).toBeTruthy();
  const firstOtherStageState = (await firstOtherStageResponse.json()).state;

  await page.goto(`/me/voyage?goal=${firstGoal.id}`);
  await expect(page.getByRole("heading", { name: "账号甲的阶段" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "账号甲的第二目标阶段" })).toHaveCount(0);
  await page.goto(`/me/voyage?goal=${firstOtherGoal.id}`);
  await expect(page.getByRole("heading", { name: "账号甲的第二目标阶段" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "账号甲的阶段" })).toHaveCount(0);

  expect((await page.request.post("/api/auth/logout", { data: {} })).ok()).toBeTruthy();
  expect((await page.request.post("/api/auth/register", { data: secondUser })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: secondUser })).ok()).toBeTruthy();
  const secondGoal = (
    await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "cet4", region: "全国", minutesPerDay: 45 } },
      })
    ).json()
  ).goal;
  let secondState = (
    await (await page.request.get(`/api/preparation?goal=${secondGoal.id}`)).json()
  ).state;
  const secondStageId = randomUUID();
  const secondStageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: secondGoal.id,
      expectedRevision: secondState.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: secondStageId, name: "账号乙的阶段", start: "", end: "" },
      },
    },
  });
  expect(secondStageResponse.ok()).toBeTruthy();
  secondState = (await secondStageResponse.json()).state;

  const crossAccountPlan = await page.request.get(`/api/preparation?goal=${firstGoal.id}`);
  expect(crossAccountPlan.status()).toBe(404);
  await page.goto(`/me/voyage?goal=${secondGoal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  await expect(voyage.getByRole("heading", { name: "账号乙的阶段" })).toBeVisible();
  await expect(voyage.getByRole("heading", { name: "账号甲的阶段" })).toHaveCount(0);
  const assistantRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/assistant")) assistantRequests.push(request.url());
  });
  await voyage.getByRole("button", { name: "平面", exact: true }).click();
  await voyage.getByRole("button", { name: "立体", exact: true }).click();
  await expect(voyage.getByTestId("voyage-3d-canvas").locator("canvas")).toHaveAttribute(
    "data-rendered",
    "true",
  );
  expect(assistantRequests).toHaveLength(0);

  await page.request.post("/api/auth/logout", { data: {} });
  await page.request.post("/api/auth/login", { data: firstUser });
  const restoredFirst = await page.request.get(`/api/preparation?goal=${firstGoal.id}`);
  expect(restoredFirst.ok()).toBeTruthy();
  const restoredFirstState = (await restoredFirst.json()).state;
  expect(restoredFirstState.stages.map((stage: { id: string }) => stage.id)).toEqual([
    firstStageId,
  ]);
  const restoredFirstOther = await page.request.get(`/api/preparation?goal=${firstOtherGoal.id}`);
  expect(restoredFirstOther.ok()).toBeTruthy();
  expect(
    ((await restoredFirstOther.json()).state.stages as { id: string }[]).map((stage) => stage.id),
  ).toEqual([firstOtherStageId]);
  expect(firstOtherStageState.stages.map((stage: { id: string }) => stage.id)).toEqual([
    firstOtherStageId,
  ]);
  expect(secondState.stages.map((stage: { id: string }) => stage.id)).toEqual([secondStageId]);
  await page.request.delete("/api/goals", { data: { id: firstGoal.id } });
  await page.request.delete("/api/goals", { data: { id: firstOtherGoal.id } });
  await page.request.post("/api/auth/logout", { data: {} });
  await page.request.post("/api/auth/login", { data: secondUser });
  await page.request.delete("/api/goals", { data: { id: secondGoal.id } });
});

test("T14 示例重置只重建示例账号数据且普通账号不能调用", async ({ page }) => {
  const user = {
    username: "voyage_reset_guard_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  expect((await page.request.post("/api/auth/reset-sample", { data: {} })).status()).toBe(403);

  await page.request.post("/api/auth/logout", { data: {} });
  expect((await page.request.post("/api/auth/sample", { data: {} })).ok()).toBeTruthy();
  const before = (await (await page.request.get("/api/goals")).json()).goals[0];
  expect(before).toBeTruthy();
  const beforeState = (await (await page.request.get(`/api/preparation?goal=${before.id}`)).json())
    .state;
  expect(beforeState.tasks).toHaveLength(14);
  const reset = await page.request.post("/api/auth/reset-sample", { data: {} });
  expect(reset.ok()).toBeTruthy();
  const afterGoals = (await (await page.request.get("/api/goals")).json()).goals;
  expect(afterGoals).toHaveLength(1);
  expect(afterGoals[0].id).not.toBe(before.id);
  expect((await page.request.get(`/api/preparation?goal=${before.id}`)).status()).toBe(404);
  const afterState = (
    await (await page.request.get(`/api/preparation?goal=${afterGoals[0].id}`)).json()
  ).state;
  expect(afterState.tasks).toHaveLength(14);
  expect(afterState.stages.map((stage: { name: string }) => stage.name)).toEqual([
    "基础回顾",
    "专项训练",
    "模拟冲刺",
  ]);
});

test("T14 访客首页不会请求三维航线场景代码", async ({ page }) => {
  const sceneChunks: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes("/static/chunks/5503.")) sceneChunks.push(url.pathname);
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "直接体验（无需注册）" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(sceneChunks).toEqual([]);
});

test("T9 目标切换后迟到的已保存计划读取不会覆盖新目标航线", async ({ page }) => {
  const user = {
    username: "voyage_late_read_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const firstGoal = (
    await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
      })
    ).json()
  ).goal;
  const secondGoal = (
    await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "cet4", region: "全国", minutesPerDay: 45 } },
      })
    ).json()
  ).goal;
  let firstState = (await (await page.request.get(`/api/preparation?goal=${firstGoal.id}`)).json())
    .state;
  const secondState = (
    await (await page.request.get(`/api/preparation?goal=${secondGoal.id}`)).json()
  ).state;
  const firstStage = {
    id: randomUUID(),
    name: "目标甲原有阶段",
    start: "",
    end: "",
  };
  const secondStage = {
    id: randomUUID(),
    name: "目标乙独立阶段",
    start: "",
    end: "",
  };
  for (const [goal, state, stage] of [
    [firstGoal, firstState, firstStage],
    [secondGoal, secondState, secondStage],
  ] as const) {
    const response = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: { action: "stage", stage, position: 0 },
      },
    });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    if (goal.id === firstGoal.id) firstState = body.state;
    else expect(body.state.stages[0].id).toBe(secondStage.id);
  }

  const today = new Date().toISOString().slice(0, 10);
  const proposedTask = {
    title: "目标甲的已采用新任务",
    date: today,
    minutes: 10,
    resourceId: "",
  };
  const question = {
    id: randomUUID(),
    kind: "填空",
    stem: "完成这道用于迟到响应隔离的合成练习。",
    options: [],
    answers: ["答案"],
    explanation: "合成讲解。",
    topic: "迟到响应",
    resourceId: "61c87dcd92819fd4e822ecd99b2d15be",
    version: 1,
    quote: "用于自动化验收的合成原文。",
  };
  await page.route("**/api/practice?action=start", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ id: randomUUID(), mode: "mock", items: [question] }),
    });
  });
  await page.route("**/api/practice?action=submit", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        questions: [question],
        grades: [{ correct: false, points: 0, reason: "继续练习。", evidence: "合成证据。" }],
      }),
    });
  });
  await page.route("**/api/assistant/confirm", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/api/assistant", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        answer: "目标甲的合成计划。",
        planCard: {
          signature: "synthetic-signature",
          plan: {
            id: randomUUID(),
            goalId: firstGoal.id,
            revision: firstState.revision,
            goalUpdatedAt: firstGoal.updatedAt,
            expires: Date.now() + 30 * 60_000,
            minutes: 60,
            weekStart: today,
            mode: "mock",
            items: [proposedTask],
          },
        },
      }),
    });
  });

  let releaseLateRead: (() => void) | undefined;
  let reportLateReadStarted: (() => void) | undefined;
  const lateReadStarted = new Promise<void>((resolve) => {
    reportLateReadStarted = resolve;
  });
  const lateReadGate = new Promise<void>((resolve) => {
    releaseLateRead = resolve;
  });
  await page.route(`**/api/preparation?goal=${firstGoal.id}`, async (route) => {
    reportLateReadStarted?.();
    await lateReadGate;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        state: {
          stages: [firstStage],
          tasks: [{ ...proposedTask, id: randomUUID(), stageId: firstStage.id }],
          revision: firstState.revision + 1,
        },
      }),
    });
  });

  await page.goto(`/practice?goal=${firstGoal.id}&resource=61c87dcd92819fd4e822ecd99b2d15be`);
  await page.getByRole("button", { name: "练 5 题" }).click();
  await page.getByLabel("我的答案").fill("合成答案");
  await page.getByRole("button", { name: "提交答案" }).click();
  await page.getByRole("button", { name: "结合本次练习调整计划" }).click();
  const planCard = page.getByRole("group", { name: "本周学习计划" });
  await expect(planCard).toBeVisible();
  await planCard.getByRole("button", { name: "确认加入计划" }).click();
  await lateReadStarted;

  await page.goto(`/me/voyage?goal=${secondGoal.id}`);
  const secondVoyage = page.getByRole("region", { name: "备考航线" });
  await expect(secondVoyage.getByRole("heading", { name: secondStage.name })).toBeVisible();
  releaseLateRead?.();
  await expect(secondVoyage.getByRole("heading", { name: firstStage.name })).toHaveCount(0);
  await expect(secondVoyage.getByText(proposedTask.title, { exact: true })).toHaveCount(0);
  await expect(secondVoyage.getByRole("heading", { name: secondStage.name })).toBeVisible();

  await page.request.delete("/api/goals", { data: { id: firstGoal.id } });
  await page.request.delete("/api/goals", { data: { id: secondGoal.id } });
});

test("T10 长标题在桌面、手机和200%缩放下保持可读且不横向溢出", async ({ page }) => {
  const user = {
    username: "voyage_layout_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let state = (await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json()).state;
  const longStageName = "阶段标题用于换行检查：" + "阅读与听力专项复习".repeat(4);
  const stageId = randomUUID();
  let response = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: stageId, name: longStageName, start: "", end: "" },
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  state = (await response.json()).state;
  response = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: randomUUID(),
          stageId,
          title: "专项复习任务标题用于小屏换行和触控检查，内容保持完整：".repeat(3),
          date: "",
          minutes: 30,
          actualMinutes: null,
          doneOn: "",
          resourceId: "",
          locked: false,
        },
      },
    },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto(`/me/voyage?goal=${goal.id}`);
  const voyage = page.getByRole("region", { name: "备考航线" });
  await expect(voyage).toBeVisible();
  const sampleDirectory = "docs/national/review/voyage-3d";
  await mkdir(sampleDirectory, { recursive: true });
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(viewport);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width);
    await expect(
      voyage.getByRole("list", { name: "备考阶段" }).getByRole("button").first(),
    ).toBeVisible();
    await page.screenshot({
      path: `${sampleDirectory}/layout-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  await page.evaluate(() => {
    document.documentElement.style.zoom = "2";
  });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(375);
  const firstStageButton = voyage
    .getByRole("list", { name: "备考阶段" })
    .getByRole("button")
    .first();
  await expect(firstStageButton).toBeVisible();
  await firstStageButton.scrollIntoViewIfNeeded();
  const navOverlap = await page.evaluate(() => {
    const content = document.querySelector('[aria-label="备考阶段"] button');
    const nav = document.querySelector('[aria-label="手机主导航"]');
    if (!content || !nav) return false;
    const item = content.getBoundingClientRect();
    const menu = nav.getBoundingClientRect();
    return item.bottom > menu.top && item.top < menu.bottom && item.right > menu.left;
  });
  expect(navOverlap).toBe(false);
  await page.screenshot({
    path: `${sampleDirectory}/layout-375x812-200-percent.png`,
    animations: "disabled",
  });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});

test("学生可以从本次练习打开改航预览并确认所选调整", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "直接体验（无需注册）" }).click();
  await expect(page.getByRole("heading", { name: "我的考试进度" })).toBeVisible();
  const practiceHref = await page.getByRole("link", { name: "练 5 题" }).getAttribute("href");
  const goalId = practiceHref
    ? new URL(practiceHref, "http://localhost").searchParams.get("goal")
    : null;
  expect(goalId).toBeTruthy();
  const initialPreparation = await (
    await page.request.get(`/api/preparation?goal=${goalId}`)
  ).json();
  await page.getByRole("link", { name: "练 5 题" }).click();
  await page.getByRole("button", { name: "练 5 题" }).click();
  for (let question = 0; question < 10; question++) {
    await page.getByLabel("我的答案").fill("合成错答");
    const next = page.getByRole("button", { name: "下一题" });
    if (!(await next.count())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "提交答案" }).click();
  const confirmMissing = page.getByRole("button", { name: "确认提交" });
  if (await confirmMissing.count()) await confirmMissing.click();
  await page.getByRole("button", { name: "星图" }).click();
  const starMap = page.getByTestId("knowledge-star-map");
  await expect(starMap).toBeVisible();
  await expect(page.getByRole("button", { name: "缩小星图" })).toBeVisible();
  const mapCanvas = starMap.locator("canvas");
  await expect(mapCanvas).toBeVisible();
  const mapFrameA = await mapCanvas.screenshot();
  await page.waitForTimeout(500);
  const mapFrameB = await mapCanvas.screenshot();
  expect(mapFrameA.equals(mapFrameB)).toBeTruthy();
  await starMap.screenshot({
    path: "docs/national/review/voyage-3d/knowledge-map-1440.png",
  });
  const practiceHistory = await (await page.request.get(`/api/practice?goal=${goalId}`)).json();
  const topicIndex = practiceHistory.topics
    .slice(0, 20)
    .findIndex((topic: { topic: string }) =>
      practiceHistory.mistakes.some((mistake: { topic: string }) => mistake.topic === topic.topic),
    );
  const topicWithMistake = practiceHistory.topics[topicIndex];
  expect(topicWithMistake).toBeTruthy();
  const relatedMistake = practiceHistory.mistakes.find(
    (mistake: { topic: string }) => mistake.topic === topicWithMistake.topic,
  );
  const performance = page.getByRole("heading", { name: "知识点表现" }).locator("xpath=../../..");
  const canvasBounds = await mapCanvas.boundingBox();
  expect(canvasBounds).toBeTruthy();
  const nodeAngle = topicIndex * 2.399963;
  const nodeRadius = 2 + Math.floor(topicIndex / 7) * 0.64;
  const camera = new THREE.PerspectiveCamera(
    42,
    canvasBounds!.width / canvasBounds!.height,
    0.1,
    50,
  );
  camera.position.set(0, 1.2, 9.5);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const point = new THREE.Vector3(
    Math.cos(nodeAngle) * nodeRadius,
    Math.sin(topicIndex * 1.31) * 1.12,
    Math.sin(nodeAngle) * nodeRadius * 0.42,
  ).project(camera);
  const clickPosition = {
    x: ((point.x + 1) / 2) * canvasBounds!.width,
    y: ((1 - point.y) / 2) * canvasBounds!.height,
  };
  const hitTarget = await page.evaluate(({ x, y }) => {
    const bounds = document
      .querySelector('[data-testid="knowledge-star-map"] canvas')
      ?.getBoundingClientRect();
    return bounds ? document.elementFromPoint(bounds.left + x, bounds.top + y)?.tagName : "missing";
  }, clickPosition);
  expect(hitTarget).toBe("CANVAS");
  await mapCanvas.click({
    position: clickPosition,
  });
  await expect(performance.getByRole("heading", { name: topicWithMistake.topic })).toBeVisible();
  await expect(performance.getByText("关联错题", { exact: true })).toBeVisible();
  await expect(performance.getByText(relatedMistake.stem, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "列表" }).click();
  await expect(page.getByRole("button", { name: "结合本次练习调整计划" })).toBeVisible();
  await page.getByRole("button", { name: "结合本次练习调整计划" }).click();
  await expect(page.getByRole("group", { name: "本周学习计划" })).toBeVisible();
  const planCard = page.getByRole("group", { name: "本周学习计划" });
  const checkboxes = planCard.getByRole("checkbox");
  const count = await checkboxes.count();
  expect(count).toBeGreaterThan(0);
  for (const checkbox of await checkboxes.all()) {
    if (await checkbox.isChecked()) await checkbox.uncheck();
  }
  const confirm = planCard.getByRole("button", { name: "确认加入计划" });
  await expect(confirm).toBeDisabled();
  await checkboxes.first().focus();
  await page.keyboard.press("Space");
  await expect(checkboxes.first()).toBeChecked();
  if (count > 1) {
    await checkboxes.nth(0).focus();
    await page.keyboard.press("Space");
    await expect(checkboxes.nth(0)).not.toBeChecked();
    await checkboxes.nth(1).focus();
    await page.keyboard.press("Space");
    await expect(checkboxes.nth(1)).toBeChecked();
  }
  await expect(confirm).toBeEnabled();
  await page.getByRole("region", { name: "航线调整预览" }).screenshot({
    path: "docs/national/review/voyage-3d/plan-preview-1440.png",
  });
  await page.route("**/api/assistant/confirm", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "计划暂时无法保存。" }),
    }),
  );
  await confirm.focus();
  await page.keyboard.press("Enter");
  await expect(planCard.getByRole("alert")).toHaveText("计划暂时无法保存。");
  await expect(confirm).toBeEnabled();
  expect(
    await checkboxes.evaluateAll(
      (nodes) => nodes.filter((node) => (node as HTMLInputElement).checked).length,
    ),
  ).toBeGreaterThan(0);
  await page.unroute("**/api/assistant/confirm");
  await page.evaluate(() => {
    document.documentElement.dataset.celebrateCount = "0";
    window.addEventListener("study-assistant:celebrate", () => {
      const count = Number(document.documentElement.dataset.celebrateCount ?? "0");
      document.documentElement.dataset.celebrateCount = String(count + 1);
    });
  });
  let confirmWrites = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/assistant/confirm") && request.method() === "POST")
      confirmWrites++;
  });
  let preparationReads = 0;
  await page.route(`**/api/preparation?goal=${goalId}`, async (route) => {
    preparationReads++;
    if (preparationReads === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      return;
    }
    await route.continue();
  });
  await confirm.focus();
  await page.keyboard.press("Enter");
  await expect(planCard.getByRole("link", { name: "已采用，查看或撤销计划" })).toBeVisible();
  await expect(planCard.getByRole("alert")).toHaveText("计划已保存，重新加载后可查看最新航线。");
  const retryRead = planCard.getByRole("button", { name: "重新加载计划" });
  await expect(retryRead).toBeVisible();
  expect(confirmWrites).toBe(1);
  await retryRead.click();
  await expect(planCard.getByRole("alert")).toHaveCount(0);
  expect(preparationReads).toBe(2);
  expect(confirmWrites).toBe(1);
  await page.unroute(`**/api/preparation?goal=${goalId}`);
  await expect(page.locator("html")).toHaveAttribute("data-celebrate-count", "1");
  await expect(page.locator(".assistant-trigger .assistant-mascot")).toHaveAttribute(
    "data-mood",
    "adjusted",
  );
  await expect(page.getByRole("region", { name: "航线调整预览" })).toBeVisible();
  await page.getByRole("region", { name: "航线调整预览" }).screenshot({
    path: "docs/national/review/voyage-3d/plan-adopted-1440.png",
  });
  await planCard.getByRole("link", { name: "已采用，查看或撤销计划" }).click();
  await page.getByRole("button", { name: "AI学习计划" }).click();
  await page.getByText("计划版本与撤销", { exact: true }).click();
  const undo = page.getByRole("button", { name: "预览并撤销" }).first();
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("撤销此次采用");
    await dialog.accept();
  });
  await undo.click();
  await expect(page.getByRole("button", { name: "已撤销" })).toBeVisible();
  const restored = await (await page.request.get(`/api/preparation?goal=${goalId}`)).json();
  expect(restored.state.tasks).toEqual(initialPreparation.state.tasks);
});

test("T8 计划卡按勾选项显示预算冲突并允许消除冲突后确认", async ({ page }) => {
  const user = {
    username: "voyage_budget_" + randomUUID().slice(0, 8),
    password: "Synthetic-voyage-2026!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  const { goal } = await (
    await page.request.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 60 } },
    })
  ).json();
  let { state } = await (await page.request.get(`/api/preparation?goal=${goal.id}`)).json();
  const stageId = randomUUID();
  const stageResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "stage",
        position: 0,
        stage: { id: stageId, name: "预算验收阶段", start: "", end: "" },
      },
    },
  });
  expect(stageResponse.ok()).toBeTruthy();
  ({ state } = await stageResponse.json());
  const today = new Date().toISOString().slice(0, 10);
  const taskIds = [randomUUID(), randomUUID()];
  for (const [index, title, minutes] of [
    [0, "课程C", 25],
    [1, "重复练习B", 40],
  ] as const) {
    const taskResponse = await page.request.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: state.revision,
        command: {
          action: "task",
          task: {
            id: taskIds[index],
            stageId,
            title,
            date: new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10),
            minutes,
            actualMinutes: null,
            doneOn: "",
            resourceId: "",
            locked: false,
          },
        },
      },
    });
    expect(taskResponse.ok()).toBeTruthy();
    ({ state } = await taskResponse.json());
  }
  const proposal = {
    id: randomUUID(),
    goalId: goal.id,
    revision: state.revision,
    goalUpdatedAt: new Date().toISOString(),
    expires: Date.now() + 30 * 60_000,
    minutes: 60,
    weekStart: today,
    mode: "mock",
    items: [
      {
        change: "update",
        taskId: taskIds[0],
        previousTitle: "课程C",
        previousMinutes: 25,
        title: "课程C精练",
        date: new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10),
        minutes: 40,
        resourceId: "",
        reason: "用于预算边界验收。",
      },
      {
        change: "remove",
        taskId: taskIds[1],
        previousTitle: "重复练习B",
        previousMinutes: 40,
        title: "重复练习B",
        date: new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10),
        minutes: 40,
        resourceId: "",
        reason: "用于预算边界验收。",
      },
    ],
  };
  let currentProposal = proposal;
  await page.route("**/api/assistant", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        answer: "已生成预算边界测试计划。",
        planCard: { plan: currentProposal, signature: "synthetic-preview-signature" },
      }),
    });
  });
  const question = {
    kind: "填空",
    stem: "完成这道用于计划预算界面的合成练习。",
    options: [],
    answers: ["答案"],
    explanation: "这是模拟练习反馈。",
    topic: "预算验收",
    resourceId: "61c87dcd92819fd4e822ecd99b2d15be",
    version: 1,
    quote: "用于界面验收的合成资料原文。",
  };
  await page.route("**/api/practice?action=start", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        id: randomUUID(),
        mode: "mock",
        items: [{ ...question, id: randomUUID() }],
      }),
    });
  });
  await page.route("**/api/practice?action=submit", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        questions: [question],
        grades: [{ correct: false, points: 0, reason: "继续练习。", evidence: "合成证据。" }],
      }),
    });
  });
  await page.goto(`/practice?goal=${goal.id}&resource=61c87dcd92819fd4e822ecd99b2d15be`);
  await page.getByRole("button", { name: "练 5 题" }).click();
  await expect(page.getByLabel("我的答案")).toBeVisible();
  await page.getByLabel("我的答案").fill("合成答案");
  await page.getByRole("button", { name: "提交答案" }).click();
  await page.getByRole("button", { name: "结合本次练习调整计划" }).click();
  const planCard = page.getByRole("group", { name: "本周学习计划" });
  await expect(planCard).toBeVisible();
  const checkboxes = planCard.getByRole("checkbox");
  await checkboxes.nth(1).uncheck();
  await expect(planCard.getByRole("alert")).toContainText("超过学习时间预算");
  const confirm = planCard.getByRole("button", { name: "确认加入计划" });
  await expect(confirm).toBeDisabled();
  await mkdir("docs/national/review/voyage-3d", { recursive: true });
  await planCard.screenshot({ path: "docs/national/review/voyage-3d/t8-budget-conflict.png" });
  await checkboxes.nth(1).check();
  await expect(planCard.getByRole("alert")).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  await planCard.screenshot({ path: "docs/national/review/voyage-3d/t8-budget-resolved.png" });

  const lockedTaskId = randomUUID();
  const lockedTaskResponse = await page.request.post("/api/preparation", {
    data: {
      goalId: goal.id,
      expectedRevision: state.revision,
      command: {
        action: "task",
        task: {
          id: lockedTaskId,
          stageId,
          title: "已锁定的复习任务",
          date: proposal.items[0]!.date,
          minutes: 20,
          actualMinutes: null,
          doneOn: "",
          resourceId: "",
          locked: true,
        },
      },
    },
  });
  expect(lockedTaskResponse.ok()).toBeTruthy();
  ({ state } = await lockedTaskResponse.json());
  currentProposal = {
    ...proposal,
    id: randomUUID(),
    revision: state.revision,
    items: [
      {
        ...proposal.items[0]!,
        taskId: lockedTaskId,
        previousTitle: "已锁定的复习任务",
        previousMinutes: 20,
        title: "更新后的复习任务",
      },
    ],
  };
  await page.getByRole("button", { name: "结合本次练习调整计划" }).click();
  await expect(planCard.getByRole("alert")).toHaveText("任务已变化，请重新生成计划。");
  await expect(planCard.getByRole("button", { name: "确认加入计划" })).toBeDisabled();
  await planCard.screenshot({ path: "docs/national/review/voyage-3d/t8-locked-task.png" });
  await page.request.delete("/api/goals", { data: { id: goal.id } });
});
