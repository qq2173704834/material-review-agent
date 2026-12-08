import { test, expect } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { StudentGoal } from "../../src/domain/student-goal";

async function createGoal(request: APIRequestContext): Promise<StudentGoal> {
  const credentials = {
    username: "agent" + randomUUID().replaceAll("-", "").slice(0, 12),
    password: "Synthetic-agent-2026!",
  };
  expect((await request.post("/api/auth/register", { data: credentials })).status()).toBe(201);
  expect((await request.post("/api/auth/login", { data: credentials })).ok()).toBeTruthy();
  const created = await request.post("/api/goals", {
    data: { goal: { category: "cet6", region: "全国", minutesPerDay: 30 } },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const result: { goal: StudentGoal } = await created.json();
  return result.goal;
}

test("受控模型完成多步工具调用，Agent 故障退回普通回答", async ({ request }) => {
  const goal = await createGoal(request);
  const common = {
    useContext: true,
    planning: true,
    learning: true,
    goalId: goal.id,
  };

  const successful = await request.post("/api/assistant", {
    data: {
      ...common,
      requestId: randomUUID(),
      question: "请为我准备一组听力练习",
    },
  });
  expect(successful.ok(), await successful.text()).toBeTruthy();
  const answer = await successful.json();
  expect(answer.mode).toBe("live");
  expect(answer.agentSteps.map((step: { name: string }) => step.name)).toEqual([
    "getMyGoals",
    "createPractice",
  ]);
  expect(answer.actionLink?.href).toContain("/practice?");
  expect(answer.planCard).toBeUndefined();
  expect(answer.scheduleCard).toBeUndefined();

  const failed = await request.post("/api/assistant", {
    data: {
      ...common,
      requestId: randomUUID(),
      question: "服务中断时也请帮我准备一组听力练习",
    },
  });
  expect(failed.ok(), await failed.text()).toBeTruthy();
  const fallback = await failed.json();
  expect(fallback.warning).toBe("本次未能完成规划，已给出普通回答。");
  expect(fallback.agentSteps.map((step: { name: string }) => step.name)).toContain("getMyGoals");
  expect(fallback.planCard).toBeUndefined();
  expect(fallback.scheduleCard).toBeUndefined();
});

test("受控模型连续请求时遵守八步工具上限", async ({ request }) => {
  const goal = await createGoal(request);
  const response = await request.post("/api/assistant", {
    data: {
      requestId: randomUUID(),
      useContext: true,
      planning: true,
      learning: true,
      goalId: goal.id,
      question: "请按八步帮我规划听力复习",
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const answer = await response.json();
  expect(answer.agentSteps.length).toBe(8);
  expect(answer.answer).toContain("工具调用上限");
});
