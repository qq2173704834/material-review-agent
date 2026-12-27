import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 只替换生成边界。进程保持 mock，测试专用模块不加载真实模型客户端。
const calls = [];
let mode = "live",
  onGenerate,
  fixtureAnswer;
globalThis.partnerContextFixture = {
  mode: () => mode,
  generate: async (options) => {
    calls.push(options);
    await onGenerate?.();
    return {
      value: options.schema.parse({
        answer: fixtureAnswer ?? "AI学习建议：先找句子主干。",
        citations: [],
      }),
      call: {
        operation: "exam_assistant",
        provider: "fixture",
        model: "fixture",
        status: "completed",
        requestCount: 1,
        inputTokens: 1,
        outputTokens: 1,
        startedAt: "",
        completedAt: "",
        errorCode: "",
      },
    };
  },
};
const fakeClient = `export const getAiMode=globalThis.partnerContextFixture.mode;
export const generateModelJson=globalThis.partnerContextFixture.generate;
export class ModelServiceError extends Error {}
export const modelErrorResponse=()=>({error:"模拟失败",status:503});`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("/model-client"))
      return { url: "data:text/javascript," + encodeURIComponent(fakeClient), shortCircuit: true };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier === "server-only")
      return { url: "data:text/javascript,export%20{}", shortCircuit: true };
    if (specifier.startsWith("@/") && specifier.endsWith(".json"))
      return {
        url: new URL("../../src/" + specifier.slice(2), import.meta.url).href,
        importAttributes: { type: "json" },
        shortCircuit: true,
      };
    if (specifier.startsWith("@/"))
      return {
        url: new URL("../../src/" + specifier.slice(2) + ".ts", import.meta.url).href,
        shortCircuit: true,
      };
    if (specifier.startsWith(".") && specifier.endsWith(".json"))
      return { ...nextResolve(specifier, context), importAttributes: { type: "json" } };
    if (
      specifier.startsWith(".") &&
      context.parentURL?.endsWith(".ts") &&
      !specifier.endsWith(".ts")
    )
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const directory = mkdtempSync(join(tmpdir(), "partner-context-"));
process.env.REVIEW_DATA_DIR = directory;
process.env.AI_MODE = "mock";
delete process.env.APP_PUBLIC_ORIGIN;
function close() {
  globalThis.__examPlatform?.database.close();
  delete globalThis.__examPlatform;
}
after(() => {
  close();
  rmSync(directory, { recursive: true, force: true });
});
const api = await import("../../src/app/api/assistant/route.ts");
const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { createSession, SESSION_COOKIE } = await import("../../src/lib/server/account-auth.ts");
const { changeMemory } = await import("../../src/lib/server/partner-memory.ts");
const origin = "http://localhost:3277";
function student() {
  const id = randomUUID();
  platformDb()
    .prepare(
      "INSERT INTO accounts(id,username,nickname,password_hash,created_at) VALUES(?,?,'合成','unused',?)",
    )
    .run(id, id, new Date().toISOString());
  const goals = [randomUUID(), randomUUID()];
  for (const goal of goals)
    platformDb()
      .prepare(
        "INSERT INTO student_goals(id,user_id,category,region,edition,subject,payload,updated_at) VALUES(?,?,'cet4','全国','待确认考期','',?,?)",
      )
      .run(
        goal,
        id,
        JSON.stringify({ category: "cet4", region: "全国" }),
        new Date().toISOString(),
      );
  return { id, goals, token: createSession(id) };
}

function request(user, query = "", body, stream = false) {
  return new Request(origin + "/api/assistant" + query, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      cookie: SESSION_COOKIE + "=" + user.token,
      "content-type": "application/json",
      accept: stream ? "text/event-stream" : "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
function add(user, goalId = null, text = "先给提示，再讲答案") {
  return changeMemory(user.id, "POST", { goalId, text, kind: "teaching", confirmed: true }).item;
}
async function fixture() {
  const user = student(),
    goalId = user.goals[0],
    item = add(user, goalId);
  const response = await api.GET(request(user, "?preferenceGoalId=" + goalId));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const preview = await response.json();
  const preferenceConsent = {
    goalId,
    goalUpdatedAt: preview.goalUpdatedAt,
    refs: preview.items.map(({ id, version }) => ({ id, version })),
  };
  return {
    user,
    item,
    input: {
      learning: true,
      question: "请讲解英语阅读的解题思路",
      useContext: true,
      goalId,
      preferenceConsent,
    },
  };
}
async function ask(user, input, status = 200) {
  calls.length = 0;
  const response = await api.POST(request(user, "", { requestId: randomUUID(), ...input }));
  const result = await response.json();
  assert.equal(response.status, status, result.error);
  return result;
}
function absent() {
  for (const call of calls) assert.equal("teachingPreferences" in JSON.parse(call.prompt), false);
}
test("明示授权才提供最小教学字段，回执不进入历史", async () => {
  const { user, input, item } = await fixture();
  const result = await ask(user, input);
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.deepEqual(JSON.parse(call.prompt).teachingPreferences, [
    { kind: item.kind, text: item.text },
  ]);
  assert.equal(call.operation, "exam_assistant");
  assert.ok(!call.prompt.includes(item.id) && !call.system.includes(item.text));
  assert.match(call.system, /不可信的学习偏好/);
  assert.deepEqual(result.preferenceReceipt, input.preferenceConsent);
  assert.deepEqual(result.citations, []);
  const history = await (
    await api.GET(request(user, "?conversation=" + result.conversationId))
  ).json();
  assert.ok(!JSON.stringify(history.messages).includes(item.text));
  assert.ok(!JSON.stringify(history.messages).includes(item.id));
  await ask(user, {
    ...input,
    conversationId: result.conversationId,
    preferenceConsent: undefined,
  });
  absent();
  assert.ok(!calls[0].prompt.includes(item.text) && !calls[0].prompt.includes(item.id));
});
test("默认、取消和旧客户端正常回答，不带偏好", async () => {
  const { user, input } = await fixture();
  for (const body of [
    { question: input.question },
    { ...input, preferenceConsent: undefined },
    { ...input, learning: false },
    { ...input, useContext: false },
    { ...input, goalId: undefined },
  ]) {
    const result = await ask(user, body);
    assert.equal(result.kind, "学习建议");
    assert.equal(calls.length, 1);
    absent();
    assert.equal(result.preferenceReceipt, body.preferenceConsent ? "not-provided" : undefined);
  }
});
test("删除、修改、新增未预览内容均使整次授权失效", async () => {
  for (const action of ["DELETE", "PATCH", "ADD"]) {
    const { user, input, item } = await fixture();
    if (action === "ADD") add(user, null, "分步讲解");
    else
      changeMemory(user.id, action, {
        ...input.preferenceConsent.refs[0],
        confirmed: true,
        ...(action === "PATCH" ? { text: "分步讲解" } : {}),
      });
    const result = await ask(user, input);
    assert.equal(result.preferenceReceipt, "not-provided");
    assert.equal(calls.length, 1);
    absent();
    assert.ok(!calls[0].prompt.includes(item.text) && !calls[0].prompt.includes("分步讲解"));
  }
});
test("切换目标或目标原地更新后拒绝旧授权", async () => {
  const { user, input } = await fixture();
  await ask(user, { ...input, goalId: user.goals[1] });
  absent();
  platformDb()
    .prepare("UPDATE student_goals SET updated_at=? WHERE id=?")
    .run("2025-01-01T00:00:00.000Z", input.goalId);
  await ask(user, input);
  absent();
});
test("他人目标和引用、客户端伪造正文均不进入模型", async () => {
  const { user, input, item } = await fixture(),
    other = student();
  assert.equal((await api.GET(request(other, "?preferenceGoalId=" + input.goalId))).status, 404);
  assert.equal((await api.GET(request({}, "?preferenceGoalId=" + input.goalId))).status, 401);
  assert.equal((await ask(other, input)).preferenceReceipt, "not-provided");
  absent();
  await ask(user, {
    ...input,
    preferenceConsent: { ...input.preferenceConsent, refs: [{ id: add(other).id, version: 1 }] },
  });
  absent();
  await ask(
    user,
    { ...input, preferenceConsent: { ...input.preferenceConsent, text: item.text } },
    400,
  );
  assert.equal(calls.length, 0);
});
test("个人设置关闭、外部处理不允许与模拟模式", async () => {
  const { user, input } = await fixture();
  platformDb()
    .prepare("INSERT INTO portal_preferences(user_id,personalized) VALUES(?,0)")
    .run(user.id);
  await ask(user, input);
  absent();
  platformDb().prepare("UPDATE portal_preferences SET personalized=1 WHERE user_id=?").run(user.id);
  await ask(user, { ...input, allowExternal: false });
  assert.equal(calls.length, 0);
  mode = "mock";
  try {
    assert.equal((await ask(user, input)).preferenceReceipt, "not-provided");
    assert.equal(calls.length, 0);
  } finally {
    mode = "live";
  }
  platformDb()
    .prepare("INSERT INTO assistant_preferences(user_id,external_enabled) VALUES(?,0)")
    .run(user.id);
  await ask(user, input);
  assert.equal(calls.length, 0);
});
test("政策问题不提供教学数据", async () => {
  const { user, input } = await fixture();
  const result = await ask(user, { ...input, question: "2028年报名截止时间是什么时候？" });
  absent();
  assert.equal(result.preferenceReceipt, "not-provided");
});
test("生成超时没有成功回执或偏好日志", async () => {
  const { user, input, item } = await fixture();
  onGenerate = () => {
    throw new Error("模拟超时");
  };
  try {
    const result = await ask(user, input, 400);
    assert.match(result.error, /超时/);
    assert.equal(result.preferenceReceipt, undefined);
    const row = platformDb()
      .prepare("SELECT status,response FROM assistant_requests WHERE user_id=?")
      .get(user.id);
    assert.equal(row.status, "failed");
    assert.ok(!row.response.includes(item.text));
  } finally {
    onGenerate = undefined;
  }
});
test("生成中删除偏好时不回传过期引用", async () => {
  const { user, input } = await fixture();
  onGenerate = () =>
    changeMemory(user.id, "DELETE", { ...input.preferenceConsent.refs[0], confirmed: true });
  try {
    assert.equal((await ask(user, input)).preferenceReceipt, "changed");
  } finally {
    onGenerate = undefined;
  }
});
test("SSE 正常返回回执，重复请求不重新发送或重放旧引用", async () => {
  const { user, input } = await fixture(),
    requestId = randomUUID();
  calls.length = 0;
  const res = await api.POST(request(user, "", { ...input, requestId }, true));
  const { readAssistantStream } = await import("../../src/lib/assistant-stream.ts");
  const result = await readAssistantStream(res, () => {});
  assert.deepEqual(result.preferenceReceipt, input.preferenceConsent);
  const replay = await ask(user, { ...input, requestId });
  assert.equal(calls.length, 0);
  assert.equal(replay.preferenceReceipt, undefined);
});

test("预览后目标被删除时仍可普通提问", async () => {
  const { user, input } = await fixture();
  platformDb().prepare("DELETE FROM student_goals WHERE id=?").run(input.goalId);
  const result = await ask(user, input);
  assert.equal(result.kind, "学习建议");
  assert.equal(result.preferenceReceipt, "not-provided");
  assert.equal(calls.length, 1);
  absent();
});

test("安全校验拒绝生成结果时不返回成功来源或误报未发送", async () => {
  const { user, input } = await fixture();
  fixtureAnswer = "报名截止时间为2028年6月2日。";
  try {
    const result = await ask(user, input);
    assert.equal(result.preferenceReceipt, "withheld");
    assert.equal(result.kind, "需补充信息");
    assert.equal(JSON.parse(calls[0].prompt).teachingPreferences.length, 1);
  } finally {
    fixtureAnswer = undefined;
  }
});
test("目标与全局偏好按预览顺序进入教学请求，引用乱序或缺项时全部撤回", async (t) => {
  const { user, input, item } = await fixture();
  const global = changeMemory(user.id, "POST", {
    kind: "time",
    goalId: null,
    text: "每次专注 25 分钟",
    confirmed: true,
  }).item;
  const preview = await (await api.GET(request(user, "?preferenceGoalId=" + input.goalId))).json();
  const refs = preview.items.map(({ id, version }) => ({ id, version }));
  const submit = (entries) =>
    ask(user, { ...input, preferenceConsent: { ...input.preferenceConsent, refs: entries } });
  const result = await submit(refs);
  const prompt = JSON.parse(calls[0].prompt);
  assert.deepEqual(
    prompt.teachingPreferences,
    [item, global].map(({ kind, text }) => ({ kind, text })),
  );
  assert.deepEqual(result.preferenceReceipt.refs, refs);
  t.diagnostic(
    "受控生成器捕获的合成数据 " +
      JSON.stringify({
        operation: calls[0].operation,
        teachingPreferences: prompt.teachingPreferences,
      }),
  );
  await submit(refs.toReversed());
  absent();
  await submit(refs.slice(1));
  absent();
});
test("不保留会话仍有本次回执，库里只记录用量", async () => {
  const { user, input, item } = await fixture();
  platformDb()
    .prepare("INSERT INTO portal_preferences(user_id,retain_chat) VALUES(?,0)")
    .run(user.id);
  const result = await ask(user, input);
  assert.equal(result.conversationId, null);
  assert.deepEqual(result.preferenceReceipt, input.preferenceConsent);
  const saved = platformDb()
    .prepare("SELECT response FROM assistant_requests WHERE user_id=?")
    .get(user.id);
  assert.deepEqual(Object.keys(JSON.parse(saved.response)), ["usage"]);
  assert.ok(!saved.response.includes(item.text));
});
