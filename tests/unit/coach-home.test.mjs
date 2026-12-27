import assert from "node:assert/strict";
import { after, test } from "node:test";
import { registerHooks } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 测试模式：拦截 server-only 标记，并按项目 tsconfig 的 "@/*" 映射与 .ts 扩展名解析源码。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only")
      return { url: "data:text/javascript,export%20{}", shortCircuit: true };
    if (specifier.startsWith("@/")) {
      const url = new URL("../../src/" + specifier.slice(2), import.meta.url);
      return {
        url: url.pathname.endsWith(".ts") ? url.href : url.href + ".ts",
        shortCircuit: true,
      };
    }
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !specifier.endsWith(".ts")
      ) {
        try {
          return nextResolve(specifier + ".ts", context);
        } catch {
          // 回落到原始解析错误。
        }
      }
      throw error;
    }
  },
});

const dataDirectory = mkdtempSync(join(tmpdir(), "coach-home-"));
process.env.REVIEW_DATA_DIR = dataDirectory;

const {
  COACH_BUDGET_PRESETS,
  attachCoachRetryHrefs,
  TRIAL_BUDGET_MINUTES,
  adviceRelatesToEntry,
  buildCoachEntries,
  buildCoachHomeData,
  extractQuotedTopics,
  formatCoachDateLabel,
  loadCoachAdvice,
  relatedCoachEntryIds,
  resolveInitialBudget,
  safeCoachRetryHref,
  safePracticeRetryHref,
  sanitizeCoachAdvice,
} = await import("../../src/lib/server/coach-home.ts");

after(() => {
  try {
    globalThis.__examPlatform?.database.close();
  } catch {
    // 清理阶段忽略关闭异常。
  }
  delete globalThis.__examPlatform;
  rmSync(dataDirectory, { recursive: true, force: true });
});

const NOW = Date.parse("2026-12-26T02:00:00+08:00");
const TODAY = "2026-12-26";
const GOAL_ID = "goal-1";
const HOUR_MS = 3_600_000;

function makeTask(overrides = {}) {
  return {
    id: "task-a",
    stageId: "22222222-2222-4222-8222-222222222222",
    title: "背诵单词",
    date: TODAY,
    minutes: 15,
    actualMinutes: null,
    doneOn: "",
    resourceId: "",
    locked: false,
    ...overrides,
  };
}

function makeAdvice(overrides = {}) {
  return {
    title: "近期「听力」错题集中在转折处",
    detail: "建议：先回看原文的转折处，再重练原题。",
    facts: [
      {
        id: "q1",
        stem: "What does the speaker imply?",
        response: "选项 A",
        correct: "选项 B",
        quote: "原文片段",
        retryHref: null,
      },
    ],
    retryHref: null,
    source: "rule",
    ...overrides,
  };
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

test("日期展示沿用项目时区格式，非法日期返回空串", () => {
  assert.equal(formatCoachDateLabel(TODAY), "12 月 26 日 · 星期六");
  assert.equal(formatCoachDateLabel("2026-01-01"), "1 月 1 日 · 星期四");
  assert.equal(formatCoachDateLabel("2026-02-30"), "");
  assert.equal(formatCoachDateLabel("2026-12-26T00:00:00Z"), "");
  assert.equal(formatCoachDateLabel(""), "");
  assert.equal(formatCoachDateLabel(undefined), "");
});

test("初始预算：已知可用时长直接采用，否则显式试排 25 分钟", () => {
  assert.equal(TRIAL_BUDGET_MINUTES, 25);
  assert.deepEqual([...COACH_BUDGET_PRESETS], [10, 25, 40]);
  assert.deepEqual(resolveInitialBudget(30), { budget: 30, known: true });
  assert.deepEqual(resolveInitialBudget(1), { budget: 1, known: true });
  assert.deepEqual(resolveInitialBudget(720), { budget: 720, known: true });
  for (const invalid of [0, -5, 25.5, 721, NaN, Infinity, "25", null, undefined]) {
    assert.deepEqual(resolveInitialBudget(invalid), { budget: 25, known: false });
  }
});

test("再练入口只接受当前目标本人的站内练习地址", () => {
  assert.equal(safePracticeRetryHref("/practice?goal=goal-1", GOAL_ID), "/practice?goal=goal-1");
  assert.equal(
    safePracticeRetryHref("/practice?goal=goal-1&topic=x", GOAL_ID),
    "/practice?goal=goal-1&topic=x",
  );
  for (const invalid of [
    "/practice?goal=goal-2",
    "/practice?goal=goal-1&goal=goal-1",
    "/practice?goal=goal-1#fragment",
    "/me/preparation?goal=goal-1",
    "https://evil.example/practice?goal=goal-1",
    "//evil.example/practice?goal=goal-1",
    "javascript:alert(1)",
    "/practice?goal=goal-1\\evil",
    "",
    null,
    undefined,
    42,
  ]) {
    assert.equal(safePracticeRetryHref(invalid, GOAL_ID), null, String(invalid));
  }
  assert.equal(safePracticeRetryHref("/practice?goal=goal-1", ""), null);
});

test("换题确认页校验：仅接受当前目标当前事实的 goal+retry 只读地址", () => {
  const factId = "11111111-1111-4111-8111-111111111111";
  const goalId = "22222222-2222-4222-8222-222222222222";
  const ok = "/practice?goal=" + goalId + "&retry=" + factId;
  assert.equal(safeCoachRetryHref(ok, goalId, factId), ok);
  for (const invalid of [
    "/practice?goal=goal-2&retry=" + factId,
    "/practice?goal=" + goalId + "&retry=other",
    "/practice?goal=" + goalId,
    "/practice?goal=" + goalId + "&retry=" + factId + "&topic=x",
    "/practice?goal=" + goalId + "&retry=" + factId + "&retry=" + factId,
    "/practice?goal=" + goalId + "&retry=" + factId + "#fragment",
    "/practice?goal=" + goalId + "&retry=" + factId + "&goal=" + goalId,
    "/me/preparation?goal=" + goalId + "&retry=" + factId,
    "https://evil.example/practice?goal=" + goalId + "&retry=" + factId,
    "",
    null,
    undefined,
  ]) {
    assert.equal(safeCoachRetryHref(invalid, goalId, factId), null, String(invalid));
  }
  assert.equal(safeCoachRetryHref(ok, goalId, ""), null);
  assert.equal(safeCoachRetryHref(ok, "", factId), null);
  // 每条事实独立保留自己的校验值；非法的一条只把自己置空。
  const advice = sanitizeCoachAdvice(
    makeAdvice({
      facts: [
        { ...makeAdvice().facts[0], retryHref: ok },
        { id: "q2", stem: "第二题", response: "B", correct: "C", quote: null, retryHref: "/practice?goal=other&retry=q2" },
      ],
    }),
    goalId,
  );
  assert.equal(advice?.facts[0]?.retryHref, null);
  assert.equal(advice?.facts[1]?.retryHref, null);
  const attached = attachCoachRetryHrefs(
    { ...advice, facts: [{ ...advice.facts[0], retryHref: ok }] },
    "user-1",
    goalId,
  );
  // 真实库中不存在该合成目标/事实，服务端校验返回 null，不会伪造入口。
  assert.equal(attached.facts[0]?.retryHref, null);
});

test("建议校验：关键字段缺失整体丢弃，非法再练入口仅置空", () => {
  const valid = sanitizeCoachAdvice(makeAdvice({ retryHref: "/practice?goal=goal-1" }), GOAL_ID);
  assert.deepEqual(valid, {
    title: "近期「听力」错题集中在转折处",
    detail: "建议：先回看原文的转折处，再重练原题。",
    facts: [
      {
        id: "q1",
        stem: "What does the speaker imply?",
        response: "选项 A",
        correct: "选项 B",
        quote: "原文片段",
        retryHref: null,
      },
    ],
    retryHref: "/practice?goal=goal-1",
    source: "rule",
  });
  assert.equal(
    sanitizeCoachAdvice(makeAdvice({ retryHref: "/practice?goal=other" }), GOAL_ID)?.retryHref,
    null,
  );
  const twoFacts = makeAdvice({
    facts: [
      makeAdvice().facts[0],
      { id: "q2", stem: "第二题", response: "B", correct: "C", quote: null },
      { id: "q3", stem: "第三题", response: "A", correct: "D", quote: null },
    ],
  });
  const truncated = sanitizeCoachAdvice(twoFacts, GOAL_ID);
  assert.equal(truncated?.facts.length, 2);
  assert.equal(truncated?.facts[1]?.quote, null);

  for (const invalid of [
    null,
    undefined,
    "text",
    {},
    makeAdvice({ title: "  " }),
    makeAdvice({ detail: "" }),
    makeAdvice({ source: "other" }),
    makeAdvice({ facts: [] }),
    makeAdvice({ facts: "not-array" }),
    makeAdvice({ facts: [{ id: "q1", stem: "题干" }] }),
    makeAdvice({ facts: [{ id: "", stem: "题干", response: "A", correct: "B", quote: null }] }),
  ]) {
    assert.equal(sanitizeCoachAdvice(invalid, GOAL_ID), null, JSON.stringify(invalid));
  }
});

test("今日真实任务映射：仅当日未完成任务，复用真实路由与时长", () => {
  const tasks = deepFreeze([
    makeTask({ id: "task-a", title: "背诵单词", minutes: 15 }),
    makeTask({ id: "task-locked", title: "完成模考", minutes: 20, locked: true }),
    makeTask({ id: "task-done", title: "已完成", doneOn: TODAY }),
    makeTask({ id: "task-tomorrow", title: "明日任务", date: "2026-12-27" }),
    makeTask({ id: "task-undated", title: "未排期", date: "" }),
  ]);
  const entries = buildCoachEntries({ goalId: GOAL_ID, today: TODAY, now: NOW, tasks });
  assert.deepEqual(entries, [
    {
      id: "task:task-a",
      title: "背诵单词",
      minutes: 15,
      href: "/me/preparation?goal=goal-1",
      reason: "今日计划任务，预计 15 分钟",
      locked: false,
      kind: "task",
      priority: 30,
    },
    {
      id: "task:task-locked",
      title: "完成模考",
      minutes: 20,
      href: "/me/preparation?goal=goal-1",
      reason: "已锁定，优先保障，预计 20 分钟",
      locked: true,
      kind: "task",
      priority: 30,
    },
  ]);
  assert.deepEqual(buildCoachEntries({ goalId: "", today: TODAY, now: NOW, tasks }), []);
  assert.deepEqual(
    buildCoachEntries({ goalId: GOAL_ID, today: "2026-02-30", now: NOW, tasks }),
    [],
  );
});

test("错题与薄弱专项：只读本人真实记录，时长未知为 null 不估算", () => {
  const tasks = deepFreeze([makeTask({ id: "task-a", title: "背诵单词", minutes: 15 })]);
  const history = deepFreeze({
    mistakes: [
      { id: "m1", mastered: false, nextReviewAt: NOW - HOUR_MS, topic: "听力", resourceId: "r1" },
      { id: "m2", mastered: true, nextReviewAt: NOW - HOUR_MS, topic: "听力", resourceId: "r2" },
      { id: "m3", mastered: false, nextReviewAt: NOW + HOUR_MS, topic: "阅读", resourceId: "r3" },
    ],
    topics: [
      { topic: "阅读", count: 10, correct: 9 },
      { topic: "听力", count: 6, correct: 2 },
    ],
  });
  const entries = buildCoachEntries({ goalId: GOAL_ID, today: TODAY, now: NOW, tasks, history });
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ["task:task-a", `review:${GOAL_ID}:due`, `practice:${GOAL_ID}:听力`],
  );
  const review = entries[1];
  assert.deepEqual(review, {
    id: "review:goal-1:due",
    title: "1 道错题待复习",
    minutes: null,
    href: "/practice?goal=goal-1&due=1",
    reason: "今天到期，1 道错题待复习",
    locked: false,
    kind: "review",
    priority: 10,
  });
  const practice = entries[2];
  assert.deepEqual(practice, {
    id: "practice:goal-1:听力",
    title: "听力专项",
    minutes: null,
    href: "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
    reason: "近期专项：听力 2/6 题答对",
    locked: false,
    kind: "practice",
    priority: 20,
  });
});

test("已在今日任务中覆盖的错题/专项不重复添加条目", () => {
  const history = {
    mistakes: [
      { id: "m1", mastered: false, nextReviewAt: NOW - HOUR_MS, topic: "听力", resourceId: "r1" },
    ],
    topics: [{ topic: "听力", count: 6, correct: 2 }],
  };
  const coveredByTitle = buildCoachEntries({
    goalId: GOAL_ID,
    today: TODAY,
    now: NOW,
    tasks: [makeTask({ id: "task-b", title: "听力专项训练", minutes: 20 })],
    history,
  });
  assert.deepEqual(
    coveredByTitle.map((entry) => entry.id),
    ["task:task-b", `review:${GOAL_ID}:due`],
  );
  const coveredByResource = buildCoachEntries({
    goalId: GOAL_ID,
    today: TODAY,
    now: NOW,
    tasks: [makeTask({ id: "task-c", title: "精听训练", minutes: 20, resourceId: "r1" })],
    history,
  });
  assert.deepEqual(
    coveredByResource.map((entry) => entry.id),
    ["task:task-c", `review:${GOAL_ID}:due`],
  );
});

test("建议仅在相关时关联条目，不把不相关错题挂到任务上", () => {
  const entries = [
    {
      id: "task:task-a",
      title: "背诵单词",
      minutes: 15,
      href: "/me/preparation?goal=goal-1",
      reason: "今日计划任务，预计 15 分钟",
      locked: false,
      kind: "task",
      priority: 30,
    },
    {
      id: "practice:goal-1:听力",
      title: "听力专项",
      minutes: null,
      href: "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
      reason: "近期专项：听力 2/6 题答对",
      locked: false,
      kind: "practice",
      priority: 20,
    },
    {
      id: "review:goal-1:due",
      title: "1 道错题待复习",
      minutes: null,
      href: "/practice?goal=goal-1&due=1",
      reason: "今天到期，1 道错题待复习",
      locked: false,
      kind: "review",
      priority: 10,
    },
  ];
  const advice = sanitizeCoachAdvice(makeAdvice(), GOAL_ID);
  assert.ok(advice);
  assert.deepEqual(extractQuotedTopics("近期「听力」错题，另有「阅读」"), ["听力", "阅读"]);
  assert.deepEqual(extractQuotedTopics("没有引用主题"), []);

  assert.equal(adviceRelatesToEntry(advice, entries[0]), false);
  assert.equal(adviceRelatesToEntry(advice, entries[1]), true);
  assert.equal(adviceRelatesToEntry(advice, entries[2]), true);
  assert.deepEqual(relatedCoachEntryIds(advice, entries), [
    "practice:goal-1:听力",
    "review:goal-1:due",
  ]);

  const linked = sanitizeCoachAdvice(
    makeAdvice({ title: "建议", detail: "先完成这一项", retryHref: "/practice?goal=goal-1" }),
    GOAL_ID,
  );
  assert.ok(linked);
  assert.equal(adviceRelatesToEntry(linked, entries[0]), false);
  assert.equal(adviceRelatesToEntry(linked, entries[1]), false);
  assert.equal(adviceRelatesToEntry(linked, entries[2]), true);
  assert.deepEqual(relatedCoachEntryIds(linked, entries), ["review:goal-1:due"]);
  assert.deepEqual(relatedCoachEntryIds(null, entries), []);
});

test("首页数据适配：状态键隔离账户/目标/日期，只输出可序列化必要字段", () => {
  const tasks = [makeTask({ id: "task-a", title: "背诵单词", minutes: 15 })];
  const history = {
    mistakes: [
      { id: "m1", mastered: false, nextReviewAt: NOW - HOUR_MS, topic: "听力", resourceId: "r1" },
    ],
    topics: [{ topic: "听力", count: 6, correct: 2 }],
  };
  const input = deepFreeze({
    userId: "user-1",
    goalId: GOAL_ID,
    goalCategory: "cet6",
    minutesPerDay: 30,
    today: TODAY,
    now: NOW,
    weekDone: 2,
    weekTotal: 3,
    tasks,
    history,
    advice: makeAdvice(),
  });
  const data = buildCoachHomeData(input);
  assert.match(data.stateKey, /^[0-9a-f]{16}$/u);
  assert.equal(data.goalTitle, "大学英语六级");
  assert.equal(data.dateLabel, "12 月 26 日 · 星期六");
  assert.equal(data.weekDone, 2);
  assert.equal(data.weekTotal, 3);
  assert.equal(data.initialBudget, 30);
  assert.equal(data.budgetKnown, true);
  assert.deepEqual(
    data.entries.map((entry) => entry.kind),
    ["task", "review", "practice"],
  );
  assert.equal(data.advice?.title, "近期「听力」错题集中在转折处");
  assert.equal(data.advice?.retryHref, null);
  assert.deepEqual(data.relatedEntryIds, ["review:goal-1:due", "practice:goal-1:听力"]);
  assert.doesNotThrow(() => JSON.stringify(data));

  const unknownBudget = buildCoachHomeData({
    ...input,
    minutesPerDay: 0,
    weekDone: -3,
    weekTotal: Number.NaN,
  });
  assert.equal(unknownBudget.initialBudget, 25);
  assert.equal(unknownBudget.budgetKnown, false);
  assert.equal(unknownBudget.weekDone, 0);
  assert.equal(unknownBudget.weekTotal, 0);

  const variants = [
    buildCoachHomeData({ ...input, userId: "user-2" }),
    buildCoachHomeData({ ...input, goalId: "goal-2" }),
    buildCoachHomeData({ ...input, today: "2026-12-27" }),
  ].map((item) => item.stateKey);
  assert.equal(new Set([data.stateKey, ...variants]).size, 4);

  const fallbackTitle = buildCoachHomeData({ ...input, goalCategory: "unknown" });
  assert.equal(fallbackTitle.goalTitle, "unknown");
  const emptyTitle = buildCoachHomeData({ ...input, goalCategory: "" });
  assert.equal(emptyTitle.goalTitle, "当前备考目标");
  const noAdvice = buildCoachHomeData({ ...input, advice: null });
  assert.equal(noAdvice.advice, null);
  assert.deepEqual(noAdvice.relatedEntryIds, []);
  assert.equal(buildCoachHomeData({ ...input, advice: { title: "缺字段" } }).advice, null);
});

test("读取建议失败或缺少本人记录时返回 null，不抛错阻断首页", () => {
  assert.equal(loadCoachAdvice("missing-user", GOAL_ID, NOW), null);
  assert.equal(loadCoachAdvice("", "", NOW), null);
  assert.equal(loadCoachAdvice("missing-user", GOAL_ID, Number.NaN), null);
});
