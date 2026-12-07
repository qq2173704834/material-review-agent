import test from "node:test";
import assert from "node:assert/strict";
import { checkScheduleConflicts } from "../../src/lib/schedule.ts";

const entries = [
  { id: "overnight", value: "2027-01-04T23:50", endValue: "2027-01-05T10:00" },
  { id: "date", value: "2027-01-05" },
  { id: "overlap", value: "2027-01-05T09:45", endValue: "2027-01-05T10:30" },
  { id: "adjacent", value: "2027-01-05T10:00" },
  { id: "pending", value: "" },
  { id: "done", value: "2027-01-05", done: true },
];
test("同日多项、跨日和仅日期事项按北京时间重叠，接壤时刻单独处理", () => {
  assert.deepEqual(
    checkScheduleConflicts({ start: "2027-01-05T09:00", end: "2027-01-05T10:00" }, entries).map(
      (n) => n.id,
    ),
    ["overnight", "date", "overlap"],
  );
  assert.deepEqual(
    checkScheduleConflicts({ start: "2027-01-05T02:00Z" }, entries).map((n) => n.id),
    ["date", "overlap", "adjacent"],
  );
});
test("时间待定、倒置区间和已结束的全天事项不会产生确定冲突", () => {
  for (const proposed of [
    { start: "" },
    { start: "2027-01-06" },
    { start: "2027-01-06", end: "2027-01-05" },
  ]) {
    assert.deepEqual(checkScheduleConflicts(proposed, entries), []);
  }
});
