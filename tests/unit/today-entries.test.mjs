import assert from "node:assert/strict";
import test from "node:test";
import { toTodayEntries } from "../../src/lib/today-entries.ts";
import { buildTodayPlan, isInternalEntryHref } from "../../src/lib/today-plan.ts";

const TODAY = "2026-12-26";

function makeTask(overrides = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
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

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

const hrefFor = (task) => `/me/preparation?goal=goal-1&task=${encodeURIComponent(task.id)}`;

test("映射今日未完成任务：复用域字段，id 前缀 task:，kind task，priority 30", () => {
  const tasks = deepFreeze([
    makeTask({ id: "task-a", title: "背诵单词", minutes: 15 }),
    makeTask({ id: "task-locked", title: "完成模考", minutes: 20, locked: true }),
  ]);
  const before = structuredClone(tasks);
  const entries = toTodayEntries(tasks, TODAY, hrefFor);
  assert.deepEqual(entries, [
    {
      id: "task:task-a",
      title: "背诵单词",
      minutes: 15,
      href: "/me/preparation?goal=goal-1&task=task-a",
      reason: "今日计划任务，预计 15 分钟",
      locked: false,
      kind: "task",
      priority: 30,
    },
    {
      id: "task:task-locked",
      title: "完成模考",
      minutes: 20,
      href: "/me/preparation?goal=goal-1&task=task-locked",
      reason: "已锁定，优先保障，预计 20 分钟",
      locked: true,
      kind: "task",
      priority: 30,
    },
  ]);
  assert.deepEqual(tasks, before);
  // 映射结果可直接送入排程：预算 20 时锁定项先入选，普通项顺延。
  const plan = buildTodayPlan(entries, 20);
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["task:task-locked"],
  );
  assert.equal(plan.total, 20);
  assert.equal(plan.warning, null);
  assert.equal(plan.deferred[0].id, "task:task-a");
  assert.equal(plan.deferred[0].reason, "时间已排满，这项需要 15 分钟");
});

test("过滤非今日、跨日与已完成任务；仅对候选任务解析入口", () => {
  const calls = [];
  const tasks = [
    makeTask({ id: "today-open", date: TODAY, doneOn: "" }),
    makeTask({ id: "today-done", date: TODAY, doneOn: TODAY }),
    makeTask({ id: "today-done-earlier", date: TODAY, doneOn: "2026-12-25" }),
    makeTask({ id: "today-done-space", date: TODAY, doneOn: " " }),
    makeTask({ id: "yesterday", date: "2026-12-25" }),
    makeTask({ id: "tomorrow", date: "2026-12-27" }),
    makeTask({ id: "empty-date", date: "" }),
    makeTask({ id: "next-year", date: "2027-01-01" }),
    makeTask({ id: "today-locked", date: TODAY, locked: true, minutes: 10 }),
  ];
  const entries = toTodayEntries(deepFreeze(tasks), TODAY, (task) => {
    calls.push(task.id);
    return `/me/preparation?goal=goal-1&task=${task.id}`;
  });
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ["task:today-open", "task:today-locked"],
  );
  assert.deepEqual(calls, ["today-open", "today-locked"]);
});

test("跨日按项目日期字符串精确匹配，时区不回退；无效 today 返回空", () => {
  const tasks = [
    makeTask({ id: "dec31", date: "2026-12-31" }),
    makeTask({ id: "jan01", date: "2027-01-01" }),
    makeTask({ id: "dec30", date: "2026-12-30" }),
    makeTask({ id: "empty", date: "" }),
  ];
  assert.deepEqual(
    toTodayEntries(tasks, "2026-12-31", hrefFor).map((entry) => entry.id),
    ["task:dec31"],
  );
  assert.deepEqual(
    toTodayEntries(tasks, "2027-01-01", hrefFor).map((entry) => entry.id),
    ["task:jan01"],
  );
  assert.deepEqual(
    toTodayEntries(tasks, "2026-12-30", hrefFor).map((entry) => entry.id),
    ["task:dec30"],
  );
  // 日期为空的任务不会在 today 为空或非法时冒充今天。
  for (const invalidToday of [
    "",
    " ",
    "2026-02-30",
    "2026-13-01",
    "2026-12-31T00:00:00Z",
    "2026-1-1",
  ]) {
    let called = 0;
    const entries = toTodayEntries(tasks, invalidToday, (task) => {
      called += 1;
      return `/me/preparation?task=${task.id}`;
    });
    assert.deepEqual(entries, [], invalidToday);
    assert.equal(called, 0);
  }
});

test("缺失或非法站内入口被过滤，恶意外链不会进入条目", () => {
  const malicious = [
    "https://evil.example/phish",
    "http://evil.example",
    "//evil.example/x",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "practice?goal=goal-1",
    "/practice\n/x",
    "/practice\t/x",
    "/practice\r/x",
    " /practice",
    "/practice /x",
    "/%2f%2fevil.example",
    "/%5cevil.example",
    "/..//evil.example",
    "",
    null,
    undefined,
    123,
    {},
  ];
  for (const href of malicious) {
    const entries = toTodayEntries([makeTask({ id: "task-x" })], TODAY, () => href);
    assert.deepEqual(entries, [], String(href));
    assert.equal(isInternalEntryHref(href), false, String(href));
  }
  const allowed = [
    "/",
    "/practice?goal=goal-1&due=1",
    "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
    "/me/preparation?goal=goal-1&view=roadmap",
    "/learn/sentence",
  ];
  for (const href of allowed) {
    const entries = toTodayEntries([makeTask({ id: "task-x" })], TODAY, () => href);
    assert.equal(entries.length, 1, href);
    assert.equal(entries[0].href, href);
    assert.equal(isInternalEntryHref(href), true, href);
  }
  // 入口解析函数抛错时仅跳过该任务，不影响其他任务。
  const entries = toTodayEntries(
    [makeTask({ id: "broken" }), makeTask({ id: "fine" })],
    TODAY,
    (task) => {
      if (task.id === "broken") throw new Error("入口数据缺失");
      return `/me/preparation?task=${task.id}`;
    },
  );
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ["task:fine"],
  );
});

test("缺少有效任务标识的任务被跳过；重复任务在排程阶段按 id 去重", () => {
  const tasks = [
    makeTask({ id: "" }),
    makeTask({ id: "   " }),
    makeTask({ id: "dup", minutes: 10 }),
    makeTask({ id: "dup", minutes: 5 }),
  ];
  const entries = toTodayEntries(tasks, TODAY, hrefFor);
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ["task:dup", "task:dup"],
  );
  const plan = buildTodayPlan(entries, 20);
  assert.deepEqual(
    plan.selected.map((entry) => [entry.id, entry.minutes]),
    [["task:dup", 10]],
  );
  assert.equal(plan.total, 10);
  assert.deepEqual(plan.deferred, []);
});

test("不可信或无效时长不伪装成零分钟：保留原值，由排程放入 deferred 并解释", () => {
  const tasks = [
    makeTask({ id: "zero", minutes: 0 }),
    makeTask({ id: "fraction", minutes: 12.5 }),
    makeTask({ id: "nan", minutes: NaN }),
    makeTask({ id: "huge", minutes: 721 }),
    makeTask({ id: "locked-zero", minutes: 0, locked: true }),
  ];
  const entries = toTodayEntries(tasks, TODAY, hrefFor);
  assert.deepEqual(
    entries.map((entry) => [entry.id, entry.minutes, entry.reason]),
    [
      ["task:zero", 0, "今日计划任务，时长待确认"],
      ["task:fraction", 12.5, "今日计划任务，时长待确认"],
      ["task:nan", null, "今日计划任务，时长待确认"],
      ["task:huge", 721, "今日计划任务，时长待确认"],
      ["task:locked-zero", 0, "已锁定，时长待确认"],
    ],
  );
  // 非锁定无效时长：各按其因 deferred，不计入预算。
  const unlockedPlan = buildTodayPlan(entries.slice(0, 4), 720);
  assert.deepEqual(unlockedPlan.selected, []);
  assert.equal(unlockedPlan.total, 0);
  assert.equal(unlockedPlan.warning, null);
  assert.deepEqual(
    unlockedPlan.deferred.map((entry) => entry.reason),
    [
      "时长无效（0 分钟），暂未排入",
      "时长需为整数分钟（12.5），暂未排入",
      "时长未知，暂未排入",
      "超过单次上限 720 分钟，暂未排入",
    ],
  );
  // 锁定但时长无效：冲突提醒，整单不执行。
  const lockedPlan = buildTodayPlan(entries, 720);
  assert.deepEqual(lockedPlan.selected, []);
  assert.equal(lockedPlan.total, 0);
  assert.match(lockedPlan.warning, /锁定任务「背诵单词」时长未知或无效/);
  assert.equal(lockedPlan.deferred[4].reason, "已锁定，但时长无效，无法计入预算");
});
