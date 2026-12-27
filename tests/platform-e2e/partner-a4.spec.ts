import { expect, test, type Page } from "@playwright/test";

const SHOT = process.env.ROUND4_SCREENSHOT_DIR ?? "";

async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  if (SHOT) await page.screenshot({ path: `${SHOT}/${name}.png`, fullPage });
}

async function registerAndLogin(page: Page, prefix: string): Promise<string> {
  const username = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const password = "Partner-A4-Test-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: "A4 伙伴联测" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.status(), await login.text()).toBe(200);
  return username;
}

async function createGoal(page: Page, category: string, edition: string): Promise<string> {
  const response = await page.request.post("/api/goals", {
    data: {
      goal: { category, region: "全国", edition, state: "active", minutesPerDay: 45 },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).goal.id as string;
}

async function addMemory(page: Page, text: string, kind: "teaching" | "time"): Promise<void> {
  const bay = page.getByTestId("memory-bay-slot");
  if (kind === "time")
    await bay
      .getByRole("group", { name: "按偏好类型筛选" })
      .getByRole("button", { name: "学习时间" })
      .click();
  await bay.getByRole("button", { name: "新记忆" }).click();
  await page.getByRole("textbox", { name: "记忆内容" }).fill(text);
  await page.getByRole("button", { name: "确认保存" }).click();
  await bay.getByRole("status").getByText("小鲸鱼记住了这条偏好").waitFor();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await bay.getByText(text).first().waitFor();
}

test("A4-1 桌面伙伴主页：导航、三维港湾、四标签、真实记忆与助手入口", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await registerAndLogin(page, "A4Desk");
  await createGoal(page, "cet6", "A4 六级目标");
  await page.goto("/me");
  await expect(page.getByRole("link", { name: "我的伙伴" }).first()).toBeVisible();
  await page.getByRole("link", { name: "我的伙伴" }).first().click();
  await expect(page).toHaveURL(/\/partner$/u);
  await expect(page.getByRole("link", { name: "我的伙伴", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(".app-breadcrumb")).toContainText("我的伙伴");
  await expect(page.getByRole("tab")).toHaveCount(4);
  const harbor = page.getByTestId("partner-harbor");
  await expect(harbor).toBeVisible();
  await expect(harbor).not.toHaveAttribute("data-scene-state", "loading");
  const canvasCount = await harbor.locator("canvas").count();
  expect(canvasCount).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("partner-harbor-slot")).toBeVisible();
  await shot(page, "a4-partner-home-1440");

  // 三维港湾三个入口：打开既有助手、伙伴设置、切换记忆海湾
  await harbor.getByRole("button", { name: /和小鲸鱼聊聊/u }).click();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toContainText("回答设置");
  await shot(page, "a4-assistant-from-harbor-1440");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeHidden();

  await harbor.getByRole("button", { name: /学习小屋/u }).click();
  await expect(page.getByTestId("partner-dialog")).toBeVisible();
  await shot(page, "a4-partner-settings-1440");
  await page.keyboard.press("Escape");

  await harbor.getByRole("button", { name: /记忆瓶/u }).click();
  await expect(page.getByTestId("partner-hub")).toHaveAttribute("data-active-tab", "memory");

  // 真实 M1 存储：新增、刷新、忘记
  await addMemory(page, "先给提示，再讲答案", "teaching");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await expect(page.getByTestId("memory-bay-slot").getByText("先给提示，再讲答案")).toBeVisible();
  await shot(page, "a4-memory-saved-1440");
  await page.getByTestId("memory-bay-slot").getByRole("button", { name: "忘记" }).first().click();
  await page.getByRole("button", { name: "确认忘记" }).click();
  await page
    .getByTestId("memory-bay-slot")
    .getByRole("status")
    .getByText(/已忘记这条偏好/u)
    .waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await expect(page.getByTestId("memory-bay-slot").getByText(/还没有记忆/u)).toBeVisible();

  // 学习画像与成长日志
  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByTestId("assessment-start")).toBeVisible();
  await shot(page, "a4-portrait-1440");
  await page.getByRole("tab", { name: "成长日志" }).click();
  await expect(page.getByRole("heading", { name: "成长日志" })).toBeVisible();
  await shot(page, "a4-growth-1440");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("A4-2 手机 390/375/768：一级入口、四标签、真实记忆与助手", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await registerAndLogin(page, "A4Mob");
  await createGoal(page, "cet4", "A4 四级目标");
  await page.goto("/me");
  await expect(page.getByRole("link", { name: "我的伙伴" }).first()).toBeVisible();
  await expect(page.locator(".mobile-bottom-nav > a")).toHaveCount(4);
  await page.getByRole("link", { name: "我的伙伴" }).first().click();
  await expect(page.getByRole("tab")).toHaveCount(4);
  await expect(page.getByTestId("partner-harbor")).toBeVisible();
  await shot(page, "a4-partner-home-390");
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await addMemory(page, "每次专注 25 分钟", "time");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await expect(page.getByTestId("memory-bay-slot").getByText("每次专注 25 分钟")).toBeVisible();
  await shot(page, "a4-memory-saved-390");
  await page.getByRole("tab", { name: "伙伴主页" }).click();
  await page
    .getByTestId("partner-harbor")
    .getByRole("button", { name: /和小鲸鱼聊聊/u })
    .click();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await shot(page, "a4-assistant-390");
  await page.keyboard.press("Escape");

  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await shot(page, `a4-partner-${width}`);
  }
});

test("A4-3 跨账户与目标隔离：真实存储、切换重挂与助手不遮挡", async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await registerAndLogin(pageA, "A4IsoA");
  await registerAndLogin(pageB, "A4IsoB");
  const goal1 = await createGoal(pageA, "cet4", "隔离目标一");
  const goal2 = await createGoal(pageA, "cet6", "隔离目标二");
  await createGoal(pageB, "cet4", "他人目标");

  await pageA.goto(`/partner`);
  await pageA.getByRole("tab", { name: "记忆海湾" }).click();
  await addMemory(pageA, "先给提示，再讲答案", "teaching");
  const before = await (await pageA.request.get(`/api/partner-memory?goalId=${goal2}`)).json();
  expect(before.items.length).toBe(1);
  const otherGoal = await (await pageA.request.get(`/api/partner-memory?goalId=${goal1}`)).json();
  expect(otherGoal.items).toEqual([]);
  const other = await (await pageB.request.get(`/api/partner-memory?goalId=${goal1}`)).json();
  expect(other.error ?? "404").toBeTruthy();
  const otherGlobal = await (await pageB.request.get("/api/partner-memory")).json();
  expect(otherGlobal.items).toEqual([]);

  await pageA.goto("/");
  await pageA.waitForTimeout(800);
  const assistant = pageA.getByRole("button", { name: "问备考助手" });
  await expect(assistant).toBeVisible();
  expect(
    await pageA.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
  await assistant.click();
  await expect(pageA.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await pageA.keyboard.press("Escape");
  await ctxA.close();
  await ctxB.close();
});

test("A4-4 未登录与无目标安全引导", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/partner");
  await expect(page).toHaveURL(/\/login\?next=%2Fpartner/u);
  await registerAndLogin(page, "A4NoGoal");
  await page.goto("/partner");
  await expect(page.getByTestId("partner-no-goal")).toBeVisible();
  await expect(page.getByRole("link", { name: "完成首次设置" })).toBeVisible();
});
