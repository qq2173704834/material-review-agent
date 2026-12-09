"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PrepStage, PrepTask } from "@/domain/preparation";
import type { AgentPlan } from "@/domain/agent-plan";
import type { TopicProgress } from "@/lib/server/practice-store";
import type { ReactElement } from "react";

type EventMarker = { date: string; label: string; href: string };

function previewTasks(tasks: PrepTask[], stages: PrepStage[], plan?: AgentPlan): PrepTask[] {
  if (!plan) return tasks;
  const next = tasks.map((task) => ({ ...task }));
  for (const item of plan.items) {
    const index = item.taskId ? next.findIndex((task) => task.id === item.taskId) : -1;
    if (item.change === "remove") {
      if (index >= 0) next.splice(index, 1);
    } else if (index >= 0) {
      next[index] = { ...next[index]!, title: item.title, date: item.date, minutes: item.minutes };
    } else {
      const stageId =
        stages.find(
          (stage) =>
            (!stage.start || item.date >= stage.start) && (!stage.end || item.date <= stage.end),
        )?.id ?? next[0]?.stageId;
      if (stageId)
        next.push({
          id: `proposal-${next.length}`,
          stageId,
          title: item.title,
          date: item.date,
          minutes: item.minutes,
          actualMinutes: null,
          doneOn: "",
          resourceId: item.resourceId,
          locked: false,
        });
    }
  }
  return next;
}

export function PreparationVoyage({
  stages,
  tasks,
  topics,
  today,
  events = [],
  reviewDueCount = 0,
  proposal,
  title = "备考航线",
}: {
  stages: PrepStage[];
  tasks: PrepTask[];
  topics: TopicProgress[];
  today: string;
  events?: EventMarker[];
  reviewDueCount?: number;
  proposal?: AgentPlan;
  title?: string;
}): ReactElement {
  const [after, setAfter] = useState(!!proposal);
  const visibleTasks = useMemo(
    () => previewTasks(tasks, stages, after ? proposal : undefined),
    [tasks, stages, after, proposal],
  );
  const routeStages =
    stages.length <= 12
      ? stages.map((stage) => ({ stage, stageIds: [stage.id] }))
      : [
          ...stages.slice(0, 11).map((stage) => ({ stage, stageIds: [stage.id] })),
          {
            stage: {
              ...stages[11]!,
              id: "merged-future-stages",
              name: "后续阶段",
              end: stages[stages.length - 1]!.end,
            },
            stageIds: stages.slice(11).map((stage) => stage.id),
          },
        ];
  const points = routeStages.map(({ stage, stageIds }, index) => {
    const stageTasks = visibleTasks.filter((task) => stageIds.includes(task.stageId));
    const complete = stageTasks.length > 0 && stageTasks.every((task) => !!task.doneOn);
    const current =
      !complete && (!stage.start || stage.start <= today) && (!stage.end || today <= stage.end);
    const proposed = !!proposal?.items.some((item) => {
      const original = item.taskId ? tasks.find((task) => task.id === item.taskId) : undefined;
      return (
        item.change !== "remove" &&
        (original
          ? stageIds.includes(original.stageId)
          : (!stage.start || item.date >= stage.start) && (!stage.end || item.date <= stage.end))
      );
    });
    return { stage, tasks: stageTasks, complete, current, proposed, index };
  });
  const weak = topics.find((topic) => topic.count >= 5 && topic.correct / topic.count < 0.75);
  const currentPointIndex = points.findIndex((point) => point.current);
  const selectedDefault =
    points.find((point) => point.current)?.stage.id ?? points[0]?.stage.id ?? "";
  const [selected, setSelected] = useState(selectedDefault);
  const active = points.find((point) => point.stage.id === selected) ?? points[0];
  const width = 960;
  const height = 260;
  const baseCoordinates = points.map((point, index) => ({
    x: points.length === 1 ? 480 : 190 + (index * 580) / (points.length - 1),
    y: 120 + (index % 2 ? 42 : -30) + Math.min(18, point.tasks.length * 3),
  }));
  const coordinates = baseCoordinates.map((point, index) => ({
    ...point,
    y: point.y + (after && points[index]!.proposed ? 24 : 0),
  }));
  const route = [{ x: 60, y: 190 }, ...coordinates, { x: 900, y: 70 }];
  const line = route.map(({ x, y }) => `${x},${y}`).join(" ");
  const oldRoute = [{ x: 60, y: 190 }, ...baseCoordinates, { x: 900, y: 70 }]
    .map(({ x, y }) => `${x},${y}`)
    .join(" ");
  const deadlines = events
    .filter((event) => event.date.slice(0, 10) >= today && /报名|截止|作业|考试/u.test(event.label))
    .slice(0, 3);

  return (
    <section className="surface space-y-4" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">按你的计划和学习记录绘制</p>
        </div>
        {proposal && (
          <div className="flex rounded-xl bg-muted p-1" role="group" aria-label="查看航线调整">
            <button
              className="button-secondary min-h-11"
              aria-pressed={!after}
              onClick={() => setAfter(false)}
            >
              调整前
            </button>
            <button
              className="button-secondary min-h-11"
              aria-pressed={after}
              onClick={() => setAfter(true)}
            >
              调整预览
            </button>
          </div>
        )}
      </div>
      {reviewDueCount > 0 && (
        <Link
          className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm font-medium text-orange-950"
          href="/practice?due=1"
        >
          <span>复习浮标 · {reviewDueCount} 道错题待复习</span>
          <span>开始复习 →</span>
        </Link>
      )}
      {points.length ? (
        <>
          <svg
            className="hidden h-auto w-full md:block"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="备考阶段航线"
          >
            <rect width={width} height={height} rx="22" fill="#EEF6FC" />
            <circle cx="60" cy="190" r="11" fill="#0E8A78" stroke="#FFFFFF" strokeWidth="3" />
            <text x="60" y="222" textAnchor="middle" fontSize="13" fill="#3B3558">
              出发
            </text>
            <polyline
              points={oldRoute}
              fill="none"
              stroke="#6D4FD8"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="3 10"
              opacity={proposal && after ? 0.3 : 0}
            />
            <polyline
              className="transition-all duration-500 motion-reduce:transition-none"
              points={line}
              fill="none"
              stroke={proposal && after ? "#B9A9EF" : "#6D4FD8"}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={proposal && after ? "8 9" : undefined}
            />
            {points.map((point, index) => {
              const position = coordinates[index]!;
              const fill = point.complete ? "#0E8A78" : point.current ? "#6D4FD8" : "#FFFFFF";
              return (
                <g
                  key={point.stage.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${point.stage.name}，${point.tasks.length}项任务`}
                  onClick={() => setSelected(point.stage.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") setSelected(point.stage.id);
                  }}
                  className="cursor-pointer"
                >
                  {point.proposed && after && (
                    <circle cx={position.x} cy={position.y} r="23" fill="#FF9A3C" opacity="0.75" />
                  )}
                  <circle
                    cx={position.x}
                    cy={position.y}
                    r={point.current ? 17 : 13}
                    fill={fill}
                    stroke={point.complete || point.current ? "#FFFFFF" : "#A795EC"}
                    strokeWidth="4"
                  />
                  <text
                    x={position.x}
                    y={position.y + 38}
                    textAnchor="middle"
                    fontSize="15"
                    fill="#3B3558"
                  >
                    {point.stage.name}
                  </text>
                  {index === points.findIndex((item) => item.current) && (
                    <text
                      x={position.x}
                      y={position.y - 22}
                      textAnchor="middle"
                      fontSize="20"
                      aria-hidden="true"
                    >
                      🐳
                    </text>
                  )}
                  {point.proposed && after && (
                    <text
                      x={position.x + 20}
                      y={position.y - 12}
                      fontSize="18"
                      fontWeight="700"
                      fill="#B4570B"
                    >
                      ＋
                    </text>
                  )}
                </g>
              );
            })}
            <circle cx="900" cy="70" r="16" fill="#F4E3BE" stroke="#D9BF86" strokeWidth="2" />
            <path d="M900 54 v-28 m0 3 l22 7 -22 7" fill="none" stroke="#5E5878" strokeWidth="2" />
            <text x="900" y="105" textAnchor="middle" fontSize="13" fontWeight="700" fill="#1F1B3A">
              备考目标
            </text>
            {weak && currentPointIndex >= 0 && (
              <g aria-label={`暗礁：${weak.topic}`}>
                <path
                  d={`M${coordinates[currentPointIndex]!.x + 65} ${coordinates[currentPointIndex]!.y + 55} l7 -12 8 8 7 -9 9 13z`}
                  fill="#8E88A8"
                  stroke="#5E5878"
                  strokeWidth="1.5"
                />
                <text
                  x={coordinates[currentPointIndex]!.x + 95}
                  y={coordinates[currentPointIndex]!.y + 66}
                  fontSize="12"
                  fill="#5E5878"
                >
                  暗礁
                </text>
              </g>
            )}
            {deadlines.length > 0 && (
              <g aria-label="已公布的近期截止安排">
                <path
                  d="M890 82 v-30 m-1 4 l24 7 -24 7"
                  stroke="#B4570B"
                  strokeWidth="3"
                  fill="none"
                />
                <text x="900" y="111" textAnchor="middle" fontSize="12" fill="#9A4A08">
                  截止
                </text>
              </g>
            )}
          </svg>
          <ol className="space-y-2 md:hidden" aria-label="备考阶段航线">
            {points.map((point) => (
              <li key={point.stage.id}>
                <button
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border p-3 text-left"
                  aria-pressed={active?.stage.id === point.stage.id}
                  onClick={() => setSelected(point.stage.id)}
                >
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full ${point.complete ? "bg-emerald-700" : point.current ? "bg-violet-700" : "border-2 border-violet-400"}`}
                  />
                  <span className="flex-1">{point.stage.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {point.tasks.filter((task) => task.doneOn).length}/{point.tasks.length}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {active && (
            <div className="rounded-xl border p-4">
              <h3 className="font-semibold">
                {active.stage.name} · {active.tasks.length} 项任务
              </h3>
              {active.tasks.length ? (
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {active.tasks.map((task) => (
                    <li
                      key={task.id}
                      className={`rounded-lg p-3 ${task.id.startsWith("proposal-") ? "border border-orange-300 bg-orange-50" : "bg-muted/50"}`}
                    >
                      <span className="font-medium">{task.title}</span>
                      <span className="ml-2 text-sm text-muted-foreground">
                        {task.date || "日期待安排"} · {task.minutes} 分钟
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">这个阶段还没有安排任务。</p>
              )}
            </div>
          )}
          {weak && (
            <Link
              className="inline-flex min-h-11 items-center underline"
              href={`/practice?topic=${encodeURIComponent(weak.topic)}`}
            >
              复习薄弱项：{weak.topic}（{Math.round((weak.correct * 100) / weak.count)}%）
            </Link>
          )}
          {!!deadlines.length && (
            <ul className="flex flex-wrap gap-2">
              {deadlines.map((event) => (
                <li key={`${event.date}-${event.label}`}>
                  <Link className="rounded-full border px-3 py-2 text-sm" href={event.href}>
                    ⚑ {event.label} · {event.date.slice(0, 10)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-muted/50 p-4 text-sm">
          先在备考路线中建立阶段和任务，航线就会显示在这里。
        </p>
      )}
    </section>
  );
}
