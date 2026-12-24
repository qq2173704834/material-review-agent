import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("备考助手的计划先预览，再由本人选择采用，重试只写一次且可撤销", async ({
  playwright,
  baseURL,
}) => {
  const alice = await playwright.request.newContext({ baseURL });
  const bob = await playwright.request.newContext({ baseURL });
  try {
    for (const context of [alice, bob]) {
      const user = {
        username: "nat_" + randomUUID().replaceAll("-", "").slice(0, 12),
        password: "Synthetic-nat-plan-2026!",
      };
      expect((await context.post("/api/auth/register", { data: user })).status()).toBe(201);
      expect((await context.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
    }
    const created = await alice.post("/api/goals", {
      data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
    });
    expect(created.ok()).toBeTruthy();
    const { goal } = await created.json();
    const input = {
      requestId: randomUUID(),
      goalId: goal.id,
      planning: true,
      useContext: true,
      learning: true,
      question: "为我制定本周听力学习计划",
    };
    const before = (await (await alice.get("/api/preparation?goal=" + goal.id)).json()).state;
    expect((await bob.post("/api/assistant", { data: input })).ok()).toBeFalsy();
    const forgedIdentity = await alice.post("/api/assistant", {
      data: { ...input, userId: "00000000-0000-4000-8000-000000000000" },
    });
    expect(forgedIdentity.status()).toBe(400);
    const result = await alice.post("/api/assistant", { data: input });
    expect(result.ok()).toBeTruthy();
    const dismissedAnswer = await result.json();
    expect(dismissedAnswer.planCard.plan.items.length).toBeGreaterThan(0);
    const dismissed = await alice.post("/api/assistant/card-state", {
      data: {
        conversationId: dismissedAnswer.conversationId,
        cardId: dismissedAnswer.planCard.plan.id,
        type: "plan",
        state: { status: "dismissed", selected: [] },
        eventType: "dismissed",
        eventText: "暂不采用这份学习计划",
        acknowledgement: "好的，这份计划没有写入日程。",
      },
    });
    expect(dismissed.ok()).toBeTruthy();
    expect((await (await alice.get("/api/preparation?goal=" + goal.id)).json()).state).toEqual(
      before,
    );

    const confirmedResult = await alice.post("/api/assistant", {
      data: { ...input, requestId: randomUUID() },
    });
    expect(confirmedResult.ok()).toBeTruthy();
    const confirmation = "/api/assistant/confirm";
    const staleAnswer = await confirmedResult.json();
    const currentPreparation = await (await alice.get("/api/preparation?goal=" + goal.id)).json();
    const changedStage = await alice.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: currentPreparation.state.revision,
        command: {
          action: "stage",
          position: 0,
          stage: {
            id: randomUUID(),
            name: "确认前新增阶段",
            start: "",
            end: "",
          },
        },
      },
    });
    expect(changedStage.ok()).toBeTruthy();
    const staleConfirmation = await alice.post(confirmation, {
      data: { ...staleAnswer.planCard, selected: [0] },
    });
    expect(staleConfirmation.ok()).toBeFalsy();
    expect(await staleConfirmation.text()).toContain("学习计划已更新");
    const afterStaleConfirmation = (
      await (await alice.get("/api/preparation?goal=" + goal.id)).json()
    ).state;
    expect(afterStaleConfirmation.tasks).toEqual(before.tasks);
    expect(afterStaleConfirmation.stages).toHaveLength(1);

    const freshResult = await alice.post("/api/assistant", {
      data: { ...input, requestId: randomUUID() },
    });
    expect(freshResult.ok()).toBeTruthy();
    const answer = await freshResult.json();
    expect(answer.planCard.plan.items.length).toBeGreaterThan(0);
    expect(answer.safetyChecks.input.withinExamStudyScope).toBeTruthy();
    expect(answer.safetyChecks.output.pendingProposal).toBeTruthy();
    const steps = answer.agentSteps.map((s: { name: string }) => s.name);
    expect(steps.indexOf("getMySchedule")).toBeGreaterThanOrEqual(0);
    expect(steps.indexOf("draftStudyPlan")).toBeGreaterThan(steps.indexOf("getMySchedule"));
    expect(steps.length).toBeLessThanOrEqual(8);
    const beforeFreshConfirmation = (
      await (await alice.get("/api/preparation?goal=" + goal.id)).json()
    ).state;
    expect(beforeFreshConfirmation.tasks).toEqual(before.tasks);
    expect(beforeFreshConfirmation.stages).toHaveLength(1);
    const data = { ...answer.planCard, selected: [0] };
    expect((await bob.post(confirmation, { data })).ok()).toBeFalsy();
    expect(
      (
        await alice.post(confirmation, { data: { ...data, plan: { ...data.plan, minutes: 720 } } })
      ).ok(),
    ).toBeFalsy();
    const confirmations = await Promise.all([
      alice.post(confirmation, { data }),
      alice.post(confirmation, { data }),
    ]);
    expect(confirmations.map((r) => r.status())).toEqual([200, 200]);
    const saved = (await (await alice.get("/api/preparation?goal=" + goal.id)).json()).state;
    expect(saved.tasks.length).toBe(1);
    const undo = await alice.post("/api/preparation", {
      data: {
        goalId: goal.id,
        expectedRevision: saved.revision,
        command: { action: "undo", id: saved.history.at(-1).id },
      },
    });
    expect((await undo.json()).state.tasks).toEqual(before.tasks);
  } finally {
    await alice.dispose();
    await bob.dispose();
  }
});
