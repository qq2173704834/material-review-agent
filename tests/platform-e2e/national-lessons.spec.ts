import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import lessons from "../../src/domain/national-lessons.json" with { type: "json" };
import type { ContentEntry } from "../../src/domain/learning-content";
import type { CampusEvent } from "../../src/domain/campus";

test("原创课程可查可读，示例重置复原两组练习、冲突和材料", async ({ page }) => {
  const api = page.request;
  const lessonCounts = {
    cet6: lessons.entries.filter(({ content }) => content.category === "cet6").length,
    ncre: lessons.entries.filter(({ content }) => content.category === "ncre").length,
  };
  expect(lessonCounts).toEqual({ cet6: 16, ncre: 10 });
  for (const { content } of lessons.entries) {
    expect(content.text.length).toBeGreaterThanOrEqual(600);
    expect(content.text.length).toBeLessThanOrEqual(1500);
    expect(content.permission).toBe("自有原创");
    expect(content.author).toContain("AI先锋");
  }
  const sampleResponse = await api.post("/api/auth/sample");
  expect(sampleResponse.ok(), await sampleResponse.text()).toBeTruthy();
  const entries: ContentEntry[] = (await (await api.get("/api/learning")).json()).resources;
  for (const { content } of lessons.entries) {
    const found = entries.find((item) => item.content.title === content.title);
    expect(found?.content.url).toBe(content.url);
    expect(found?.content.text).toBe(content.text);
  }
  for (let i = 0; i < 3; i++) {
    const { goals } = await (await api.get("/api/goals")).json();
    expect(goals).toHaveLength(1);
    const preparation = await (await api.get("/api/preparation?goal=" + goals[0].id)).json();
    expect(preparation.state.tasks).toHaveLength(14);
    expect(preparation.state.tasks.filter((task: { doneOn: string }) => task.doneOn)).toHaveLength(
      12,
    );
    const { state } = await (await api.get("/api/campus")).json();
    const events: CampusEvent[] = state.events;
    expect(events).toHaveLength(3);
    const lab = events.find((e) => e.title === "示例实验课")!;
    const study = events.find((e) => e.title === "六级听力讨论")!;
    expect(lab.start < study.end && study.start < lab.end).toBeTruthy();
    const practice = await (await api.get("/api/practice?goal=" + goals[0].id)).json();
    expect(practice.topics).toHaveLength(2);
    expect(practice.mistakes.length).toBeGreaterThan(0);
    const { task } = await (await api.get("/api/tasks/" + goals[0].taskId)).json();
    expect(task.materials).toHaveLength(3);
    expect(task.noticeSource.originalText).toContain("缴费凭证");
    if (i < 2) expect((await api.post("/api/auth/reset-sample")).ok()).toBeTruthy();
  }
  const folder = "docs/national/review/B2";
  await mkdir(folder, { recursive: true });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const lesson = lessons.entries[width === 390 ? 0 : 1]!.content;
    await page.goto("/learn?q=" + encodeURIComponent(lesson.title));
    await page.getByRole("link", { name: lesson.title, exact: true }).click();
    await expect(page.locator("#learning-content")).toContainText(lesson.text.slice(0, 25));
    await page.screenshot({ path: folder + "/lesson-" + width + ".png" });
  }
});
