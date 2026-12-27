import { expect, test, type Page } from "@playwright/test";
import {
  isSafePartnerHref,
  partnerGreeting,
  validatePartnerName,
} from "@/components/partner-hub/partner-hub-view";

const GOAL_ID = "11111111-2222-4333-8444-555555555555";

async function registerAndLogin(page: Page): Promise<{ username: string; password: string }> {
  const username = `PartnerHub${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const password = "Partner-Hub-Test-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: "伙伴测试同学" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", { data: { username, password } });
  expect(login.status(), await login.text()).toBe(200);
  return { username, password };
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

test("B4 纯函数：名字校验、问候与跟进链接白名单", () => {
  expect(validatePartnerName("").valid).toBe(false);
  expect(validatePartnerName("   ").valid).toBe(false);
  expect(validatePartnerName("阿屿同学陪伴小鲸鱼").valid).toBe(false);
  expect(validatePartnerName("  阿屿  ").value).toBe("阿屿");
  expect(validatePartnerName("一二三四五六七八").valid).toBe(true);
  expect(partnerGreeting(Date.UTC(2026, 0, 1, 15, 0), "阿屿", "简洁高效", false)).toContain(
    "晚上好，我是阿屿",
  );
  expect(partnerGreeting(Date.UTC(2026, 0, 1, 0, 0), "阿屿", "专业导师", true)).toContain(
    "早上好，我是阿屿",
  );
  expect(
    isSafePartnerHref(
      `/practice?goal=${GOAL_ID}&retry=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`,
      GOAL_ID,
    ),
  ).toBe(true);
  expect(isSafePartnerHref("https://example.com/practice", GOAL_ID)).toBe(false);
  expect(isSafePartnerHref("//example.com/practice", GOAL_ID)).toBe(false);
  expect(isSafePartnerHref("javascript:alert(1)", GOAL_ID)).toBe(false);
  expect(
    isSafePartnerHref(
      `/practice?goal=99999999-2222-4333-8444-555555555555&retry=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`,
      GOAL_ID,
    ),
  ).toBe(false);
  expect(isSafePartnerHref(`/practice?goal=${GOAL_ID}`, GOAL_ID)).toBe(false);
});

test("B4 伙伴页：无登录、无目标、四标签与设置交互", async ({ page }) => {
  await page.goto("/partner");
  await expect(page).toHaveURL(/\/login\?next=%2Fpartner/u);

  await registerAndLogin(page);
  await page.goto("/partner");
  await expect(page.getByTestId("partner-no-goal")).toBeVisible();
  await expect(page.getByRole("link", { name: "完成首次设置" })).toHaveAttribute(
    "href",
    "/welcome",
  );

  await createGoal(page, "cet6");
  await page.goto("/partner");
  const hub = page.getByTestId("partner-hub");
  await expect(hub).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(4);
  await expect(page.getByTestId("partner-goal-title")).toContainText("大学英语六级");
  await expect(page.getByTestId("partner-greeting")).toContainText("我是小鲸鱼");
  await expect(page.getByTestId("partner-harbor-slot")).toBeVisible();
  const ratio = await page.evaluate(() => {
    const hero = document.querySelector(
      '[data-testid="partner-hub"] section[aria-label="伙伴主页"]',
    );
    const scene = document.querySelector('[data-testid="partner-harbor-slot"]');
    return scene && hero
      ? scene.getBoundingClientRect().width / hero.getBoundingClientRect().width
      : 0;
  });
  expect(ratio).toBeGreaterThan(0.55);

  await page.getByRole("button", { name: "伙伴设置" }).click();
  const dialog = page.getByTestId("partner-dialog");
  await expect(dialog).toBeVisible();
  await page.getByLabel("给小鲸鱼起个名字（1–8 个字符）").fill("");
  await page.getByRole("button", { name: "保存本次预览" }).click();
  await expect(dialog.getByRole("alert")).toContainText("1–8 个字符");
  await page.getByLabel("给小鲸鱼起个名字（1–8 个字符）").fill("阿屿同学陪伴小鲸鱼");
  await page.getByRole("button", { name: "保存本次预览" }).click();
  await expect(dialog.getByRole("alert")).toContainText("最多 8 个字符");
  await page.getByLabel("给小鲸鱼起个名字（1–8 个字符）").fill("阿屿");
  await page.getByLabel("陪伴语气").selectOption("专业导师");
  await page.getByTestId("settings-save").click();
  await expect(hub).toHaveAttribute("data-partner-name", "阿屿");
  await expect(hub).toHaveAttribute("data-tone", "专业导师");
  await expect(page.getByTestId("partner-greeting")).toContainText("我是阿屿");
  await expect(page.getByTestId("partner-notice")).toContainText("尚未同步到已有 AI 助手");
  expect(
    await page.evaluate(() => document.activeElement?.textContent?.includes("伙伴设置") ?? false),
  ).toBe(true);

  await page.getByRole("tab", { name: "伙伴主页" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(hub).toHaveAttribute("data-active-tab", "portrait");
  await page.keyboard.press("End");
  await expect(hub).toHaveAttribute("data-active-tab", "log");
  await page.keyboard.press("Home");
  await expect(hub).toHaveAttribute("data-active-tab", "home");

  await page.getByRole("button", { name: /聊聊/u }).click();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "记忆海湾" }).click();
  const hubGoalId = await hub.getAttribute("data-goal-id");
  expect(hubGoalId).toBeTruthy();
  await expect(page.getByTestId("memory-bay-slot")).toHaveAttribute(
    "data-goal-id",
    String(hubGoalId),
  );
  await expect(page.getByTestId("memory-bay-slot").getByText(/还没有记忆/u)).toBeVisible();
  await page.getByRole("tab", { name: "成长日志" }).click();
  await expect(page.getByTestId("milestone-empty")).toBeVisible();
});

test("B4 学习画像：六级摸底、自我描述、未测维度与切换目标清空", async ({ page }) => {
  await registerAndLogin(page);
  const cet6Id = await createGoal(page, "cet6");
  await page.goto("/partner");
  const hub = page.getByTestId("partner-hub");
  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByTestId("portrait-no-records")).toBeVisible();
  await expect(page.getByTestId("assessment-start")).toBeVisible();

  await page.getByTestId("assessment-start").click();
  const writesBefore = { count: 0 };
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) writesBefore.count += 1;
  });
  for (let index = 0; index < 4; index += 1) {
    await page.locator('label:has(input[type="radio"])').first().click();
    const next = page.getByRole("button", { name: "下一题" });
    if (await next.count()) await next.click();
  }
  await page.getByRole("button", { name: "说说自己" }).click();
  await page.getByRole("button", { name: "交卷并查看观察" }).click();
  await page.getByRole("button", { name: "收起摸底题卡" }).click();
  expect(writesBefore.count).toBe(0);

  const summary = page.getByTestId("assessment-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toContainText("自我描述（不计分");
  await expect(summary).toContainText("未评估");
  await expect(summary).toContainText("仅本次结果 · 未保存");
  await expect(summary).not.toContainText("听力转折 0 / 0");

  await page.request.post("/api/goals", {
    data: {
      id: cet6Id,
      goal: {
        category: "cet6",
        region: "全国",
        edition: "2026 年 6 月",
        state: "archived",
      },
    },
  });
  await createGoal(page, "cet4");
  await page.goto("/partner");
  await expect(page.getByTestId("partner-goal-title")).toContainText("大学英语四级");
  await page.getByRole("tab", { name: "学习画像" }).click();
  await expect(page.getByTestId("assessment-start")).toHaveCount(0);
  await expect(page.getByTestId("assessment-summary")).toHaveCount(0);
  await expect(hub).toHaveAttribute("data-active-tab", "portrait");
});

for (const width of [375, 390, 768, 1440]) {
  test(`B4 响应式与可访问性：${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await registerAndLogin(page);
    await createGoal(page, "cet6");
    await page.goto("/partner");
    await expect(page.getByTestId("partner-hub")).toBeVisible();
    const metrics = await page.evaluate(
      (): {
        scrollWidth: number;
        innerWidth: number;
        small: number[];
        fontSize: string;
        lineHeight: string;
      } => {
        const visible = (element: Element): boolean => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden"
          );
        };
        const buttons = [...document.querySelectorAll('[data-testid="partner-hub"] button')].filter(
          visible,
        );
        const small = buttons
          .map((button) => Math.round(button.getBoundingClientRect().height))
          .filter((height) => height < 44);
        const hub = document.querySelector('[data-testid="partner-hub"]');
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          small,
          fontSize: hub ? getComputedStyle(hub).fontSize : "",
          lineHeight: hub ? getComputedStyle(hub).lineHeight : "",
        };
      },
    );
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    expect(metrics.small).toEqual([]);
    expect(metrics.fontSize).toBe("15px");
    expect(metrics.lineHeight).toBe("24px");

    await page.getByRole("tab", { name: "记忆海湾" }).focus();
    const outline = await page.evaluate(() =>
      document.activeElement ? getComputedStyle(document.activeElement).outlineWidth : "0px",
    );
    expect(outline).not.toBe("0px");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const duration = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="partner-panel"]');
      return panel ? getComputedStyle(panel).animationDuration : "";
    });
    expect(duration).toBe("0s");
  });
}
