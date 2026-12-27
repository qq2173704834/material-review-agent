import { test, expect, type Page, type Route } from "@playwright/test";
import { join } from "node:path";

// Only the isolated Next host supplies a query-driven mount. No permanent test route is needed.
const PREVIEW = "http://localhost:3272";
test.skip(process.env.PARTNER_MEMORY_PREVIEW !== PREVIEW, "仅在 P1 隔离组件预览中运行");
const GOAL = "b6000000-1000-4000-8000-000000000001";
const OTHER = "b6000000-1000-4000-8000-000000000002";
const URL_A = PREVIEW + "/?goalId=" + GOAL + "&account=a&partnerName=阿屿";
const API = "**/api/partner-memory**";
const FIRST = {
  id: "a2000000-1000-4000-8000-000000000001",
  goalId: GOAL,
  kind: "teaching",
  text: "遇到难题，先给提示，让我自己试试",
  version: 1,
  updatedAt: "2026-12-23T11:30:00Z",
};
const ITEMS = [
  FIRST,
  {
    ...FIRST,
    id: "a2000000-1000-4000-8000-000000000002",
    kind: "time",
    goalId: null,
    text: "每次专注学习 25 分钟，休息 5 分钟",
    updatedAt: "2026-12-21T09:05:00Z",
  },
  {
    ...FIRST,
    id: "a2000000-1000-4000-8000-000000000003",
    text: "分析长难句时，先标出句子主干",
    updatedAt: "2026-12-18T02:20:00Z",
  },
];

async function shot(page: Page, name: string): Promise<void> {
  const folder = process.env.P1_EVIDENCE;
  if (folder) await page.screenshot({ path: join(folder, name + ".png") });
}
async function openBay(page: Page, responder?: (route: Route) => Promise<void>): Promise<void> {
  await page.route(API, responder ?? ((route) => route.fulfill({ json: { items: ITEMS } })));
  const response = await page.goto(URL_A);
  expect(await response?.text()).toContain("记忆海湾</h2>");
  await expect(page.locator('[data-running="true"]')).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "记忆海湾" })).toBeVisible();
}
async function switchMount(page: Page, goal: string, account = "a"): Promise<void> {
  await page.evaluate(
    ({ goal, account }) => {
      const next = new URL(location.href);
      next.searchParams.set("goalId", goal);
      next.searchParams.set("account", account);
      history.pushState(null, "", next);
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
    { goal, account },
  );
}
function pauseRequest(): { wait: Promise<void>; resume: () => void } {
  let resume = (): void => {};
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  return { wait, resume };
}
async function checkLayout(page: Page): Promise<void> {
  await expect(page.locator("article").first()).toBeVisible();
  const bottle = await page.getByRole("button", { name: /漂流瓶/ }).boundingBox();
  const add = await page.getByRole("button", { name: "新记忆", exact: true }).boundingBox();
  if (!bottle || !add) throw new Error("缺少新增入口");
  expect(
    Math.max(bottle.x - add.x - add.width, add.y - bottle.y - bottle.height),
  ).toBeGreaterThanOrEqual(0);
  const sizes = await page.locator("main").evaluate((main) => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    smallButtons: [...main.querySelectorAll("button")]
      .filter((b) => b.offsetWidth < 44 || b.offsetHeight < 44)
      .map((b) => b.textContent),
    padding: parseFloat(getComputedStyle(main.querySelector("article")!).paddingLeft),
    buttons: new Set([...main.querySelectorAll("button")].slice(1, 5).map((b) => b.offsetTop)).size,
    title: parseFloat(getComputedStyle(main.querySelector("h2")!).fontSize),
  }));
  expect(sizes.overflow).toBe(false);
  expect(sizes.smallButtons).toEqual([]);
  expect(sizes.buttons).toBe(1);
  expect(sizes.padding).toBeGreaterThanOrEqual(16);
  expect(sizes.title).toBeGreaterThanOrEqual(20);
}
async function motionFrame(
  page: Page,
  animation: string,
  duration: number,
  frame: number,
): Promise<void> {
  const motion = page.locator('[aria-hidden="true"]').filter({ has: page.locator("i") });
  await expect(motion.first()).toBeAttached({ timeout: 1500 });
  const info = await page.evaluate(
    ({ animation, frame }) => {
      const active = document
        .getAnimations()
        .filter((a): a is CSSAnimation => a instanceof CSSAnimation);
      const effect = active.find((a) => a.animationName.includes(animation));
      if (!effect) return null;
      const result = { duration: effect.effect?.getTiming().duration, state: effect.playState };
      for (const a of active.filter((a) => a.effect?.getTiming().iterations !== Infinity)) {
        a.pause();
        a.currentTime = frame;
      }
      return result;
    },
    { animation, frame },
  );
  expect(info).toEqual({ duration, state: "running" });
  await shot(page, animation);
  if (animation === "collect") {
    const lit = await page.evaluate(() => {
      const animations = document
        .getAnimations()
        .filter((a): a is CSSAnimation => a instanceof CSSAnimation);
      animations
        .filter((a) => a.playState === "paused")
        .forEach((a) => {
          a.currentTime = 950;
        });
      return animations.some(
        (a) => a.animationName.includes("glow") && a.effect?.getTiming().delay === 745,
      );
    });
    expect(lit).toBe(true);
    await shot(page, "glow");
  }
  await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "paused")
      .forEach((a) => a.play()),
  );
}

test("桌面实拍、三层气泡、分类、键盘新增、禁连点、保存入瓶与确认遗忘", async ({ page }) => {
  const hold = pauseRequest();
  const writes: unknown[] = [];
  const text = "复习时先用五分钟回顾上次的错题";
  await openBay(page, async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      expect(new URL(req.url()).search).toBe("?goalId=" + GOAL);
      return route.fulfill({ json: { items: ITEMS } });
    }
    writes.push({ method: req.method(), body: req.postDataJSON() });
    if (req.method() === "POST") {
      await hold.wait;
      return route.fulfill({
        json: { item: { ...FIRST, id: OTHER, text, kind: "time", goalId: null } },
      });
    }
    return route.fulfill({ json: { ok: true } });
  });
  await checkLayout(page);
  const bottle = page.getByRole("button", { name: /漂流瓶/ });
  await expect(page.locator("[data-depth]:visible")).toHaveCount(20);
  await expect(page.locator('[data-running="true"]')).toBeVisible();
  const loops = await page.evaluate(() =>
    document.getAnimations().map((a) => a.effect?.getTiming().duration),
  );
  expect(loops).toEqual(expect.arrayContaining([5800, 6600, 10000, 8000, 18000]));
  await shot(page, "desktop-1440x900");
  await page.getByRole("button", { name: "学习时间" }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button", { name: "全部", exact: true }).click();
  await bottle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: "教学偏好" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bottle).toBeFocused();
  await bottle.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("学习时间", { exact: true }).click();
  await dialog.getByText("全部目标").click();
  await dialog.getByRole("textbox").fill("  " + text + "  ");
  expect(writes).toEqual([]);
  const submit = dialog.getByRole("button", { name: "确认保存" });
  await submit.click();
  await expect(dialog.getByRole("button", { name: "处理中…" })).toBeDisabled();
  await dialog.locator("form").evaluate((form) => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator("body i")).toHaveCount(0);
  await expect(page.locator("article")).toHaveCount(3);
  hold.resume();
  await motionFrame(page, "collect", 980, 476);
  await expect(page.locator("article")).toHaveCount(4);
  await expect(bottle).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "阿屿记住了" })).toBeAttached();
  const first = page.getByRole("article", { name: text });
  await expect(first).toContainText("全部目标");
  await first.getByRole("button", { name: "忘记" }).click();
  await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
  await dialog.getByRole("button", { name: "取消" }).click();
  expect(writes).toHaveLength(1);
  await first.getByRole("button", { name: "忘记" }).click();
  await dialog.getByRole("button", { name: "确认忘记" }).click();
  await motionFrame(page, "release", 1050, 455);
  await expect(first).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "我记得的事" })).toBeFocused();
  expect(writes).toEqual([
    { method: "POST", body: { goalId: null, kind: "time", text, confirmed: true } },
    { method: "DELETE", body: { id: OTHER, version: 1, confirmed: true } },
  ]);
});

for (const width of [375, 390, 768]) {
  test("宽度 " + width + " 的边界、触屏、焦点和内容换行", async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      locale: "zh-CN",
    });
    try {
      await openBay(page);
      await checkLayout(page);
      await expect(page.locator("[data-depth]:visible")).toHaveCount(width <= 390 ? 10 : 20);
      await shot(page, `mobile-${width}x844`);
      await page.getByRole("button", { name: "新记忆", exact: true }).tap();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox").fill("做完一道题后，请让我先说说自己的思路。");
      if (width === 390) await shot(page, "mobile-dialog");
      await dialog.getByRole("button", { name: "取消" }).tap();
      await expect(page.getByRole("button", { name: "新记忆", exact: true })).toBeFocused();
      await page.getByRole("button", { name: /漂流瓶/ }).tap();
      await expect(dialog).toBeVisible();
    } finally {
      await page.close();
    }
  });
}

test("409 后重读失败只重试查询，草稿与最新版并列，重新确认后才写入新版本", async ({ page }) => {
  const puts: unknown[] = [];
  let reads = 0;
  const draft = "只提示关键的一步";
  await openBay(page, async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      reads++;
      if (reads === 2) return route.abort("internetdisconnected");
      return route.fulfill({
        json: { items: [reads === 1 ? FIRST : { ...FIRST, version: 4, text: "先提一个问题" }] },
      });
    }
    puts.push(req.postDataJSON());
    expect(req.method()).toBe("PATCH");
    return puts.length === 1
      ? route.fulfill({ status: 409, json: { error: "版本冲突" } })
      : route.fulfill({ json: { item: { ...FIRST, version: 5, text: draft } } });
  });
  const edit = page.getByRole("button", { name: "修改" });
  await edit.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill(draft);
  await dialog.getByRole("button", { name: "确认修改" }).click();
  await expect(dialog.getByRole("alert")).toContainText("未能读取");
  await dialog.getByRole("button", { name: "重新读取" }).click();
  await expect(dialog).toContainText("先提一个问题");
  await expect(dialog.getByRole("textbox")).toHaveValue(draft);
  await expect(page.locator("body i")).toHaveCount(0);
  expect(puts).toHaveLength(1);
  await shot(page, "version-conflict");
  await dialog.getByRole("button", { name: "确认修改最新版本" }).click();
  await expect(page.locator("article")).toContainText(draft);
  await expect(edit).toBeFocused();
  expect(puts).toEqual(
    [1, 4].map((version) => ({ id: FIRST.id, text: draft, version, confirmed: true })),
  );
});

test("忘记遇到版本冲突，回读发现已被删除，保持无动效空态", async ({ page }) => {
  let removed = false;
  await openBay(page, (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { items: removed ? [] : [FIRST] } });
    removed = true;
    return route.fulfill({ status: 409, json: { error: "请刷新" } });
  });
  await page.getByRole("button", { name: "忘记" }).click();
  await page.getByRole("button", { name: "确认忘记" }).click();
  await expect(page.getByRole("dialog")).toContainText("已被移除");
  await page.getByRole("button", { name: "关闭窗口" }).click();
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
  await expect(page.locator("body i")).toHaveCount(0);
});

test("加载、离线重试、去空格与 80 字边界，保存失败保留输入", async ({ page }) => {
  const gate = pauseRequest();
  const writes: unknown[] = [];
  let queries = 0;
  const text = "学".repeat(79) + "🐳";
  await page.setViewportSize({ width: 375, height: 812 });
  await openBay(page, async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      if (++queries === 1) {
        await gate.wait;
        return route.abort("internetdisconnected");
      }
      return route.fulfill({ json: { items: [] } });
    }
    writes.push(req.postDataJSON());
    if (writes.length === 1) return route.abort("internetdisconnected");
    if (writes.length === 2) return route.fulfill({ status: 400, json: { error: "内容需要调整" } });
    return route.fulfill({ json: { item: { ...FIRST, text } } });
  });
  await expect(page.getByText("正在读取记忆…")).toBeVisible();
  await expect(page.getByRole("button", { name: "新记忆", exact: true })).toBeDisabled();
  gate.resume();
  await expect(page.locator("section").getByRole("alert")).toContainText("检查网络");
  await page.getByRole("button", { name: "重新加载" }).click();
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
  await page.getByRole("button", { name: "新记忆", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const box = dialog.getByRole("textbox");
  const submit = dialog.getByRole("button", { name: "确认保存" });
  await box.fill("   ");
  await expect(submit).toBeDisabled();
  await box.fill(text + "长");
  await expect(submit).toBeDisabled();
  await expect(dialog.getByRole("alert")).toContainText("80");
  await box.fill("  " + text + " ");
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("检查网络");
  await expect(box).toHaveValue("  " + text + " ");
  await expect(page.locator("body i")).toHaveCount(0);
  const retry = dialog.getByRole("button", { name: "重试保存" });
  await retry.click();
  await expect(dialog.getByRole("alert")).toContainText("内容需要调整");
  await retry.click();
  await expect(page.locator("article h4")).toHaveText(text);
  await checkLayout(page);
  expect(writes).toEqual(Array(3).fill({ kind: "teaching", goalId: GOAL, text, confirmed: true }));
});

test("目标切换中断迟到的 GET，账号切换中断未决写入，不带入弹窗或全局项", async ({ page }) => {
  const read = pauseRequest(),
    write = pauseRequest();
  let otherReads = 0;
  const aborted: string[] = [];
  page.on("requestfailed", (req) => {
    if (req.url().includes("/api/partner-memory")) aborted.push(req.method());
  });
  await openBay(page, async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      await write.wait;
      return route.fulfill({ json: { item: { ...FIRST, goalId: OTHER } } });
    }
    if (new URL(req.url()).searchParams.get("goalId") === GOAL) {
      await read.wait;
      return route.fulfill({ json: { items: [FIRST] } });
    }
    otherReads++;
    return route.fulfill({ json: { items: otherReads === 1 ? [ITEMS[1]] : [] } });
  });
  await expect(page.getByText("正在读取记忆…")).toBeVisible();
  await switchMount(page, OTHER);
  await expect(page.locator("article")).toContainText("全部目标");
  await expect.poll(() => aborted).toContain("GET");
  read.resume();
  await page.getByRole("button", { name: "新记忆", exact: true }).click();
  await page.getByRole("textbox").fill("未保存的偏好");
  const pending = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().includes("/api/partner-memory"),
  );
  await page.getByRole("button", { name: "确认保存" }).click();
  await pending;
  await switchMount(page, OTHER, "b");
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
  await expect.poll(() => aborted).toContain("POST");
  write.resume();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.locator("body i")).toHaveCount(0);
});

test("低性能降级、离屏暂停、离屏编辑仅文字反馈、恢复动画", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 2 }),
  );
  await page.setViewportSize({ width: 1090, height: 650 });
  const many = Array.from({ length: 8 }, (_, i) => ({
    ...FIRST,
    id: `b2000000-0000-4000-8000-00000000000${i}`,
    text: "练习偏好 " + i,
  }));
  await openBay(page, (route) =>
    route.fulfill({
      json:
        route.request().method() === "GET"
          ? { items: many }
          : { item: { ...many[7], text: "改过的偏好", version: 2 } },
    }),
  );
  await expect(page.locator("[data-lite]")).toHaveCount(1);
  await expect(page.locator("[data-depth]:visible")).toHaveCount(10);
  await expect(page.locator('[data-running="true"]')).toHaveCount(1);
  for (const hidden of [true, false]) {
    await page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    await expect(page.locator('[data-running="' + String(!hidden) + '"]')).toHaveCount(1);
  }
  await page.setViewportSize({ width: 390, height: 650 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('[data-running="false"]')).toHaveCount(1);
  expect(
    await page
      .locator("[data-lite]")
      .evaluate((node) =>
        node.getAnimations({ subtree: true }).every((a) => a.playState === "paused"),
      ),
  ).toBe(true);
  await page.getByRole("button", { name: "修改" }).last().click();
  await page.getByRole("textbox").fill("改过的偏好");
  await page.getByRole("button", { name: "确认修改" }).click();
  await expect(page.getByText("已更新这条记忆").first()).toBeAttached();
  await expect(page.locator("body i")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /漂流瓶/ })).not.toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('[data-running="true"]')).toHaveCount(1);
});

test("减少动态效果下使用静态海湾，保存和忘记仍可操作并播报", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBay(page, (route) =>
    route.fulfill({
      json:
        route.request().method() === "GET"
          ? { items: [] }
          : route.request().method() === "POST"
            ? { item: FIRST }
            : { ok: true },
    }),
  );
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
  expect(
    await page.locator("section").evaluate((node) => node.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await shot(page, "reduced-empty");
  await page.getByRole("button", { name: /漂流瓶/ }).click();
  await page.getByRole("textbox").fill(FIRST.text);
  await page.getByRole("button", { name: "确认保存" }).click();
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: "记住了" })).toBeAttached();
  await expect(page.locator("body i")).toHaveCount(0);
  await page.getByRole("button", { name: "忘记" }).click();
  await page.getByRole("button", { name: "确认忘记" }).click();
  await expect(page.locator('[aria-live="polite"]').filter({ hasText: "已忘记" })).toBeAttached();
  await expect(page.locator("body i")).toHaveCount(0);
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
});

test("阻止越界或畸形响应，区分 401、404 与加载失败", async ({ page }) => {
  const replies = [
    { status: 200, json: { items: [{ ...FIRST, goalId: OTHER }] } },
    { status: 200, json: { items: [{ ...FIRST, version: "2" }] } },
    { status: 401, json: { error: "未登录" } },
    { status: 404, json: { error: "无权访问" } },
    { status: 500, json: { error: "内部信息" } },
    { status: 200, json: { items: [FIRST] } },
  ];
  await openBay(page, (route) => route.fulfill(replies.shift() ?? { status: 500 }));
  for (const expected of ["无法核对", "无法核对", "重新登录", "无权访问", "请稍后重试"]) {
    await expect(page.locator("section").getByRole("alert")).toContainText(expected);
    await expect(page.getByRole("button", { name: /漂流瓶/ })).toBeDisabled();
    await expect(page.locator("article")).toHaveCount(0);
    await page.getByRole("button", { name: "重新加载" }).click();
  }
  await expect(page.locator("article")).toContainText(FIRST.text);
});

test("遗忘失败时保留原卡片，回读冲突版本后必须再次确认", async ({ page }) => {
  const versions: number[] = [];
  await openBay(page, (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({
        json: { items: [versions.length ? { ...FIRST, version: 2, text: "已有更新" } : FIRST] },
      });
    versions.push(request.postDataJSON().version);
    if (versions.length === 1) return route.fulfill({ status: 500, json: { error: "请求失败" } });
    if (versions.length === 2) return route.fulfill({ status: 409, json: { error: "需更新版本" } });
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByRole("button", { name: "忘记" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "确认忘记" }).click();
  await expect(dialog.getByRole("alert")).toContainText("请稍后重试");
  await expect(page.locator("article")).toContainText(FIRST.text);
  await dialog.getByRole("button", { name: "重试忘记" }).click();
  await expect(dialog).toContainText("已有更新");
  await expect(page.locator("body i")).toHaveCount(0);
  expect(versions).toEqual([1, 1]);
  await dialog.getByRole("button", { name: "确认忘记最新版本" }).click();
  await expect(page.getByText(/还没有记忆/)).toBeVisible();
  expect(versions).toEqual([1, 1, 2]);
});

test("新增冲突时重新查询，保留输入和范围，不自动重复提交", async ({ page }) => {
  let posts = 0;
  let reads = 0;
  await openBay(page, (route) => {
    if (route.request().method() === "GET") {
      reads++;
      return route.fulfill({ json: { items: reads > 1 ? ITEMS : [] } });
    }
    posts++;
    return route.fulfill({ status: 409, json: { error: "请回读" } });
  });
  await page.getByRole("button", { name: "新记忆", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("全部目标").click();
  await dialog.getByRole("textbox").fill("请在最后总结公式");
  await dialog.getByRole("button", { name: "确认保存" }).click();
  await expect(dialog.getByRole("alert")).toContainText("列表已更新");
  await expect(dialog.getByRole("radio", { name: "全部目标" })).toBeChecked();
  await expect(dialog.getByRole("textbox")).toHaveValue("请在最后总结公式");
  await expect(page.locator("article")).toHaveCount(3);
  expect([posts, reads]).toEqual([1, 2]);
});

test("中间宽度与 320 窄屏点击区域不相交", async ({ page }) => {
  await openBay(page);
  for (const width of [735, 710, 690, 684, 648, 425, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await checkLayout(page);
  }
});
