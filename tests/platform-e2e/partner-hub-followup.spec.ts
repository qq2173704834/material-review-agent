import { expect, test, type Page } from "@playwright/test";

async function registerAndLogin(page: Page): Promise<void> {
  const username = `PartnerFollow${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const password = "Partner-Follow-Test-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: "跟进测试同学" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.status(), await login.text()).toBe(200);
}

async function createGoal(page: Page, category: string): Promise<string> {
  const response = await page.request.post("/api/goals", {
    data: {
      goal: {
        category,
        region: "全国",
        edition: "2026 年 6 月",
        subject: "",
        state: "active",
      },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).goal.id as string;
}

async function submitPracticeWithWrongAnswers(page: Page, goalId: string): Promise<void> {
  const start = await page.request.post("/api/practice?action=start", {
    data: { goalId, count: 3 },
  });
  expect(start.status(), await start.text()).toBe(200);
  const session = (await start.json()) as {
    id: string;
    items: Array<{
      answers?: string[];
      options?: Array<string | { id?: string; label?: string }>;
    }>;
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

test("B4 真实跟进：最多一条、理由可回查、仅合法 href 可行动", async ({ page }) => {
  await registerAndLogin(page);
  const goalId = await createGoal(page, "cet6");
  await submitPracticeWithWrongAnswers(page, goalId);
  await page.goto("/partner");

  const note = page.getByTestId("partner-followup-note");
  await expect(note).toContainText("上次留下的问题");
  const primaryLinks = page.getByRole("link", { name: "试一道题" });
  await expect(primaryLinks).toHaveCount(1);
  const href = await primaryLinks.getAttribute("href");
  expect(href).toMatch(new RegExp(`^/practice\\?goal=${goalId}&retry=[A-Za-z0-9_-]{6,100}$`));

  await page.getByRole("button", { name: "查看依据" }).click();
  const dialog = page.getByTestId("partner-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("来源：本人当前目标");
  await expect(dialog).toContainText("不推断跨次掌握情况或分数变化");
  await expect(dialog).not.toContainText("已解决");
  await expect(dialog).not.toContainText("能力掌握");
  await page.getByRole("button", { name: "知道了" }).click();
});

test("B4 成长日志与学习画像：真实已交卷口径与日期倒序", async ({ page }) => {
  await registerAndLogin(page);
  const goalId = await createGoal(page, "cet6");
  await submitPracticeWithWrongAnswers(page, goalId);
  await submitPracticeWithWrongAnswers(page, goalId);
  await page.goto("/partner");

  await page.getByRole("tab", { name: "成长日志" }).click();
  const items = page.getByTestId("milestone-list").locator("li");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("来源：已交卷练习批次");
  const dates = await items.locator("time").allTextContents();
  expect(
    dates.every((date) => /^\d{1,2} 月 \d{1,2} 日$|^\d{4} 年 \d{1,2} 月 \d{1,2} 日$/u.test(date)),
  ).toBe(true);

  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByText("来自 6 道已提交练习题")).toBeVisible();
  await expect(page.getByText("不含下方固定样题摸底")).toBeVisible();
  const metrics = page.locator('button[class*="metricButton"]');
  expect(await metrics.count()).toBeGreaterThan(0);
  await metrics.first().click();
  await expect(page.getByTestId("partner-dialog")).toContainText("最近最多 20 道已提交练习中");
  await expect(page.getByTestId("partner-dialog")).not.toContainText("分数提高");
});
