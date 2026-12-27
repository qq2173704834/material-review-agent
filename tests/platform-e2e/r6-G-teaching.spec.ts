import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { SENTENCE_DEMO } from "../../src/domain/sentence-explanation";

async function seed(page: Page): Promise<void> {
  const credentials = {
    username: "r6g_" + randomUUID().slice(0, 8),
    password: "Synthetic-test-2026!",
  };
  const api = page.request;
  expect((await api.post("/api/auth/register", { data: credentials })).ok()).toBeTruthy();
  expect((await api.post("/api/auth/login", { data: credentials })).ok()).toBeTruthy();
  const goal = (
    await (
      await api.post("/api/goals", {
        data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
      })
    ).json()
  ).goal;
  const goalId = goal.id;
  const session = await (
    await api.post("/api/practice?action=start", { data: { goalId, count: 5, topic: "听力转折" } })
  ).json();
  expect(session.items.length).toBeGreaterThan(0);
  expect(
    (
      await api.post("/api/practice?action=submit", {
        data: { id: session.id, responses: session.items.map(() => ["合成错误答案"]) },
      })
    ).ok(),
  ).toBeTruthy();
  const title = (await (await api.get("/api/practice?goal=" + goalId)).json()).mistakes[0].topic;
  const state = async (): Promise<{ revision: number; stages: { id: string }[] }> =>
    (await (await api.get("/api/preparation?goal=" + goalId)).json()).state;
  const save = async (command: unknown): Promise<void> => {
    expect(
      (
        await api.post("/api/preparation", {
          data: { goalId, expectedRevision: (await state()).revision, command },
        })
      ).ok(),
    ).toBeTruthy();
  };
  if (!(await state()).stages.length)
    await save({
      action: "stage",
      stage: { id: randomUUID(), name: "专项", start: "", end: "" },
      position: 0,
    });
  await save({
    action: "task",
    task: {
      id: randomUUID(),
      title,
      stageId: (await state()).stages[0]!.id,
      date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date()),
      minutes: 15,
      actualMinutes: null,
      doneOn: "",
      resourceId: "",
      locked: false,
    },
  });
}

async function external(page: Page, externalEnabled: boolean): Promise<void> {
  expect(
    (
      await page.request.post("/api/learning", {
        data: { action: "preferences", personalized: true, retainChat: false, externalEnabled },
      })
    ).ok(),
  ).toBeTruthy();
}

async function probe(page: Page, button: Locator, box: Locator, label: string): Promise<void> {
  await button.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  for (const element of [button, box.locator("..")]) {
    const size = await element.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return {
        width: rect.width,
        height: rect.height,
        visible: node.contains(target),
        overflow: document.documentElement.scrollWidth - innerWidth,
        controlOverflow: node.scrollWidth - node.clientWidth,
      };
    });
    console.log(label, JSON.stringify(size));
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
    expect(size.visible).toBeTruthy();
    expect(size.overflow).toBeLessThanOrEqual(0);
    expect(size.controlOverflow).toBeLessThanOrEqual(1);
  }
  const dir = process.env.R6G_SHOTS;
  if (dir) await page.screenshot({ path: join(dir, label + ".png"), animations: "disabled" });
}

async function fixtureShot(page: Page, scope: Locator, label: string): Promise<void> {
  const dir = process.env.R6G_SHOTS;
  if (!dir) return;
  const text = scope.getByText(/^已外发 ·/);
  await text.evaluate((el) => {
    const note = document.createElement("strong");
    note.setAttribute("data-r6-test", "fixture");
    note.style.cssText = "display:block;color:#7a4100;font-size:15px;line-height:24px";
    note.textContent = "测试替身示意 · 未调用真实模型";
    el.prepend(note);
    el.scrollIntoView({ block: "center", behavior: "instant" });
  });
  await page.screenshot({
    path: join(dir, label + "-fixture-390x844.png"),
    animations: "disabled",
  });
  await page.locator('[data-r6-test="fixture"]').evaluate((node) => node.remove());
}

for (const action of ["coach", "sentence"] as const) {
  test(action + " · 单次确认、关闭、键盘与四档实拍", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const coach = action === "coach";
    const url = coach ? "/api/coach-evidence" : "/api/learn/sentence";
    const calls: (string | undefined)[] = [];
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === url)
        calls.push(request.headers()["x-teaching-consent"]);
    });
    await seed(page);
    await external(page, true);
    await page.goto(coach ? "/" : "/learn/sentence");
    if (coach) await page.getByRole("button", { name: "为什么推荐？" }).click();
    const scope = coach ? page.getByRole("region", { name: "错题分析" }) : page.locator("main");
    const box = scope.getByRole("checkbox", { name: /仅本次允许外部/ });
    const run = scope.getByRole("button", { name: coach ? /^(进一步分析|重试)$/ : /^开始拆解$/ });
    await expect(box).not.toBeChecked();
    expect(calls).toEqual([]);
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [375, 812],
      [768, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await probe(page, run, box, action + "-" + width + "x" + height);
    }
    await run.click();
    await expect(scope.getByText(/未授权本次外发/)).toBeVisible();
    expect(calls).toEqual([undefined]);
    await box.focus();
    await page.keyboard.press("Space");
    await expect(box).toBeChecked();
    await external(page, false);
    await run.click();
    await expect(scope.getByText(/仅本地 · 外部处理已关闭/)).toBeVisible();
    await expect(box).not.toBeChecked();
    await page.setViewportSize({ width: 390, height: 844 });
    await probe(page, run, box, action + "-disabled-390x844");
    await external(page, true);
    await box.check();
    if (!coach) {
      const input = page.getByLabel("输入一个英文长句");
      await input.fill("This short example is only for a local check.");
      await expect(box).not.toBeChecked();
      await input.fill(SENTENCE_DEMO);
      await box.check();
    }
    await run.click();
    await expect(scope.getByText(/仅本地 · 模拟模式或额度不足/)).toBeVisible();
    await expect(box).not.toBeChecked();
    expect(calls).toEqual([undefined, action + "-once", action + "-once"]);
    await expect(scope.getByText(/结果已核验并采纳/)).toHaveCount(0);

    // Exercise display states using labeled response doubles only.
    let attempt = 0;
    await page.route("**" + url, async (route) => {
      const source = await (await route.fetch()).json();
      const receipt =
        attempt++ === 0
          ? { state: "rejected", requests: 1, responded: true, reason: "invalid" }
          : { state: "adopted", requests: 1 };
      if (receipt.state === "rejected" && !coach)
        source.explanation.steps[0].narration = "不能采用的模拟外部内容";
      if (receipt.state === "adopted") {
        if (coach) {
          source.advice = {
            ...source.advice,
            source: "model",
            title: "合成讲解",
            detail: "可能原因：可能忽略转折。验证动作：对照原文。",
            retryHref: null,
          };
          source.completed = true;
          source.notice = null;
          if (attempt === 2) source.advice.facts[0].stem = "不一致的题干";
        } else {
          source.mode = "live";
          source.valid = true;
          if (attempt === 2) source.explanation.tokens.reverse();
        }
      }
      await route.fulfill({ json: { ...source, receipt } });
    });
    await box.check();
    await run.click();
    await expect(scope.getByText("已外发 · 未采纳 · 结果未通过核验")).toBeVisible();
    await expect(scope.getByText("不能采用的模拟外部内容")).toHaveCount(0);
    await fixtureShot(page, scope, action + "-rejected");
    await box.check();
    await run.click();
    await expect(scope.getByText(/未核实 · 未采纳/)).toBeVisible();
    await expect(scope.getByText(/结果已核验并采纳/)).toHaveCount(0);
    await box.check();
    await run.click();
    await expect(scope.getByText("已外发 · AI 结果已核验并采纳")).toBeVisible();
    await fixtureShot(page, scope, action + "-adopted");
    if (coach) {
      await scope.getByRole("button", { name: "回看第 1 题" }).click();
      await expect(page.locator("[data-coach-fact]").first()).toBeFocused();
    } else await expect(page.getByRole("button", { name: "空间拆解" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}
