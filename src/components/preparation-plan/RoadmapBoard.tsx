"use client";

import { useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Lock,
  MoreHorizontal,
  Pencil,
  Route,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { PrepDraft, PrepStage, PrepTask } from "@/domain/preparation";
import { prettyDay } from "./date-selection";
import type { SendCommand } from "./types";
import styles from "./plan.module.css";

export interface RoadmapBoardProps {
  goalId: string;
  today: string;
  stages: PrepStage[];
  tasks: PrepTask[];
  activeStageId: string;
  resources: { id: string; version: number }[];
  busy: boolean;
  notice: string;
  pendingDraft: PrepDraft | null;
  voyage?: ReactNode;
  focusTaskId: string;
  onFocusHandled: () => void;
  onChangeStage: (id: string) => void;
  onOpenPlan: () => void;
  onOpenDraft: (id: string) => void;
  onEditTask: (task: PrepTask) => void;
  send: SendCommand;
}

export function RoadmapBoard({
  goalId,
  today,
  stages,
  tasks,
  activeStageId,
  resources,
  busy,
  notice,
  pendingDraft,
  voyage,
  focusTaskId,
  onFocusHandled,
  onChangeStage,
  onOpenPlan,
  onOpenDraft,
  onEditTask,
  send,
}: RoadmapBoardProps): ReactElement {
  const baseId = useId();
  const boardRef = useRef<HTMLDivElement | null>(null);
  const nextHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(["已逾期", "今天"]));

  const activeStage = stages.find((stage) => stage.id === activeStageId) ?? stages[0];
  const stageTasks = activeStage ? tasks.filter((task) => task.stageId === activeStage.id) : tasks;
  const sorted = stageTasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => (a.task.date || "z").localeCompare(b.task.date || "z") || a.index - b.index)
    .map((entry) => entry.task);
  const doneTasks = sorted.filter((task) => task.doneOn);
  const pending = sorted.filter((task) => !task.doneOn);
  const nextTask =
    pending.find((task) => task.date === today) ??
    pending.find((task) => task.date > today) ??
    pending.filter((task) => task.date && task.date < today).at(-1) ??
    pending[0];

  const duplicateOrdinal = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const task of sorted) {
    const key = `${task.date}\u0000${task.title}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  for (const task of sorted) {
    const key = `${task.date}\u0000${task.title}`;
    if ((counts.get(key) ?? 0) > 1) {
      const ordinal = (seen.get(key) ?? 0) + 1;
      seen.set(key, ordinal);
      duplicateOrdinal.set(task.id, ordinal);
    }
  }

  useEffect(() => {
    if (!focusTaskId) return;
    const node =
      nextTask?.id === focusTaskId
        ? nextHeadingRef.current
        : boardRef.current?.querySelector<HTMLElement>(`[data-task-id="${focusTaskId}"]`);
    if (node) {
      const reduce =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      node.focus({ preventScroll: true });
    }
    onFocusHandled();
  }, [focusTaskId, nextTask, onFocusHandled]);

  useEffect(() => {
    if (!menuId) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Element | null;
      if (!target?.closest("[data-menu-root]")) setMenuId(null);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      const id = menuId;
      setMenuId(null);
      document
        .querySelector<HTMLButtonElement>(`button[data-more-id="${id}"]`)
        ?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuId]);

  if (!tasks.length && !stages.length) {
    return (
      <div ref={boardRef}>
        <div className={styles.titleRow}>
          <h2 className={styles.roadmapTitle}>我的学习计划</h2>
        </div>
        <section className={styles.emptyPanel} aria-labelledby={`${baseId}-empty`}>
          <h3 id={`${baseId}-empty`}>{pendingDraft ? "还有一份草稿待核对" : "还没有学习计划"}</h3>
          <p>
            {pendingDraft
              ? "采用后，第一项任务就会出现在这里。"
              : "选好学习日期和每天的时长，先看草稿，再决定是否采用。"}
          </p>
          {pendingDraft ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.primary}`}
              onClick={() => onOpenDraft(pendingDraft.id)}
            >
              <Check size={18} strokeWidth={1.8} aria-hidden="true" />
              继续核对草稿
            </button>
          ) : (
            <button
              type="button"
              className={`${styles.btn} ${styles.primary}`}
              onClick={onOpenPlan}
            >
              <ArrowRight size={18} strokeWidth={1.8} aria-hidden="true" />
              制定学习计划
            </button>
          )}
        </section>
      </div>
    );
  }

  const nextLabel = nextTask
    ? nextTask.date === today
      ? "今天先做什么"
      : !nextTask.date
        ? "待安排日期"
        : nextTask.date < today
          ? "需要补做"
          : sorted.some((task) => task.date === today && task.doneOn)
            ? "今天已完成 · 下一项"
            : "今天没有任务 · 下一项"
    : "";
  const groupDefs: { title: string; list: PrepTask[] }[] = [
    { title: "已逾期", list: pending.filter((task) => task.date && task.date < today) },
    { title: "今天", list: pending.filter((task) => task.date === today) },
    { title: "接下来", list: pending.filter((task) => task.date > today) },
    { title: "未排期", list: pending.filter((task) => !task.date) },
    { title: "已完成", list: [...doneTasks].reverse() },
  ];

  async function toggleDone(task: PrepTask): Promise<void> {
    if (busy) return;
    if (!task.doneOn) setOpenGroups((previous) => new Set(previous).add("已完成"));
    await send(
      { action: "task", task: { ...task, doneOn: task.doneOn ? "" : today } },
      { successMessage: task.doneOn ? "已撤销完成。" : "已记录完成。" },
    );
  }

  async function toggleLock(task: PrepTask): Promise<void> {
    setMenuId(null);
    await send(
      { action: "task", task: { ...task, locked: !task.locked } },
      { successMessage: task.locked ? "已解除锁定。" : "已锁定安排。" },
    );
  }

  async function removeTask(task: PrepTask): Promise<void> {
    setMenuId(null);
    if (!window.confirm(`删除任务“${task.title}”及对应学习记录？`)) return;
    await send({ action: "removeTask", id: task.id }, { successMessage: "任务已删除。" });
  }

  function renderRow(task: PrepTask, primary: boolean): ReactElement {
    const overdue = !!task.date && task.date < today && !task.doneOn;
    const ordinal = duplicateOrdinal.get(task.id);
    const resource = task.resourceId
      ? resources.find((item) => item.id === task.resourceId)
      : undefined;
    const versionChanged =
      !!task.resourceId &&
      !!task.resourceVersion &&
      !!resource &&
      resource.version !== task.resourceVersion;
    const missingResource = !!task.resourceId && !resource;
    const menuOpen = menuId === task.id;
    return (
      <div key={task.id} className={styles.taskRow} data-task-id={task.id} tabIndex={-1}>
        <div className={styles.taskMain}>
          <span className={styles.taskTitle}>{task.title}</span>
          <span className={styles.taskMeta}>
            {overdue && (
              <>
                <span className={styles.overdue}>已逾期</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{prettyDay(task.date, today)}</span>
            {ordinal && <span>· 当日第 {ordinal} 项</span>}
            <span>· {task.minutes} 分钟</span>
            {task.locked && (
              <span className={styles.lockTag}>
                <Lock size={12} aria-hidden="true" />
                已锁定
              </span>
            )}
            {task.doneOn && <span>· {prettyDay(task.doneOn, today)} 已完成</span>}
            {task.actualMinutes != null && <span>· 实际 {task.actualMinutes} 分钟</span>}
            {versionChanged && <span className={styles.noteWarn}>· 资料有更新，可查看新版</span>}
            {missingResource && (
              <span className={styles.noteMuted}>· 关联资料已不可用，可编辑替换</span>
            )}
          </span>
        </div>
        <div className={styles.taskActions}>
          <button
            type="button"
            className={`${styles.recordBtn}${primary ? ` ${styles.primary}` : ""}`}
            disabled={busy}
            aria-label={`${task.doneOn ? "撤销完成" : "记录完成"}：${task.title}`}
            onClick={() => void toggleDone(task)}
          >
            {task.doneOn ? (
              <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Check size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
            {task.doneOn ? "撤销完成" : "记录完成"}
          </button>
          <div className={styles.menuWrap} data-menu-root>
            <button
              type="button"
              className={styles.iconBtn}
              data-more-id={task.id}
              aria-label={`更多操作：${task.title}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuId(menuOpen ? null : task.id)}
            >
              <MoreHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className={styles.menu} role="menu" aria-label={`任务操作：${task.title}`}>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setMenuId(null);
                    onEditTask(task);
                  }}
                >
                  <Pencil size={16} strokeWidth={1.8} aria-hidden="true" />
                  编辑任务
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  disabled={busy}
                  onClick={() => void toggleLock(task)}
                >
                  <Lock size={16} strokeWidth={1.8} aria-hidden="true" />
                  {task.locked ? "解除锁定" : "锁定安排"}
                </button>
                {task.resourceId && (
                  <Link
                    role="menuitem"
                    className={styles.menuItem}
                    href={`/learn/${task.resourceId}?from=prep&goal=${goalId}&stage=${task.stageId}`}
                    onClick={() => setMenuId(null)}
                  >
                    <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
                    查看资料
                  </Link>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.menuItem} ${styles.danger}`}
                  disabled={busy}
                  onClick={() => void removeTask(task)}
                >
                  <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                  删除任务
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const doneCount = doneTasks.length;

  return (
    <div ref={boardRef} className={styles.roadmapBoard}>
      <div className={styles.titleRow}>
        <h2 className={styles.roadmapTitle}>我的学习计划</h2>
        <button type="button" className={styles.adjustBtn} onClick={onOpenPlan}>
          <Sparkles size={16} strokeWidth={1.8} aria-hidden="true" />
          调整计划
        </button>
      </div>
      {notice && (
        <p className={`${styles.notice} ${styles.noticeOk}`} role="status">
          {notice}
        </p>
      )}
      {voyage}
      <section
        className={`${styles.panel} ${styles.roadmapPanel}`}
        aria-labelledby={`${baseId}-route`}
      >
        <div className={styles.routeTop}>
          <h3 className={styles.routeTitle} id={`${baseId}-route`}>
            <Route size={18} strokeWidth={1.8} aria-hidden="true" />
            备考阶段
          </h3>
          <span className={styles.routeCount}>
            已完成 {doneCount} / {sorted.length} 项
          </span>
        </div>
        {stages.length > 0 && (
          <div className={styles.stageRow} role="group" aria-label="选择备考阶段">
            {stages.map((stage) => (
              <button
                key={stage.id}
                type="button"
                className={styles.stageBtn}
                aria-pressed={activeStage?.id === stage.id}
                onClick={() => onChangeStage(stage.id)}
              >
                {stage.name}
              </button>
            ))}
          </div>
        )}
        <progress
          className={styles.progressBar}
          value={doneCount}
          max={Math.max(sorted.length, 1)}
          aria-label="阶段完成进度"
        />
        {nextTask ? (
          <div className={styles.nextBox}>
            <h3 className={styles.nextLabel} id="nexttask" tabIndex={-1} ref={nextHeadingRef}>
              {nextLabel}
            </h3>
            <div className={styles.nextTask}>{renderRow(nextTask, true)}</div>
          </div>
        ) : (
          <div>
            <p className={styles.emptyRoute} id="nexttask" tabIndex={-1}>
              {sorted.length ? "这一阶段已全部完成。" : "这个阶段还没有任务。"}
            </p>
            {!sorted.length && (
              <button
                type="button"
                className={`${styles.btn} ${styles.primary} ${styles.nextStageLink}`}
                onClick={onOpenPlan}
              >
                <Sparkles size={16} strokeWidth={1.8} aria-hidden="true" />
                制定学习计划
              </button>
            )}
          </div>
        )}
        {groupDefs.map(({ title, list }) => {
          const rest = list.filter((task) => task !== nextTask);
          if (!rest.length) return null;
          const open = openGroups.has(title);
          return (
            <details
              key={title}
              className={styles.group}
              open={open}
              onToggle={(event) => {
                const nextOpen = event.currentTarget.open;
                setOpenGroups((previous) => {
                  if (previous.has(title) === nextOpen) return previous;
                  const updated = new Set(previous);
                  if (nextOpen) updated.add(title);
                  else updated.delete(title);
                  return updated;
                });
              }}
            >
              <summary>
                <strong>
                  {title}
                  {nextTask && list.includes(nextTask) ? " · 其余" : ""}
                </strong>
                <small>{rest.length} 项</small>
                <span className={styles.chev} aria-hidden="true">
                  <ChevronDown size={18} />
                </span>
              </summary>
              <div className={styles.groupRows}>
                {rest.map((task) => (
                  <div key={task.id}>{renderRow(task, false)}</div>
                ))}
              </div>
            </details>
          );
        })}
      </section>
    </div>
  );
}
