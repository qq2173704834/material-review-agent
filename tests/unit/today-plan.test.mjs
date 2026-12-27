import assert from "node:assert/strict";
import test from "node:test";
import {
  ENTRY_PRIORITY,
  MAXIMUM_BUDGET_MINUTES,
  MINIMUM_BUDGET_MINUTES,
  TODAY_BUDGET_PRESETS,
  buildTodayPlan,
  isInternalEntryHref,
  isValidBudgetMinutes,
} from "../../src/lib/today-plan.ts";

function makeEntry(overrides = {}) {
  return {
    id: "task:default",
    title: "任务",
    minutes: 10,
    href: "/practice?goal=goal-1",
    reason: "今日计划任务，预计 10 分钟",
    locked: false,
    kind: "task",
    priority: 30,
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

function sampleEntries() {
  return [
    makeEntry({
      id: "practice:listening",
      title: "听力专项",
      minutes: 15,
      href: "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
      reason: "近期专项，预计 15 分钟",
      kind: "practice",
      priority: 20,
    }),
    makeEntry({
      id: "review:due",
      title: "到期错题复习",
      minutes: 10,
      href: "/practice?goal=goal-1&due=1",
      reason: "今天到期，预计 10 分钟",
      kind: "review",
      priority: 10,
    }),
    makeEntry({
      id: "task:reading",
      title: "阅读训练",
      minutes: 15,
      href: "/me/preparation?goal=goal-1",
      reason: "今日计划任务，预计 15 分钟",
      kind: "task",
      priority: 30,
    }),
  ];
}

test("固定样例：预算 10 只选到期复习，25 选复习与专项，40 全选", () => {
  assert.deepEqual([...TODAY_BUDGET_PRESETS], [10, 25, 40]);
  assert.equal(MINIMUM_BUDGET_MINUTES, 1);
  assert.equal(MAXIMUM_BUDGET_MINUTES, 720);
  assert.deepEqual(ENTRY_PRIORITY, { urgent: 0, dueReview: 10, recentPractice: 20, normal: 30 });

  const ten = buildTodayPlan(sampleEntries(), 10);
  assert.deepEqual(
    ten.selected.map((entry) => entry.id),
    ["review:due"],
  );
  assert.equal(ten.total, 10);
  assert.equal(ten.warning, null);
  assert.equal(ten.selected[0].reason, "今天到期，预计 10 分钟");
  assert.deepEqual(
    ten.deferred.map((entry) => entry.id),
    ["practice:listening", "task:reading"],
  );
  assert.match(ten.deferred[0].reason, /时间已排满，这项需要 15 分钟/);
  assert.match(ten.deferred[1].reason, /时间已排满，这项需要 15 分钟/);

  const twentyFive = buildTodayPlan(sampleEntries(), 25);
  assert.deepEqual(
    twentyFive.selected.map((entry) => entry.id),
    ["review:due", "practice:listening"],
  );
  assert.equal(twentyFive.total, 25);
  assert.equal(twentyFive.warning, null);
  assert.deepEqual(
    twentyFive.deferred.map((entry) => entry.id),
    ["task:reading"],
  );
  assert.equal(twentyFive.deferred[0].reason, "时间已排满，这项需要 15 分钟");

  const forty = buildTodayPlan(sampleEntries(), 40);
  assert.deepEqual(
    forty.selected.map((entry) => entry.id),
    ["review:due", "practice:listening", "task:reading"],
  );
  assert.equal(forty.total, 40);
  assert.deepEqual(forty.deferred, []);
  assert.equal(forty.warning, null);
});

test("固定样例输入不被修改且输出不与输入共享引用", () => {
  const input = deepFreeze(sampleEntries());
  const before = structuredClone(input);
  const plan = buildTodayPlan(input, 25);
  assert.deepEqual(input, before);
  assert.equal(input[0].reason, "近期专项，预计 15 分钟");
  for (const item of [...plan.selected, ...plan.deferred]) {
    assert.ok(input.every((source) => source !== item));
  }
  plan.selected[0].reason = "被外部修改";
  plan.deferred[0].reason = "被外部修改";
  assert.deepEqual(input, before);
  assert.deepEqual(buildTodayPlan(input, 25), buildTodayPlan(input, 25));
});

test("同一 id 去重保留首次出现，重复项不进入分区", () => {
  const input = [
    makeEntry({ id: "task:dup", title: "首次", minutes: 20 }),
    makeEntry({ id: "task:dup", title: "重复", minutes: 5 }),
    makeEntry({ id: "task:other", title: "其他", minutes: 10 }),
  ];
  const plan = buildTodayPlan(input, 30);
  assert.deepEqual(
    plan.selected.map((entry) => [entry.id, entry.title]),
    [
      ["task:dup", "首次"],
      ["task:other", "其他"],
    ],
  );
  assert.equal(plan.total, 30);
  assert.deepEqual(plan.deferred, []);

  // 首次出现的时长无效时保留首次，后续同 id 的合法时长也忽略。
  const firstInvalid = [
    makeEntry({ id: "task:dup", minutes: null, title: "首次" }),
    makeEntry({ id: "task:dup", minutes: 5, title: "重复" }),
  ];
  const invalidPlan = buildTodayPlan(firstInvalid, 10);
  assert.deepEqual(invalidPlan.selected, []);
  assert.deepEqual(
    invalidPlan.deferred.map((entry) => entry.title),
    ["首次"],
  );
  assert.match(invalidPlan.deferred[0].reason, /时长未知/);
  assert.equal(invalidPlan.total, 0);
});

test("恰好够用与预算边界 1 分钟、720 分钟", () => {
  const exact = buildTodayPlan(
    [makeEntry({ id: "task:a", minutes: 25 }), makeEntry({ id: "task:b", minutes: 35 })],
    60,
  );
  assert.deepEqual(
    exact.selected.map((entry) => entry.id),
    ["task:a", "task:b"],
  );
  assert.equal(exact.total, 60);
  assert.deepEqual(exact.deferred, []);
  assert.equal(exact.warning, null);

  const minimum = buildTodayPlan([makeEntry({ id: "task:one", minutes: 1 })], 1);
  assert.deepEqual(
    minimum.selected.map((entry) => entry.id),
    ["task:one"],
  );
  assert.equal(minimum.total, 1);

  const maximum = buildTodayPlan([makeEntry({ id: "task:full", minutes: 720 })], 720);
  assert.deepEqual(
    maximum.selected.map((entry) => entry.id),
    ["task:full"],
  );
  assert.equal(maximum.total, 720);
});

test("非法预算返回空选择与明确 warning，全部项进入 deferred", () => {
  const invalidBudgets = [0, -5, 12.5, 721, NaN, Infinity, -Infinity, "25", null, undefined];
  for (const budget of invalidBudgets) {
    assert.equal(isValidBudgetMinutes(budget), false);
    const input = deepFreeze(sampleEntries());
    const before = structuredClone(input);
    const plan = buildTodayPlan(input, budget);
    assert.deepEqual(plan.selected, [], `budget=${String(budget)}`);
    assert.equal(plan.total, 0);
    assert.equal(typeof plan.warning, "string");
    assert.match(plan.warning, /可用时间需为 1–720 的整数分钟/);
    assert.deepEqual(
      plan.deferred.map((entry) => entry.id),
      input.map((entry) => entry.id),
    );
    for (const entry of plan.deferred) assert.match(entry.reason, /可用时间无效/);
    assert.deepEqual(input, before);
  }
  for (const budget of [1, 10, 25, 40, 720]) assert.equal(isValidBudgetMinutes(budget), true);
  for (const budget of [0, -1, 12.5, 721, NaN, Infinity, "10", null]) {
    assert.equal(isValidBudgetMinutes(budget), false);
  }
});

test("无效或未知时长进入 deferred 并解释，不当作零分钟也不消耗预算", () => {
  const input = [
    makeEntry({ id: "task:unknown", minutes: null, priority: 0 }),
    makeEntry({ id: "task:nan", minutes: NaN, priority: 10 }),
    makeEntry({ id: "task:zero", minutes: 0, priority: 20 }),
    makeEntry({ id: "task:negative", minutes: -5 }),
    makeEntry({ id: "task:fraction", minutes: 12.5 }),
    makeEntry({ id: "task:huge", minutes: 721 }),
    makeEntry({ id: "task:infinite", minutes: Infinity }),
    makeEntry({ id: "task:valid", minutes: 10, priority: 30 }),
  ];
  const plan = buildTodayPlan(input, 10);
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["task:valid"],
  );
  assert.equal(plan.total, 10);
  assert.equal(plan.warning, null);
  assert.deepEqual(
    plan.deferred.map((entry) => entry.id),
    [
      "task:unknown",
      "task:nan",
      "task:zero",
      "task:negative",
      "task:fraction",
      "task:huge",
      "task:infinite",
    ],
  );
  const reasons = Object.fromEntries(plan.deferred.map((entry) => [entry.id, entry.reason]));
  assert.match(reasons["task:unknown"], /时长未知/);
  assert.match(reasons["task:nan"], /时长无效/);
  assert.equal(reasons["task:zero"], "时长无效（0 分钟），暂未排入");
  assert.equal(reasons["task:negative"], "时长无效（-5 分钟），暂未排入");
  assert.equal(reasons["task:fraction"], "时长需为整数分钟（12.5），暂未排入");
  assert.equal(reasons["task:huge"], "超过单次上限 720 分钟，暂未排入");
  assert.match(reasons["task:infinite"], /时长无效/);
  // 输出保留原始值供界面说明，不伪装成 0 分钟。
  assert.equal(plan.deferred[0].minutes, null);
  assert.equal(plan.deferred[2].minutes, 0);
});

test("超出预算跳过并继续寻找可容纳项，理由示例“还剩 5 分钟，这项需要 15 分钟”", () => {
  const input = [
    makeEntry({ id: "review:long", minutes: 20, kind: "review", priority: 10 }),
    makeEntry({ id: "practice:fifteen", minutes: 15, kind: "practice", priority: 20 }),
    makeEntry({ id: "task:five", minutes: 5, kind: "task", priority: 30 }),
    makeEntry({ id: "task:ten", minutes: 10, kind: "task", priority: 30 }),
  ];
  const plan = buildTodayPlan(deepFreeze(input), 25);
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["review:long", "task:five"],
  );
  assert.equal(plan.total, 25);
  assert.equal(plan.warning, null);
  const deferred = Object.fromEntries(plan.deferred.map((entry) => [entry.id, entry.reason]));
  assert.equal(deferred["practice:fifteen"], "还剩 5 分钟，这项需要 15 分钟");
  assert.equal(deferred["task:ten"], "时间已排满，这项需要 10 分钟");
  assert.deepEqual(
    plan.deferred.map((entry) => entry.id),
    ["practice:fifteen", "task:ten"],
  );

  // 同样优先级按原始顺序，先到先得。
  const samePriority = buildTodayPlan(
    [
      makeEntry({ id: "task:first", minutes: 10 }),
      makeEntry({ id: "task:second", minutes: 10 }),
      makeEntry({ id: "task:third", minutes: 10 }),
    ],
    20,
  );
  assert.deepEqual(
    samePriority.selected.map((entry) => entry.id),
    ["task:first", "task:second"],
  );
  assert.deepEqual(
    samePriority.deferred.map((entry) => entry.id),
    ["task:third"],
  );
});

test("优先级数字越小越优先，非有限优先级按普通 30 处理", () => {
  const plan = buildTodayPlan(
    [
      makeEntry({ id: "task:normal", minutes: 5, priority: 30 }),
      makeEntry({ id: "task:urgent", minutes: 5, priority: 0 }),
      makeEntry({ id: "practice:recent", minutes: 5, priority: 20 }),
      makeEntry({ id: "review:due", minutes: 5, priority: 10 }),
    ],
    15,
  );
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["task:urgent", "review:due", "practice:recent"],
  );
  assert.equal(plan.total, 15);
  assert.deepEqual(
    plan.deferred.map((entry) => entry.id),
    ["task:normal"],
  );

  const nan = buildTodayPlan(
    [
      makeEntry({ id: "task:nan", minutes: 10, priority: NaN }),
      makeEntry({ id: "review:due", minutes: 10, priority: 10 }),
    ],
    10,
  );
  assert.deepEqual(
    nan.selected.map((entry) => [entry.id, entry.priority]),
    [["review:due", 10]],
  );
  assert.deepEqual(
    nan.deferred.map((entry) => [entry.id, entry.priority]),
    [["task:nan", 30]],
  );
});

test("锁定项优先保障且排在最前，即便优先级数字更大", () => {
  const input = [
    makeEntry({ id: "review:due", minutes: 15, kind: "review", priority: 10 }),
    makeEntry({
      id: "task:locked",
      minutes: 10,
      locked: true,
      priority: 30,
      reason: "已锁定，优先保障，预计 10 分钟",
    }),
    makeEntry({ id: "practice:recent", minutes: 15, kind: "practice", priority: 20 }),
  ];
  const plan = buildTodayPlan(input, 25);
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["task:locked", "review:due"],
  );
  assert.equal(plan.total, 25);
  assert.equal(plan.warning, null);
  assert.deepEqual(
    plan.deferred.map((entry) => entry.id),
    ["practice:recent"],
  );
  assert.equal(plan.deferred[0].reason, "时间已排满，这项需要 15 分钟");
  assert.equal(plan.selected[0].reason, "已锁定，优先保障，预计 10 分钟");

  // 锁定项恰好等于预算不算冲突。
  const exact = buildTodayPlan(
    [
      makeEntry({ id: "task:locked", minutes: 25, locked: true }),
      makeEntry({ id: "review:due", minutes: 10, priority: 10 }),
    ],
    25,
  );
  assert.deepEqual(
    exact.selected.map((entry) => entry.id),
    ["task:locked"],
  );
  assert.equal(exact.total, 25);
  assert.equal(exact.warning, null);
  assert.equal(exact.deferred[0].reason, "时间已排满，这项需要 10 分钟");
});

test("锁定项总量超预算：整单不执行、给出冲突提醒、保留全部原记录", () => {
  const input = deepFreeze([
    makeEntry({ id: "task:locked-a", title: "锁定一", minutes: 20, locked: true }),
    makeEntry({ id: "review:due", title: "到期复习", minutes: 5, priority: 10 }),
    makeEntry({ id: "task:locked-b", title: "锁定二", minutes: 10, locked: true }),
  ]);
  const before = structuredClone(input);
  const plan = buildTodayPlan(input, 25);
  assert.deepEqual(plan.selected, []);
  assert.equal(plan.total, 0);
  assert.equal(typeof plan.warning, "string");
  assert.match(plan.warning, /锁定任务合计 30 分钟，超出可用 25 分钟/);
  assert.match(plan.warning, /增加可用时间或解除部分锁定/);
  assert.deepEqual(
    plan.deferred.map((entry) => entry.id),
    input.map((entry) => entry.id),
  );
  assert.match(plan.deferred[0].reason, /已锁定.*冲突/);
  assert.match(plan.deferred[1].reason, /锁定任务待调整/);
  assert.match(plan.deferred[2].reason, /已锁定.*冲突/);
  assert.deepEqual(input, before);
  assert.equal(input[0].locked, true);
  assert.equal(input[0].minutes, 20);
});

test("锁定项时长未知或无效时给出冲突提醒，不当作可执行整单", () => {
  const unknown = buildTodayPlan(
    [
      makeEntry({ id: "task:locked-unknown", title: "模考复盘", minutes: null, locked: true }),
      makeEntry({ id: "review:due", minutes: 10, priority: 10 }),
    ],
    25,
  );
  assert.deepEqual(unknown.selected, []);
  assert.equal(unknown.total, 0);
  assert.match(unknown.warning, /锁定任务「模考复盘」时长未知或无效/);
  assert.match(unknown.warning, /无法确认是否超出可用时间/);
  assert.equal(unknown.deferred[0].reason, "已锁定，但时长未知，无法计入预算");
  assert.equal(unknown.deferred[1].reason, "锁定任务待调整，本次未排入");

  for (const minutes of [0, -10, 12.5, 721, NaN, Infinity]) {
    const plan = buildTodayPlan(
      [makeEntry({ id: "task:locked-bad", title: "锁定任务", minutes, locked: true })],
      30,
    );
    assert.deepEqual(plan.selected, []);
    assert.equal(plan.total, 0);
    assert.match(plan.warning, /锁定任务「锁定任务」时长未知或无效/);
    assert.equal(plan.deferred[0].reason, "已锁定，但时长无效，无法计入预算");
  }

  // 有效锁定项 + 未知锁定项同时存在，仍然整单冲突。
  const mixed = buildTodayPlan(
    [
      makeEntry({ id: "task:locked-ok", minutes: 10, locked: true }),
      makeEntry({ id: "task:locked-unknown", minutes: null, locked: true }),
    ],
    60,
  );
  assert.deepEqual(mixed.selected, []);
  assert.match(mixed.warning, /锁定任务「任务」时长未知或无效/);
});

test("锁定项缺少合法站内入口时冲突，非锁定非法入口项仅自身 deferred", () => {
  const lockedBadHref = buildTodayPlan(
    [
      makeEntry({
        id: "task:locked-evil",
        title: "锁定外链",
        minutes: 10,
        locked: true,
        href: "https://evil.example/phish",
      }),
      makeEntry({ id: "review:due", minutes: 10, priority: 10 }),
    ],
    25,
  );
  assert.deepEqual(lockedBadHref.selected, []);
  assert.equal(lockedBadHref.total, 0);
  assert.match(lockedBadHref.warning, /锁定任务「锁定外链」缺少合法站内入口/);
  assert.match(lockedBadHref.deferred[0].reason, /已锁定.*合法站内入口/);
  assert.equal(lockedBadHref.deferred[0].href, "");
  assert.equal(lockedBadHref.deferred[1].reason, "锁定任务待调整，本次未排入");

  const unlockedBadHref = buildTodayPlan(
    [
      makeEntry({ id: "task:evil", href: "//evil.example" }),
      makeEntry({ id: "task:good", minutes: 10 }),
    ],
    20,
  );
  assert.deepEqual(
    unlockedBadHref.selected.map((entry) => entry.id),
    ["task:good"],
  );
  assert.equal(unlockedBadHref.total, 10);
  assert.equal(unlockedBadHref.warning, null);
  assert.equal(unlockedBadHref.deferred[0].id, "task:evil");
  assert.equal(unlockedBadHref.deferred[0].href, "");
  assert.match(unlockedBadHref.deferred[0].reason, /缺少合法站内入口/);

  // 冲突状态下未锁定但时长无效的项保留自身原因。
  const conflictMixed = buildTodayPlan(
    [
      makeEntry({ id: "task:locked", minutes: 40, locked: true }),
      makeEntry({ id: "task:unknown", minutes: null }),
      makeEntry({ id: "task:evil", href: "javascript:alert(1)" }),
    ],
    25,
  );
  assert.deepEqual(conflictMixed.selected, []);
  assert.match(conflictMixed.deferred[1].reason, /时长未知/);
  assert.match(conflictMixed.deferred[2].reason, /缺少合法站内入口/);
});

test("缺少标识的项进入 deferred；空输入返回空计划", () => {
  const plan = buildTodayPlan(
    [makeEntry({ id: "   ", minutes: 5 }), makeEntry({ id: "task:ok", minutes: 5 })],
    10,
  );
  assert.deepEqual(
    plan.selected.map((entry) => entry.id),
    ["task:ok"],
  );
  assert.equal(plan.total, 5);
  assert.equal(plan.deferred[0].reason, "缺少任务标识，暂未排入");
  assert.equal(plan.warning, null);

  assert.deepEqual(buildTodayPlan([], 25), {
    selected: [],
    deferred: [],
    total: 0,
    warning: null,
  });
  assert.deepEqual(buildTodayPlan([], 0), {
    selected: [],
    deferred: [],
    total: 0,
    warning: "可用时间需为 1–720 的整数分钟，本次未生成可执行安排，请重新选择或输入。",
  });
});

test("站内入口校验拒绝外链、协议、反斜杠、编码绕过与控制字符", () => {
  const valid = [
    "/",
    "/practice?goal=goal-1&due=1",
    "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
    "/me/preparation?goal=goal-1&view=roadmap",
    "/learn/sentence",
  ];
  for (const href of valid) assert.equal(isInternalEntryHref(href), true, href);
  const invalid = [
    "https://evil.example/x",
    "http://evil.example",
    "//evil.example/x",
    "/\\evil.example",
    "\\\\evil.example\\x",
    "javascript:alert(1)",
    "data:text/html,hi",
    "practice?goal=1",
    "/practice\n/x",
    "/practice\t/x",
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
  for (const href of invalid) assert.equal(isInternalEntryHref(href), false, String(href));
});

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

test("固定种子组合：总时长、分区、锁定保障、理由与不可变性一致", () => {
  const random = mulberry32(0x5eed1234);
  const pick = (pool) => pool[Math.floor(random() * pool.length)];
  const minutesPool = [
    null,
    0,
    -5,
    12.5,
    721,
    Infinity,
    NaN,
    1,
    5,
    10,
    15,
    20,
    25,
    30,
    40,
    60,
    720,
  ];
  const priorityPool = [0, 10, 20, 30, 5, -1, NaN];
  const hrefPool = [
    "/practice?goal=goal-1",
    "/me/preparation?goal=goal-1",
    "/practice?goal=goal-1&topic=%E5%90%AC%E5%8A%9B",
    "https://evil.example/x",
    "//evil.example/x",
    "/\\evil.example",
    "javascript:alert(1)",
    "/%2f%2fevil.example",
    "",
  ];
  const budgetPool = [1, 10, 15, 25, 40, 60, 120, 720, 0, -5, 12.5, 721, NaN];
  const kindPool = ["review", "practice", "task"];

  let combinations = 0;
  let conflictCases = 0;
  for (let round = 0; round < 400; round += 1) {
    const count = Math.floor(random() * 13);
    const entries = [];
    for (let index = 0; index < count; index += 1) {
      const idRoll = random();
      const id =
        idRoll < 0.1
          ? "   "
          : idRoll < 0.25 && entries.length > 0
            ? `entry:${Math.floor(random() * 3)}`
            : `entry:${index}`;
      entries.push(
        makeEntry({
          id,
          title: `组合任务 ${index}`,
          minutes: pick(minutesPool),
          priority: pick(priorityPool),
          href: pick(hrefPool),
          locked: random() < 0.15,
          kind: pick(kindPool),
          reason: `原始理由 ${index}`,
        }),
      );
    }
    const budget = pick(budgetPool);
    const frozen = deepFreeze(entries);
    const before = structuredClone(frozen);
    const plan = buildTodayPlan(frozen, budget);
    const repeated = buildTodayPlan(frozen, budget);

    // 输入不可变；重复计算一致；输出不共享输入引用。
    assert.deepEqual(frozen, before);
    assert.deepEqual(plan, repeated);
    for (const output of [...plan.selected, ...plan.deferred]) {
      assert.ok(frozen.every((source) => source !== output));
      assert.equal(typeof output.reason, "string");
      assert.ok(output.reason.length > 0);
    }
    combinations += 1;

    // 同一 id 仅首次出现参与；空白 id 每项单独 deferred。
    const firstById = new Map();
    const blankEntries = [];
    for (const entry of frozen) {
      if (entry.id.trim() === "") {
        blankEntries.push(entry);
        continue;
      }
      if (!firstById.has(entry.id)) firstById.set(entry.id, entry);
    }
    const outputIds = [...plan.selected, ...plan.deferred].map((entry) => entry.id);
    const nonBlankOutputIds = outputIds.filter((id) => id.trim() !== "");
    assert.equal(nonBlankOutputIds.length, firstById.size);
    assert.equal(new Set(nonBlankOutputIds).size, firstById.size);
    for (const id of firstById.keys()) assert.ok(nonBlankOutputIds.includes(id));
    assert.equal(outputIds.length - nonBlankOutputIds.length, blankEntries.length);
    assert.equal(new Set(outputIds).size, firstById.size + (blankEntries.length > 0 ? 1 : 0));

    for (const entry of [...plan.selected, ...plan.deferred]) {
      assert.equal(typeof entry.locked, "boolean");
      assert.ok(Number.isFinite(entry.priority));
      // 输出永不携带未通过校验的链接：非法入口被清空为空串。
      assert.ok(entry.href === "" || isInternalEntryHref(entry.href));
    }

    const validBudget = isValidBudgetMinutes(budget);
    if (!validBudget) {
      assert.deepEqual(plan.selected, []);
      assert.equal(plan.total, 0);
      assert.equal(typeof plan.warning, "string");
      assert.ok(plan.warning.length > 0);
      continue;
    }

    // 总时长：整数、等于 selected 之和、永不超过预算。
    assert.equal(
      plan.total,
      plan.selected.reduce((sum, entry) => sum + entry.minutes, 0),
    );
    assert.ok(Number.isInteger(plan.total));
    assert.ok(plan.total >= 0 && plan.total <= budget);
    for (const entry of plan.selected) {
      assert.ok(Number.isInteger(entry.minutes) && entry.minutes >= 1 && entry.minutes <= 720);
      assert.equal(typeof entry.locked, "boolean");
      assert.equal(isInternalEntryHref(entry.href), true);
    }

    // 锁定判定：任意锁定项时长不合法/入口不合法，或合法锁定合计超预算 => 冲突，整单不执行。
    const lockedEntries = [...firstById.values()].filter((entry) => entry.locked === true);
    const isUsable = (entry) =>
      Number.isInteger(entry.minutes) && entry.minutes >= 1 && entry.minutes <= 720;
    const lockedValidMinutes = lockedEntries
      .filter(isUsable)
      .reduce((sum, entry) => sum + entry.minutes, 0);
    const hasConflict =
      lockedEntries.some((entry) => !isUsable(entry) || !isInternalEntryHref(entry.href)) ||
      lockedValidMinutes > budget;
    if (hasConflict) {
      conflictCases += 1;
      assert.deepEqual(plan.selected, []);
      assert.equal(plan.total, 0);
      assert.equal(typeof plan.warning, "string");
      assert.ok(plan.warning.length > 0);
      continue;
    }

    assert.equal(plan.warning, null);
    const selectedIds = new Set(plan.selected.map((entry) => entry.id));
    const deferredById = new Map(plan.deferred.map((entry) => [entry.id, entry]));
    // 每个锁定项必定入选并排在非锁定项之前。
    const lockedCount = plan.selected.filter((entry) => entry.locked).length;
    assert.equal(lockedCount, lockedEntries.length);
    for (const entry of lockedEntries) assert.ok(selectedIds.has(entry.id));
    for (const entry of plan.selected.slice(lockedCount)) assert.equal(entry.locked, false);
    // 非锁定入选顺序：优先级数字不降，同优先级保持原始顺序。
    for (let index = lockedCount + 1; index < plan.selected.length; index += 1) {
      const previous = plan.selected[index - 1];
      const current = plan.selected[index];
      assert.ok(previous.priority <= current.priority);
    }
    // 非锁定未入选项的理由要么是容量不足、要么是时长/入口不合法。
    for (const [id, entry] of firstById) {
      if (entry.locked === true) continue;
      const deferred = deferredById.get(id);
      if (!deferred) {
        assert.ok(selectedIds.has(id));
        continue;
      }
      assert.ok(!selectedIds.has(id));
      if (isUsable(entry) && isInternalEntryHref(entry.href)) {
        assert.match(
          deferred.reason,
          /^(?:还剩 \d+ 分钟，这项需要 \d+ 分钟|时间已排满，这项需要 \d+ 分钟)$/,
        );
      }
    }
    // 未入选的合法时长项确实放不下：剩余量只可能小于它的时长。
    for (const deferred of plan.deferred) {
      const source = firstById.get(deferred.id);
      if (!source || source.locked === true) continue;
      if (!isUsable(source) || !isInternalEntryHref(source.href)) continue;
      const match = deferred.reason.match(
        /^(?:还剩 (\d+) 分钟，这项需要|时间已排满，这项需要) (\d+) 分钟$/,
      );
      assert.ok(match, deferred.reason);
      const remainingBefore = match[1] === undefined ? 0 : Number(match[1]);
      assert.equal(Number(match[2]), source.minutes);
      assert.ok(remainingBefore < source.minutes);
      assert.ok(remainingBefore >= 0 && remainingBefore <= budget);
    }
    // 分区完整：每个非空白 id 恰好在 selected 或 deferred 之一。
    for (const id of firstById.keys()) {
      assert.equal(Number(selectedIds.has(id)) + Number(deferredById.has(id)), 1);
    }
  }
  assert.equal(combinations, 400);
  assert.ok(conflictCases > 0, "固定种子组合应覆盖锁定冲突分支");
});
