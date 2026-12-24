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
    "听力最近10题答对4题，建议增加专项复习。",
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
  assert.equal(proposed[0].reason, "听力最近10题答对4题，建议增加专项复习。");
  assert.equal(proposed[1].reason, "同一天已有相同标题和资料的任务，建议移除重复项。");
  assert.throws(() => checkStudyChanges(tasks, [proposed[0]], date, 60), /预算/);
  assert.throws(
    () => checkStudyChanges(tasks, [{ ...proposed[0], taskId: "protected" }], date, 60),
    /变化/,
  );
});

test("T8 只选调整项仍超预算，同时移除冲突任务后 D+3 降至四十分钟", () => {
  const date = "2026-12-16";
  const tasks = [
    {
      id: "task-c",
      title: "课程C",
      date,
      minutes: 25,
      resourceId: "",
      locked: false,
      doneOn: "",
    },
    {
      id: "task-b",
      title: "重复练习B",
      date,
      minutes: 40,
      resourceId: "",
      locked: false,
      doneOn: "",
    },
  ];
  const changes = [
    {
      taskId: "task-c",
      change: "update",
      title: "课程C精练",
      date,
      minutes: 40,
      resourceId: "",
    },
    {
      taskId: "task-b",
      change: "remove",
      title: "重复练习B",
      date,
      minutes: 40,
      resourceId: "",
    },
  ];
  assert.throws(() => checkStudyChanges(tasks, [changes[0]], date, 60), /预算/);
  assert.doesNotThrow(() => checkStudyChanges(tasks, changes, date, 60));
});
