import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canAnalyze,
  requestAnalysis,
  parseAnalysis,
  analysisFailure,
} from "../../src/lib/coach-analysis-client.ts";
const goalId = "70a5d1c0-901a-4b75-934a-46447439c26e";
const first = {
  id: "d87286ea-5382-43c9-b47e-db3564459939",
  stem: "哪一天？",
  response: "周一",
  correct: "周三",
  quote: "Wednesday",
};
const second = { ...first, id: "7f454401-5899-4da8-89fa-16fe64833932", quote: null };
const facts = [first, second];
const advice = {
  source: "model",
  title: "可能忽略改期",
  detail: "可能原因：可能忽略改期。\n验证动作：圈出最终日期。",
  facts: [second],
  retryHref: null,
};
const payload = { completed: true, notice: null, advice };
test("accept one or two unique current UUID facts", () => {
  assert.ok(canAnalyze(goalId, facts));
  assert.ok(canAnalyze(goalId, [first]));
  assert.ok(!canAnalyze("goal", facts));
  for (const invalid of [
    [],
    [null],
    [first, first],
    [first, second, first],
    ...[
      { id: "bad" },
      { stem: " " },
      { response: null },
      { correct: "" },
      { quote: "x".repeat(241) },
    ].map((change) => [{ ...first, ...change }]),
  ])
    assert.ok(!canAnalyze(goalId, invalid));
});
test("preserve explicit labels and current numbering", () => {
  assert.deepEqual(parseAnalysis(payload, facts), {
    kind: "model",
    reason: "可能忽略改期。",
    action: "圈出最终日期。",
    references: [1],
  });
  assert.deepEqual(
    parseAnalysis({ ...payload, advice: { ...advice, facts: [second, first] } }, facts).references,
    [1, 0],
  );
});
test("fail closed on incomplete, malformed or rule output", () => {
  for (const value of [
    null,
    {},
    { ...payload, completed: 1 },
    { ...payload, completed: false },
    { ...payload, notice: "异常" },
    ...[
      { source: "rule" },
      { title: "" },
      { retryHref: "/anything" },
      { facts: [] },
      { facts: [second, second] },
      ...[
        "没有可解析的标记",
        "可能原因：  验证动作：检查",
        "可能原因：错。验证动作：检查。验证动作：重做",
        advice.detail + "https://test.invalid",
        advice.detail + "<b>",
      ].map((detail) => ({ detail })),
    ].map((change) => ({ ...payload, advice: { ...advice, ...change } })),
  ])
    assert.equal(parseAnalysis(value, facts).kind, "failure");
});
test("reject foreign or altered references even alongside a valid one", () => {
  for (const key of Object.keys(second))
    assert.equal(
      parseAnalysis(
        { ...payload, advice: { ...advice, facts: [first, { ...second, [key]: goalId }] } },
        facts,
      ).kind,
      "failure",
    );
});
test("differentiate access, records, service, limits and timeout", () => {
  for (const status of [401, 403, 400, 404, 409])
    assert.equal(analysisFailure(status).canRetry, false);
  for (const status of [429, 503, 504, 500]) assert.ok(analysisFailure(status).canRetry);
  assert.match(
    parseAnalysis({ completed: false, notice: "进一步分析超时，已显示规则观察。" }, facts).message,
    /超时/,
  );
});
test("same-origin minimal POST, never trust error text", async (t) => {
  const signal = new AbortController().signal;
  const stub = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/coach-evidence");
    assert.equal(options.method, "POST");
    assert.equal(options.signal, signal);
    assert.equal(options.mode, "same-origin");
    assert.deepEqual(JSON.parse(options.body), { goalId, factIds: facts.map((f) => f.id) });
    return Response.json(payload);
  });
  await requestAnalysis(goalId, [], signal);
  assert.equal(stub.mock.callCount(), 0);
  assert.equal((await requestAnalysis(goalId, facts, signal)).kind, "model");
  for (const response of [
    Response.json({ error: "internal" }, { status: 503 }),
    new Response("internal"),
    null,
  ]) {
    stub.mock.mockImplementation(async () => response);
    const result = await requestAnalysis(goalId, facts, signal);
    assert.equal(result.kind, "failure");
    assert.doesNotMatch(result.message, /internal/);
  }
});
