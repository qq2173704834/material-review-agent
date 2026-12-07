import test from "node:test";
import assert from "node:assert/strict";
import { readAssistantStream } from "../../src/lib/assistant-stream.ts";
import { studyBudget } from "../../src/lib/study-budget.ts";

test("跨字节 SSE 帧和连续事件保留完整中文回答", async () => {
  const frames = [
    { type: "waiting" },
    { type: "text", text: "待核对" },
    { type: "done", answer: { answer: "待核对" } },
  ];
  const bytes = new TextEncoder().encode(
    frames.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
  );
  const source = new ReadableStream({
    start(ctrl) {
      for (let i = 0; i < bytes.length; i += 3) ctrl.enqueue(bytes.slice(i, i + 3));
      ctrl.close();
    },
  });
  const events = [];
  assert.deepEqual(
    await readAssistantStream(new Response(source), (e) => events.push(e)),
    frames[2].answer,
  );
  assert.deepEqual(events, frames);
});
test("中断与服务端错误分别可见", async () => {
  await assert.rejects(
    readAssistantStream(new Response("data: {}\n"), () => {}),
    /连接中断/,
  );
  await assert.rejects(
    readAssistantStream(new Response('data: {"type":"error","message":"本次超时"}\n\n'), () => {}),
    /本次超时/,
  );
});
test("按学生的周预算、日预算、显式跳过或已保存偏好拟定计划", () => {
  for (const [input, prior, expected] of [
    ["每周能学 10 小时", 30, 85],
    ["每天可以学习１.５小时", 0, 90],
    ["每周90分钟", 0, 12],
    ["跳过，先按默认时间规划", 0, 20],
    ["帮我规划", 0, 0],
    ["每天 999 小时", 30, 0],
    ["帮我规划", 45, 45],
  ])
    assert.equal(studyBudget(input, prior).minutesPerDay, expected);
});
