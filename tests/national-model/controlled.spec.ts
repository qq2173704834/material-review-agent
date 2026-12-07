import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
test("本地 SDK 根据工具回包继续、八步停止和中断降级", async ({ request }) => {
  const user = { username: "ctl_" + randomUUID().slice(0, 8), password: randomUUID() };
  expect((await request.post("/api/auth/register", { data: user })).ok()).toBeTruthy();
  expect((await request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  await request.post("/api/learning", {
    data: { action: "preferences", personalized: true, retainChat: true, externalEnabled: true },
  });
  const { goal } = await (
    await request.post("/api/goals", {
      data: { goal: { category: "cet6", minutesPerDay: 30, region: "全国" } },
    })
  ).json();
  const image = await sharp({
    create: { width: 100, height: 150, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const photo = await request.post("/api/study-image", {
    multipart: {
      purpose: "photo",
      vision: "yes",
      requirements: "正面免冠",
      image: { name: "合成.png", mimeType: "image/png", buffer: image },
    },
  });
  const inspected = await photo.json();
  expect(inspected.visual).toBe("取景边缘可再核对。");
  expect(inspected.checks[0].verdict).toBe("待确认");
  for (const question of ["练3题", "八步重复查询", "服务中断"]) {
    const response = await request.post("/api/assistant", {
      data: {
        requestId: randomUUID(),
        planning: true,
        useContext: true,
        learning: true,
        goalId: goal.id,
        question,
      },
    });
    expect(response.ok()).toBeTruthy();
    const answer = await response.json();
    if (question === "练3题") {
      expect(answer.agentSteps.map((s: { name: string }) => s.name)).toEqual([
        "getMyGoals",
        "createPractice",
      ]);
      expect(answer.actionLink.href).toContain("count=3");
    } else if (question === "八步重复查询") {
      expect(answer.agentSteps).toHaveLength(8);
      expect(answer.answer).toContain("上限");
    } else {
      expect(answer.warning).toContain("未能完成规划");
      expect(answer.agentSteps).toHaveLength(1);
    }
  }
});
