import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPlanPreview,
  buildVoyageStages,
  paginateVoyageTopics,
  stageForDate,
  upcomingVoyageEvents,
  voyageDayPhase,
  weakestTopic,
} from "../../src/lib/voyage.ts";
import { updateVoyageFrameQuality } from "../../src/lib/voyage-performance.ts";

const stages = [
  { id: "stage-1", name: "基础", start: "2026-12-07", end: "2026-12-09" },
  { id: "stage-2", name: "强化", start: "2026-12-10", end: "2026-12-13" },
];
const tasks = [
  {
    id: "task-a",
    stageId: "stage-1",
    title: "阅读",
    date: "2026-12-07",
    minutes: 20,
    actualMinutes: null,
    doneOn: "",
    resourceId: "",
    locked: false,
  },
  {
    id: "task-b",
    stageId: "stage-2",
    title: "模拟",
    date: "2026-12-10",
    minutes: 25,
    actualMinutes: null,
    doneOn: "",
    resourceId: "",
    locked: false,
  },
];

test("航线按任务与日期确定当前阶段，空阶段不会误标完成", () => {
  const points = buildVoyageStages(stages, tasks, "2026-12-08");
  assert.equal(points[0].current, true);
  assert.equal(points[0].complete, false);
  assert.equal(points[1].current, false);
  const empty = buildVoyageStages([stages[0]], [], "2026-12-08");
  assert.equal(empty[0].complete, false);
  assert.equal(empty[0].current, true);
});

test("十三个阶段合并末尾阶段并保留全部阶段和任务", () => {
  const many = Array.from({ length: 13 }, (_, index) => ({
    ...stages[0],
    id: `stage-${index}`,
    name: `阶段 ${index + 1}`,
  }));
  const manyTasks = many.map((stage, index) => ({
    ...tasks[0],
    id: `task-${index}`,
    stageId: stage.id,
  }));
  const points = buildVoyageStages(many, manyTasks, "2026-12-08", "stage-12");
  assert.equal(points.length, 12);
  assert.deepEqual(points[11].stageIds, ["stage-11", "stage-12"]);
  assert.equal(points[11].selected, true);
  assert.equal(points[11].current, true);
  assert.deepEqual(
    points[11].tasks.map((task) => task.stageId),
    ["stage-11", "stage-12"],
  );
});

test("阶段数量为一、二、五、六、十二或十三时航线节点不丢阶段和任务", () => {
  for (const count of [1, 2, 5, 6, 12, 13]) {
    const stagesForCount = Array.from({ length: count }, (_, index) => ({
      ...stages[0],
      id: `count-${count}-stage-${index}`,
      name: `阶段 ${index + 1}`,
    }));
    const tasksForCount = stagesForCount.map((stage, index) => ({
      ...tasks[0],
      id: `count-${count}-task-${index}`,
      stageId: stage.id,
    }));
    const points = buildVoyageStages(
      stagesForCount,
      tasksForCount,
      "2026-12-08",
      stagesForCount.at(-1).id,
    );
    assert.equal(points.length, count > 12 ? 12 : count);
    assert.deepEqual(
      points.flatMap((point) => point.stageIds),
      stagesForCount.map((stage) => stage.id),
    );
    assert.deepEqual(
      points.flatMap((point) => point.tasks.map((task) => task.stageId)),
      stagesForCount.map((stage) => stage.id),
    );
    assert.equal(points.at(-1).selected, true);
  }
});

test("新增任务预览归入日期对应阶段，重复任务不会重复出现", () => {
  const plan = {
    id: "plan-id",
    items: [
      { title: "听力专项", date: "2026-12-11", minutes: 15, resourceId: "" },
      { title: "模拟", date: "2026-12-10", minutes: 25, resourceId: "" },
    ],
  };
  const preview = applyPlanPreview(tasks, stages, plan, [0, 1]);
  assert.equal(preview.length, 3);
  assert.equal(preview[2].stageId, "stage-2");
  assert.equal(applyPlanPreview(tasks, stages, plan, []).length, 2);
  assert.equal(stageForDate(stages, "2026-12-11").id, "stage-2");
});

test("调整预览同时显示更新、新增和移除，未选中的项目保持原样", () => {
  const plan = {
    id: "mixed-plan",
    items: [
      {
        taskId: "task-a",
        change: "update",
        title: "阅读精练",
        date: "2026-12-08",
        minutes: 15,
        resourceId: "",
      },
      { title: "错题复习", date: "2026-12-09", minutes: 30, resourceId: "" },
      {
        taskId: "task-b",
        change: "remove",
        title: "模拟",
        date: "2026-12-10",
        minutes: 25,
        resourceId: "",
      },
    ],
  };
  const preview = applyPlanPreview(tasks, stages, plan, [0, 1, 2]);
  assert.deepEqual(
    preview.map(({ id, title, stageId, minutes }) => ({ id, title, stageId, minutes })),
    [
      { id: "task-a", title: "阅读精练", stageId: "stage-1", minutes: 15 },
      {
        id: "proposal-mixed-plan-1",
        title: "错题复习",
        stageId: "stage-1",
        minutes: 30,
      },
    ],
  );
  const partial = applyPlanPreview(tasks, stages, plan, [0]);
  assert.equal(partial[0].title, "阅读精练");
  assert.equal(partial[1].title, "模拟");
  assert.equal(partial.length, 2);
});

test("弱项需要至少五个样本且正确率低于百分之七十五", () => {
  assert.equal(weakestTopic([{ topic: "0/4", count: 4, correct: 0 }]), undefined);
  assert.equal(weakestTopic([{ topic: "3/5", count: 5, correct: 3 }]).topic, "3/5");
  assert.equal(weakestTopic([{ topic: "6/8", count: 8, correct: 6 }]), undefined);
});

test("航线灯塔忽略过去、时间待定和无关事项，只保留最近三个有效截止", () => {
  const events = [
    { date: "2026-12-20", label: "六级考试", href: "/exam/4" },
    { date: "2026-12-16", label: "报名截止", href: "/exam/1" },
    { date: "2026-12-18", label: "课程作业", href: "/me/schedule?id=3" },
    { date: "2026-12-15", label: "提交报告", href: "/me/schedule?id=2" },
    { date: "2026-12-12", label: "考试成绩查询", href: "/exam/past" },
    { date: "", label: "考试时间待定", href: "/exam/unknown" },
    { date: "2026-12-14", label: "普通课堂", href: "/me/schedule?id=1" },
  ];
  assert.deepEqual(
    upcomingVoyageEvents(events, "2026-12-13").map((event) => event.href),
    ["/me/schedule?id=2", "/exam/1", "/me/schedule?id=3"],
  );
});

test("昼夜海景只在五点、八点、十七点和十九点切换", () => {
  assert.equal(voyageDayPhase(4), "night");
  assert.equal(voyageDayPhase(5), "dawn");
  assert.equal(voyageDayPhase(8), "day");
  assert.equal(voyageDayPhase(17), "sunset");
  assert.equal(voyageDayPhase(19), "night");
});

test("低帧率连续三秒先降分辨率，再连续三秒才回退", () => {
  let quality = { lowSince: null, degraded: false };
  let result = updateVoyageFrameQuality(quality, 0, 20);
  quality = result.state;
  assert.equal(result.action, "none");
  result = updateVoyageFrameQuality(quality, 2999, 20);
  quality = result.state;
  assert.equal(result.action, "none");
  result = updateVoyageFrameQuality(quality, 3000, 20);
  quality = result.state;
  assert.equal(result.action, "reduce-resolution");
  result = updateVoyageFrameQuality(quality, 5999, 20);
  quality = result.state;
  assert.equal(result.action, "none");
  result = updateVoyageFrameQuality(quality, 6000, 20);
  quality = result.state;
  assert.equal(result.action, "fallback");
  assert.deepEqual(quality, { lowSince: 6000, degraded: true });
});

test("低帧区间被恢复帧打断后重新计时，坏数据不触发回退", () => {
  const low = updateVoyageFrameQuality({ lowSince: 1000, degraded: true }, 2500, 12);
  const recovered = updateVoyageFrameQuality(low.state, 2600, 30);
  assert.equal(recovered.action, "none");
  assert.deepEqual(recovered.state, { lowSince: null, degraded: true });
  assert.equal(updateVoyageFrameQuality(recovered.state, 1000, Number.NaN).action, "none");
});

test("星图知识点分页正确处理零个、一个和二十一个结果", () => {
  const one = [{ topic: "阅读", count: 1, correct: 1 }];
  const many = Array.from({ length: 21 }, (_, index) => ({
    topic: `知识点 ${index + 1}`,
    count: 5,
    correct: index,
  }));
  assert.deepEqual(paginateVoyageTopics([], "", 0), {
    pageCount: 1,
    pageIndex: 0,
    visibleTopics: [],
  });
  assert.deepEqual(paginateVoyageTopics(one, "", 0).visibleTopics, one);
  assert.equal(paginateVoyageTopics(many, "", 0).visibleTopics.length, 20);
  assert.deepEqual(paginateVoyageTopics(many, "", 1), {
    pageCount: 2,
    pageIndex: 1,
    visibleTopics: [many[20]],
  });
  assert.deepEqual(paginateVoyageTopics(many, "知识点 21", 8).visibleTopics, [many[20]]);
});
