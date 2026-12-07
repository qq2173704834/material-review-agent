import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("资料出题、按原文批改、错题掌握与恢复，以及双账号隔离", async ({ playwright, baseURL }) => {
  const alice = await playwright.request.newContext({ baseURL }),
    bob = await playwright.request.newContext({ baseURL });
  try {
    for (const context of [alice, bob]) {
      const user = {
        username: "study_" + randomUUID().replaceAll("-", "").slice(0, 12),
        password: "Practice-fixture-2026!",
      };
      expect((await context.post("/api/auth/register", { data: user })).status()).toBe(201);
      expect((await context.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
    }
    const resourceId = "61c87dcd92819fd4e822ecd99b2d15be";
    const resource = await alice.get("/learn/" + resourceId);
    expect(resource.ok()).toBeTruthy();
    const raw = await resource.text();
    expect(raw).toContain("练 5 题");
    const created = await alice.post("/api/practice?action=start", {
      data: { resourceId, count: 5 },
    });
    expect(created.ok()).toBeTruthy();
    const session = await created.json();
    expect(session.items.length).toBeGreaterThan(0);
    expect(session.items[0].answers).toBeUndefined();
    const data = { id: session.id, responses: session.items.map(() => ["合成错误答案"]) };
    expect((await bob.post("/api/practice?action=submit", { data })).ok()).toBeFalsy();
    const graded = await alice.post("/api/practice?action=submit", { data });
    expect(graded.ok()).toBeTruthy();
    const result = await graded.json();
    for (const q of result.questions) expect(raw).toContain(q.quote.replaceAll("&", "&amp;"));
    expect(result.grades.every((g: { correct: boolean }) => !g.correct)).toBeTruthy();
    expect(
      (await (await alice.post("/api/practice?action=submit", { data })).json()).grades,
    ).toEqual(result.grades);
    const id = result.questions[0].id;
    for (const mastered of [true, false]) {
      expect(
        (await alice.post("/api/practice?action=mastery", { data: { id, mastered } })).ok(),
      ).toBeTruthy();
      expect(
        (await (await alice.get("/api/practice")).json()).mistakes.find(
          (q: { id: string }) => q.id === id,
        ).mastered,
      ).toBe(mastered);
    }
    expect((await (await bob.get("/api/practice")).json()).mistakes).toHaveLength(0);
    expect(
      (await bob.post("/api/practice?action=mastery", { data: { id, mastered: true } })).ok(),
    ).toBeFalsy();
  } finally {
    await alice.dispose();
    await bob.dispose();
  }
});
