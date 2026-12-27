import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test, mock } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep the app in mock. Only the config facade is replaced. The real SDK
// constructs its HTTP body, then stops at this in-process transport.
process.env.AI_MODE = "mock";
process.env.EXAM_SCHEDULER = "off";
process.env.AI_DAILY_TOKEN_BUDGET = "500000";
process.env.AI_GLOBAL_RPM_LIMIT = "200";
delete process.env.APP_PUBLIC_ORIGIN;
delete process.env.ASSISTANT_ENABLED;
const directory = mkdtempSync(join(process.env.REVIEW_DATA_DIR || tmpdir(), "r6-g-"));
process.env.REVIEW_DATA_DIR = directory;
const origin = "http://localhost:3291";
const calls = [];
const decisions = [];
const decisionLog = mock.method(console, "info", (value) => decisions.push(JSON.parse(value)));
let settingsRead,
  fixtureMode = "live",
  responder,
  timeoutMs = 2000;
const transport = mock.method(globalThis, "fetch", async (url, init) => {
  calls.push({ body: JSON.parse(init.body), redirect: init.redirect, url: String(url) });
  return responder(init.signal);
});
globalThis.scopeFixture = {
  mode: () => fixtureMode,
  config: () => ({
    provider: "fixture",
    model: "fixture",
    baseUrl: origin + "/in-memory",
    apiKey: "unused",
    timeoutMs,
    maxAttempts: 2,
  }),
  settings: (id) => settingsRead(id),
};
const fakeClient =
  "export const getAiMode=globalThis.scopeFixture.mode;export const getModelConfiguration=globalThis.scopeFixture.config;";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./student-goals" && context.parentURL?.endsWith("/teaching-permission.ts"))
      return {
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export const portalPreferences=(id)=>globalThis.scopeFixture.settings(id)",
          ),
        shortCircuit: true,
      };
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

const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { portalPreferences } = await import("../../src/lib/server/student-goals.ts");
const { createSession, SESSION_COOKIE } = await import("../../src/lib/server/account-auth.ts");
const { SENTENCE_DEMO, mockSentenceExplanation } =
  await import("../../src/domain/sentence-explanation.ts");
const routes = {
  coach: await import("../../src/app/api/coach-evidence/route.ts"),
  sentence: await import("../../src/app/api/learn/sentence/route.ts"),
};
const db = platformDb();
after(() => {
  transport.mock.restore();
  decisionLog.mock.restore();
  db.close();
  delete globalThis.__examPlatform;
  delete globalThis.scopeFixture;
  rmSync(directory, { recursive: true, force: true });
});
db.exec(`CREATE TABLE practice_sessions(id TEXT PRIMARY KEY,user_id TEXT,goal_id TEXT,questions TEXT,responses TEXT,grades TEXT,mode TEXT,created_at INTEGER,submitted_at INTEGER);
CREATE TABLE practice_mastery(user_id TEXT,item_id TEXT);
CREATE TABLE practice_review_schedule(user_id TEXT,item_id TEXT,due_at INTEGER);`);

function setup() {
  const id = randomUUID(),
    goalId = randomUUID(),
    factIds = [randomUUID(), randomUUID()];
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO accounts(id,username,nickname,password_hash,created_at) VALUES(?,?,'合成','unused',?)",
  ).run(id, id, now);
  db.prepare(
    "INSERT INTO student_goals(id,user_id,category,region,edition,subject,payload,updated_at) VALUES(?,?,'cet6','全国','待确认考期','','{}',?)",
  ).run(goalId, id, now);
  const questions = factIds.map((key, i) => ({
    id: key,
    kind: "单选",
    stem: "合成题干" + i,
    options: ["甲", "乙"],
    answers: ["甲"],
    explanation: "内部解释",
    topic: "内部主题",
    resourceId: randomUUID(),
    version: 1,
    quote: "内部引文",
  }));
  db.prepare("INSERT INTO practice_sessions VALUES(?,?,?,?,?,?,'mock',?,?)").run(
    randomUUID(),
    id,
    goalId,
    JSON.stringify(questions),
    '[["乙"],["乙"]]',
    JSON.stringify(
      questions.map(() => ({ correct: false, points: 0, reason: "错", evidence: "" })),
    ),
    Date.now(),
    Date.now(),
  );
  function enable(value) {
    db.prepare(
      "INSERT OR REPLACE INTO assistant_preferences(user_id,external_enabled) VALUES(?,?)",
    ).run(id, value);
  }
  enable(1);
  return { id, goalId, factIds, token: createSession(id), enable };
}
const goodCoach = {
  title: "可能忽略转折",
  detail: "可能原因：可能忽略转折。验证动作：核对最后一句。",
  factIds: ["Q2"],
};
function reply(value) {
  return Response.json({
    id: "test",
    created: 1,
    model: "fixture",
    object: "chat.completion",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: JSON.stringify(value) },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 18, completion_tokens: 23, total_tokens: 41 },
  });
}
async function run(action, scenario) {
  const student = setup();
  const coach = action === "coach";
  let reads = 0;
  const expire = () =>
    db.prepare("UPDATE sessions SET expires_at=0 WHERE user_id=?").run(student.id);
  settingsRead = (id) => {
    reads++;
    if (scenario === "settings unavailable" || (scenario === "last read throws" && reads === 3))
      throw Error("secret settings error");
    if (scenario === "revoked at fetch" && reads === 3) student.enable(0);
    if (scenario === "expired before fetch" && reads === 3) expire();
    return portalPreferences(id);
  };
  const valid = coach ? goodCoach : mockSentenceExplanation(SENTENCE_DEMO);
  responder = async (signal) => {
    if (scenario === "timeout")
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(reply(valid)), 1500);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(signal.reason);
          },
          { once: true },
        );
      });
    if (scenario === "transport failure") throw Error("private transport details");
    if (scenario === "cancelled during fetch") {
      controller.abort();
      return reply(valid);
    }
    if (scenario === "unavailable") return Response.json({}, { status: 503 });
    if (scenario === "bad json") return new Response("invalid");
    if (scenario === "revoked after send") student.enable(0);
    if (scenario === "expired after send") expire();
    if (scenario === "changed facts")
      db.prepare("INSERT INTO practice_mastery VALUES(?,?)").run(student.id, student.factIds[1]);
    if (scenario === "bad reference")
      return reply(
        coach
          ? { ...valid, factIds: ["Q3"] }
          : { ...valid, tokens: valid.tokens.slice().reverse() },
      );
    if (scenario === "bad business")
      return reply(
        coach
          ? { ...valid, title: "保证掌握" }
          : { ...valid, components: [{ id: "all", label: "待分析", start: 0, end: 29 }] },
      );
    if (scenario === "raw id") return reply({ ...valid, factIds: [student.factIds[0]] });
    return reply(valid);
  };
  calls.length = 0;
  timeoutMs = scenario === "timeout" ? 200 : 2000;
  fixtureMode = scenario === "mock" ? "mock" : "live";
  if (scenario === "disabled") student.enable(0);
  if (scenario === "absent")
    db.prepare("DELETE FROM assistant_preferences WHERE user_id=?").run(student.id);
  if (scenario === "expired") expire();
  const body = coach
    ? { goalId: student.goalId, factIds: student.factIds }
    : { sentence: SENTENCE_DEMO };
  if (scenario === "wrong goal") body.goalId = setup().goalId;
  if (scenario === "private") {
    if (coach)
      db.prepare("UPDATE practice_sessions SET responses=? WHERE user_id=?").run(
        '[["student@example.invalid"],["乙"]]',
        student.id,
      );
    else body.sentence = "Please send me the new lessons at student@example.invalid tomorrow.";
  }
  if (scenario === "foreign field") body.userId = student.id;
  const headers = {
    origin,
    cookie: SESSION_COOKIE + "=" + student.token,
    "content-type": "application/json",
    "x-teaching-consent": action + "-once",
  };
  if (scenario === "no consent") delete headers["x-teaching-consent"];
  if (scenario === "other action")
    headers["x-teaching-consent"] = coach ? "sentence-once" : "coach-once";
  if (scenario === "wrong origin") headers.origin = "https://example.invalid";
  if (scenario === "missing origin") delete headers.origin;
  const controller = new AbortController();
  const req = new Request(origin + (coach ? "/api/coach-evidence" : "/api/learn/sentence"), {
    headers,
    method: "POST",
    signal: controller.signal,
    body: JSON.stringify(body),
  });
  if (scenario === "cancelled") controller.abort();
  if (scenario === "budget") process.env.AI_DAILY_TOKEN_BUDGET = "1";
  let response;
  try {
    response = await routes[action].POST(req);
  } finally {
    process.env.AI_DAILY_TOKEN_BUDGET = "500000";
  }
  const payload = await response.json();
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.doesNotMatch(JSON.stringify(payload), /secret settings error/);
  const expected = [
    "allowed",
    "timeout",
    "bad reference",
    "bad business",
    "bad json",
    "unavailable",
    "revoked after send",
    "expired after send",
    "cancelled during fetch",
    "transport failure",
    "raw id",
    "changed facts",
  ].includes(scenario)
    ? 1
    : 0;
  assert.equal(calls.length, expected, action + " " + scenario + " actual fetch count");
  if (expected) {
    const [{ body, redirect, url }] = calls;
    assert.equal(redirect, "error");
    assert.equal(url, origin + "/in-memory/chat/completions");
    assert.equal(body.max_tokens, coach ? 900 : 3500);
    const wire = JSON.stringify(body);
    for (const hidden of [
      student.id,
      student.goalId,
      ...student.factIds,
      "内部主题",
      "内部引文",
      "内部解释",
      "requestedFactIds",
      "tokenization",
    ])
      assert.ok(!wire.includes(hidden));
    assert.deepEqual(
      JSON.parse(body.messages.at(-1).content),
      coach
        ? {
            facts: [0, 1].map((i) => ({
              id: "Q" + (i + 1),
              stem: "合成题干" + i,
              response: "乙",
              correct: "甲",
            })),
            maySayCurrentBatch: true,
          }
        : { sentence: SENTENCE_DEMO },
    );
  }
  if (scenario.startsWith("expired")) {
    assert.equal(response.status, 401);
    assert.deepEqual(Object.keys(payload), ["error"]);
    return;
  }
  if (["wrong origin", "missing origin", "wrong goal", "foreign field"].includes(scenario)) {
    assert.equal(
      response.status,
      scenario === "wrong goal" ? 404 : scenario === "foreign field" ? 400 : 403,
    );
    return;
  }
  if (scenario === "changed facts") {
    assert.equal(response.status, 409);
    assert.equal(payload.receipt.state, "rejected");
    return;
  }
  assert.equal(response.status, 200);
  assert.equal(payload.receipt.requests, expected);
  assert.equal(
    payload.receipt.state,
    scenario === "allowed" ? "adopted" : expected ? "rejected" : "local",
  );
  if (scenario === "timeout") assert.equal(payload.receipt.reason, "timeout");
  if (scenario === "allowed") {
    assert.ok(reads >= 4);
    if (coach) {
      assert.equal(payload.completed, true);
      assert.equal(payload.advice.source, "model");
      assert.equal(payload.advice.facts[0].id, student.factIds[1]);
      assert.equal(payload.advice.facts[0].quote, "内部引文");
    } else {
      assert.equal(payload.mode, "live");
      assert.equal(payload.valid, true);
    }
  } else if (coach) {
    assert.equal(payload.completed, false);
    assert.equal(payload.advice.source, "rule");
  } else {
    assert.equal(payload.mode, "mock");
    assert.equal(payload.valid, scenario !== "private");
  }
  assert.equal(
    db.prepare("SELECT COALESCE(SUM(reserved_tokens),0) AS n FROM model_daily_budget").get().n,
    0,
  );
}
for (const action of ["coach", "sentence"]) {
  for (const scenario of [
    "allowed",
    "no consent",
    "other action",
    "disabled",
    "absent",
    "settings unavailable",
    "last read throws",
    "revoked at fetch",
    "expired",
    "expired before fetch",
    "timeout",
    "bad reference",
    "bad business",
    "bad json",
    "unavailable",
    "revoked after send",
    "expired after send",
    "cancelled",
    "mock",
    "budget",
    "wrong origin",
    "missing origin",
    "foreign field",
    "private",
    "transport failure",
    "cancelled during fetch",
    ...(action === "coach" ? ["raw id", "changed facts", "wrong goal"] : []),
  ]) {
    test(action + " / " + scenario, () => run(action, scenario));
  }
}
test("model operations contain counts only, no raw teaching material", () => {
  assert.equal(decisions.length, transport.mock.callCount());
  for (const { type, action, ...receipt } of decisions) {
    assert.equal(type, "teaching_decision");
    assert.ok(["coach", "sentence"].includes(action));
    assert.deepEqual(
      Object.keys(receipt).sort(),
      receipt.state === "adopted"
        ? ["requests", "state"]
        : ["reason", "requests", "responded", "state"],
    );
  }
  const logs = join(directory, "operations");
  const lines = readdirSync(logs).flatMap((file) =>
    readFileSync(join(logs, file), "utf8").trim().split("\n"),
  );
  assert.equal(lines.length, transport.mock.callCount());
  for (const line of lines) {
    assert.doesNotMatch(
      line,
      /合成题干|内部|Although|student@|lesson|可能原因|prompt|messages|cookie/,
    );
    assert.equal(JSON.parse(line).requestCount, 1);
  }
});
