import { expect, test, type Page } from "@playwright/test";

async function registerAndLogin(page: Page, prefix = "R6B"): Promise<string> {
  const username = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const password = "R6B-Partner-Test-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: "R6B 测试同学" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.status(), await login.text()).toBe(200);
  return username;
}

async function createGoal(page: Page): Promise<string> {
  const response = await page.request.post("/api/goals", {
    data: {
      goal: { category: "cet6", region: "全国", edition: "2026 年 6 月", state: "active" },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).goal.id as string;
}

async function submitWrongPractice(page: Page, goalId: string): Promise<void> {
  const start = await page.request.post("/api/practice?action=start", {
    data: { goalId, count: 3 },
  });
  expect(start.status(), await start.text()).toBe(200);
  const session = (await start.json()) as {
    id: string;
    items: Array<{ answers?: string[]; options?: Array<string | { id?: string; label?: string }> }>;
  };
  const responses = session.items.map((item) => {
    const correct = Array.isArray(item.answers) ? (item.answers[0] ?? "") : "";
    const options = Array.isArray(item.options) ? item.options : [];
    const chosen = options.find((option) => {
      const value = typeof option === "string" ? option : (option.id ?? option.label ?? "");
      return value !== correct;
    });
    if (typeof chosen === "string") return [chosen || "错误作答"];
    return [chosen?.id ?? chosen?.label ?? "错误作答"];
  });
  const submit = await page.request.post("/api/practice?action=submit", {
    data: { id: session.id, responses },
  });
  expect(submit.status(), await submit.text()).toBe(200);
}

test("r6-B 首次与回访：合并目标、唯一主按钮、真实最近交卷", async ({ page }) => {
  await registerAndLogin(page);
  const goalId = await createGoal(page);
  await page.goto("/partner");

  await expect(page.getByRole("tab")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "开始摸底" })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "再练一道" })).toHaveCount(0);
  await expect(page.getByTestId("partner-latest-record")).toHaveCount(0);
  await expect(page.getByText("我们的学习足迹")).toHaveCount(0);
  await expect(page.getByTestId("partner-greeting")).toContainText("我是小鲸鱼");

  await submitWrongPractice(page, goalId);
  await page.reload({ waitUntil: "networkidle" });
  const retry = page.getByRole("link", { name: "再练一道" });
  await expect(retry).toHaveCount(1);
  expect(await retry.getAttribute("href")).toMatch(
    new RegExp(`^/practice\\?goal=${goalId}&retry=[A-Za-z0-9_-]{6,100}$`),
  );
  await expect(page.getByRole("button", { name: "查看依据" })).toHaveCount(1);
  await expect(page.getByTestId("partner-latest-record")).toHaveCount(1);
  await expect(page.getByTestId("partner-latest-record")).not.toContainText("合成示例");
});

test("r6-B 无合法跟进链接只保留查看依据", async ({ page }) => {
  await registerAndLogin(page, "R6BNoLink");
  const goalId = await createGoal(page);
  await submitWrongPractice(page, goalId);
  await page.route("**/partner?_rsc=*", async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers["content-encoding"];
    delete headers["content-length"];
    const body = (await response.text()).replace(/retry=[A-Za-z0-9_-]+/g, "retry=invalid!");
    await route.fulfill({ status: response.status(), headers, body });
  });
  await page.goto("/me", { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "我的伙伴" }).first().click();
  await page.waitForURL("**/partner");
  await expect(page.getByRole("button", { name: "查看依据" })).toBeVisible();
  await expect(page.getByRole("link", { name: "再练一道" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "查看依据" })).toHaveCount(1);
});

test("r6-B 记忆海湾：列表内回执、置前、刷新、失败重试与忘记", async ({ page }) => {
  await registerAndLogin(page, "R6BMem");
  await createGoal(page);
  await page.goto("/partner");
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await expect(page.getByRole("heading", { name: "记忆海湾" })).toHaveCount(1);

  await page.getByRole("button", { name: "新记忆" }).click();
  await page.getByRole("textbox", { name: "记忆内容" }).fill("先给提示，再讲答案");
  await page.getByRole("button", { name: "确认保存" }).click();
  const receipt = page.getByTestId("memory-receipt");
  await expect(receipt).toHaveAttribute("role", "status");
  await expect(receipt).toContainText("仅当前目标有效");
  await expect(receipt).toContainText("单独授权");
  await expect(page.getByText("我记住了 1 条偏好")).toBeVisible();
  await expect(page.getByTestId("memory-bay-slot").getByRole("article").first()).toContainText(
    "先给提示，再讲答案",
  );
  await expect(page.locator('[data-testid="memory-bottle-celebration"] i')).toHaveCount(3);

  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "记忆海湾" }).click();
  await expect(page.getByText("先给提示，再讲答案")).toBeVisible();

  let failOnce = true;
  await page.route("**/api/partner-memory", async (route) => {
    if (failOnce && route.request().method() === "POST") {
      failOnce = false;
      return route.fulfill({
        status: 400,
        contentType: "application/json",
        body: '{"error":"模拟保存失败"}',
      });
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "新记忆" }).click();
  await page.locator("label").filter({ hasText: "学习时间" }).click();
  await page.getByRole("textbox", { name: "记忆内容" }).fill("每次专注 25 分钟");
  await page.getByRole("button", { name: "确认保存" }).click();
  await expect(page.getByRole("alert")).toContainText("模拟保存失败");
  await expect(page.getByRole("textbox", { name: "记忆内容" })).toHaveValue("每次专注 25 分钟");
  await expect(page.getByText("我记住了 1 条偏好")).toBeVisible();
  await page.getByRole("button", { name: "重试保存" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("我记住了 2 条偏好")).toBeVisible();
  await expect(page.getByTestId("memory-bay-slot").getByRole("article").first()).toContainText(
    "每次专注 25 分钟",
  );
  await page.unroute("**/api/partner-memory");

  await page.getByTestId("memory-bay-slot").getByRole("button", { name: "忘记" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("忘记这条记忆？");
  await page.getByRole("button", { name: "确认忘记" }).click();
  await expect(page.getByTestId("memory-receipt")).toContainText("原始练习记录仍保留");
});

test("r6-B 375/390/768 首屏主按钮与无横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await registerAndLogin(page, "R6BMob");
  const goalId = await createGoal(page);
  await page.goto("/partner");

  for (const [width, height] of [
    [390, 844],
    [375, 812],
    [768, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    const metrics = await page.evaluate(() => {
      const hub = document.querySelector('[data-testid="partner-hub"]');
      const primary = hub?.querySelector('[class*="primaryButton"]');
      const nav = document.querySelector(".mobile-bottom-nav");
      const hero = hub?.querySelector('[class*="hero"]');
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        primaryBottom: primary?.getBoundingClientRect().bottom ?? 0,
        navTop: nav?.getBoundingClientRect().top ?? Infinity,
        heroCols: hero ? getComputedStyle(hero).gridTemplateColumns.split(" ").length : 0,
      };
    });
    expect(metrics.overflow, `${width} 横向溢出`).toBe(false);
    if (width < 600) {
      expect(
        metrics.navTop - metrics.primaryBottom,
        `${width} 主按钮高于底栏`,
      ).toBeGreaterThanOrEqual(16);
    } else {
      expect(metrics.heroCols, `${width} 双栏`).toBe(2);
    }
  }

  await submitWrongPractice(page, goalId);
  await page.reload({ waitUntil: "networkidle" });
  for (const [width, height] of [
    [390, 844],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width, height });
    const metrics = await page.evaluate(() => {
      const hub = document.querySelector('[data-testid="partner-hub"]');
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        primaryBottom:
          hub?.querySelector('[class*="primaryButton"]')?.getBoundingClientRect().bottom ?? 0,
        navTop:
          document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect().top ?? Infinity,
      };
    });
    expect(metrics.overflow, `${width} 回访横向溢出`).toBe(false);
    expect(
      metrics.navTop - metrics.primaryBottom,
      `${width} 回访主按钮高于底栏`,
    ).toBeGreaterThanOrEqual(16);
  }
});
