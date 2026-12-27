import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

// 测试模式：拦截 server-only 标记，并按项目 tsconfig 的 "@/*" 映射解析源码。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only")
      return { url: "data:text/javascript,export%20{}", shortCircuit: true };
    if (specifier.startsWith("@/")) {
      const url = new URL("../../src/" + specifier.slice(2), import.meta.url);
      const withExtension = url.pathname.endsWith(".ts") ? url : new URL(url.href + ".ts");
      return { url: withExtension.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const dataDirectory = mkdtempSync(join(tmpdir(), "coach-evidence-"));
process.env.REVIEW_DATA_DIR = dataDirectory;

const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { buildCoachAdvice, buildCoachAdviceContext, getCoachAdvice, getCoachAdviceContext } =
  await import("../../src/lib/server/coach-evidence.ts");
const {
  analyzeCoachAdvice,
  buildCoachAnalysisPrompt,
  coachAnalysisInputSchema,
  coachModelOutputSchema,
  validateCoachModelOutput,
  CoachEvidenceInputError,
} = await import("../../src/lib/server/coach-evidence-analysis.ts");
const { coachAdviceSchema } = await import("../../src/lib/server/coach-evidence-types.ts");

const NOW = Date.parse("2026-12-26T02:00:00+08:00");
const DAY_MS = 86_400_000;

after(() => {
  try {
    globalThis.__examPlatform?.database.close();
  } catch {
    // 清理阶段忽略关闭异常。
  }
  delete globalThis.__examPlatform;
  rmSync(dataDirectory, { recursive: true, force: true });
});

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
  platformDb()
    .prepare(
      "INSERT INTO student_goals(id,user_id,category,region,edition,subject,state,payload,auto_review,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?)",
    )
    .run(id, userId, "cet6", "北京", "2027", "", state, "{}", new Date().toISOString());
  return id;
}

/** 与 practice-store 中 practiceDb() 的建表语句保持一致（测试只读使用，不调用旧 store 的模型/写入逻辑）。 */
platformDb().exec(`
  CREATE TABLE IF NOT EXISTS practice_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,goal_id TEXT REFERENCES student_goals(id) ON DELETE SET NULL,questions TEXT NOT NULL,responses TEXT,grades TEXT,mode TEXT NOT NULL,created_at INTEGER NOT NULL,submitted_at INTEGER);
  CREATE TABLE IF NOT EXISTS photo_mistakes(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,id TEXT NOT NULL,goal_id TEXT REFERENCES student_goals(id) ON DELETE SET NULL,question TEXT NOT NULL,answer TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,id));
  CREATE TABLE IF NOT EXISTS practice_mastery(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,item_id TEXT NOT NULL,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS practice_review_schedule(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,item_id TEXT NOT NULL,interval_days INTEGER NOT NULL,due_at INTEGER NOT NULL,last_correct INTEGER NOT NULL,PRIMARY KEY(user_id,item_id));
`);

function makeQuestion(overrides = {}) {
  return {
    kind: "单选",
    stem: "合成题干：选择正确表述",
    options: ["甲选项", "乙选项", "丙选项"],
    answers: ["甲选项"],
    explanation: "依据合成资料原句核对。",
    topic: "合成主题",
    resourceId: "fixture-resource",
    version: 1,
    quote: "合成资料原句用于核验。",
    ...overrides,
  };
}

function makeGrade(question, correct = false, overrides = {}) {
  return {
    correct,
    points: correct ? 1 : 0,
    reason: question.explanation,
    evidence: "",
    ...overrides,
  };
}

function buildRecord(options = {}) {
  const {
    sessionId = "session-1",
    questionId = randomUUID(),
    submittedAt = NOW,
    mastered = false,
    nextReviewAt = null,
    response = ["乙选项"],
    correct = false,
    question: questionOverrides = {},
    grade: gradeOverrides = {},
  } = options;
  const question = makeQuestion(questionOverrides);
  return {
    sessionId,
    questionId,
    submittedAt,
    topic: question.topic,
    question,
    response,
    grade: makeGrade(question, correct, gradeOverrides),
    mastered,
    nextReviewAt,
  };
}

function insertSession(options) {
  const {
    userId,
    goalId,
    submittedAt = NOW,
    questions,
    responses,
    grades,
    mode = "mock",
    createdAt = submittedAt ?? NOW,
  } = options;
  const id = randomUUID();
  platformDb()
    .prepare(
      "INSERT INTO practice_sessions(id,user_id,goal_id,questions,responses,grades,mode,created_at,submitted_at) VALUES (?,?,?,?,?,?,?,?,?)",
    )
    .run(
      id,
      userId,
      goalId,
      typeof questions === "string" ? questions : JSON.stringify(questions),
      responses === undefined || responses === null
        ? null
        : typeof responses === "string"
          ? responses
          : JSON.stringify(responses),
      grades === undefined || grades === null
        ? null
        : typeof grades === "string"
          ? grades
          : JSON.stringify(grades),
      mode,
      createdAt,
      submittedAt ?? null,
    );
  return id;
}

function markMastered(userId, itemId) {
  platformDb()
    .prepare("INSERT OR IGNORE INTO practice_mastery(user_id,item_id) VALUES (?,?)")
    .run(userId, itemId);
}

function scheduleReview(userId, itemId, dueAt, intervalDays = 1) {
  platformDb()
    .prepare(
      "INSERT INTO practice_review_schedule(user_id,item_id,interval_days,due_at,last_correct) VALUES (?,?,?,?,0)",
    )
    .run(userId, itemId, intervalDays, dueAt);
}

/* ---------------------------------- 规则部分（纯函数） ---------------------------------- */

test("无记录、空目标或无效时间时返回 null", () => {
  assert.equal(buildCoachAdvice({ goalId: "", records: [buildRecord()], now: NOW }), null);
  assert.equal(buildCoachAdvice({ goalId: "goal-1", records: [], now: NOW }), null);
  assert.equal(
    buildCoachAdvice({ goalId: "goal-1", records: [buildRecord()], now: Number.NaN }),
    null,
  );
  assert.equal(buildCoachAdvice({ goalId: "goal-1", records: [buildRecord()], now: 0 }), null);
  assert.equal(getCoachAdvice("", "goal-1", NOW), null);
  assert.equal(getCoachAdvice("user-1", "goal-1", Number.POSITIVE_INFINITY), null);
});

test("单题只返回一条事实，明确区分观察与建议且不推断漏听", () => {
  const advice = buildCoachAdvice({ goalId: "goal-1", records: [buildRecord()], now: NOW });
  assert.ok(advice);
  const parsed = coachAdviceSchema.parse(advice);
  assert.equal(parsed.source, "rule");
  assert.equal(parsed.retryHref, null);
  assert.equal(parsed.facts.length, 1);
  assert.equal(parsed.facts[0]?.stem, "合成题干：选择正确表述");
  assert.match(parsed.title, /本次练习/);
  assert.match(parsed.title, /1 道错题/);
  assert.match(parsed.detail, /^观察：本次练习（2026-12-26）/);
  assert.match(parsed.detail, /建议：/);
  assert.match(parsed.detail, /再练一次/);
  assert.doesNotMatch(parsed.detail, /漏听|转折|心理/);
});

test("只把未掌握且答错的记录纳入诊断，答对或已掌握不返回", () => {
  const correctOnly = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ correct: true })],
    now: NOW,
  });
  assert.equal(correctOnly, null);
  const masteredOnly = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ mastered: true })],
    now: NOW,
  });
  assert.equal(masteredOnly, null);
  const valid = buildRecord();
  const mixed = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({ correct: true, submittedAt: NOW + 10 }),
      buildRecord({ mastered: true }),
      valid,
    ],
    now: NOW,
  });
  assert.ok(mixed);
  assert.deepEqual(
    mixed.facts.map((fact) => fact.id),
    [valid.questionId],
  );
});

test("同一题重试按题号与题干去重并保留最近一次作答", () => {
  const sameId = randomUUID();
  const olderAttempt = buildRecord({
    sessionId: "session-old",
    questionId: sameId,
    submittedAt: NOW - 3 * DAY_MS,
    response: ["丙选项"],
  });
  const newestAttempt = buildRecord({
    sessionId: "session-new",
    questionId: sameId,
    submittedAt: NOW,
    response: ["乙选项"],
  });
  const deduped = buildCoachAdvice({
    goalId: "goal-1",
    records: [olderAttempt, newestAttempt],
    now: NOW,
  });
  assert.ok(deduped);
  assert.equal(deduped.facts.length, 1);
  assert.equal(deduped.facts[0]?.id, sameId);
  assert.equal(deduped.facts[0]?.response, "乙选项");

  const firstTry = buildRecord({
    sessionId: "session-1",
    submittedAt: NOW - DAY_MS,
    question: { stem: "同题干重试" },
  });
  const retry = buildRecord({
    sessionId: "session-2",
    submittedAt: NOW,
    question: { stem: "同题干重试" },
  });
  const byStem = buildCoachAdvice({ goalId: "goal-1", records: [firstTry, retry], now: NOW });
  assert.ok(byStem);
  assert.equal(byStem.facts.length, 1);
  assert.equal(byStem.facts[0]?.id, retry.questionId);
});

test("最多返回两条；同主题且同批次才说本次，跨批次只说近期", () => {
  const sameSessionFirst = buildRecord({
    sessionId: "session-a",
    submittedAt: NOW - 1000,
    question: { stem: "同批次合成题一" },
  });
  const sameSessionSecond = buildRecord({
    sessionId: "session-a",
    submittedAt: NOW - 1000,
    question: { stem: "同批次合成题二" },
  });
  const sameSessionThird = buildRecord({
    sessionId: "session-a",
    submittedAt: NOW - 1000,
    question: { stem: "同批次合成题三" },
  });
  const sameBatch = buildCoachAdvice({
    goalId: "goal-1",
    records: [sameSessionFirst, sameSessionSecond, sameSessionThird],
    now: NOW,
  });
  assert.ok(sameBatch);
  assert.equal(sameBatch.facts.length, 2);
  assert.match(sameBatch.title, /^本次同主题/);
  assert.match(sameBatch.detail, /本次练习（2026-12-26）/);

  const older = buildRecord({
    sessionId: "session-old",
    submittedAt: NOW - 2 * DAY_MS,
    question: { stem: "跨批次合成题一" },
  });
  const newer = buildRecord({
    sessionId: "session-new",
    submittedAt: NOW,
    question: { stem: "跨批次合成题二" },
  });
  const crossBatch = buildCoachAdvice({ goalId: "goal-1", records: [older, newer], now: NOW });
  assert.ok(crossBatch);
  assert.equal(crossBatch.facts.length, 2);
  assert.match(crossBatch.title, /^近期/);
  assert.match(crossBatch.detail, /^观察：近期记录到/);
  assert.doesNotMatch(crossBatch.detail, /本次/);

  const olderWrong = buildRecord({ sessionId: "session-old", submittedAt: NOW - 2 * DAY_MS });
  const newerCorrect = buildRecord({ sessionId: "session-new", submittedAt: NOW, correct: true });
  const notNewestBatch = buildCoachAdvice({
    goalId: "goal-1",
    records: [olderWrong, newerCorrect],
    now: NOW,
  });
  assert.ok(notNewestBatch);
  assert.match(notNewestBatch.title, /^近期/);
  assert.doesNotMatch(notNewestBatch.detail, /本次/);
});

test("主题相同才归为同类，主题不同或缺少主题不归为同类", () => {
  const sameTopic = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({
        sessionId: "session-a",
        question: { topic: "阅读理解", stem: "同主题合成题一" },
      }),
      buildRecord({
        sessionId: "session-a",
        question: { topic: "阅读理解", stem: "同主题合成题二" },
      }),
    ],
    now: NOW,
  });
  assert.ok(sameTopic);
  assert.equal(sameTopic.facts.length, 2);
  assert.match(sameTopic.title, /同主题「阅读理解」/);
  assert.match(sameTopic.detail, /主题同为「阅读理解」/);
  assert.match(sameTopic.detail, /建议：先回看「阅读理解」对应的资料原文/);

  const differentTopics = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({ sessionId: "session-a", question: { topic: "听力" } }),
      buildRecord({ sessionId: "session-a", question: { topic: "阅读" } }),
    ],
    now: NOW,
  });
  assert.ok(differentTopics);
  assert.equal(differentTopics.facts.length, 2);
  assert.match(differentTopics.title, /主题不同/);
  assert.match(differentTopics.detail, /不归为同类/);
  assert.doesNotMatch(differentTopics.detail, /主题同为/);

  const missingTopics = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({ sessionId: "session-a", question: { topic: "", stem: "缺主题合成题一" } }),
      buildRecord({ sessionId: "session-a", question: { topic: "", stem: "缺主题合成题二" } }),
    ],
    now: NOW,
  });
  assert.ok(missingTopics);
  assert.match(missingTopics.detail, /缺少可靠主题，不归为同类/);
  assert.doesNotMatch(missingTopics.detail, /同主题/);

  const photoTopic = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({
        sessionId: "session-a",
        question: { topic: "学生上传", stem: "拍照主题合成题一" },
      }),
      buildRecord({
        sessionId: "session-a",
        question: { topic: "学生上传", stem: "拍照主题合成题二" },
      }),
    ],
    now: NOW,
  });
  assert.ok(photoTopic);
  assert.doesNotMatch(photoTopic.detail, /同主题/);
});

test("题干、作答与参考答案按现有选项映射，映射不到时保留原值不猜测", () => {
  const letter = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ response: ["B"], question: { answers: ["A"] } })],
    now: NOW,
  });
  assert.ok(letter);
  assert.equal(letter.facts[0]?.response, "乙选项");
  assert.equal(letter.facts[0]?.correct, "甲选项");

  const number = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ response: ["3"] })],
    now: NOW,
  });
  assert.equal(number?.facts[0]?.response, "丙选项");

  const unknownLetter = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ response: ["Z"] })],
    now: NOW,
  });
  assert.equal(unknownLetter?.facts[0]?.response, "Z");

  const outOfRangeLetter = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({ response: ["D"], question: { options: ["甲选项", "乙选项", "丙选项"] } }),
    ],
    now: NOW,
  });
  assert.equal(outOfRangeLetter?.facts[0]?.response, "D");

  const blank = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({ response: [""], question: { kind: "填空", options: [], answers: ["原词"] } }),
    ],
    now: NOW,
  });
  assert.equal(blank?.facts[0]?.response, "未作答");
  assert.equal(blank?.facts[0]?.correct, "原词");

  const fill = buildCoachAdvice({
    goalId: "goal-1",
    records: [
      buildRecord({
        response: [" 原词 "],
        question: { kind: "填空", options: [], answers: ["原词"] },
      }),
    ],
    now: NOW,
  });
  assert.equal(fill?.facts[0]?.response, "原词");
});

test("引文只取原记录内可核验片段，缺失时为 null", () => {
  const normal = buildCoachAdvice({ goalId: "goal-1", records: [buildRecord()], now: NOW });
  assert.equal(normal?.facts[0]?.quote, "合成资料原句用于核验。");

  const missing = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ question: { quote: "" } })],
    now: NOW,
  });
  assert.equal(missing?.facts[0]?.quote, null);

  const whitespace = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ question: { quote: "   " } })],
    now: NOW,
  });
  assert.equal(whitespace?.facts[0]?.quote, null);

  const longQuote = "长".repeat(400);
  const truncated = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ question: { quote: longQuote } })],
    now: NOW,
  });
  assert.equal(truncated?.facts[0]?.quote?.length, 240);
  assert.ok(longQuote.includes(truncated.facts[0].quote));

  const verifiedEvidence = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ grade: { evidence: "合成资料原句" } })],
    now: NOW,
  });
  assert.equal(verifiedEvidence?.facts[0]?.quote, "合成资料原句");

  const inventedEvidence = buildCoachAdvice({
    goalId: "goal-1",
    records: [buildRecord({ grade: { evidence: "记录里没有的引文" } })],
    now: NOW,
  });
  assert.equal(inventedEvidence?.facts[0]?.quote, "合成资料原句用于核验。");
});

test("规则诊断不改动掌握状态、复习数据与输入记录", () => {
  const records = [
    buildRecord({
      sessionId: "session-a",
      submittedAt: NOW,
      question: { stem: "只读校验合成题一" },
    }),
    buildRecord({
      sessionId: "session-a",
      submittedAt: NOW,
      nextReviewAt: NOW - 1000,
      question: { stem: "只读校验合成题二" },
    }),
  ];
  const snapshot = JSON.stringify(records);
  const advice = buildCoachAdvice({ goalId: "goal-1", records, now: NOW });
  assert.ok(advice);
  assert.equal(JSON.stringify(records), snapshot);
  assert.equal(advice.retryHref, null);
  assert.match(advice.detail, /已到复习时间/);
});

/* ---------------------------------- 只读存储层（独立临时库） ---------------------------------- */

test("跨用户与跨目标记录不进入诊断", () => {
  const userA = createAccount("coach-user-a");
  const userB = createAccount("coach-user-b");
  const goalA = createGoal(userA);
  const goalB = createGoal(userB);
  const questionA = makeQuestion({ stem: "用户A的合成错题" });
  insertSession({
    userId: userA,
    goalId: goalA,
    questions: [{ ...questionA, id: randomUUID() }],
    responses: [["乙选项"]],
    grades: [makeGrade(questionA)],
  });
  const questionB = makeQuestion({ stem: "用户B的合成错题" });
  insertSession({
    userId: userB,
    goalId: goalB,
    questions: [{ ...questionB, id: randomUUID() }],
    responses: [["乙选项"]],
    grades: [makeGrade(questionB)],
  });

  assert.equal(getCoachAdvice(userB, goalA, NOW), null);
  assert.equal(getCoachAdvice(userA, goalB, NOW), null);
  const ownA = getCoachAdvice(userA, goalA, NOW);
  assert.ok(ownA);
  assert.ok(ownA.facts.every((fact) => fact.stem === "用户A的合成错题"));
  const ownB = getCoachAdvice(userB, goalB, NOW);
  assert.ok(ownB);
  assert.ok(ownB.facts.every((fact) => fact.stem === "用户B的合成错题"));
});

test("他人的会话行即使用本人目标ID也不会泄露给本人", () => {
  const userA = createAccount("coach-owner-a");
  const userB = createAccount("coach-intruder-b");
  const goalA = createGoal(userA);
  const question = makeQuestion({ stem: "他人冒用目标的合成错题" });
  insertSession({
    userId: userB,
    goalId: goalA,
    questions: [{ ...question, id: randomUUID() }],
    responses: [["乙选项"]],
    grades: [makeGrade(question)],
  });
  assert.equal(getCoachAdvice(userA, goalA, NOW), null);
  assert.equal(getCoachAdvice(userB, goalA, NOW), null);
});

test("空历史、未交卷、全部已掌握与非当前目标返回 null", () => {
  const user = createAccount("coach-empty");
  const goal = createGoal(user);
  assert.equal(getCoachAdvice(user, goal, NOW), null);

  const q1 = makeQuestion({ stem: "未交卷的合成题" });
  const unsubmittedId = randomUUID();
  insertSession({
    userId: user,
    goalId: goal,
    submittedAt: null,
    questions: [{ ...q1, id: unsubmittedId }],
    responses: null,
    grades: null,
  });
  assert.equal(getCoachAdvice(user, goal, NOW), null);

  const q2 = makeQuestion({ stem: "已掌握的合成题" });
  const masteredId = randomUUID();
  insertSession({
    userId: user,
    goalId: goal,
    questions: [{ ...q2, id: masteredId }],
    responses: [["乙选项"]],
    grades: [makeGrade(q2)],
  });
  markMastered(user, masteredId);
  assert.equal(getCoachAdvice(user, goal, NOW), null);

  const archivedGoal = createGoal(user, "archived");
  const q3 = makeQuestion({ stem: "归档目标的合成题" });
  insertSession({
    userId: user,
    goalId: archivedGoal,
    questions: [{ ...q3, id: randomUUID() }],
    responses: [["乙选项"]],
    grades: [makeGrade(q3)],
  });
  assert.equal(getCoachAdvice(user, archivedGoal, NOW), null);
  assert.equal(getCoachAdvice(user, "不存在的目标", NOW), null);
});

test("已掌握只排除对应题，混合记录只返回未掌握错题", () => {
  const user = createAccount("coach-mixed");
  const goal = createGoal(user);
  const q1 = makeQuestion({ stem: "混合记录已掌握题", topic: "混合主题" });
  const q2 = makeQuestion({ stem: "混合记录未掌握题", topic: "混合主题" });
  const q1Id = randomUUID();
  const q2Id = randomUUID();
  insertSession({
    userId: user,
    goalId: goal,
    questions: [
      { ...q1, id: q1Id },
      { ...q2, id: q2Id },
    ],
    responses: [["乙选项"], ["乙选项"]],
    grades: [makeGrade(q1), makeGrade(q2)],
  });
  markMastered(user, q1Id);
  const advice = getCoachAdvice(user, goal, NOW);
  assert.ok(advice);
  assert.deepEqual(
    advice.facts.map((fact) => fact.id),
    [q2Id],
  );
  assert.equal(advice.source, "rule");
  assert.equal(advice.retryHref, null);
});

test("照片错题与未交卷答案不返回，缺引文的旧题 quote 为 null", () => {
  const user = createAccount("coach-photo");
  const goal = createGoal(user);

  const photoId = randomUUID();
  platformDb()
    .prepare(
      "INSERT INTO photo_mistakes(user_id,id,goal_id,question,answer,created_at) VALUES (?,?,?,?,?,?)",
    )
    .run(user, photoId, goal, "照片里的合成隐私题干", "照片里的合成答案", NOW);
  assert.equal(getCoachAdvice(user, goal, NOW), null);

  const legacy = makeQuestion({ stem: "无引文旧题" });
  delete legacy.quote;
  const legacyId = randomUUID();
  const unsubmitted = makeQuestion({ stem: "未交卷答案题" });
  insertSession({
    userId: user,
    goalId: goal,
    questions: [
      { ...legacy, id: legacyId },
      { ...unsubmitted, id: randomUUID() },
    ],
    responses: [["乙选项"], ["丙选项"]],
    grades: [makeGrade(legacy), null],
  });
  const advice = getCoachAdvice(user, goal, NOW);
  assert.ok(advice);
  assert.equal(advice.facts.length, 1);
  assert.equal(advice.facts[0]?.id, legacyId);
  assert.equal(advice.facts[0]?.quote, null);
  assert.notEqual(advice.facts[0]?.id, photoId);
  assert.ok(advice.facts.every((fact) => fact.stem !== "照片里的合成隐私题干"));
});

test("损坏记录与长度不一致的记录被跳过，不猜测补全", () => {
  const user = createAccount("coach-broken");
  const goal = createGoal(user);
  const q = makeQuestion({ stem: "正常合成题" });
  const goodId = randomUUID();
  insertSession({
    userId: user,
    goalId: goal,
    questions: `{"not-an-array":true}`,
    responses: [[]],
    grades: [[]],
  });
  insertSession({
    userId: user,
    goalId: goal,
    questions: [
      { ...q, id: goodId },
      { ...q, id: randomUUID() },
    ],
    responses: [["乙选项"]],
    grades: [makeGrade(q)],
  });
  insertSession({
    userId: user,
    goalId: goal,
    questions: [
      { ...q, id: randomUUID() },
      { ...q, id: goodId },
    ],
    responses: [["乙选项"], ["乙选项"]],
    grades: [makeGrade(q), makeGrade(q)],
  });
  const advice = getCoachAdvice(user, goal, NOW);
  assert.ok(advice);
  assert.ok(advice.facts.length >= 1);
  for (const fact of advice.facts) {
    assert.equal(fact.stem, "正常合成题");
    assert.notEqual(fact.response, "未作答");
  }
});

test("只读调用不修改掌握、复习安排与练习会话", () => {
  const user = createAccount("coach-readonly");
  const goal = createGoal(user);
  const q = makeQuestion({ stem: "只读校验合成题" });
  const questionId = randomUUID();
  const sessionId = insertSession({
    userId: user,
    goalId: goal,
    questions: [{ ...q, id: questionId }],
    responses: [["乙选项"]],
    grades: [makeGrade(q)],
  });
  scheduleReview(user, questionId, NOW + DAY_MS, 1);
  const count = (sql) => platformDb().prepare(sql).get().total;
  const before = {
    sessions: count("SELECT COUNT(*) AS total FROM practice_sessions"),
    mastery: count("SELECT COUNT(*) AS total FROM practice_mastery"),
    schedule: count("SELECT COUNT(*) AS total FROM practice_review_schedule"),
  };
  const advice = getCoachAdvice(user, goal, NOW);
  assert.ok(advice);
  assert.deepEqual(
    advice.facts.map((fact) => fact.id),
    [questionId],
  );
  assert.equal(
    platformDb().prepare("SELECT id FROM practice_sessions WHERE user_id=?").get(user).id,
    sessionId,
  );
  const after = {
    sessions: count("SELECT COUNT(*) AS total FROM practice_sessions"),
    mastery: count("SELECT COUNT(*) AS total FROM practice_mastery"),
    schedule: count("SELECT COUNT(*) AS total FROM practice_review_schedule"),
  };
  assert.deepEqual(after, before);
  assert.equal(
    platformDb()
      .prepare("SELECT interval_days FROM practice_review_schedule WHERE user_id=? AND item_id=?")
      .get(user, questionId).interval_days,
    1,
  );
});

test("上下文暴露批次与可靠主题供进一步分析校验", () => {
  const user = createAccount("coach-context");
  const goal = createGoal(user);
  const q1 = makeQuestion({ stem: "上下文合成题一", topic: "翻译" });
  const q2 = makeQuestion({ stem: "上下文合成题二", topic: "翻译" });
  const id1 = randomUUID();
  const id2 = randomUUID();
  const sessionId = insertSession({
    userId: user,
    goalId: goal,
    questions: [
      { ...q1, id: id1 },
      { ...q2, id: id2 },
    ],
    responses: [["乙选项"], ["乙选项"]],
    grades: [makeGrade(q1), makeGrade(q2)],
  });
  const context = getCoachAdviceContext(user, goal, NOW);
  assert.ok(context);
  assert.equal(context.currentBatch, true);
  assert.equal(context.newestSessionId, sessionId);
  assert.deepEqual(context.factSessions, { [id1]: sessionId, [id2]: sessionId });
  assert.deepEqual(context.factTopics, { [id1]: "翻译", [id2]: "翻译" });
  assert.equal(buildCoachAdviceContext({ goalId: goal, records: [], now: NOW }), null);
});

/* ---------------------------------- 进一步分析（模型分支） ---------------------------------- */

function createAnalysisFixture({ sameTopic = true, crossBatch = false } = {}) {
  const user = createAccount("coach-analysis-" + randomUUID().slice(0, 8));
  const goal = createGoal(user);
  const topicFirst = "写作";
  const topicSecond = sameTopic ? "写作" : "听力";
  const q1 = makeQuestion({ stem: "分析合成题一", topic: topicFirst });
  const q2 = makeQuestion({ stem: "分析合成题二", topic: topicSecond });
  const id1 = randomUUID();
  const id2 = randomUUID();
  const firstAt = crossBatch ? NOW - 2 * DAY_MS : NOW;
  const secondAt = crossBatch ? NOW : NOW;
  if (crossBatch) {
    insertSession({
      userId: user,
      goalId: goal,
      submittedAt: firstAt,
      questions: [{ ...q1, id: id1 }],
      responses: [["乙选项"]],
      grades: [makeGrade(q1)],
    });
    insertSession({
      userId: user,
      goalId: goal,
      submittedAt: secondAt,
      questions: [{ ...q2, id: id2 }],
      responses: [["乙选项"]],
      grades: [makeGrade(q2)],
    });
  } else {
    insertSession({
      userId: user,
      goalId: goal,
      submittedAt: NOW,
      questions: [
        { ...q1, id: id1 },
        { ...q2, id: id2 },
      ],
      responses: [["乙选项"], ["乙选项"]],
      grades: [makeGrade(q1), makeGrade(q2)],
    });
  }
  return { user, goal, factIds: [id1, id2] };
}

test("进一步分析输入只接受 goalId 与所选 factIds", () => {
  const fixture = createAnalysisFixture();
  assert.equal(
    coachAnalysisInputSchema.safeParse({ goalId: fixture.goal, factIds: [fixture.factIds[0]] })
      .success,
    true,
  );
  assert.equal(
    coachAnalysisInputSchema.safeParse({ goalId: fixture.goal, factIds: [] }).success,
    false,
  );
  assert.equal(
    coachAnalysisInputSchema.safeParse({
      goalId: fixture.goal,
      factIds: [fixture.factIds[0], fixture.factIds[1], randomUUID()],
    }).success,
    false,
  );
  assert.equal(
    coachAnalysisInputSchema.safeParse({
      goalId: fixture.goal,
      factIds: [fixture.factIds[0]],
      question: "额外字段不应接受",
    }).success,
    false,
  );
  assert.equal(
    coachAnalysisInputSchema.safeParse({ goalId: "not-a-uuid", factIds: [fixture.factIds[0]] })
      .success,
    false,
  );
  assert.equal(
    coachAnalysisInputSchema.safeParse({ goalId: fixture.goal, factIds: ["not-a-uuid"] }).success,
    false,
  );
  assert.equal(
    coachModelOutputSchema.safeParse({
      title: "合成标题",
      detail: "可能原因：合成原因。验证动作：合成动作。",
      factIds: [fixture.factIds[0]],
    }).success,
    true,
  );
});

test("模型成功且引用可回查才标记 model，事实字段仍取自原始记录", async () => {
  const fixture = createAnalysisFixture();
  let capturedOptions = null;
  const result = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: fixture.factIds },
    {
      now: NOW,
      generate: async (options) => {
        capturedOptions = options;
        return {
          value: {
            title: "同主题错题的可能原因",
            detail: "可能原因：同义替换辨析不稳。验证动作：回看原资料对应句后重练这两道题。",
            factIds: [fixture.factIds[1], fixture.factIds[0]],
          },
        };
      },
    },
  );
  assert.ok(result);
  assert.equal(result.completed, true);
  assert.equal(result.notice, null);
  assert.equal(result.advice.source, "model");
  assert.equal(result.advice.retryHref, null);
  assert.equal(capturedOptions.operation, "exam_assistant");
  assert.equal(capturedOptions.schema, coachModelOutputSchema);
  assert.ok(capturedOptions.prompt.includes(fixture.factIds[0]));
  assert.ok(capturedOptions.maxOutputTokens > 0);
  const ruleAdvice = getCoachAdvice(fixture.user, fixture.goal, NOW);
  assert.ok(ruleAdvice);
  const factsById = new Map(ruleAdvice.facts.map((fact) => [fact.id, fact]));
  assert.deepEqual(
    result.advice.facts.map((fact) => fact.id),
    [fixture.factIds[1], fixture.factIds[0]],
  );
  for (const fact of result.advice.facts) assert.deepEqual(fact, factsById.get(fact.id));
  assert.equal(result.advice.facts[0]?.stem, "分析合成题二");
  assert.equal(result.advice.facts[0]?.quote, "合成资料原句用于核验。");
});

test("模型引用不存在的题号或额外字段时回退规则观察并告知未完成", async () => {
  const fixture = createAnalysisFixture();
  const unknownReference = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      generate: async () => ({
        value: {
          title: "合成标题",
          detail: "可能原因：合成原因。验证动作：合成动作。",
          factIds: [randomUUID()],
        },
      }),
    },
  );
  assert.ok(unknownReference);
  assert.equal(unknownReference.completed, false);
  assert.equal(unknownReference.advice.source, "rule");
  assert.match(unknownReference.notice, /引用无法回查/);
  const rule = getCoachAdvice(fixture.user, fixture.goal, NOW);
  assert.deepEqual(
    unknownReference.advice.facts.map((fact) => fact.id),
    rule.facts.map((fact) => fact.id),
  );

  const extraField = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      generate: async () => ({
        value: {
          title: "合成标题",
          detail: "可能原因：合成原因。验证动作：合成动作。",
          factIds: [fixture.factIds[0]],
          href: "/practice?goal=external",
        },
      }),
    },
  );
  assert.ok(extraField);
  assert.equal(extraField.completed, false);
  assert.equal(extraField.advice.source, "rule");
  assert.match(extraField.notice, /结构无效/);
});

test("模型输出题材越界、同类与批次表述不成立时拒绝", () => {
  const factA = {
    id: "fact-a",
    stem: "合成题干A",
    response: "乙选项",
    correct: "甲选项",
    quote: "合成引文",
  };
  const factB = { ...factA, id: "fact-b", stem: "合成题干B" };

  const policy = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "可能原因：考试在 2026-05-01 举行。验证动作：回看资料。",
      factIds: ["fact-a"],
    },
    [factA, factB],
    { currentBatch: true, factTopics: { "fact-a": "写作", "fact-b": "写作" } },
  );
  assert.equal(policy.ok, false);
  assert.equal(policy.reason, "policy");

  const privateOutput = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "可能原因：API_KEY: sk-1234567890abcdefghijklmnop。验证动作：回看资料。",
      factIds: ["fact-a"],
    },
    [factA, factB],
    { currentBatch: true, factTopics: { "fact-a": "写作", "fact-b": "写作" } },
  );
  assert.equal(privateOutput.ok, false);
  assert.equal(privateOutput.reason, "policy");

  const scope = validateCoachModelOutput(
    {
      title: "本次合成标题",
      detail: "可能原因：合成原因。验证动作：回看资料。",
      factIds: ["fact-a"],
    },
    [factA, factB],
    { currentBatch: false, factTopics: { "fact-a": "写作", "fact-b": "写作" } },
  );
  assert.equal(scope.ok, false);
  assert.equal(scope.reason, "scope");

  const classification = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "可能原因：这两道题属于同类问题。验证动作：回看资料。",
      factIds: ["fact-a", "fact-b"],
    },
    [factA, factB],
    { currentBatch: true, factTopics: { "fact-a": "写作", "fact-b": "听力" } },
  );
  assert.equal(classification.ok, false);
  assert.equal(classification.reason, "classification");

  const missingTopic = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "可能原因：这两道题同主题。验证动作：回看资料。",
      factIds: ["fact-a"],
    },
    [factA],
    { currentBatch: true, factTopics: { "fact-a": null } },
  );
  assert.equal(missingTopic.ok, false);
  assert.equal(missingTopic.reason, "classification");

  const accepted = validateCoachModelOutput(
    {
      title: "合成标题",
      detail: "可能原因：同主题作答不稳。验证动作：回看资料原句后重练。",
      factIds: ["fact-a", "fact-b"],
    },
    [factA, factB],
    { currentBatch: true, factTopics: { "fact-a": "写作", "fact-b": "写作" } },
  );
  assert.equal(accepted.ok, true);
  assert.deepEqual(
    accepted.facts.map((fact) => fact.id),
    ["fact-a", "fact-b"],
  );
});

test("模型超时、取消或服务异常时回退规则观察并告知未完成", async () => {
  const fixture = createAnalysisFixture();
  const timeoutError = Object.assign(new Error("synthetic timeout"), { code: "timeout" });
  const timeout = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      generate: async () => {
        throw timeoutError;
      },
    },
  );
  assert.ok(timeout);
  assert.equal(timeout.completed, false);
  assert.equal(timeout.advice.source, "rule");
  assert.match(timeout.notice, /超时/);

  const controller = new AbortController();
  controller.abort();
  const aborted = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      signal: controller.signal,
      generate: async (options) => {
        assert.equal(options.signal?.aborted, true);
        throw Object.assign(new Error("synthetic cancelled"), { code: "cancelled" });
      },
    },
  );
  assert.ok(aborted);
  assert.equal(aborted.completed, false);
  assert.equal(aborted.advice.source, "rule");
  assert.match(aborted.notice, /已取消/);

  const generic = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      generate: async () => {
        throw new Error("synthetic network failure");
      },
    },
  );
  assert.ok(generic);
  assert.equal(generic.completed, false);
  assert.equal(generic.advice.source, "rule");
  assert.match(generic.notice, /未完成/);

  const invalidStructure = await analyzeCoachAdvice(
    fixture.user,
    { goalId: fixture.goal, factIds: [fixture.factIds[0]] },
    {
      now: NOW,
      generate: async () => ({ value: { title: "", detail: "", factIds: [] } }),
    },
  );
  assert.ok(invalidStructure);
  assert.equal(invalidStructure.advice.source, "rule");
  assert.match(invalidStructure.notice, /结构无效/);
});

test("非本次批次时模型不得声称本次，跨批次执行需重查目标", async () => {
  const crossBatchFixture = createAnalysisFixture({ crossBatch: true });
  const rule = getCoachAdvice(crossBatchFixture.user, crossBatchFixture.goal, NOW);
  assert.ok(rule);
  assert.match(rule.title, /^近期/);
  const rejected = await analyzeCoachAdvice(
    crossBatchFixture.user,
    { goalId: crossBatchFixture.goal, factIds: crossBatchFixture.factIds },
    {
      now: NOW,
      generate: async () => ({
        value: {
          title: "本次合成标题",
          detail: "可能原因：合成原因。验证动作：合成动作。",
          factIds: crossBatchFixture.factIds,
        },
      }),
    },
  );
  assert.ok(rejected);
  assert.equal(rejected.advice.source, "rule");
  assert.match(rejected.notice, /批次表述不成立/);

  const accepted = await analyzeCoachAdvice(
    crossBatchFixture.user,
    { goalId: crossBatchFixture.goal, factIds: crossBatchFixture.factIds },
    {
      now: NOW,
      generate: async () => ({
        value: {
          title: "近期合成标题",
          detail: "可能原因：近期记录显示同类作答不稳。验证动作：回看资料原句。",
          factIds: crossBatchFixture.factIds,
        },
      }),
    },
  );
  assert.ok(accepted);
  assert.equal(accepted.advice.source, "model");

  const otherUser = createAccount("coach-analysis-outsider");
  assert.equal(
    await analyzeCoachAdvice(
      otherUser,
      { goalId: crossBatchFixture.goal, factIds: crossBatchFixture.factIds },
      {
        now: NOW,
        generate: async () => {
          throw new Error("不应调用模型");
        },
      },
    ),
    null,
  );
});

test("请求不属于本人当前推荐事实的题号会被拒绝，且不调用模型", async () => {
  const fixture = createAnalysisFixture();
  const other = createAnalysisFixture();
  let called = false;
  await assert.rejects(
    analyzeCoachAdvice(
      fixture.user,
      { goalId: fixture.goal, factIds: [other.factIds[0]] },
      {
        now: NOW,
        generate: async () => {
          called = true;
          throw new Error("不应调用模型");
        },
      },
    ),
    (error) => error instanceof CoachEvidenceInputError,
  );
  assert.equal(called, false);
});

test("分析提示只包含所选本人事实与批次约束", () => {
  const fixture = createAnalysisFixture();
  const context = getCoachAdviceContext(fixture.user, fixture.goal, NOW);
  assert.ok(context);
  const prompt = JSON.parse(
    buildCoachAnalysisPrompt(
      fixture.goal,
      context,
      context.advice.facts,
      fixture.factIds,
      context.currentBatch,
    ),
  );
  assert.equal(prompt.goalId, fixture.goal);
  assert.equal(prompt.maySayCurrentBatch, true);
  assert.deepEqual(
    prompt.facts.map((fact) => fact.id),
    fixture.factIds,
  );
  assert.ok(prompt.facts.every((fact) => fact.quote === "合成资料原句用于核验。"));
  assert.equal(prompt.facts[0].topic, "写作");
  const singleFactPrompt = JSON.parse(
    buildCoachAnalysisPrompt(
      fixture.goal,
      context,
      context.advice.facts.slice(0, 1),
      [fixture.factIds[0]],
      false,
    ),
  );
  assert.equal(singleFactPrompt.maySayCurrentBatch, false);
  assert.match(singleFactPrompt.batchNote, /禁止使用“本次”/);
});
