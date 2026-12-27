import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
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

const dataDirectory = mkdtempSync(join(tmpdir(), "coach-retry-"));
process.env.REVIEW_DATA_DIR = dataDirectory;
process.env.AI_MODE = "mock";
delete process.env.RAG_MODE;

const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { startPractice, submitPractice, practiceHistory } =
  await import("../../src/lib/server/practice-store.ts");
const { getCoachAdvice, buildCoachAdvice, getCoachRetryHref } =
  await import("../../src/lib/server/coach-evidence.ts");
const { getCoachRetryTarget } = await import("../../src/lib/server/coach-evidence-retry.ts");
const { analyzeCoachAdvice, buildCoachAnalysisPrompt, validateCoachModelOutput } =
  await import("../../src/lib/server/coach-evidence-analysis.ts");
const { normalizeRetryStem, buildCoachRetryHref } = await import("../../src/lib/coach-retry.ts");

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

practiceHistory("synthetic-setup");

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

function setGoalState(goalId, state) {
  const row = platformDb().prepare("SELECT payload FROM student_goals WHERE id=?").get(goalId);
  const payload = JSON.parse(row.payload);
  payload.state = state;
  platformDb()
    .prepare("UPDATE student_goals SET state=?,payload=? WHERE id=?")
    .run(state, JSON.stringify(payload), goalId);
}

function resourceIdFor(label) {
  return createHash("sha256")
    .update("coach-retry-resource:" + label)
    .digest("hex")
    .slice(0, 32);
}

function insertResource(label, overrides = {}) {
  const id = overrides.id ?? resourceIdFor(label);
  const payload = {
    title: overrides.title ?? "合成换题资料" + label,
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
    text: overrides.text ?? RESOURCE_TEXT,
    summary: "隔离测试用合成学习资料。",
    language: "中文",
    fee: "免费",
    permission: overrides.permission ?? "自有原创",
    checkedAt: "2026-12-26",
    scope: "隔离合成测试。",
    reviewNote: "",
    disposition: overrides.disposition ?? "现行",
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

function setResourceStatus(resourceId, status) {
  platformDb().prepare("UPDATE portal_content SET status=? WHERE id=?").run(status, resourceId);
}

function updateResourcePayload(resourceId, patch) {
  const row = platformDb()
    .prepare("SELECT payload FROM portal_content_versions WHERE content_id=? AND version=1")
    .get(resourceId);
  const payload = { ...JSON.parse(row.payload), ...patch };
  platformDb()
    .prepare("UPDATE portal_content_versions SET payload=? WHERE content_id=? AND version=1")
    .run(JSON.stringify(payload), resourceId);
}

async function createFixture(label) {
  const user = createAccount("retry_" + label + "_" + randomUUID().slice(0, 6));
  const goal = createGoal(user);
  const title = "合成换题资料" + label;
  const resourceId = insertResource(label, { title });
  const session = await startPractice(user, { goalId: goal, resourceId, count: 1 }, SIGNAL);
  assert.equal(session.items.length, 1);
  const originalStem = session.items[0].stem;
  const originalId = session.items[0].id;
  const graded = await submitPractice(
    user,
    { id: session.id, responses: [["合成错误答案"]] },
    SIGNAL,
  );
  assert.equal(graded.grades[0].correct, false);
  const mistake = practiceHistory(user, goal).mistakes.find((item) => item.id === originalId);
  assert.ok(mistake);
  return {
    user,
    goal,
    title,
    resourceId,
    topic: mistake.topic,
    mistake,
    originalStem,
  };
}

function sessionsFor(user, goal) {
  return platformDb()
    .prepare(
      "SELECT * FROM practice_sessions WHERE user_id=? AND goal_id=? ORDER BY submitted_at DESC, id DESC",
    )
    .all(user, goal);
}

function storedQuestion(sessionId) {
  const row = platformDb()
    .prepare("SELECT questions FROM practice_sessions WHERE id=?")
    .get(sessionId);
  return JSON.parse(row.questions)[0];
}

test("题干空白归一只用于换题重复判断，确认页地址不携带题干或作答", () => {
  assert.equal(
    normalizeRetryStem("根据原文补全：「合成 原文」"),
    normalizeRetryStem("根据原文补全：「合成　原文」"),
  );
  assert.equal(normalizeRetryStem("A B"), normalizeRetryStem("AB"));
  assert.equal(normalizeRetryStem("合成\u200b题干"), normalizeRetryStem("合成题干"));
  assert.notEqual(normalizeRetryStem("合成题干甲"), normalizeRetryStem("合成题干乙"));
  const goal = "11111111-1111-4111-8111-111111111111";
  const fact = "22222222-2222-4222-8222-222222222222";
  const href = buildCoachRetryHref(goal, fact);
  assert.equal(href, `/practice?goal=${goal}&retry=${fact}`);
  const query = new URLSearchParams(href.split("?")[1]);
  assert.deepEqual([...query.keys()].sort(), ["goal", "retry"]);
});

test("Fact.id 与本人错题 id 精确对应，未掌握错题可生成只读确认入口", async () => {
  const fixture = await createFixture("alpha");
  const advice = getCoachAdvice(fixture.user, fixture.goal, Date.now() + 5000);
  assert.ok(advice);
  assert.equal(advice.retryHref, null);
  const fact = advice.facts.find((item) => item.id === fixture.mistake.id);
  assert.ok(fact);
  assert.equal(fact.stem, fixture.originalStem);
  assert.equal(
    getCoachRetryHref(fixture.user, fixture.goal, fixture.mistake.id),
    buildCoachRetryHref(fixture.goal, fixture.mistake.id),
  );
  const target = getCoachRetryTarget(fixture.user, fixture.goal, fixture.mistake.id);
  assert.ok(target);
  assert.equal(target.goalId, fixture.goal);
  assert.equal(target.factId, fixture.mistake.id);
  assert.equal(target.resourceId, fixture.resourceId);
  assert.equal(target.topic, fixture.topic);
  assert.equal(target.resourceTitle, fixture.title);
});

test("换题实际出单一新题并判分，原文依据可回查，不修改原题掌握与复习", async () => {
  const fixture = await createFixture("beta");
  const beforeHistory = practiceHistory(fixture.user, fixture.goal);
  const beforeMistake = beforeHistory.mistakes.find((item) => item.id === fixture.mistake.id);
  assert.ok(beforeMistake);
  const countBefore = sessionsFor(fixture.user, fixture.goal).length;

  const retry = await startPractice(
    fixture.user,
    {
      goalId: fixture.goal,
      resourceId: fixture.resourceId,
      topic: fixture.topic,
      retryItemId: fixture.mistake.id,
      count: 1,
    },
    SIGNAL,
  );
  assert.equal(retry.items.length, 1);
  assert.equal(retry.items[0].kind, "填空");
  assert.notEqual(
    normalizeRetryStem(retry.items[0].stem),
    normalizeRetryStem(fixture.originalStem),
  );
  const question = storedQuestion(retry.id);
  assert.ok(RESOURCE_TEXT.includes(question.quote));
  assert.equal(question.resourceId, fixture.resourceId);
  assert.equal(question.topic, fixture.topic);
  assert.equal(sessionsFor(fixture.user, fixture.goal).length, countBefore + 1);

  const result = await submitPractice(
    fixture.user,
    { id: retry.id, responses: [question.answers] },
    SIGNAL,
  );
  assert.equal(result.grades[0].correct, true);
  assert.equal(result.grades[0].points, 1);
  assert.ok(result.grades[0].reason.includes(question.answers[0]));
  assert.ok(RESOURCE_TEXT.includes(question.quote));

  const afterMistake = practiceHistory(fixture.user, fixture.goal).mistakes.find(
    (item) => item.id === fixture.mistake.id,
  );
  assert.ok(afterMistake);
  assert.equal(afterMistake.mastered, false);
  assert.equal(afterMistake.nextReviewAt, beforeMistake.nextReviewAt);
  assert.equal(afterMistake.intervalDays, beforeMistake.intervalDays);
  assert.equal(
    platformDb()
      .prepare("SELECT COUNT(*) AS count FROM practice_mastery WHERE user_id=?")
      .get(fixture.user).count,
    0,
  );
  assert.equal(
    platformDb()
      .prepare("SELECT COUNT(*) AS count FROM practice_review_schedule WHERE user_id=?")
      .get(fixture.user).count,
    0,
  );
});

test("相同题干含简单空白差异被排除，无有效候选时返回空且不创建会话", async () => {
  const user = createAccount("retry_whitespace_" + randomUUID().slice(0, 6));
  const goal = createGoal(user);
  const title = "合成空白去重资料";
  const resourceId = insertResource("whitespace", { title });
  const text = RESOURCE_TEXT;
  const passageText = text.split(/[\n。！？]/u)[0].trim();
  const split = Math.min(12, Math.floor(passageText.length / 2));
  const candidateStem =
    "根据原文补全：「" + passageText.slice(0, split) + "____" + passageText.slice(split + 4) + "」";
  const questionStem = candidateStem.replace("____", "  ____  ");
  assert.equal(normalizeRetryStem(questionStem), normalizeRetryStem(candidateStem));
  const qid = randomUUID();
  const submittedAt = Date.now();
  const question = {
    id: qid,
    kind: "填空",
    stem: questionStem,
    options: [],
    answers: [passageText.slice(split, split + 4)],
    explanation: "合成解析依据原文。",
    topic: title,
    resourceId,
    version: 1,
    quote: passageText,
  };
  platformDb()
    .prepare(
      "INSERT INTO practice_sessions(id,user_id,goal_id,questions,responses,grades,mode,created_at,submitted_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .run(
      randomUUID(),
      user,
      goal,
      JSON.stringify([question]),
      JSON.stringify([["合成错误答案"]]),
      JSON.stringify([{ correct: false, points: 0, reason: "合成解析依据原文。", evidence: "" }]),
      "mock",
      submittedAt,
      submittedAt,
    );
  assert.ok(getCoachRetryHref(user, goal, qid));
  const sessionsBefore = sessionsFor(user, goal).length;
  const retry = await startPractice(
    user,
    { goalId: goal, resourceId, topic: title, retryItemId: qid, count: 1 },
    SIGNAL,
  );
  assert.equal(retry.id, "");
  assert.equal(retry.items.length, 0);
  assert.equal(sessionsFor(user, goal).length, sessionsBefore);
});

test("跨人、跨目标、非法 id、照片题、已掌握、失效资料均不返回入口且开始 API 拒绝", async () => {
  const fixture = await createFixture("gamma");
  const other = createAccount("retry_outsider_" + randomUUID().slice(0, 6));
  const otherGoal = createGoal(other);
  const secondGoal = createGoal(fixture.user);

  assert.equal(getCoachRetryHref(fixture.user, fixture.goal, "not-a-uuid"), null);
  assert.equal(getCoachRetryHref(fixture.user, fixture.goal, randomUUID()), null);
  assert.equal(getCoachRetryHref(other, fixture.goal, fixture.mistake.id), null);
  assert.equal(getCoachRetryHref(other, otherGoal, fixture.mistake.id), null);
  assert.equal(getCoachRetryHref(fixture.user, secondGoal, fixture.mistake.id), null);
  assert.equal(getCoachRetryTarget(fixture.user, "not-a-uuid", fixture.mistake.id), null);

  await assert.rejects(
    startPractice(
      other,
      {
        goalId: otherGoal,
        resourceId: fixture.resourceId,
        topic: fixture.topic,
        retryItemId: fixture.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /请选择本人错题本中的题目/,
  );
  await assert.rejects(
    startPractice(
      fixture.user,
      {
        goalId: secondGoal,
        resourceId: fixture.resourceId,
        topic: fixture.topic,
        retryItemId: fixture.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /请选择本人错题本中的题目/,
  );

  const photoId = randomUUID();
  platformDb()
    .prepare(
      "INSERT INTO photo_mistakes(user_id,id,goal_id,question,answer,created_at) VALUES (?,?,?,?,?,?)",
    )
    .run(fixture.user, photoId, fixture.goal, "拍照合成题", "合成答案", Date.now());
  assert.equal(getCoachRetryHref(fixture.user, fixture.goal, photoId), null);
  await assert.rejects(
    startPractice(
      fixture.user,
      {
        goalId: fixture.goal,
        resourceId: fixture.resourceId,
        topic: "学生上传",
        retryItemId: photoId,
        count: 1,
      },
      SIGNAL,
    ),
    /请选择本人错题本中的题目/,
  );

  setGoalState(fixture.goal, "paused");
  assert.equal(getCoachRetryHref(fixture.user, fixture.goal, fixture.mistake.id), null);
  await assert.rejects(
    startPractice(
      fixture.user,
      {
        goalId: fixture.goal,
        resourceId: fixture.resourceId,
        topic: fixture.topic,
        retryItemId: fixture.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /当前考试目标|考试目标不存在/,
  );
  setGoalState(fixture.goal, "active");
  assert.ok(getCoachRetryHref(fixture.user, fixture.goal, fixture.mistake.id));

  platformDb()
    .prepare("INSERT OR IGNORE INTO practice_mastery(user_id,item_id) VALUES (?,?)")
    .run(fixture.user, fixture.mistake.id);
  assert.equal(getCoachRetryHref(fixture.user, fixture.goal, fixture.mistake.id), null);
  await assert.rejects(
    startPractice(
      fixture.user,
      {
        goalId: fixture.goal,
        resourceId: fixture.resourceId,
        topic: fixture.topic,
        retryItemId: fixture.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /已标记掌握/,
  );
  platformDb()
    .prepare("DELETE FROM practice_mastery WHERE user_id=? AND item_id=?")
    .run(fixture.user, fixture.mistake.id);

  const withdrawn = await createFixture("withdrawn");
  setResourceStatus(withdrawn.resourceId, "withdrawn");
  assert.equal(getCoachRetryHref(withdrawn.user, withdrawn.goal, withdrawn.mistake.id), null);
  await assert.rejects(
    startPractice(
      withdrawn.user,
      {
        goalId: withdrawn.goal,
        resourceId: withdrawn.resourceId,
        topic: withdrawn.topic,
        retryItemId: withdrawn.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /学习资料已不可用|请选择本人错题本中的题目/,
  );

  const linkedOnly = await createFixture("linked");
  updateResourcePayload(linkedOnly.resourceId, {
    permission: "仅链接",
    url: "https://example.com/synthetic-coach-retry-resource",
  });
  assert.equal(getCoachRetryHref(linkedOnly.user, linkedOnly.goal, linkedOnly.mistake.id), null);
  await assert.rejects(
    startPractice(
      linkedOnly.user,
      {
        goalId: linkedOnly.goal,
        resourceId: linkedOnly.resourceId,
        topic: linkedOnly.topic,
        retryItemId: linkedOnly.mistake.id,
        count: 1,
      },
      SIGNAL,
    ),
    /学习资料已不可用/,
  );
});

test("规则与模型提示改为换题语义，模型承诺同技能或永久掌握会被拒绝", async () => {
  const record = (stem, questionId, topic) => ({
    sessionId: "session-a",
    questionId,
    submittedAt: Date.now(),
    topic,
    question: {
      kind: "单选",
      stem,
      options: ["甲", "乙"],
      answers: ["甲"],
      explanation: "合成解析。",
      topic,
      resourceId: "fixture",
      version: 1,
      quote: "合成原文。",
    },
    response: ["乙"],
    grade: { correct: false, points: 0, reason: "合成解析。", evidence: "" },
    mastered: false,
    nextReviewAt: null,
  });
  const grouped = buildCoachAdvice({
    goalId: "goal-1",
    now: Date.now(),
    records: [
      record("合成题一", randomUUID(), "阅读理解"),
      record("合成题二", randomUUID(), "阅读理解"),
    ],
  });
  assert.ok(grouped);
  assert.match(grouped.detail, /换一道同主题题/);
  assert.doesNotMatch(grouped.detail, /原题|同技能|永久掌握|唯一新题/);
  const ungrouped = buildCoachAdvice({
    goalId: "goal-1",
    now: Date.now(),
    records: [record("合成题三", randomUUID(), "")],
  });
  assert.ok(ungrouped);
  assert.match(ungrouped.detail, /用这份资料再练一道/);
  assert.doesNotMatch(ungrouped.detail, /同主题|原题|同技能|永久掌握|唯一新题/);

  const prompt = buildCoachAnalysisPrompt(
    "goal-1",
    { factTopics: { "fact-1": "阅读理解" } },
    [{ id: "fact-1", stem: "合成题干", response: "乙", correct: "甲", quote: "合成原文。" }],
    ["fact-1"],
    false,
  );
  assert.match(prompt, /换一道同主题题/);
  assert.match(prompt, /用这份资料再练一道/);
  assert.match(prompt, /不得承诺同技能、永久掌握或唯一新题/);

  const fixture = await createFixture("analysis");
  const modelPrompt = [];
  const accepted = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.mistake.id] },
    {
      now: Date.now() + 5000,
      generate: async (options) => {
        modelPrompt.push(options.prompt);
        return {
          value: {
            title: "合成错题可能原因",
            detail: "验证动作：回看资料原文后换一道同主题题。",
            factIds: [fixture.mistake.id],
          },
        };
      },
    },
  );
  assert.ok(accepted);
  assert.equal(accepted.completed, true);
  assert.equal(accepted.advice.source, "model");
  assert.equal(accepted.advice.retryHref, null);
  assert.match(modelPrompt[0], /换一道同主题题/);
  assert.match(modelPrompt[0], /不得承诺同技能/);

  const rejected = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.mistake.id] },
    {
      now: Date.now() + 5000,
      generate: async () => ({
        value: {
          title: "合成错题可能原因",
          detail: "验证动作：换一道同主题题，保证同技能并永久掌握。",
          factIds: [fixture.mistake.id],
        },
      }),
    },
  );
  assert.ok(rejected);
  assert.equal(rejected.completed, false);
  assert.equal(rejected.advice.source, "rule");
  assert.match(rejected.notice, /无法保证的承诺/);

  const directly = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "验证动作：重练原题即可。",
      factIds: ["fact-1"],
    },
    [{ id: "fact-1", stem: "合成题干", response: "乙", correct: "甲", quote: "合成原文。" }],
    { currentBatch: true, factTopics: { "fact-1": "阅读理解" } },
  );
  assert.equal(directly.ok, false);
  assert.equal(directly.reason, "promise");
});
