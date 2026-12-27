import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

// 测试模式：拦截 server-only / 模型客户端（仅 mock 规则路径），并解析 "@/*"、无扩展名与 JSON 导入。
const modelStubUrl =
  "data:text/javascript," +
  encodeURIComponent(
    `export function getAiMode(){return "mock";}
export async function generateModelJson(){throw new Error("合成测试不应调用模型。");}
export function getModelConfiguration(){throw new Error("合成测试不应读取模型配置。");}
export function modelErrorResponse(){return {status:503,body:{error:"合成测试不应调用模型。"}};}
export class ModelServiceError extends Error{constructor(code,message,status){super(message);this.name="ModelServiceError";this.code=code;this.status=status;}}`,
  );
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only")
      return { url: "data:text/javascript,export%20{}", shortCircuit: true };
    if (specifier === "./model-client" || specifier === "@/lib/server/model-client")
      return { url: modelStubUrl, shortCircuit: true };
    if (specifier.startsWith("@/")) {
      const base = new URL("../../src/" + specifier.slice(2), import.meta.url);
      if (existsSync(fileURLToPath(base)))
        return {
          url: base.href + (base.pathname.endsWith(".json") ? "?json-module" : ""),
          shortCircuit: true,
        };
      for (const suffix of [".ts", ".tsx", ".json", "/index.ts"]) {
        const candidate = new URL(base.href + suffix);
        if (existsSync(fileURLToPath(candidate)))
          return {
            url: candidate.href + (suffix === ".json" ? "?json-module" : ""),
            shortCircuit: true,
          };
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:") &&
      !/\.[a-z0-9]+$/iu.test(specifier)
    ) {
      const base = new URL(specifier, context.parentURL);
      for (const suffix of [".ts", ".json", "/index.ts"]) {
        const candidate = new URL(base.href + suffix);
        if (existsSync(fileURLToPath(candidate)))
          return {
            url: candidate.href + (suffix === ".json" ? "?json-module" : ""),
            shortCircuit: true,
          };
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      specifier.endsWith(".json") &&
      context.parentURL?.startsWith("file:")
    ) {
      const candidate = new URL(specifier, context.parentURL);
      if (existsSync(fileURLToPath(candidate)))
        return { url: candidate.href + "?json-module", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file:") && url.endsWith("?json-module")) {
      const source = readFileSync(fileURLToPath(url.slice(0, -"?json-module".length)), "utf8");
      return { format: "module", source: `export default ${source};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const dataDirectory = mkdtempSync(join(tmpdir(), "retry-trace-"));
process.env.REVIEW_DATA_DIR = dataDirectory;
process.env.AI_MODE = "mock";
delete process.env.RAG_MODE;

const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { startPractice, submitPractice, answerPracticeItem, practiceHistory } =
  await import("../../src/lib/server/practice-store.ts");
const { getRetryTrace } = await import("../../src/lib/server/retry-trace.ts");
after(() => {
  try {
    globalThis.__examPlatform?.database.close();
  } catch {
    // 清理阶段忽略关闭异常。
  }
  delete globalThis.__examPlatform;
  rmSync(dataDirectory, { recursive: true, force: true });
});

const SIGNAL = new AbortController().signal;
const RESOURCE_TEXT =
  "合成资料原文说明：掌握段落主旨时先区分观点和例子，转折词之后常出现真正结论。";

function createAccount(username) {
  const id = randomUUID();
  platformDb()
    .prepare(
      "INSERT INTO accounts(id,username,nickname,password_hash,role,disabled,created_at) VALUES (?,?,?,?,?,0,?)",
    )
    .run(id, username, username, "synthetic-hash", "user", new Date().toISOString());
  return id;
}

function createGoal(userId, state = "active") {
  const id = randomUUID();
  const payload = {
    category: "cet6",
    region: "全国",
    edition: "待确认考期",
    subject: "",
    state,
    foundation: "",
    studyStage: "入门",
    minutesPerDay: 45,
    targetScore: "",
    formats: [],
    education: "",
    progress: "",
  };
  platformDb()
    .prepare(
      "INSERT INTO student_goals(id,user_id,category,region,edition,subject,state,payload,auto_review,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?)",
    )
    .run(
      id,
      userId,
      payload.category,
      payload.region,
      payload.edition,
      payload.subject,
      payload.state,
      JSON.stringify(payload),
      new Date().toISOString(),
    );
  return id;
}

function insertResource(text) {
  const id = randomUUID().replaceAll("-", "");
  const payload = {
    title: "阅读训练",
    category: "cet6",
    region: "全国",
    edition: "",
    subject: "",
    kind: "resource",
    format: "资料",
    studyStage: "基础",
    sourceType: "非官方参考",
    author: "合成测试编辑",
    url: "/learn/" + id,
    text,
    summary: "隔离测试用合成学习资料。",
    language: "中文",
    fee: "免费",
    permission: "自有原创",
    checkedAt: "2026-12-26",
    scope: "隔离合成测试。",
    reviewNote: "",
    disposition: "现行",
  };
  const now = new Date().toISOString();
  platformDb()
    .prepare(
      "INSERT OR REPLACE INTO portal_content(id,kind,status,version,published_version,updated_at) VALUES (?,?,'published',1,1,?)",
    )
    .run(id, payload.kind, now);
  platformDb()
    .prepare(
      "INSERT OR REPLACE INTO portal_content_versions(content_id,version,payload,actor,created_at) VALUES (?,1,?,'synthetic-test',?)",
    )
    .run(id, JSON.stringify(payload), now);
  return id;
}

const db = platformDb();
const EMPTY = { status: "ready", entries: [] };
const text = RESOURCE_TEXT + "阅读题要先看问题中的限定词，再回到段落寻找相关依据。";
async function fixture(content = text) {
  const user = createAccount("trace_" + randomUUID()),
    goal = createGoal(user),
    resourceId = insertResource(content);
  const session = await startPractice(
    user,
    { goalId: goal, resourceId, count: 2, topic: "段落主旨" },
    SIGNAL,
  );
  assert.ok(session.items.length);
  await submitPractice(
    user,
    { id: session.id, responses: session.items.map(() => ["合成错答"]) },
    SIGNAL,
  );
  const [first, second] = session.items;
  const input = { goalId: goal, resourceId, retryItemId: first.id, topic: first.topic, count: 2 };
  const trace = () => getRetryTrace(user, goal, first.id);
  const retry = (options = {}, signal = SIGNAL) =>
    startPractice(user, { ...input, ...options }, signal);
  return { user, goal, session, first, second, input, trace, retry };
}
function questions(id) {
  return JSON.parse(
    db.prepare("SELECT questions FROM practice_sessions WHERE id=?").get(id).questions,
  );
}
function countSessions(user) {
  return db.prepare("SELECT COUNT(*) n FROM practice_sessions WHERE user_id=?").get(user).n;
}
function countLinks(user) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='retry_trace_sessions'").get()) return 0;
  return db.prepare("SELECT COUNT(*) n FROM retry_trace_sessions WHERE user_id=?").get(user).n;
}
test("旧库缺表只读为空，普通练习和无目标流程不追溯", async () => {
  const f = await fixture();
  assert.deepEqual(f.trace(), EMPTY);
  await startPractice(
    f.user,
    { goalId: f.goal, count: 1, resourceId: f.input.resourceId, topic: f.input.topic },
    SIGNAL,
  );
  const legacy = await f.retry({ goalId: undefined });
  assert.ok(legacy.items.length);
  assert.equal(
    db.prepare("SELECT name FROM sqlite_master WHERE name='retry_trace_sessions'").get(),
    undefined,
  );
  assert.deepEqual(f.trace(), EMPTY);
});
test("同一批同主题错题 A 和 B 仅 A 有后续，多题整卷重复提交只显示一次", async () => {
  const f = await fixture();
  assert.equal(f.second.topic, f.first.topic);
  const before = practiceHistory(f.user, f.goal).mistakes;
  const next = await f.retry();
  assert.equal(next.items.length, 2);
  const current = f.trace().entries[0];
  assert.equal(current.status, "pending");
  assert.equal("correctCount" in current, false);
  assert.deepEqual(getRetryTrace(f.user, f.goal, f.second.id), EMPTY);
  const saved = questions(next.id);
  const raw = { id: next.id, responses: [saved[0].answers, ["合成错答"]] };
  await submitPractice(f.user, raw, SIGNAL);
  await submitPractice(f.user, raw, SIGNAL);
  await assert.rejects(submitPractice(f.user, { ...raw, responses: [[], []] }, SIGNAL), /已经提交/);
  const entries = f.trace().entries;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].status, "submitted");
  assert.equal(entries[0].questionCount, 2);
  assert.equal(entries[0].correctCount, 1);
  assert.equal(
    entries[0].submittedAt,
    db.prepare("SELECT submitted_at FROM practice_sessions WHERE id=?").get(next.id).submitted_at,
  );
  assert.equal(entries[0].differentTopicCount, 0);
  assert.equal(entries[0].differentResourceCount, 0);
  const link = db
    .prepare("SELECT * FROM retry_trace_sessions WHERE retry_session_id=?")
    .get(next.id);
  assert.equal(link.original_session_id, f.session.id);
  assert.equal(link.original_item_id, f.first.id);
  for (const obj of [link, current, entries]) {
    const encoded = JSON.stringify(obj);
    for (const secret of [
      f.first.stem,
      saved[0].answers[0],
      "合成错答",
      "explanation",
      "quote",
      "grades",
    ])
      assert.ok(!encoded.includes(secret));
  }
  assert.deepEqual(
    practiceHistory(f.user, f.goal).mistakes.filter((m) =>
      [f.first.id, f.second.id].includes(m.id),
    ),
    before,
  );
});
test("逐题作答只有全部完成才显示结果，重复作答及混合提交不累加", async () => {
  const f = await fixture();
  const next = await f.retry();
  const saved = questions(next.id);
  const answer = (i) =>
    answerPracticeItem(f.user, { id: next.id, itemId: saved[i].id, response: saved[i].answers });
  assert.equal(answer(1).completed, false);
  assert.equal(answer(1).completed, false);
  assert.equal(f.trace().entries[0].status, "pending");
  assert.equal(answer(0).completed, true);
  assert.equal(answer(0).completed, true);
  await submitPractice(f.user, { id: next.id, responses: saved.map((q) => q.answers) }, SIGNAL);
  assert.equal(f.trace().entries.length, 1);
  assert.equal(f.trace().entries[0].correctCount, 2);
});
test("跨人、跨目标与伪造父会话均无效，子会话脱离目标后不展示", async () => {
  const f = await fixture(),
    other = createAccount("other"),
    otherGoal = createGoal(f.user);
  const next = await f.retry();
  assert.deepEqual(getRetryTrace(other, f.goal, f.first.id), EMPTY);
  assert.deepEqual(getRetryTrace(f.user, otherGoal, f.first.id), EMPTY);
  await assert.rejects(f.retry({ originalSessionId: f.session.id, correct: true }));
  await assert.rejects(f.retry({ goalId: otherGoal }));
  await assert.rejects(startPractice(other, f.input, SIGNAL));
  db.prepare("UPDATE practice_sessions SET goal_id=? WHERE id=?").run(otherGoal, next.id);
  assert.deepEqual(f.trace(), EMPTY);
  db.prepare("UPDATE practice_sessions SET goal_id=?,user_id=? WHERE id=?").run(
    f.goal,
    other,
    next.id,
  );
  assert.deepEqual(f.trace(), EMPTY);
});
test("取消和无有效候选不建会话或关联", async () => {
  const f = await fixture(RESOURCE_TEXT);
  const cancelled = new AbortController();
  const task = f.retry({}, cancelled.signal);
  cancelled.abort();
  await assert.rejects(task, { name: "AbortError" });
  const original = questions(f.session.id);
  original[0].stem = original[0].stem.replace("____", "  ____  ");
  db.prepare("UPDATE practice_sessions SET questions=? WHERE id=?").run(
    JSON.stringify(original),
    f.session.id,
  );
  assert.equal((await f.retry()).items.length, 0);
  assert.equal(countSessions(f.user), 1);
  assert.equal(countLinks(f.user), 0);
});
test("最后一次异步等待中目标、错题、掌握、资料变化均安全退出", async () => {
  for (const change of [
    (f) => db.prepare("UPDATE student_goals SET state='paused' WHERE id=?").run(f.goal),
    (f) => db.prepare("UPDATE student_goals SET updated_at='changed' WHERE id=?").run(f.goal),
    (f) =>
      db.prepare("UPDATE practice_sessions SET submitted_at=NULL WHERE id=?").run(f.session.id),
    (f) =>
      db
        .prepare(
          "UPDATE practice_sessions SET grades=json_set(grades,'$[0].correct',json('true')) WHERE id=?",
        )
        .run(f.session.id),
    (f) =>
      db
        .prepare("INSERT INTO practice_mastery(user_id,item_id) VALUES(?,?)")
        .run(f.user, f.first.id),
    (f) =>
      db.prepare("UPDATE portal_content SET status='draft' WHERE id=?").run(f.input.resourceId),
  ]) {
    const f = await fixture();
    const pending = f.retry();
    change(f);
    await assert.rejects(pending, /保存这次换题/);
    assert.equal(countSessions(f.user), 1);
    assert.equal(countLinks(f.user), 0);
  }
});
test("关联写入异常时整笔回滚，不暴露底层错误", async () => {
  const f = await fixture();
  await f.retry();
  db.exec(
    "CREATE TEMP TRIGGER trace_failure BEFORE INSERT ON retry_trace_sessions BEGIN SELECT RAISE(ABORT,'synthetic storage detail'); END",
  );
  try {
    await assert.rejects(f.retry(), /^Error: 未能保存这次换题，请刷新错题本后重试。$/);
    assert.equal(countSessions(f.user), 2);
    assert.equal(countLinks(f.user), 1);
  } finally {
    db.exec("DROP TRIGGER trace_failure");
  }
});
test("反复建表保持原数据库版本，创建时间倒序只取十次", async () => {
  const f = await fixture();
  for (let i = 0; i < 11; i++) {
    const next = await f.retry({ count: 1 });
    db.prepare("UPDATE retry_trace_sessions SET created_at=? WHERE retry_session_id=?").run(
      1700000000000 + i,
      next.id,
    );
  }
  assert.equal(countLinks(f.user), 11);
  assert.equal(db.pragma("user_version", { simple: true }), 7);
  assert.deepEqual(
    f.trace().entries.map((x) => x.createdAt),
    Array.from({ length: 10 }, (_, i) => 1700000000010 - i),
  );
  assert.deepEqual(db.pragma("foreign_key_check"), []);
});
test("后续删除只显示删除状态，原会话、目标、账号删除均级联清理", async () => {
  for (const action of ["parent", "goal", "account"]) {
    const f = await fixture();
    const next = await f.retry();
    db.prepare("DELETE FROM practice_sessions WHERE id=?").run(next.id);
    const mark = f.trace().entries[0];
    assert.deepEqual(mark, { status: "deleted", createdAt: mark.createdAt });
    if (action === "parent")
      db.prepare("DELETE FROM practice_sessions WHERE id=?").run(f.session.id);
    if (action === "goal") db.prepare("DELETE FROM student_goals WHERE id=?").run(f.goal);
    if (action === "account") db.prepare("DELETE FROM accounts WHERE id=?").run(f.user);
    assert.equal(countLinks(f.user), 0);
    assert.deepEqual(f.trace(), EMPTY);
  }
});
test("标明跨主题与资料版本差异，损坏的交卷信息不能展示成绩", async () => {
  const f = await fixture();
  const next = await f.retry();
  const saved = questions(next.id);
  saved[0].topic = "新主题";
  saved[0].version++;
  saved[1].resourceId = randomUUID();
  db.prepare("UPDATE practice_sessions SET questions=? WHERE id=?").run(
    JSON.stringify(saved),
    next.id,
  );
  const batch = f.trace().entries[0];
  assert.equal(batch.differentTopicCount, 1);
  assert.equal(batch.differentResourceCount, 1);
  assert.equal(batch.revisedResourceCount, 1);
  db.prepare(
    "UPDATE practice_sessions SET submitted_at=?,responses='[[],[]]',grades='[]' WHERE id=?",
  ).run(Date.now(), next.id);
  assert.deepEqual(f.trace(), { status: "unavailable" });
});

test("按非首题题号关联，拒绝重复原题号和错误的来源推断", async () => {
  const f = await fixture();
  await f.retry({ retryItemId: f.second.id, count: 1 });
  assert.deepEqual(f.trace(), EMPTY);
  assert.equal(getRetryTrace(f.user, f.goal, f.second.id).entries.length, 1);
  db.prepare(
    `INSERT INTO practice_sessions(id,user_id,goal_id,questions,responses,grades,mode,created_at,submitted_at)
 SELECT ?,user_id,goal_id,questions,responses,grades,mode,created_at,submitted_at FROM practice_sessions WHERE id=?`,
  ).run(randomUUID(), f.session.id);
  await assert.rejects(f.retry(), /原错题记录不可用/);
  assert.deepEqual(getRetryTrace(f.user, f.goal, f.second.id), EMPTY);
  assert.equal(countLinks(f.user), 1);
});
test("题目、分数与作答来自已提交会话，结果不缓存且缺失关联保持未知", async () => {
  const f = await fixture();
  const next = await f.retry({ count: 1 });
  await submitPractice(f.user, { id: next.id, responses: [["合成错答"]] }, SIGNAL);
  assert.equal(f.trace().entries[0].correctCount, 0);
  db.prepare(
    "UPDATE practice_sessions SET grades=json_set(grades,'$[0].correct',json('true')) WHERE id=?",
  ).run(next.id);
  assert.equal(f.trace().entries[0].correctCount, 1);
  db.prepare("UPDATE practice_sessions SET responses='[null]' WHERE id=?").run(next.id);
  assert.deepEqual(f.trace(), { status: "unavailable" });
  db.prepare("DELETE FROM retry_trace_sessions WHERE retry_session_id=?").run(next.id);
  assert.deepEqual(f.trace(), EMPTY);
});
