import assert from "node:assert/strict";
import test from "node:test";
import { adaptStudyItems, checkStudyChanges } from "../../src/lib/adaptive-plan.ts";
test("调整可编辑任务、移除重复、保留锁定与已完成事项，按勾选重新核算预算", () => {
  const date = "2026-12-07",
    item = { date, title: "复习", minutes: 15, resourceId: "" };
  const tasks = [
    { ...item, id: "protected", locked: true },
    { ...item, id: "complete", doneOn: date },
    { ...item, id: "first" },
    { ...item, id: "duplicate" },
  ];
  const proposed = adaptStudyItems(
    [
      { ...item, minutes: 30 },
      { ...item, date: "2026-12-08" },
    ],
    tasks,
    "听力",
  );
  assert.deepEqual(
    proposed.map((i) => [i.change, i.taskId]),
    [
      ["update", "first"],
      ["remove", "duplicate"],
      [undefined, undefined],
    ],
  );
  assert.doesNotThrow(() => checkStudyChanges(tasks, proposed, date, 60));
  assert.throws(() => checkStudyChanges(tasks, [proposed[0]], date, 60), /预算/);
  assert.throws(
    () => checkStudyChanges(tasks, [{ ...proposed[0], taskId: "protected" }], date, 60),
    /变化/,
  );
});
