import test from "node:test";
import assert from "node:assert/strict";
import {
  DAYS_MAX,
  ITEMS_MAX,
  TASKS_MAX,
  buildMockPlan,
  planDayTotals,
  planImpact,
  prepPlanSchema,
  sortPlanDays,
  validatePlanItems,
} from "../../src/domain/preparation.ts";
import {
  ariaDayLabel,
  dailyMinutesError,
  formatMonthDay,
  groupConsecutive,
  isValidDailyMinutes,
  monthCells,
  monthLabel,
  nextDays,
  parseDay,
  prettyDay,
  resolveRange,
  shiftDay,
  summarizeDates,
  totalParts,
  weekdayLabel,
} from "../../src/components/preparation-plan/date-selection.ts";

test("日期纯日加减跨年、闰日与非法日期", () => {
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDay("2027-01-01", -1), "2026-12-31");
  assert.equal(shiftDay("2028-02-28", 1), "2028-02-29");
  assert.equal(shiftDay("2028-02-29", 1), "2028-03-01");
  assert.equal(shiftDay("2027-02-28", 1), "2027-03-01");
  assert.equal(shiftDay("2026-12-26", 30), "2027-01-25");
  assert.equal(parseDay("2026-02-30"), null);
  assert.equal(parseDay("2026-13-01"), null);
  assert.equal(parseDay("2026-2-3"), null);
  assert.deepEqual(parseDay("2028-02-29"), { year: 2028, month: 2, date: 29 });
  assert.equal(weekdayLabel("2026-12-26"), "周六");
  assert.equal(weekdayLabel("2026-12-28"), "周一");
  assert.equal(formatMonthDay("2027-01-01"), "1月1日");
  assert.equal(prettyDay("2027-01-01", "2026-12-26"), "2027年1月1日");
  assert.equal(prettyDay("2026-12-28", "2026-12-26"), "12月28日");
  assert.equal(ariaDayLabel("2026-12-26", "2026-12-26"), "2026年12月26日 周六 今天");
  assert.equal(nextDays("2026-12-28", 7).at(-1), "2027-01-03");
});

test("月历按周一开头，跨年月份尾部补足日期", () => {
  const cells = monthCells("2026-12");
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].day, "2026-11-30");
  assert.equal(cells.at(-1).day, "2027-01-03");
  assert.equal(cells.filter((cell) => cell.inMonth).length, 31);
  assert.equal(monthLabel("2027-01"), "2027 年 1 月");
  const leap = monthCells("2028-02");
  assert.equal(leap.filter((cell) => cell.inMonth).length, 29);
});

test("区间加减涵盖逆拖、回缩、减选跨月与超过 31 天保护", () => {
  const base = ["2026-12-26", "2026-12-29"];
  const forward = resolveRange(base, "2026-12-27", "2026-12-30", "add");
  assert.equal(forward.ok, true);
  assert.deepEqual(forward.dates, [
    "2026-12-26",
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
  ]);
  const reverse = resolveRange(base, "2026-12-30", "2026-12-27", "add");
  assert.equal(reverse.ok, true);
  assert.deepEqual(reverse.dates, forward.dates);
  const shrink = resolveRange(base, "2026-12-27", "2026-12-28", "add");
  assert.equal(shrink.ok, true);
  assert.deepEqual(shrink.dates, ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"]);
  const remove = resolveRange(forward.dates, "2026-12-28", "2026-12-29", "remove");
  assert.equal(remove.ok, true);
  assert.deepEqual(remove.dates, ["2026-12-26", "2026-12-27", "2026-12-30"]);
  const monthRemove = resolveRange(
    ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"],
    "2027-01-01",
    "2026-12-31",
    "remove",
  );
  assert.equal(monthRemove.ok, true);
  assert.deepEqual(monthRemove.dates, ["2026-12-30", "2027-01-02"]);
  const maxRange = resolveRange([], "2026-12-01", "2026-12-31", "add");
  assert.equal(maxRange.ok, true);
  assert.equal(maxRange.dates.length, DAYS_MAX);
  const overflow = resolveRange(maxRange.dates, "2027-01-01", "2027-01-01", "add");
  assert.equal(overflow.ok, false);
  assert.equal(overflow.reason, "overflow");
  assert.equal(overflow.max, DAYS_MAX);
  assert.equal(base.length, 2, "操作前集合不得被修改");
});

test("零散日期摘要不把间断日画成连续段", () => {
  assert.deepEqual(groupConsecutive(["2027-01-03", "2026-12-31", "2027-01-01"]), [
    { start: "2026-12-31", end: "2027-01-01" },
    { start: "2027-01-03", end: "2027-01-03" },
  ]);
  assert.equal(
    summarizeDates(["2026-12-26", "2026-12-28", "2027-01-01"], "2026-12-26"),
    "12月26日、12月28日、2027年1月1日",
  );
  assert.equal(summarizeDates([], "2026-12-26"), "还没有选择学习日");
  assert.equal(isValidDailyMinutes(5), true);
  assert.equal(isValidDailyMinutes(720), true);
  assert.equal(isValidDailyMinutes(4), false);
  assert.equal(isValidDailyMinutes(721), false);
  assert.equal(isValidDailyMinutes(30.5), false);
  assert.match(dailyMinutesError(null), /5–720/);
  assert.equal(dailyMinutesError(45), "");
  assert.deepEqual(totalParts(315), { hours: 5, minutes: 15 });
});

test("计划接口一次允许 1–31 个不同学习日，拒绝 32 天、重复与非法日期", () => {
  const base = {
    goalId: "00000000-0000-4000-8000-000000000001",
    expectedRevision: 0,
    requestId: "00000000-0000-4000-8000-000000000002",
    minutes: 45,
    preference: "",
  };
  const dates = nextDays("2026-12-01", DAYS_MAX);
  assert.equal(prepPlanSchema.safeParse({ ...base, dates }).success, true);
  assert.equal(
    prepPlanSchema.safeParse({ ...base, dates: nextDays("2026-12-01", DAYS_MAX + 1) }).success,
    false,
  );
  assert.equal(prepPlanSchema.safeParse({ ...base, dates: [dates[0], dates[0]] }).success, false);
  assert.equal(prepPlanSchema.safeParse({ ...base, dates: ["2026-02-30"] }).success, false);
  assert.equal(prepPlanSchema.safeParse({ ...base, dates: [] }).success, false);
  assert.equal(prepPlanSchema.safeParse({ ...base, dates: [dates[0]], minutes: 4 }).success, false);
  assert.equal(
    prepPlanSchema.safeParse({ ...base, dates: [dates[0]], minutes: 721 }).success,
    false,
  );
  assert.equal(sortPlanDays(["2027-01-01", "2026-12-31", "2027-01-01"]).length, 2);
});

test("模拟计划按目标字段与学习顺序生成可执行、不重复的递进任务", () => {
  const dates = nextDays("2026-12-20", 31);
  const plan = buildMockPlan({ category: "accounting", subject: "会计实务" }, dates, 30);
  assert.equal(plan.items.length, dates.length);
  assert.equal(new Set(plan.items.map((item) => item.title)).size, dates.length);
  for (const item of plan.items) {
    assert.ok(item.title.includes("会计实务"));
    assert.equal(item.minutes, 30);
    assert.equal(item.resourceId, "");
    assert.equal(item.title.length < 200, true);
    assert.equal(/第\s*\d+\s*天|任务\s*\d+/.test(item.title), false);
  }
  assert.deepEqual(
    plan.items.map((item) => item.date),
    dates,
  );
  assert.match(plan.items[0].title, /梳理会计实务/);
  assert.match(plan.items.at(-1).title, /回顾全部学习日/);
  const fallback = buildMockPlan({ category: "accounting" }, ["2026-12-26"], 10);
  assert.equal(fallback.items.length, 1);
  assert.ok(fallback.items[0].title.includes("会计"));
  assert.equal(fallback.items[0].minutes, 10);
  const short = buildMockPlan({ category: "cet4", subject: "英语" }, nextDays("2026-12-26", 7), 10);
  assert.equal(new Set(short.items.map((item) => item.title)).size, 7);
});

test("计划校验覆盖逐日预算、每日覆盖与合计预算", () => {
  const dates = ["2026-12-26", "2026-12-27"];
  const valid = validatePlanItems(
    [
      { date: "2026-12-26", minutes: 30 },
      { date: "2026-12-27", minutes: 45 },
    ],
    dates,
    45,
    { requireEveryDay: true },
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.total, 75);
  const missing = validatePlanItems([{ date: "2026-12-26", minutes: 30 }], dates, 45, {
    requireEveryDay: true,
  });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /没有覆盖全部 2 个学习日/);
  assert.deepEqual(missing.missingDays, ["2026-12-27"]);
  const legacy = validatePlanItems([{ date: "2026-12-26", minutes: 30 }], dates, 45, {
    requireEveryDay: false,
  });
  assert.equal(legacy.ok, true);
  const overDay = validatePlanItems(
    [
      { date: "2026-12-26", minutes: 30 },
      { date: "2026-12-26", minutes: 20 },
    ],
    dates,
    45,
    { requireEveryDay: false },
  );
  assert.equal(overDay.ok, false);
  assert.match(overDay.error, /2026-12-26 已安排 50 分钟/);
  const outside = validatePlanItems([{ date: "2026-12-28", minutes: 10 }], dates, 45, {
    requireEveryDay: false,
  });
  assert.equal(outside.ok, false);
  assert.match(outside.error, /未选择的学习日期/);
  const tooMany = validatePlanItems(
    Array.from({ length: ITEMS_MAX + 1 }, () => ({ date: "2026-12-26", minutes: 1 })),
    ["2026-12-26"],
    720,
    { requireEveryDay: false },
  );
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.error, /最多安排 35 项/);
  assert.deepEqual(planDayTotals([{ date: "2026-12-26", minutes: 20 }], dates).missingDays, [
    "2026-12-27",
  ]);
});

test("合并与替换影响保留已完成、锁定与其他日期任务，并预检预算和上限", () => {
  const tasks = [
    {
      id: "t1",
      stageId: "s1",
      title: "既有未完成任务",
      date: "2026-12-26",
      minutes: 20,
      doneOn: "",
      locked: false,
    },
    {
      id: "t2",
      stageId: "s1",
      title: "锁定任务",
      date: "2026-12-26",
      minutes: 20,
      doneOn: "",
      locked: true,
    },
    {
      id: "t3",
      stageId: "s1",
      title: "已完成任务",
      date: "2026-12-26",
      minutes: 20,
      doneOn: "2026-12-25",
      locked: false,
    },
    {
      id: "t4",
      stageId: "s1",
      title: "其他日期",
      date: "2026-12-28",
      minutes: 20,
      doneOn: "",
      locked: false,
    },
  ];
  const draft = {
    minutes: 45,
    items: [
      { title: "新任务一", date: "2026-12-26", minutes: 5, resourceId: "" },
      { title: "新任务二", date: "2026-12-27", minutes: 30, resourceId: "" },
      { title: "新任务一", date: "2026-12-26", minutes: 5, resourceId: "" },
    ],
  };
  const merge = planImpact(tasks, draft, [0, 1, 2, 2, 99], false);
  assert.deepEqual(merge.indices, [0, 1, 2]);
  assert.equal(merge.removed.length, 0);
  assert.equal(merge.added.length, 2);
  assert.equal(merge.skipped.length, 1);
  assert.equal(merge.error, "", "重复提交在合并时跳过，同一新任务去重");
  assert.equal(merge.kept.length, 4);
  const replace = planImpact(tasks, draft, [0], true);
  assert.deepEqual(
    replace.removed.map((task) => task.id),
    ["t1"],
  );
  assert.deepEqual(
    replace.kept.map((task) => task.id),
    ["t2", "t3", "t4"],
  );
  assert.deepEqual(
    replace.protectedRows.map((task) => task.id),
    ["t2", "t3"],
  );
  assert.equal(tasks.length, 4, "不修改传入任务数组");
  const overBudget = planImpact(
    tasks,
    {
      minutes: 45,
      items: [{ title: "新任务一", date: "2026-12-26", minutes: 30, resourceId: "" }],
    },
    [0],
    false,
  );
  assert.equal(overBudget.budgetIssues.length, 1);
  assert.match(overBudget.error, /合计 70 分钟，超过当天 45 分钟/);
  assert.match(planImpact(tasks, draft, [], false).error, /请至少勾选一项任务/);
  const sameOnly = planImpact(
    tasks,
    {
      minutes: 45,
      items: [{ title: "锁定任务", date: "2026-12-26", minutes: 20, resourceId: "" }],
    },
    [0],
    false,
  );
  assert.match(sameOnly.error, /均已存在/);
  const many = Array.from({ length: TASKS_MAX }, (_, index) => ({
    id: `m${index}`,
    stageId: "s1",
    title: `任务${index}`,
    date: "2026-01-01",
    minutes: 5,
    doneOn: "2026-01-01",
    locked: false,
  }));
  const capacity = planImpact(
    many,
    {
      minutes: 30,
      items: [{ title: "超出上限", date: "2026-12-26", minutes: 30, resourceId: "" }],
    },
    [0],
    false,
  );
  assert.match(capacity.error, /超过 200 项任务/);
});
