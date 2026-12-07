import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("慢速响应中止保留文本，错误可重试且每次分配新编号", async ({ page }) => {
  const user = {
    username: "stream" + randomUUID().slice(0, 8),
    password: "Synthetic-stream-2027!",
  };
  expect((await page.request.post("/api/auth/register", { data: user })).status()).toBe(201);
  expect((await page.request.post("/api/auth/login", { data: user })).ok()).toBeTruthy();
  // Delay the first response at the browser boundary so the stop button has a deterministic test window.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const requests: string[] = [];
    window.fetch = async (input, init): Promise<Response> => {
      if (input !== "/api/assistant" || init?.method !== "POST") return original(input, init);
      const { requestId } = JSON.parse(String(init.body));
      if (requests.includes(requestId))
        return Response.json({ error: "请求编号重复" }, { status: 400 });
      requests.push(requestId);
      if (requests.length === 1) {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode('data: {"type":"text","text":"已核对第一条"}\n\n'),
              );
              init.signal?.addEventListener(
                "abort",
                () => controller.error(new DOMException("停止", "AbortError")),
                { once: true },
              );
            },
          }),
          { headers: { "Content-Type": "text/event-stream" } },
        );
      }
      if (requests.length === 2)
        return new Response('data: {"type":"error","message":"服务暂时超时"}\n\n', {
          headers: { "Content-Type": "text/event-stream" },
        });
      return original(input, init);
    };
  });
  await page.goto("/me");
  await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
  const panel = page.getByRole("dialog", { name: "考试学习AI助手" });
  await panel.getByLabel("你的问题").fill("帮我解释阅读技巧");
  await panel.getByRole("button", { name: "发送", exact: true }).click();
  await expect(panel.getByText("已核对第一条", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "取消", exact: true }).click();
  await expect(panel.getByText("已停止等待回复。", { exact: false })).toBeVisible();
  await expect(panel.getByText("已核对第一条", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "重试回答" }).click();
  await expect(panel.getByText("服务暂时超时", { exact: false })).toBeVisible();
  await panel.getByRole("button", { name: "重试回答" }).click();
  await expect(panel.getByLabel("你的问题")).toHaveValue("");
});
