import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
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

const tempRoot = existsSync("E:/codex_file/_codex_data/tmp")
  ? "E:/codex_file/_codex_data/tmp"
  : tmpdir();
process.env.TEMP = tempRoot;
process.env.TMP = tempRoot;
const dataDirectory = mkdtempSync(join(tempRoot, "partner-followup-"));
process.env.REVIEW_DATA_DIR = dataDirectory;

const { platformDb } = await import("../../src/lib/server/platform-db.ts");
const { getPartnerJourney } = await import("../../src/lib/server/partner-followup.ts");
const {
  buildPartnerMilestones,
  isPartnerReviewDue,
  partnerChineseDate,
  partnerShanghaiDate,
  selectPartnerNext,
} = await import("../../src/lib/partner-timeline.ts");

const NOW = Date.parse("2026-12-26T10:00:00+08:00");
const DAY_MS = 86_400_000;
const FORBIDDEN_PHRASES = [
  "已解决",
  "昨天",
  "提高成绩",
  "能力掌握",
  "你答应过",
  "约定",
  "永久掌握",
];

const db = platformDb();
db.exec(`
  CREATE TABLE IF NOT EXISTS practice_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,goal_id TEXT REFERENCES student_goals(id) ON DELETE SET NULL,questions TEXT NOT NULL,responses TEXT,grades TEXT,mode TEXT NOT NULL,created_at INTEGER NOT NULL,submitted_at INTEGER);
  CREATE TABLE IF NOT EXISTS photo_mistakes(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,id TEXT NOT NULL,goal_id TEXT REFERENCES student_goals(id) ON DELETE SET NULL,question TEXT NOT NULL,answer TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,id));
  CREATE TABLE IF NOT EXISTS practice_mastery(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,item_id TEXT NOT NULL,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS practice_review_schedule(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,item_id TEXT NOT NULL,interval_days INTEGER NOT NULL,due_at INTEGER NOT NULL,last_correct INTEGER NOT NULL,PRIMARY KEY(user_id,item_id));
  CREATE TABLE IF NOT EXISTS national_samples(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,kind TEXT NOT NULL,expires_at INTEGER);
`);

after(() => {
  try {
    globalThis.__examPlatform?.database.close();
  } catch {
    // 清理阶段忽略关闭异常。
  }
  delete globalThis.__examPlatform;
  rmSync(dataDirectory, { recursive: true, force: true });
});

function createAccount(username = "learner_" + randomUUID().slice(0, 8)) {
  const id = randomUUID();
  db.prepare(
    "INSERT INTO accounts(id,username,nickname,password_hash,role,disabled,created_at) VALUES (?,?,?,?,?,0,?)",
  ).run(id, username, username, "synthetic-hash", "user", new Date().toISOString());
  return id;
}

function createGoal(userId, state = "active", category = "cet6") {
  const id = randomUUID();
  db.prepare(
    "INSERT INTO student_goals(id,user_id,category,region,edition,subject,state,payload,auto_review,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?)",
  ).run(
    id,
    userId,
    category,
    "全国",
    "2027",
    "",
    state,
    JSON.stringify({ category, region: "全国", edition: "2027", subject: "", formats: [], state }),
    new Date().toISOString(),
  );
  return id;
}

function createResource(overrides = {}) {
  const id = overrides.id ?? randomUUID().replaceAll("-", "");
  const payload = {
    title: "合成听力原文",
    category: "cet6",
    region: "全国",
    kind: "resource",
    disposition: "现行",
    permission: "自有原创",
    format: "资料",
    subject: "",
    edition: "2027",
    ...overrides,
  };
  db.prepare(
    "INSERT OR REPLACE INTO portal_content(id,kind,status,version,published_version,updated_at) VALUES (?,'resource',?,1,1,?)",
  ).run(id, overrides.status ?? "published", new Date().toISOString());
  db.prepare(
    "INSERT OR REPLACE INTO portal_content_versions(content_id,version,payload,actor,created_at) VALUES (?,1,?,'synthetic-test',?)",
  ).run(id, JSON.stringify(payload), new Date().toISOString());
  return id;
}

function makeQuestion(overrides = {}) {
  return {
    kind: "单选",
    stem: "合成题干：选择正确表述",
    options: ["甲选项", "乙选项", "丙选项"],
    answers: ["甲选项"],
    explanation: "依据合成资料原句核对。",
    topic: "听力 · 转折信号",
    resourceId: "fixture-resource",
    version: 1,
    quote: "合成资料原句用于核验。",
    ...overrides,
  };
}

function makeGrade(correct = false) {
  return { correct, points: correct ? 1 : 0, reason: "依据合成资料原句核对。", evidence: "" };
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
  } = options;
  const id = randomUUID();
  db.prepare(
    "INSERT INTO practice_sessions(id,user_id,goal_id,questions,responses,grades,mode,created_at,submitted_at) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(
    id,
    userId,
    goalId,
    typeof questions === "string" ? questions : JSON.stringify(questions),
    responses === undefined ? JSON.stringify(questions.map(() => ["乙选项"])) : responses,
    grades === undefined
      ? JSON.stringify(questions.map(() => makeGrade(false)))
      : typeof grades === "string"
        ? grades
        : JSON.stringify(grades),
    mode,
    (submittedAt ?? NOW) - 1000,
    submittedAt,
  );
  return id;
}

function setMastery(userId, itemId) {
  db.prepare("INSERT OR IGNORE INTO practice_mastery(user_id,item_id) VALUES (?,?)").run(
    userId,
    itemId,
  );
}

function setReview(userId, itemId, dueAt, intervalDays = 1) {
  db.prepare(
    "INSERT OR REPLACE INTO practice_review_schedule(user_id,item_id,interval_days,due_at,last_correct) VALUES (?,?,?,?,0)",
  ).run(userId, itemId, intervalDays, dueAt);
}

function setDismissed(userId, resourceId) {
  db.prepare("INSERT OR IGNORE INTO resource_marks(user_id,content_id) VALUES (?,?)").run(
    userId,
    resourceId,
  );
  db.prepare("UPDATE resource_marks SET dismissed=1 WHERE user_id=? AND content_id=?").run(
    userId,
    resourceId,
  );
}

function markSynthetic(userId, kind = "guest", expiresAt = NOW + DAY_MS) {
  db.prepare("INSERT INTO national_samples(user_id,kind,expires_at) VALUES (?,?,?)").run(
    userId,
    kind,
    expiresAt,
  );
}

function assertNoForbiddenCopy(journey) {
  const texts = [
    ...(journey.next ? [journey.next.title, journey.next.reason] : []),
    ...journey.milestones.map((item) => item.title),
  ];
  for (const text of texts)
    for (const phrase of FORBIDDEN_PHRASES)
      assert.equal(text.includes(phrase), false, `不应出现推断文案「${phrase}」：${text}`);
}

function candidate(overrides = {}) {
  return {
    sessionId: randomUUID(),
    questionId: randomUUID(),
    topic: "听力 · 转折信号",
    resourceTitle: "合成听力原文",
    nextReviewAt: NOW - DAY_MS,
    submittedAt: NOW - 2 * DAY_MS,
    href: "/practice?goal=test&retry=test",
    mastered: false,
    ...overrides,
  };
}

test("项目时区日期与到期判定按 Asia/Shanghai 处理边界", () => {
  const shanghaiMidnight = Date.parse("2026-12-26T00:30:00+08:00");
  assert.equal(partnerShanghaiDate(shanghaiMidnight), "2026-12-26");
  assert.equal(partnerChineseDate(shanghaiMidnight, NOW), "12 月 26 日");
  assert.equal(
    partnerChineseDate(Date.parse("2025-12-31T23:30:00+08:00"), NOW),
    "2025 年 12 月 31 日",
  );
  assert.equal(partnerShanghaiDate(NaN), "");
  assert.equal(isPartnerReviewDue(NOW, NOW), true);
  assert.equal(isPartnerReviewDue(NOW + 1, NOW), false);
  assert.equal(isPartnerReviewDue(NOW - 1, NOW), true);
  assert.equal(isPartnerReviewDue(-1, NOW), false);
  assert.equal(isPartnerReviewDue(NOW, NaN), false);
});

test("纯函数 selectPartnerNext 优先到期错题、稳定排序并排除无效候选", () => {
  const dueOld = candidate({ nextReviewAt: NOW - 3 * DAY_MS, topic: "听力 · 转折信号" });
  const dueNew = candidate({ nextReviewAt: NOW - DAY_MS, topic: "阅读定位" });
  const upcoming = candidate({ nextReviewAt: NOW + DAY_MS, topic: "词义辨析" });
  const mastered = candidate({ nextReviewAt: NOW - 5 * DAY_MS, mastered: true });
  const noHref = candidate({ nextReviewAt: NOW - 6 * DAY_MS, href: null });
  const photo = candidate({ nextReviewAt: NOW - 7 * DAY_MS, topic: "学生上传" });
  const result = selectPartnerNext([upcoming, noHref, mastered, photo, dueNew, dueOld], NOW);
  assert.deepEqual(result.sourceIds, [dueOld.sessionId, dueOld.questionId]);
  assert.match(result.title, /换一道「听力 · 转折信号」同主题题/);
  assert.match(result.reason, /已到复习时间/);
  assert.equal(result.href, dueOld.href);
  assertNoForbiddenCopy({ next: result, milestones: [] });

  const onlyUpcoming = selectPartnerNext([upcoming], NOW);
  assert.deepEqual(onlyUpcoming.sourceIds, [upcoming.sessionId, upcoming.questionId]);
  assert.match(onlyUpcoming.reason, /为复习时间/);
  assert.equal(onlyUpcoming.reason.includes("已到复习时间"), false);
});

test("纯函数 buildPartnerMilestones 按时间降序、去重、限 10 项并排除未交卷", () => {
  const session = (at, topic = "听力 · 转折信号", count = 2) => ({
    sessionId: randomUUID(),
    submittedAt: at,
    questionIds: Array.from({ length: count }, () => randomUUID()),
    topics: Array.from({ length: count }, () => topic),
  });
  const sessions = Array.from({ length: 15 }, (_, index) => {
    const at = NOW - index * DAY_MS;
    const item = session(at, index % 2 ? "阅读定位" : "听力 · 转折信号", 2);
    return index === 14 ? { ...item, submittedAt: null } : item;
  });
  const duplicated = [...sessions, sessions[0], sessions[1]];
  const milestones = buildPartnerMilestones(duplicated);
  assert.equal(milestones.length, 10);
  assert.equal(new Set(milestones.map((item) => item.id)).size, 10);
  for (let i = 1; i < milestones.length; i++) assert.ok(milestones[i - 1].at >= milestones[i].at);
  assert.equal(milestones[0].at, NOW);
  assert.equal(milestones[0].sourceIds[0], sessions[0].sessionId);
  assert.match(milestones[0].title, /^完成「听力 · 转折信号」练习 · 2 题$/);
  assert.equal(
    milestones.some((item) => item.at === sessions[14].submittedAt),
    false,
  );
  assertNoForbiddenCopy({ next: null, milestones });
});

test("空记录、非法入参返回空结果", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  assert.deepEqual(await getPartnerJourney(userId, goalId, NOW), {
    next: null,
    milestones: [],
  });
  assert.deepEqual(getPartnerJourney(userId, goalId, Number.NaN), {
    next: null,
    milestones: [],
  });
  assert.deepEqual(getPartnerJourney("", goalId, NOW), { next: null, milestones: [] });
  assert.deepEqual(getPartnerJourney(userId, "not-a-uuid", NOW), {
    next: null,
    milestones: [],
  });
});

test("有到期未掌握错题时复用现有复习时间与本人换题链接，并记录已交卷里程碑", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const questionId = randomUUID();
  const dueAt = NOW - 2 * 3600_000;
  const sessionId = insertSession({
    userId,
    goalId,
    submittedAt: NOW - DAY_MS,
    questions: [
      makeQuestion({ id: questionId, resourceId }),
      makeQuestion({ id: randomUUID(), resourceId }),
    ],
    grades: [makeGrade(false), makeGrade(true)],
  });
  setReview(userId, questionId, dueAt);

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.deepEqual(Object.keys(journey).sort(), ["milestones", "next"]);
  assert.ok(journey.next);
  assert.deepEqual(journey.next.sourceIds, [sessionId, questionId]);
  assert.equal(
    journey.next.href,
    `/practice?goal=${encodeURIComponent(goalId)}&retry=${encodeURIComponent(questionId)}`,
  );
  assert.match(journey.next.reason, /已到复习时间/);
  assert.equal(journey.next.reason.includes("12 月 26 日"), true);
  assert.equal(journey.milestones.length, 1);
  assert.equal(journey.milestones[0].id, sessionId);
  assert.equal(journey.milestones[0].at, NOW - DAY_MS);
  assert.deepEqual(journey.milestones[0].sourceIds, [sessionId]);
  assert.match(journey.milestones[0].title, /2 题/);
  assertNoForbiddenCopy(journey);
});

test("未到复习时间只作为待跟进，不宣称已到期", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const questionId = randomUUID();
  const dueAt = Date.parse("2026-12-28T00:30:00+08:00");
  insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ id: questionId, resourceId })],
  });
  setReview(userId, questionId, dueAt);
  const journey = getPartnerJourney(userId, goalId, Date.parse("2026-12-25T23:30:00+08:00"));
  assert.ok(journey.next);
  assert.deepEqual(journey.next.sourceIds[1], questionId);
  assert.match(journey.next.reason, /12 月 28 日为复习时间/);
  assert.equal(journey.next.reason.includes("已到复习时间"), false);
  assertNoForbiddenCopy(journey);
});

test("多道到期错题选最早到期，已掌握错题被剔除", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const olderId = randomUUID();
  const newerId = randomUUID();
  const masteredId = randomUUID();
  const olderSession = insertSession({
    userId,
    goalId,
    submittedAt: NOW - 3 * DAY_MS,
    questions: [
      makeQuestion({ id: olderId, resourceId, topic: "听力 · 转折" }),
      makeQuestion({ id: masteredId, resourceId, topic: "阅读定位" }),
    ],
  });
  insertSession({
    userId,
    goalId,
    submittedAt: NOW - 2 * DAY_MS,
    questions: [makeQuestion({ id: newerId, resourceId, topic: "词义辨析" })],
  });
  setReview(userId, olderId, NOW - 3 * DAY_MS);
  setReview(userId, newerId, NOW - DAY_MS);
  setReview(userId, masteredId, NOW - 10 * DAY_MS);
  setMastery(userId, masteredId);

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.deepEqual(journey.next.sourceIds, [olderSession, olderId]);
  assert.equal(journey.milestones.length, 2);
  assertNoForbiddenCopy(journey);
});

test("跨人、跨目标、非当前目标均隔离", async () => {
  const userA = createAccount();
  const userB = createAccount();
  const goalA = createGoal(userA);
  const goalBActive = createGoal(userB);
  const goalBArchived = createGoal(userB, "archived");
  const resourceId = createResource();
  const questionA = randomUUID();
  const questionB = randomUUID();
  insertSession({
    userId: userA,
    goalId: goalA,
    questions: [makeQuestion({ id: questionA, resourceId })],
  });
  insertSession({
    userId: userB,
    goalId: goalBActive,
    questions: [makeQuestion({ id: questionB, resourceId })],
  });
  insertSession({
    userId: userB,
    goalId: goalBArchived,
    questions: [makeQuestion({ resourceId })],
  });

  assert.deepEqual(getPartnerJourney(userB, goalA, NOW), { next: null, milestones: [] });
  assert.deepEqual(getPartnerJourney(userA, goalBActive, NOW), { next: null, milestones: [] });
  assert.deepEqual(getPartnerJourney(userB, goalBArchived, NOW), { next: null, milestones: [] });
  const own = getPartnerJourney(userB, goalBActive, NOW);
  assert.ok(own.next);
  assert.equal(own.next.sourceIds[1], questionB);
  assert.equal(own.milestones.length, 1);
});

test("失效资料、已撤回及已忽略资料不产生待跟进任务", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const validId = createResource();
  const withdrawnId = createResource({ status: "withdrawn" });
  const historicalId = createResource({ disposition: "历史" });
  const linkOnlyId = createResource({ permission: "仅链接" });
  const dismissedId = createResource();
  const missingId = "ffffffffffffffffffffffffffffffff";
  const resourceIds = [withdrawnId, historicalId, linkOnlyId, dismissedId, missingId];
  const questions = [
    makeQuestion({ id: randomUUID(), resourceId: validId }),
    ...resourceIds.map((resourceId) => makeQuestion({ id: randomUUID(), resourceId })),
  ];
  insertSession({ userId, goalId, questions });
  setDismissed(userId, dismissedId);

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.ok(journey.next);
  assert.equal(journey.next.sourceIds[1], questions[0].id);
  assert.equal(journey.milestones.length, 1);
  assertNoForbiddenCopy(journey);

  const userOnlyInvalid = createAccount();
  const onlyInvalidGoal = createGoal(userOnlyInvalid);
  insertSession({
    userId: userOnlyInvalid,
    goalId: onlyInvalidGoal,
    questions: [makeQuestion({ id: randomUUID(), resourceId: historicalId })],
  });
  const invalidJourney = getPartnerJourney(userOnlyInvalid, onlyInvalidGoal, NOW);
  assert.equal(invalidJourney.next, null);
  assert.equal(invalidJourney.milestones.length, 1);
});

test("全部已掌握时 next 为 null，里程碑仍保留真实交卷事件", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const questionId = randomUUID();
  const sessionId = insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ id: questionId, resourceId })],
  });
  setMastery(userId, questionId);
  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.equal(journey.next, null);
  assert.equal(journey.milestones.length, 1);
  assert.equal(journey.milestones[0].id, sessionId);
});

test("未交卷会话、损坏 JSON、重复题目不产生虚假或重复里程碑", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const duplicateId = randomUUID();
  const submitted = insertSession({
    userId,
    goalId,
    submittedAt: NOW - DAY_MS,
    questions: [
      makeQuestion({ id: duplicateId, resourceId }),
      makeQuestion({ id: duplicateId, resourceId }),
    ],
  });
  insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ resourceId })],
    grades: null,
  });
  insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ resourceId })],
    responses: null,
  });
  insertSession({
    userId,
    goalId,
    submittedAt: null,
    questions: [makeQuestion({ resourceId })],
  });
  insertSession({
    userId,
    goalId,
    questions: "[broken-json",
    responses: "[broken-json",
    grades: "[broken-json",
  });

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.equal(journey.milestones.length, 1);
  assert.equal(journey.milestones[0].id, submitted);
  assert.match(journey.milestones[0].title, /1 题$/);
  assert.equal(journey.next.sourceIds[1], duplicateId);
});

test("里程碑最多 10 项且按时间降序", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  for (let i = 0; i < 15; i++)
    insertSession({
      userId,
      goalId,
      submittedAt: NOW - i * DAY_MS,
      questions: [makeQuestion({ id: randomUUID(), resourceId })],
    });

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.equal(journey.milestones.length, 10);
  assert.equal(new Set(journey.milestones.map((item) => item.id)).size, 10);
  for (let i = 1; i < journey.milestones.length; i++)
    assert.ok(journey.milestones[i - 1].at >= journey.milestones[i].at);
  assert.equal(journey.milestones[0].at, NOW);
  assertNoForbiddenCopy(journey);
});

test("跨次同主题记录不推断换题验证成功或能力掌握", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const firstId = randomUUID();
  const secondId = randomUUID();
  insertSession({
    userId,
    goalId,
    submittedAt: NOW - 2 * DAY_MS,
    questions: [makeQuestion({ id: firstId, resourceId, topic: "听力 · 转折信号" })],
  });
  insertSession({
    userId,
    goalId,
    submittedAt: NOW - DAY_MS,
    questions: [makeQuestion({ id: secondId, resourceId, topic: "听力 · 转折信号" })],
  });

  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.equal(journey.milestones.length, 2);
  for (const milestone of journey.milestones)
    assert.match(milestone.title, /^完成「听力 · 转折信号」练习 · 1 题$/);
  assertNoForbiddenCopy(journey);
});

test("合成示例账号在跟进与里程碑标题中明确标识", async () => {
  const userId = createAccount("sample_synthetic_" + randomUUID().slice(0, 8));
  markSynthetic(userId);
  const goalId = createGoal(userId);
  const resourceId = createResource();
  insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ id: randomUUID(), resourceId })],
  });
  const journey = getPartnerJourney(userId, goalId, NOW);
  assert.ok(journey.next.title.startsWith("合成示例 · "));
  assert.ok(journey.milestones[0].title.startsWith("合成示例 · "));
  assertNoForbiddenCopy(journey);
});

test("入口严格只读：不新增表、不修改记录数量", async () => {
  const userId = createAccount();
  const goalId = createGoal(userId);
  const resourceId = createResource();
  const questionId = randomUUID();
  insertSession({
    userId,
    goalId,
    questions: [makeQuestion({ id: questionId, resourceId })],
  });
  setReview(userId, questionId, NOW - DAY_MS);
  const before = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((row) => row.name);
  const countsBefore = [
    db.prepare("SELECT COUNT(*) AS count FROM practice_sessions").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM practice_mastery").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM practice_review_schedule").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM resource_marks").get().count,
  ];

  getPartnerJourney(userId, goalId, NOW);
  getPartnerJourney(userId, goalId, NOW + 3600_000);

  const afterTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((row) => row.name);
  const countsAfter = [
    db.prepare("SELECT COUNT(*) AS count FROM practice_sessions").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM practice_mastery").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM practice_review_schedule").get().count,
    db.prepare("SELECT COUNT(*) AS count FROM resource_marks").get().count,
  ];
  assert.deepEqual(afterTables, before);
  assert.deepEqual(countsAfter, countsBefore);
});
