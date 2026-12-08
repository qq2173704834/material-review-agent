import { test, expect } from "@playwright/test";
import type { AssistantAnswer } from "../../src/domain/assistant";
import type { CampusState } from "../../src/domain/campus";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const reviewDirectory = resolve("docs/national/review/B4");
mkdirSync(reviewDirectory, { recursive: true });

test("375px 助手核对通知、按项保存和撤销；旧提案与不同账号不能覆盖日程", async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await browser.newContext({ baseURL });
  try {
    for (const api of [page.request, other.request]) {
      const user = {
        username: "nat" + randomUUID().replaceAll("-", "").slice(0, 11),
        password: "Test-plan-schedule-2026!",
      };
      expect((await api.post("/api/auth/register", { data: user })).status()).toBe(201);
      expect((await api.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
    }
    const { goal } = await (
      await page.request.post("/api/goals", {
        data: { goal: { category: "cet6", region: "全国" } },
      })
    ).json();
    const question = "加入日程：2027年3月4日交英语报告；2027年3月5日交课程作业";
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/me");
    await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
    const panel = page.getByRole("dialog", { name: "考试学习AI助手" });
    await panel.getByText("回答设置", { exact: true }).click();
    await panel.getByRole("combobox", { name: "考试目标", exact: true }).selectOption(goal.id);
    await panel.getByLabel("本次使用所选目标的考试、地区、考期").check();
    await panel.getByLabel("你的问题").fill(question);
    const streamed = page.waitForResponse(
      (r) => r.url().endsWith("/api/assistant") && r.request().method() === "POST",
    );
    await panel.getByRole("button", { name: "发送", exact: true }).click();
    const wire = await streamed;
    expect(wire.headers()["content-type"]).toContain("text/event-stream");
    const scheduleCard = panel.getByRole("group", { name: "核对个人日程" });
    await expect(scheduleCard).toBeVisible();
    await scheduleCard.screenshot({
      path: resolve(reviewDirectory, "schedule-card-390.png"),
    });
    await page.setViewportSize({ width: 1440, height: 960 });
    await scheduleCard.screenshot({
      path: resolve(reviewDirectory, "schedule-card-1440.png"),
    });
    await page.setViewportSize({ width: 375, height: 812 });
    const frames = (await wire.text())
      .trim()
      .split("\n\n")
      .map((frame) => JSON.parse(frame.slice(6)));
    expect(frames.map((e) => e.type)).toContain("text");
    const card = frames.at(-1).answer.scheduleCard;
    const historySteps = panel
      .locator("details")
      .filter({ has: page.locator("summary").filter({ hasText: /^已完成 \d+ 步$/ }) });
    const summary = historySteps.locator("summary");
    await summary.click();
    await expect(historySteps.locator("ol")).toContainText("预览日程变更");
    await summary.click();
    await expect(historySteps.locator("ol")).toBeHidden();
    const receipt = { ...card, selected: [0] };
    expect(
      (await other.request.post("/api/assistant/confirm?kind=schedule", { data: receipt })).ok(),
    ).toBeFalsy();
    const current = async (): Promise<CampusState> =>
      (await (await page.request.get("/api/campus")).json()).state;
    expect((await current()).events).toHaveLength(0);
    const preview = panel.getByRole("group", { name: "核对个人日程" });
    await preview.getByRole("checkbox").nth(1).uncheck();
    await preview.getByRole("button", { name: "确认保存日程" }).click();
    await expect(preview.getByRole("button", { name: "撤销本次变更" })).toBeVisible();
    expect((await current()).events).toHaveLength(1);
    expect((await current()).events[0]?.end).toBe("2027-03-04");
    expect(
      (await page.request.post("/api/assistant/confirm?kind=schedule", { data: receipt })).ok(),
    ).toBeTruthy();
    expect((await current()).events).toHaveLength(1);
    await preview.getByRole("button", { name: "撤销本次变更" }).click();
    await expect(preview.getByText("已撤销。")).toBeVisible();
    expect((await current()).events).toHaveLength(0);
    const ask = async (question: string): Promise<AssistantAnswer> =>
      await (
        await page.request.post("/api/assistant", {
          data: {
            requestId: randomUUID(),
            goalId: goal.id,
            planning: true,
            useContext: true,
            learning: true,
            question,
          },
        })
      ).json();
    const first = await ask(question),
      second = await ask(question);
    const firstConfirmation = await page.request.post("/api/assistant/confirm?kind=schedule", {
      data: {
        ...first.scheduleCard,
        selected: [1],
        conversationId: first.conversationId,
        cardType: "schedule",
      },
    });
    expect(firstConfirmation.ok(), await firstConfirmation.text()).toBeTruthy();
    const firstHistory = await (
      await page.request.get("/api/assistant?conversation=" + first.conversationId)
    ).json();
    expect(
      firstHistory.messages.find(
        (message: { payload: { scheduleCard?: { schedule: { id: string } } } }) =>
          message.payload.scheduleCard?.schedule.id === first.scheduleCard?.schedule.id,
      )?.payload.cardState.status,
    ).toBe("confirmed");
    expect(firstHistory.messages.at(-1).payload.answer).toContain("已保存");
    expect(
      (
        await page.request.post("/api/assistant/confirm?kind=schedule", {
          data: { ...second.scheduleCard, selected: [0] },
        })
      ).ok(),
    ).toBeFalsy();
    expect((await ask("查看我的日程")).scheduleCard).toBeUndefined();
    const moveDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const campus = await current();
    const eventId = randomUUID();
    expect(
      (
        await page.request.post("/api/campus", {
          data: {
            action: "save",
            expectedRevision: campus.revision,
            events: [
              {
                id: eventId,
                title: "听力精听",
                kind: "其他",
                start: `${moveDate}T19:00`,
                end: `${moveDate}T20:00`,
                sourceUrl: "",
                sourceId: "",
              },
            ],
          },
        })
      ).ok(),
    ).toBeTruthy();
    const moveAnswer = await ask("请把听力精听挪一下");
    expect(moveAnswer.scheduleCard?.schedule.move?.slots.length).toBeGreaterThan(0);
    const moveTo = moveAnswer.scheduleCard!.schedule.move!.slots[0]!;
    expect(
      (
        await page.request.post("/api/assistant/confirm?kind=schedule", {
          data: {
            ...moveAnswer.scheduleCard,
            selected: [0],
            moveTo,
            conversationId: moveAnswer.conversationId,
            cardType: "schedule",
          },
        })
      ).ok(),
    ).toBeTruthy();
    expect((await current()).events.find((event) => event.id === eventId)?.start).toBe(
      moveTo.start,
    );
    const practice = await ask("关于阅读的练习题，练 3 题");
    expect(practice.actionLink?.href).toContain("count=3");
    expect(practice.practiceCard?.items.length).toBeGreaterThan(0);
    expect(practice.practiceCard?.items[0]).not.toHaveProperty("answers");
    expect(practice.practiceCard?.items[0]).not.toHaveProperty("quote");
    const practiceItem = practice.practiceCard!.items[0]!;
    const practiceAnswer = await page.request.post("/api/practice?action=answer", {
      data: {
        id: practice.practiceCard!.sessionId,
        itemId: practiceItem.id,
        response: ["合成错答"],
        conversationId: practice.conversationId,
      },
    });
    expect(practiceAnswer.ok()).toBeTruthy();
    expect((await practiceAnswer.json()).grade.correct).toBeFalsy();
    const practiceHistory = await (
      await page.request.get("/api/assistant?conversation=" + practice.conversationId)
    ).json();
    expect(
      practiceHistory.messages.find(
        (message: { payload: { resultCards?: Array<{ type: string; id: string }> } }) =>
          message.payload.resultCards?.some(
            (card) => card.type === "practice" && card.id === practice.practiceCard?.id,
          ),
      )?.payload.cardState.answers[practiceItem.id].response,
    ).toEqual(["合成错答"]);
    expect(practiceHistory.messages.at(-1).payload.answer).toContain("解析已显示");
    expect((await ask("报名前检查材料")).actionLink?.href).toContain("view=materials");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBeTruthy();
  } finally {
    await other.close();
  }
});
