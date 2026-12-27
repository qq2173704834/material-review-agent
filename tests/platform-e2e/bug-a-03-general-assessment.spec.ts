import { expect, test, type Page } from "@playwright/test";

async function registerAndLogin(page: Page, prefix: string): Promise<void> {
  const username = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const password = "BugfixA-Assess-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: `A03 ${prefix}` },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", {
    data: { username, password },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(login.status(), await login.text()).toBe(200);
}

async function createGoal(page: Page, goal: Record<string, unknown>): Promise<string> {
  const response = await page.request.post("/api/goals", {
    data: { goal },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).goal.id as string;
}

async function openPortrait(page: Page): Promise<void> {
  await page.goto("/partner", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("partner-hub")).toBeVisible();
  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByTestId("partner-hub")).toHaveAttribute("data-active-tab", "portrait");
}

const accountingGoal = {
  category: "accounting",
  region: "全国",
  edition: "待确认考期",
  state: "active",
  subject: "会计基础",
  studyStage: "基础",
  foundation: "零基础",
  progress: "已复习会计等式",
};

test("bug-a-03 六级原路径保留，会计目标通用摸底可答、可提交、结果不落库不跨目标", async ({
  page,
}) => {
  await registerAndLogin(page, "A03A");
  const cet6Id = await createGoal(page, {
    category: "cet6",
    region: "全国",
    edition: "2026 年 6 月",
    state: "active",
  });
  await openPortrait(page);
  await expect(page.getByTestId("assessment-start")).toBeVisible();
  await expect(page.getByTestId("general-assessment-start")).toHaveCount(0);

  const archive = await page.request.post("/api/goals", {
    data: {
      id: cet6Id,
      goal: { category: "cet6", region: "全国", edition: "2026 年 6 月", state: "archived" },
    },
  });
  expect(archive.status(), await archive.text()).toBe(200);
  const accountingId = await createGoal(page, accountingGoal);

  await openPortrait(page);
  await expect(page.getByTestId("partner-goal-title")).toContainText("会计专业技术资格考试");
  await expect(page.getByTestId("assessment-start")).toHaveCount(0);
  await expect(page.getByTestId("general-assessment-start")).toBeVisible();
  await expect(page.getByText("当前目标不是大学英语六级，快速摸底仅对六级开放。")).toHaveCount(0);
  await expect(page.getByText("暂不开放")).toHaveCount(0);

  const writes: string[] = [];
  page.on("request", (request) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method())) return;
    if (request.url().includes("/api/")) writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });

  await page.getByTestId("general-assessment-start").click();
  const panel = page.getByTestId("general-quick-assessment");
  await expect(panel).toHaveAttribute("data-stage", "questions");
  const goalLine = page.getByTestId("general-assessment-goal");
  await expect(goalLine).toContainText("会计专业技术资格考试");
  await expect(goalLine).toContainText("会计基础");
  await expect(goalLine).toContainText("基础");
  await expect(goalLine).toContainText("零基础");
  await expect(goalLine).toContainText("已复习会计等式");
  await expect(panel.getByText("本地合成示例题", { exact: false }).first()).toBeVisible();
  await expect(panel.getByText("第 1 / 3 题", { exact: false })).toBeVisible();
  // 非六级目标不套六级维度或固定英语题
  await expect(page.getByText("听力转折")).toHaveCount(0);
  await expect(page.getByText("词汇含义")).toHaveCount(0);

  // 第 1 题答错、第 2 题未作答、第 3 题随意作答后提交
  await panel.locator('input[type="text"]').fill("错误答案测试");
  await panel.getByRole("button", { name: "下一题" }).click();
  await expect(panel.getByText("第 2 / 3 题", { exact: false })).toBeVisible();
  await panel.getByRole("button", { name: "下一题" }).click();
  await expect(panel.getByText("第 3 / 3 题", { exact: false })).toBeVisible();
  await panel.locator('input[type="text"]').fill("随便写");
  await panel.getByRole("button", { name: "查看结果" }).click();

  const result = page.getByTestId("general-assessment-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("已作答 2 / 3 题，答对 0 题");
  await expect(result).toContainText("未作答：第 2 题");
  await expect(result).toContainText("仅本次结果 · 未保存");
  await expect(result.locator("article")).toHaveCount(3);
  await expect(result).toContainText("参考答案：");
  await expect(result).toContainText("下一步建议");
  await expect(page.getByTestId("general-assessment-summary")).toContainText("会计专业技术资格考试");
  await expect(page.getByTestId("general-assessment-summary")).toContainText("仅本次结果 · 未保存");

  // 收起后摘要仍在；“重新摸底”重开新会话；刷新后结果不持久化
  await panel.getByRole("button", { name: "收起摸底" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("general-assessment-summary")).toBeVisible();
  await expect(page.getByTestId("general-assessment-start")).toContainText("重新摸底");
  await page.getByTestId("general-assessment-start").click();
  await expect(page.getByTestId("general-quick-assessment")).toHaveAttribute("data-stage", "questions");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByTestId("general-assessment-summary")).toHaveCount(0);
  await expect(page.getByTestId("general-assessment-start")).toContainText("开始摸底");

  // 仅快速摸底接口有写入型请求，没有写入正式练习记录
  expect(writes.length, JSON.stringify(writes)).toBeGreaterThan(0);
  expect(writes.every((entry) => entry === "POST /api/partner/quick-assessment"), JSON.stringify(writes)).toBe(
    true,
  );

  // 跨目标迟到提交：旧会话不能被另一个目标应用
  const start = await page.request.post("/api/partner/quick-assessment", {
    data: { action: "start", goalId: accountingId },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(start.status(), await start.text()).toBe(201);
  const oldSession = await start.json();
  expect(oldSession.questions.length).toBe(3);
  expect(oldSession.mode).toBe("mock");
  expect(oldSession.sampleLabel).toContain("本地合成示例题");
  expect(JSON.stringify(oldSession)).not.toContain("answers");
  const civilId = await createGoal(page, {
    category: "civil-province",
    region: "全国",
    edition: "待确认考期",
    state: "active",
    subject: "行政职业能力与申论",
    studyStage: "强化",
    foundation: "有基础",
    progress: "资料分析薄弱",
  });
  const crossGrade = await page.request.post("/api/partner/quick-assessment", {
    data: {
      action: "grade",
      goalId: civilId,
      sessionId: oldSession.sessionId,
      answers: [],
    },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(crossGrade.status()).toBe(410);
  expect((await crossGrade.json()).code).toBe("session_expired");

  // 省考目标：通用摸底可用，0 作答提交不编造分数并明确说明不能判断
  await openPortrait(page);
  await expect(page.getByTestId("partner-goal-title")).toContainText("省级公务员招考");
  await page.getByTestId("general-assessment-start").click();
  await expect(page.getByTestId("general-quick-assessment")).toHaveAttribute("data-stage", "questions");
  await expect(page.getByTestId("general-assessment-goal")).toContainText("行政职业能力与申论");
  await expect(page.getByTestId("general-assessment-goal")).toContainText("强化");
  const civilPanel = page.getByTestId("general-quick-assessment");
  await civilPanel.getByRole("button", { name: "下一题" }).click();
  await civilPanel.getByRole("button", { name: "下一题" }).click();
  await civilPanel.getByRole("button", { name: "查看结果" }).click();
  const civilResult = page.getByTestId("general-assessment-result");
  await expect(civilResult).toContainText("已作答 0 / 3 题，答对 0 题");
  await expect(civilResult).toContainText("未作答：第 1、2、3 题");
  await expect(civilResult).toContainText("没有作答");
  await expect(civilResult).toContainText("不能据此判断");
  await expect(page.getByTestId("assessment-summary")).toHaveCount(0);
  await expect(page.getByTestId("assessment-start")).toHaveCount(0);

  // 六级固定样题路径不由通用接口接管
  const cet6Api = await page.request.post("/api/partner/quick-assessment", {
    data: { action: "start", goalId: cet6Id },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  // 已归档的六级目标优先按归属校验（仍属于本人），明确提示走固定样题或目标不可用
  expect([400, 404]).toContain(cet6Api.status());
});

test("bug-a-03 判分复用、缺科目引导、无题源重试与自我描述、收起中断晚到请求", async ({ page }) => {
  // 1) 正确判分：先取参考答案，再重测答对第 1 题
  await registerAndLogin(page, "A03B");
  await createGoal(page, accountingGoal);
  await openPortrait(page);
  await page.getByTestId("general-assessment-start").click();
  const panel = page.getByTestId("general-quick-assessment");
  await expect(panel).toHaveAttribute("data-stage", "questions");
  await panel.locator('input[type="text"]').fill("错误答案");
  await panel.getByRole("button", { name: "下一题" }).click();
  await panel.getByRole("button", { name: "下一题" }).click();
  await panel.getByRole("button", { name: "查看结果" }).click();
  await expect(page.getByTestId("general-assessment-result")).toBeVisible();
  const firstExplanation = await page
    .getByTestId("general-assessment-result")
    .locator("article")
    .first()
    .innerText();
  const answer = firstExplanation.match(/参考答案：(.+)/u)?.[1]?.trim() ?? "";
  expect(answer.length).toBeGreaterThanOrEqual(2);

  await page.getByRole("button", { name: "重新测" }).click();
  await expect(panel).toHaveAttribute("data-stage", "questions");
  await panel.locator('input[type="text"]').fill(answer);
  await panel.getByRole("button", { name: "下一题" }).click();
  await panel.getByRole("button", { name: "下一题" }).click();
  await panel.getByRole("button", { name: "查看结果" }).click();
  const regraded = page.getByTestId("general-assessment-result");
  await expect(regraded).toContainText("已作答 1 / 3 题，答对 1 题");
  await expect(regraded).toContainText("未作答：第 2、3 题");
  await expect(regraded.locator("article").first()).toContainText("答对");

  // 2) 收起中断 + 延迟响应：取消后晚到响应不得写入结果
  await registerAndLogin(page, "A03C");
  await createGoal(page, {
    category: "civil-province",
    region: "全国",
    edition: "待确认考期",
    state: "active",
    subject: "行政职业能力与申论",
    studyStage: "强化",
    foundation: "",
    progress: "",
  });
  await openPortrait(page);
  let delay = true;
  await page.route("**/api/partner/quick-assessment", async (route) => {
    if (delay && route.request().method() === "POST") {
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
    await route.continue();
  });
  await page.getByTestId("general-assessment-start").click();
  await expect(page.getByTestId("general-quick-assessment")).toHaveAttribute("data-stage", "loading");
  await page.getByRole("button", { name: "收起摸底" }).click();
  await expect(page.getByTestId("general-quick-assessment")).toHaveCount(0);
  await page.waitForTimeout(1300);
  await expect(page.getByTestId("general-assessment-summary")).toHaveCount(0);
  await expect(page.getByTestId("general-assessment-error")).toHaveCount(0);
  delay = false;
  await page.getByTestId("general-assessment-start").click();
  await expect(page.getByTestId("general-quick-assessment")).toHaveAttribute("data-stage", "questions");
  await page.unroute("**/api/partner/quick-assessment");

  // 3) 缺科目引导：提示补充科目并列出可补充科目与目标设置入口
  await registerAndLogin(page, "A03D");
  const noSubjectGoalId = await createGoal(page, {
    category: "accounting",
    region: "全国",
    edition: "待确认考期",
    state: "active",
    subject: "",
    studyStage: "基础",
  });
  await openPortrait(page);
  await page.getByTestId("general-assessment-start").click();
  const errorBox = page.getByTestId("general-assessment-error");
  await expect(errorBox).toContainText("先补充科目，再开始摸底");
  await expect(errorBox).toContainText("会计基础");
  const goalLink = errorBox.getByRole("link", { name: "去目标设置补充科目" });
  await expect(goalLink).toHaveAttribute("href", `/me/goals/${noSubjectGoalId}`);

  // 4) 无适配题源：可重试，可填写自我描述，且不产生分数或答题
  await registerAndLogin(page, "A03E");
  await createGoal(page, {
    category: "accounting",
    region: "全国",
    edition: "待确认考期",
    state: "active",
    subject: "不存在的科目方向",
    studyStage: "入门",
    foundation: "",
    progress: "",
  });
  await openPortrait(page);
  await page.getByTestId("general-assessment-start").click();
  const sourceError = page.getByTestId("general-assessment-error");
  await expect(sourceError).toContainText("暂时无法生成或判分");
  await expect(sourceError).toContainText("自我描述");
  await expect(page.getByTestId("general-assessment-result")).toHaveCount(0);
  await sourceError.getByTestId("general-assessment-self-description").fill("我还没学过会计，想先了解基础。");
  await sourceError.getByRole("button", { name: "保留自我描述" }).click();
  await expect(sourceError.getByTestId("general-assessment-self-saved")).toContainText("不计分");
  await expect(sourceError.getByTestId("general-assessment-self-saved")).toContainText("我还没学过会计");
  await sourceError.getByRole("button", { name: "重试" }).click();
  await expect(page.getByTestId("general-assessment-error")).toContainText("暂时无法生成或判分");
  await expect(page.getByTestId("general-assessment-self-saved")).toContainText("我还没学过会计");
  await expect(page.getByTestId("general-assessment-result")).toHaveCount(0);
});
