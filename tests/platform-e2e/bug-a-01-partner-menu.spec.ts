import { expect, test, type Page } from "@playwright/test";

async function registerAndLogin(page: Page): Promise<void> {
  const username = `a01${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const password = "BugfixA-Menu-2026!";
  const signup = await page.request.post("/api/auth/register", {
    data: { username, password, nickname: "A01 验证同学" },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const login = await page.request.post("/api/auth/login", {
    data: { username, password },
    headers: { Origin: "http://127.0.0.1:3311" },
  });
  expect(login.status(), await login.text()).toBe(200);
}

async function createGoal(page: Page): Promise<void> {
  const response = await page.request.post("/api/goals", {
    data: {
      goal: { category: "cet6", region: "全国", edition: "2026 年 6 月", state: "active" },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
}

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
  width: number;
}

interface LayoutMetrics {
  hero: Box;
  slot: Box;
  frame: Box;
  controls: Box;
  primaryText: string;
  primary: { top: number; bottom: number; height: number };
  mobileNavVisible: boolean;
  gapToMobileNav: number | null;
  viewportHeight: number;
  scrollWidth: number;
  innerWidth: number;
}

async function layoutMetrics(page: Page): Promise<LayoutMetrics | null> {
  return page.evaluate((): LayoutMetrics | null => {
    const hub = document.querySelector<HTMLElement>('[data-testid="partner-hub"]');
    const hero = document.querySelector<HTMLElement>('section[aria-label="伙伴主页"]');
    const slot = document.querySelector<HTMLElement>('[data-testid="partner-harbor-slot"]');
    const frame = document.querySelector<HTMLElement>('[data-testid="partner-harbor"]');
    const controls = frame?.querySelector<HTMLElement>('[aria-label="港湾操作"]') ?? null;
    const primary = slot?.nextElementSibling?.querySelector<HTMLElement>("a, button") ?? null;
    if (!hub || !hero || !slot || !frame || !controls || !primary) {
      return null;
    }
    const rect = (element: HTMLElement): Box => {
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height, width: box.width };
    };
    const nav = document.querySelector<HTMLElement>("nav.mobile-bottom-nav");
    const navBox = nav ? nav.getBoundingClientRect() : null;
    const primaryBox = primary.getBoundingClientRect();
    return {
      hero: rect(hero),
      slot: rect(slot),
      frame: rect(frame),
      controls: rect(controls),
      primaryText: primary.textContent?.trim() ?? "",
      primary: { top: primaryBox.top, bottom: primaryBox.bottom, height: primaryBox.height },
      mobileNavVisible: Boolean(
        navBox && navBox.width > 0 && navBox.height > 0 && getComputedStyle(nav!).visibility !== "hidden",
      ),
      gapToMobileNav: navBox ? navBox.top - primaryBox.bottom : null,
      viewportHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
}

test("bug-a-01 伙伴主页删除说明、港湾操作带完整且三个操作各触发一次", async ({ page }) => {
  await registerAndLogin(page);
  await createGoal(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/partner", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("partner-hub")).toBeVisible();
  await expect(page.getByTestId("partner-harbor")).toBeVisible();

  // 1) 整个 footerNote 已删除，且没有残留空隙（hero 后没有该段文案）
  await expect(page.getByText("仅展示本人已交卷的练习")).toHaveCount(0);
  await expect(page.getByText("不作为正式成绩或分数预测")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "伙伴主页" }).or(page.getByRole("tab", { name: "伙伴主页" }))).toBeVisible();

  // 2) 三种宽度档位的布局：操作带完整落在卡片内、底边不超过卡片底边
  for (const width of [1440, 1536, 1600, 1920, 1152, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/partner", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("partner-harbor")).toBeVisible();
    const metrics = await layoutMetrics(page);
    expect(metrics, `metrics@${width}`).not.toBeNull();
    if (!metrics) continue;
    expect(metrics.controls.height, `controls height@${width}`).toBeGreaterThanOrEqual(63.5);
    expect(metrics.controls.bottom, `controls bottom <= frame bottom@${width}`).toBeLessThanOrEqual(
      metrics.frame.bottom + 0.75,
    );
    expect(metrics.frame.bottom, `frame bottom <= hero bottom@${width}`).toBeLessThanOrEqual(
      metrics.hero.bottom + 0.75,
    );
    expect(metrics.controls.bottom, `controls bottom <= hero bottom@${width}`).toBeLessThanOrEqual(
      metrics.hero.bottom + 0.75,
    );
    expect(metrics.slot.height, `slot height matches frame@${width}`).toBeGreaterThanOrEqual(
      metrics.frame.height - 1,
    );
    expect(metrics.scrollWidth, `no horizontal overflow@${width}`).toBeLessThanOrEqual(
      metrics.innerWidth + 1,
    );
  }

  // 3) 手机 375/390：操作带 52px 完整、主按钮距底栏 ≥16px、页面无横向滚动
  for (const width of [375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/partner", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("partner-harbor")).toBeVisible();
    const metrics = await layoutMetrics(page);
    expect(metrics, `metrics@${width}`).not.toBeNull();
    if (!metrics) continue;
    expect(metrics.controls.height, `mobile controls height@${width}`).toBeGreaterThanOrEqual(51.5);
    expect(metrics.controls.height, `mobile controls height@${width}`).toBeLessThanOrEqual(53);
    expect(metrics.controls.bottom, `mobile controls bottom@${width}`).toBeLessThanOrEqual(
      metrics.frame.bottom + 0.75,
    );
    expect(metrics.frame.bottom, `mobile frame bottom@${width}`).toBeLessThanOrEqual(
      metrics.hero.bottom + 0.75,
    );
    expect(metrics.mobileNavVisible, `mobile nav visible@${width}`).toBe(true);
    expect(metrics.gapToMobileNav, `primary gap to bottom nav@${width}`).not.toBeNull();
    expect(metrics.gapToMobileNav ?? 0, `primary gap to bottom nav@${width}`).toBeGreaterThanOrEqual(16);
    expect(metrics.scrollWidth, `no horizontal overflow@${width}`).toBeLessThanOrEqual(
      metrics.innerWidth + 1,
    );
  }

  // 4) 桌面三个港湾操作：各触发一次且完整可用
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/partner", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("partner-harbor")).toBeVisible();
  await page.evaluate(() => {
    const state = window as unknown as { __talkEvents: number };
    state.__talkEvents = 0;
    window.addEventListener("study-assistant:open", () => {
      state.__talkEvents += 1;
    });
  });

  await page.locator('[data-harbor-control="talk"]').click();
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __talkEvents: number }).__talkEvents)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toHaveCount(0);

  await page.locator('[data-harbor-control="memory"]').click();
  await expect(page.getByTestId("partner-hub")).toHaveAttribute("data-active-tab", "memory");
  await expect(page.getByTestId("memory-bay-slot")).toBeVisible();
  await page.getByRole("tab", { name: "伙伴主页" }).click();
  await expect(page.getByTestId("partner-hub")).toHaveAttribute("data-active-tab", "home");

  await page.locator('[data-harbor-control="settings"]').click();
  await expect(page.getByTestId("partner-dialog")).toBeVisible();
  await expect(page.getByTestId("partner-dialog")).toHaveCount(1);
  await page.getByRole("button", { name: "取消" }).click();
  await expect(page.getByTestId("partner-dialog")).not.toBeVisible();

  // 5) 键盘：Tab 能到达港湾操作按钮，焦点环 2px 以上可见
  const talkButton = page.locator('[data-harbor-control="talk"]');
  await talkButton.focus();
  const outlineWidth = await talkButton.evaluate((element) => getComputedStyle(element).outlineWidth);
  expect(parseFloat(outlineWidth)).toBeGreaterThanOrEqual(2);
});
