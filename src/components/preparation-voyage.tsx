"use client";

import {
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  GraduationCap,
  RotateCcw,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import type { PrepStage, PrepTask } from "@/domain/preparation";
import type { AgentPlan } from "@/domain/agent-plan";
import type { Voyage3DProps } from "./voyage/voyage-3d";
import type { TopicProgress } from "@/lib/server/practice-store";
import {
  applyPlanPreview,
  buildVoyageStages,
  upcomingVoyageEvents,
  weakestTopic,
  type VoyageEventMarker,
} from "@/lib/voyage";
import styles from "./voyage/voyage.module.css";

export function PreparationVoyage({
  stages,
  tasks,
  topics,
  today,
  events = [],
  reviewDueCount = 0,
  proposal,
  goalId,
  selectedIndices,
  campus,
  title = "备考航线",
  view = "full",
}: {
  stages: PrepStage[];
  tasks: PrepTask[];
  topics: TopicProgress[];
  today: string;
  events?: VoyageEventMarker[];
  reviewDueCount?: number;
  proposal?: AgentPlan;
  goalId?: string;
  selectedIndices?: number[];
  campus?: {
    schoolId?: string;
    schoolName?: string;
    notices: { id: string; title: string; publishedAt: string }[];
  };
  title?: string;
  view?: "home" | "full" | "preview" | "editor";
}): ReactElement {
  const defaultStage =
    stages.find(
      (stage) =>
        tasks.some((task) => task.stageId === stage.id && !task.doneOn) &&
        (!stage.start || stage.start <= today) &&
        (!stage.end || today <= stage.end),
    )?.id ??
    stages.find((stage) => tasks.some((task) => task.stageId === stage.id && !task.doneOn))?.id ??
    stages[0]?.id ??
    "";
  const [selectedId, setSelectedId] = useState(defaultStage);
  const [after, setAfter] = useState(!!proposal);
  const [display3D, setDisplay3D] = useState(view === "home" || view === "full");
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [showMergedStages, setShowMergedStages] = useState(false);
  const [hoveredStageId, setHoveredStageId] = useState("");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [Voyage3DComponent, setVoyage3DComponent] = useState<
    ((props: Voyage3DProps) => ReactElement) | null
  >(null);
  useEffect(() => {
    if (view !== "home") return;
    const updateAssistant = (event: Event): void => {
      if (event instanceof CustomEvent && typeof event.detail?.open === "boolean")
        setAssistantOpen(event.detail.open);
    };
    window.addEventListener("study-assistant:panel", updateAssistant);
    return () => window.removeEventListener("study-assistant:panel", updateAssistant);
  }, [view]);
  const defaultIndices = useMemo(
    () => proposal?.items.map((_, index) => index) ?? [],
    [proposal?.items],
  );
  const indices = selectedIndices ?? defaultIndices;
  const previewTasks = useMemo(
    () => applyPlanPreview(tasks, stages, proposal, after ? indices : []),
    [tasks, stages, proposal, after, indices],
  );
  const basePoints = useMemo(
    () => buildVoyageStages(stages, tasks, today, selectedId),
    [stages, tasks, today, selectedId],
  );
  const previewPoints = useMemo(
    () => buildVoyageStages(stages, previewTasks, today, selectedId),
    [stages, previewTasks, today, selectedId],
  );
  const points = after && proposal && indices.length ? previewPoints : basePoints;
  const needs3DScene = display3D && view !== "preview" && view !== "editor" && points.length > 0;
  useEffect(() => {
    if (!needs3DScene || Voyage3DComponent) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      active = false;
      setDisplay3D(false);
    }, 4000);
    void import("./voyage/voyage-3d")
      .then((module) => {
        if (active) setVoyage3DComponent(() => module.Voyage3D);
      })
      .catch(() => {
        if (active) setDisplay3D(false);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [needs3DScene, Voyage3DComponent]);
  const active =
    points.find((point) => point.selected) ?? points.find((point) => point.current) ?? points[0];
  const activeStageIds = active?.stageIds ?? [];
  const activeChildStage = stages.find((stage) =>
    activeStageIds.includes(selectedId) ? stage.id === selectedId : stage.id === activeStageIds[0],
  );
  const activeTasks =
    active && activeStageIds.length > 1 && activeChildStage
      ? active.tasks.filter((task) => task.stageId === activeChildStage.id)
      : (active?.tasks ?? []);
  const weak = weakestTopic(topics);
  const upcoming = upcomingVoyageEvents(events, today);
  const scenePoints = points.map((point) => {
    const proposed =
      !!proposal &&
      after &&
      indices.some((index) => {
        const item = proposal.items[index];
        if (!item) return false;
        const original = item.taskId ? tasks.find((task) => task.id === item.taskId) : undefined;
        return original
          ? point.stageIds.includes(original.stageId)
          : point.tasks.some((task) => task.id === `proposal-${proposal.id}-${index}`);
      });
    return {
      id: point.stage.id,
      name: point.stage.name,
      complete: point.complete,
      current: point.current,
      selected: point.selected,
      proposed,
    };
  });
  const baseCount = tasks.filter((task) => !task.doneOn).length;
  const previewCount = previewTasks.filter((task) => !task.doneOn).length;
  const routeDescription =
    after && proposal && indices.length
      ? `原计划未完成任务 ${baseCount} 项，调整后 ${previewCount} 项`
      : `当前备考阶段 ${points.filter((point) => point.current).length ? active?.stage.name : "已完成"}`;

  return (
    <section
      className={
        view === "home"
          ? styles.home
          : view === "preview"
            ? styles.preview
            : view === "editor"
              ? styles.editor
              : styles.full
      }
      aria-label={title}
    >
      <div className={styles.heading}>
        <h2 className={view === "home" ? "sr-only" : ""}>{title}</h2>
        {view === "home" && points.length > 0 && (
          <details className={styles.campusPort}>
            <summary>
              <GraduationCap size={19} aria-hidden="true" />
              <span>{campus?.schoolName ?? "选择学校"}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className={styles.campusMenu}>
              {campus?.schoolName ? (
                <>
                  <strong>{campus.schoolName}</strong>
                  {campus.notices.length ? (
                    <ul>
                      {campus.notices.slice(0, 3).map((notice) => (
                        <li key={notice.id}>
                          <Link href="/campus">
                            <span>{notice.title}</span>
                            <small>{notice.publishedAt.slice(0, 10)}</small>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>暂无新通知</p>
                  )}
                </>
              ) : (
                <p>选择学校后，可以在港口查看本校通知。</p>
              )}
              <Link href="/campus">全部通知 →</Link>
              <Link href="/campus">{campus?.schoolName ? "更换学校" : "选择学校"} →</Link>
              <Link href="/me/schedule">课程安排 →</Link>
              <Link href="/learn">学习资料 →</Link>
            </div>
          </details>
        )}
        <div className={styles.toolbar}>
          {proposal && (
            <div className={styles.segment} role="group" aria-label="查看航线调整">
              <button type="button" aria-pressed={!after} onClick={() => setAfter(false)}>
                调整前
              </button>
              <button type="button" aria-pressed={after} onClick={() => setAfter(true)}>
                调整预览
              </button>
            </div>
          )}
          {view !== "preview" && view !== "editor" && (
            <div className={styles.segment} role="group" aria-label="航线显示方式">
              <button type="button" aria-pressed={display3D} onClick={() => setDisplay3D(true)}>
                立体
              </button>
              <button type="button" aria-pressed={!display3D} onClick={() => setDisplay3D(false)}>
                平面
              </button>
            </div>
          )}
          {view === "home" && goalId && (
            <Link className={styles.overviewLink} href={`/me/voyage?goal=${goalId}`}>
              全景 <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {points.length ? (
        <>
          <div className={styles.map} data-view={view}>
            <div className={styles.mapCanvas} aria-hidden={!display3D}>
              {needs3DScene && Voyage3DComponent ? (
                <Voyage3DComponent
                  points={scenePoints}
                  preview={after && !!proposal && indices.length > 0}
                  selectedId={selectedId}
                  goalId={goalId}
                  campusSchoolId={view === "home" ? campus?.schoolId : undefined}
                  campusSchoolName={view === "home" ? campus?.schoolName : undefined}
                  assistantOpen={view === "home" && assistantOpen}
                  onSelect={setSelectedId}
                  onHover={setHoveredStageId}
                  onFallback={() => setDisplay3D(false)}
                />
              ) : needs3DScene ? (
                <div className={styles.loading} role="status" aria-label="正在载入备考航线" />
              ) : (
                <svg
                  data-testid="voyage-flat-map"
                  viewBox="0 0 960 420"
                  preserveAspectRatio="xMidYMid meet"
                >
                  <defs>
                    <linearGradient id="voyage-water" x2="0" y2="1">
                      <stop stopColor="#bcefeb" />
                      <stop offset="1" stopColor="#69c8d7" />
                    </linearGradient>
                  </defs>
                  <rect width="960" height="420" fill="url(#voyage-water)" />
                  <path d="M0 320 Q160 275 310 320 T620 302 T960 310 V420 H0Z" fill="#9be1dd" />
                  <path
                    d={points
                      .map((point, index) => {
                        const x =
                          points.length < 2 ? 480 : 170 + (index * 620) / (points.length - 1);
                        const y = index % 2 ? 250 : 157;
                        return `${index ? "L" : "M"} ${x} ${y}`;
                      })
                      .join(" ")}
                    fill="none"
                    stroke="#6944cf"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={after && proposal && indices.length ? "12 13" : undefined}
                  />
                  {points.map((point, index) => {
                    const x = points.length < 2 ? 480 : 170 + (index * 620) / (points.length - 1);
                    const y = index % 2 ? 250 : 157;
                    const radius = points.length === 1 ? 62 : 42;
                    return (
                      <g key={point.stage.id} transform={`translate(${x} ${y})`}>
                        <ellipse cy="25" rx={radius * 1.35} ry={radius * 0.52} fill="#f8dea7" />
                        <ellipse
                          cy="13"
                          rx={radius}
                          ry={radius * 0.48}
                          fill={point.complete ? "#27957b" : "#45a98b"}
                        />
                        <circle cx="-13" cy="2" r="13" fill="#267f69" />
                        <circle cx="18" cy="-8" r="15" fill="#4fb482" />
                        {point.current && (
                          <text x="0" y="-39" textAnchor="middle" fontSize="27">
                            🐳
                          </text>
                        )}
                        {scenePoints[index]!.proposed && (
                          <circle r={radius + 10} fill="none" stroke="#e79432" strokeWidth="6" />
                        )}
                        <text y={radius + 52} textAnchor="middle" fontSize="18" fill="#20364a">
                          {point.stage.name.slice(0, 8)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>
            {display3D && hoveredStageId && (
              <p className={styles.hoverLabel} role="status">
                {points.find((point) => point.stage.id === hoveredStageId)?.stage.name}
              </p>
            )}
            {display3D && assistantOpen && <span className={styles.whaleMarker}>本周</span>}
            <div className={styles.mapCopy}>
              {upcoming[0] && (
                <Link className={styles.deadline} href={upcoming[0].href}>
                  <CalendarClock size={19} aria-hidden="true" />
                  <span>
                    <strong>最近截止</strong>
                    <small>
                      {upcoming[0].label} · {upcoming[0].date.slice(0, 10)}
                    </small>
                  </span>
                </Link>
              )}
              {weak && goalId && (
                <Link
                  className={styles.reef}
                  href={`/practice?${new URLSearchParams({ goal: goalId, topic: weak.topic })}`}
                >
                  <Target size={19} aria-hidden="true" />
                  <span>
                    <strong>{weak.topic}</strong>
                    <small>
                      {weak.correct}/{weak.count} 题答对 · 开始专项
                    </small>
                  </span>
                </Link>
              )}
              {reviewDueCount > 0 && (
                <Link
                  className={styles.review}
                  href={`/practice?${new URLSearchParams({ ...(goalId ? { goal: goalId } : {}), due: "1" })}`}
                >
                  <RotateCcw size={19} aria-hidden="true" />
                  <span>
                    <strong>{reviewDueCount} 道错题待复习</strong>
                    <small>开始复习 →</small>
                  </span>
                </Link>
              )}
            </div>
          </div>
          <div className={styles.mobileMarkers} aria-label="学习与截止入口">
            {upcoming[0] && (
              <Link href={upcoming[0].href}>
                最近截止 · {upcoming[0].label} · {upcoming[0].date.slice(0, 10)}
              </Link>
            )}
            {weak && goalId && (
              <Link href={`/practice?${new URLSearchParams({ goal: goalId, topic: weak.topic })}`}>
                薄弱项 · {weak.topic}
              </Link>
            )}
            {reviewDueCount > 0 && (
              <Link
                href={`/practice?${new URLSearchParams({
                  ...(goalId ? { goal: goalId } : {}),
                  due: "1",
                })}`}
              >
                待复习 · {reviewDueCount}
              </Link>
            )}
          </div>
          <p className="sr-only" role="status">
            {routeDescription}
          </p>
          <ol className={styles.stageList} aria-label="备考阶段">
            {points.map((point) => (
              <li key={point.stage.id}>
                <button
                  type="button"
                  aria-pressed={point.selected}
                  onClick={() => {
                    setSelectedId(
                      point.stageIds.includes(point.stage.id)
                        ? point.stage.id
                        : (point.stageIds[0] ?? point.stage.id),
                    );
                    setShowMergedStages(false);
                  }}
                >
                  <span
                    className={
                      point.complete
                        ? styles.completeDot
                        : point.current
                          ? styles.currentDot
                          : styles.stageDot
                    }
                  />
                  <span className={styles.stageName}>{point.stage.name}</span>
                  <span className={styles.stageProgress}>
                    {point.tasks.filter((task) => task.doneOn).length}/{point.tasks.length}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {active && (
            <div className={styles.taskPanel}>
              <div className={styles.taskHeading}>
                <div>
                  <h3>
                    {activeStageIds.length > 1 && activeChildStage
                      ? `${active.stage.name} · ${activeChildStage.name}`
                      : active.stage.name}
                  </h3>
                  <span>
                    {activeTasks.filter((task) => task.doneOn).length}/{activeTasks.length} 项完成
                  </span>
                </div>
                {view === "editor" && goalId && (
                  <Link href={`/me/preparation?goal=${goalId}&view=roadmap`}>编辑阶段与任务 →</Link>
                )}
                {activeStageIds.length > 1 && (
                  <button
                    type="button"
                    aria-expanded={showMergedStages}
                    onClick={() => setShowMergedStages((value) => !value)}
                  >
                    {showMergedStages
                      ? "收起阶段"
                      : `展开${active.stage.name}（${activeStageIds.length}）`}
                  </button>
                )}
                {activeTasks.length > 2 && view === "home" && (
                  <button type="button" onClick={() => setShowAllTasks((value) => !value)}>
                    {showAllTasks ? "收起" : "查看全部"}
                  </button>
                )}
              </div>
              {showMergedStages && activeStageIds.length > 1 && (
                <ol className={styles.mergedStages} aria-label="合并的后续阶段">
                  {stages
                    .filter((stage) => activeStageIds.includes(stage.id))
                    .map((stage) => {
                      const stageTasks = active.tasks.filter((task) => task.stageId === stage.id);
                      return (
                        <li key={stage.id}>
                          <button
                            type="button"
                            aria-pressed={activeChildStage?.id === stage.id}
                            onClick={() => setSelectedId(stage.id)}
                          >
                            <span>{stage.name}</span>
                            <span>
                              {stageTasks.filter((task) => task.doneOn).length}/{stageTasks.length}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                </ol>
              )}
              {activeTasks.length ? (
                <ul className={styles.tasks} aria-label="阶段任务">
                  {activeTasks
                    .slice(0, view === "home" && !showAllTasks ? 2 : undefined)
                    .map((task) => (
                      <li key={task.id} data-proposal={task.id.startsWith("proposal-")}>
                        <span className={task.doneOn ? styles.check : styles.taskDot}>
                          {task.doneOn ? "✓" : ""}
                        </span>
                        <span className={styles.taskTitle}>{task.title}</span>
                        <span className={styles.taskMeta}>
                          {task.date || "日期待安排"} · {task.minutes} 分钟
                        </span>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className={styles.emptyTask}>这个阶段还没有安排任务。</p>
              )}
            </div>
          )}
          {!!upcoming.length && (
            <ul className={styles.deadlineList}>
              {upcoming.map((event) => (
                <li key={`${event.date}-${event.label}`}>
                  <Link href={event.href}>
                    {event.label} · {event.date.slice(0, 10)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className={styles.emptyVoyage}>
          <span aria-hidden="true">⚓</span>
          <p>先建立备考阶段，航线就会从这里出发。</p>
          {goalId && (
            <Link href={`/me/preparation?goal=${goalId}&view=roadmap`}>制定学习计划 →</Link>
          )}
        </div>
      )}
    </section>
  );
}
