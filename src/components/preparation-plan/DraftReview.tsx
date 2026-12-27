"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from "react";
import { Check, ChevronDown, ListChecks, Pencil, RotateCcw } from "lucide-react";
import {
  planImpact,
  sortPlanDays,
  TASK_MINUTES_MAX,
  type PlanItem,
  type PrepDraft,
  type PrepTask,
} from "@/domain/preparation";
import { formatMonthDay, prettyDay, weekdayLabel } from "./date-selection";
import type { SendResult } from "./types";
import styles from "./plan.module.css";

export interface DraftReviewProps {
  draft: PrepDraft;
  tasks: PrepTask[];
  today: string;
  busy: boolean;
  onSave: (draftId: string, items: PlanItem[]) => Promise<SendResult>;
  onAdopt: (
    draftId: string,
    replace: boolean,
    selected: number[],
    addedCount: number,
  ) => Promise<SendResult>;
  onRegenerate: (draft: PrepDraft) => void;
  onOpenRoadmap: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function DraftReview({
  draft,
  tasks,
  today,
  busy,
  onSave,
  onAdopt,
  onRegenerate,
  onOpenRoadmap,
  onDirtyChange,
}: DraftReviewProps): ReactElement {
  const sideId = useId();
  const sideRef = useRef<HTMLElement | null>(null);
  const [items, setItems] = useState<PlanItem[]>(() => draft.items.map((item) => ({ ...item })));
  const [selected, setSelected] = useState<number[]>(() => draft.items.map((_, index) => index));
  const [replace, setReplace] = useState(false);
  const [openDays, setOpenDays] = useState<string[]>(() => draft.dates.slice(0, 1));
  const [reasonOpen, setReasonOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editMinutes, setEditMinutes] = useState("");
  const [editError, setEditError] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const serverJson = JSON.stringify(draft.items);
  const [syncedServer, setSyncedServer] = useState(serverJson);
  if (syncedServer !== serverJson) {
    setSyncedServer(serverJson);
    if (JSON.stringify(items) !== serverJson) {
      setItems(draft.items.map((item) => ({ ...item })));
      setSelected((previous) => {
        const kept = previous.filter((index) => index < draft.items.length);
        return kept.length ? kept : draft.items.map((_, index) => index);
      });
    }
  }

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedItems = useMemo(
    () => selected.map((index) => items[index]).filter((item): item is PlanItem => !!item),
    [selected, items],
  );
  const impact = useMemo(
    () => planImpact(tasks, { minutes: draft.minutes, items }, selected, replace),
    [tasks, draft.minutes, items, selected, replace],
  );
  const dirty = serverJson !== JSON.stringify(items);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const totalMinutes = items.reduce((sum, item) => sum + item.minutes, 0);
  const selectedDays = new Set(selectedItems.map((item) => item.date)).size;
  const selectedMinutes = selectedItems.reduce((sum, item) => sum + item.minutes, 0);
  const sortedDates = sortPlanDays(draft.dates);
  const allOpen = sortedDates.length > 0 && sortedDates.every((day) => openDays.includes(day));
  const longReason = draft.reason.length > 48;

  function toggleDay(day: string): void {
    setOpenDays((previous) =>
      previous.includes(day) ? previous.filter((item) => item !== day) : [...previous, day],
    );
  }

  function toggleAllDays(): void {
    setOpenDays(allOpen ? [] : [...sortedDates]);
  }

  function toggleAllSelected(): void {
    setSelected(selected.length === items.length ? [] : items.map((_, index) => index));
  }

  function toggleItem(index: number, checked: boolean): void {
    setSelected((previous) => {
      const next = checked
        ? [...new Set([...previous, index])]
        : previous.filter((value) => value !== index);
      return next.sort((a, b) => a - b);
    });
    setActionError("");
  }

  function startEdit(index: number): void {
    const item = items[index];
    if (!item || draft.adopted) return;
    setEditing(index);
    setEditTitle(item.title);
    setEditDate(item.date);
    setEditMinutes(String(item.minutes));
    setEditError("");
    setActionError("");
    setOpenDays((previous) => (previous.includes(item.date) ? previous : [...previous, item.date]));
  }

  function cancelEdit(): void {
    setEditing(null);
    setEditError("");
  }

  function applyEdit(index: number): void {
    const title = editTitle.trim();
    if (!title) {
      setEditError("请输入任务名称。");
      return;
    }
    const minutes = Number(editMinutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > TASK_MINUTES_MAX) {
      setEditError("请输入 1–720 的整数分钟。");
      return;
    }
    if (!draft.dates.includes(editDate)) {
      setEditError("请选择本次计划中的学习日期。");
      return;
    }
    setItems((previous) =>
      previous.map((item, position) =>
        position === index ? { ...item, title, date: editDate, minutes } : item,
      ),
    );
    setOpenDays((previous) => (previous.includes(editDate) ? previous : [...previous, editDate]));
    setEditing(null);
    setEditError("");
    setActionError("");
  }

  function editKeyDown(event: ReactKeyboardEvent<HTMLElement>, index: number): void {
    if (event.key === "Enter") {
      event.preventDefault();
      applyEdit(index);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  }

  async function saveDraft(): Promise<boolean> {
    if (saving || adopting) return false;
    setSaving(true);
    setActionError("");
    const result = await onSave(
      draft.id,
      items.map((item) => ({ ...item })),
    );
    setSaving(false);
    if (!result.ok) {
      setActionError(result.error || "保存草稿失败，请重试。草稿与当前输入仍保留。");
      return false;
    }
    return true;
  }

  async function adoptDraft(): Promise<void> {
    if (adopting || saving) return;
    if (dirty) {
      setActionError("请先保存草稿调整，再采用。");
      return;
    }
    if (impact.error) {
      setActionError(impact.error);
      return;
    }
    setAdopting(true);
    setActionError("");
    const result = await onAdopt(
      draft.id,
      replace,
      [...selected].sort((a, b) => a - b),
      impact.added.length,
    );
    setAdopting(false);
    if (!result.ok) {
      setActionError(result.error || "采用失败，请重试。草稿已保留。");
    }
  }

  function skipToImpact(): void {
    const node = sideRef.current;
    if (!node) return;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    node.focus({ preventScroll: true });
  }

  return (
    <>
      <section className={styles.panel} aria-labelledby={`${sideId}-draft`}>
        <div className={styles.panelHead}>
          <h3 className={styles.draftTitle} id={`${sideId}-draft`}>
            {draft.adopted ? "已采用的草稿" : "草稿，尚未加入计划"}
          </h3>
          <span className={styles.pill}>
            {draft.mode === "mock" ? "模拟计划草稿" : "AI学习建议"}
          </span>
          {draft.adopted && <span className={`${styles.pill} ${styles.okText}`}>已采用</span>}
          {dirty && <span className={`${styles.pill} ${styles.warn}`}>有未保存的调整</span>}
        </div>
        <p className={styles.draftMetaRow}>
          <span>{sortedDates.length} 个学习日</span>
          <span>· {items.length} 项任务</span>
          <span>· 共 {totalMinutes} 分钟</span>
        </p>
        {draft.reason && (
          <>
            <p
              className={`${styles.reasonText}${longReason && !reasonOpen ? ` ${styles.reasonTextClamped}` : ""}`}
            >
              {draft.reason}
            </p>
            {longReason && (
              <button
                type="button"
                className={styles.reasonToggle}
                aria-expanded={reasonOpen}
                onClick={() => setReasonOpen((value) => !value)}
              >
                {reasonOpen ? "收起说明" : "展开说明"}
              </button>
            )}
          </>
        )}
        <div className={styles.actionRow}>
          <button
            type="button"
            className={styles.linkBtn}
            aria-expanded={allOpen}
            onClick={toggleAllDays}
          >
            <ListChecks size={16} strokeWidth={1.8} aria-hidden="true" />
            {allOpen ? "收起全部" : "展开全部"}
          </button>
          {!draft.adopted && (
            <button
              type="button"
              className={`${styles.linkBtn} ${styles.jumpReview}`}
              onClick={skipToImpact}
            >
              核对采用范围
            </button>
          )}
          <span className={styles.grow} />
          {dirty && !draft.adopted && (
            <button
              type="button"
              className={`${styles.btn} ${styles.primary}`}
              disabled={saving || adopting || busy}
              onClick={() => void saveDraft()}
            >
              {saving ? "正在保存…" : "保存草稿调整"}
            </button>
          )}
          {!draft.adopted && (
            <button type="button" className={styles.linkBtn} onClick={toggleAllSelected}>
              {selected.length === items.length && items.length > 0 ? "取消全选" : "全选任务"}
            </button>
          )}
        </div>
        {draft.dates.map((day) => {
          const dayRows = items
            .map((item, index) => ({ item, index }))
            .filter((entry) => entry.item.date === day);
          const dayTotal = dayRows.reduce((sum, entry) => sum + entry.item.minutes, 0);
          const checkedCount = draft.adopted
            ? dayRows.length
            : dayRows.filter((entry) => selectedSet.has(entry.index)).length;
          const open = openDays.includes(day);
          return (
            <div className={styles.dayGroup} key={day}>
              <button
                type="button"
                className={styles.daySummary}
                aria-expanded={open}
                onClick={() => toggleDay(day)}
              >
                <span className={styles.daySummaryTitle}>
                  {formatMonthDay(day)} {weekdayLabel(day)}
                  {day === today && <span className={styles.todayTag}>今天</span>}
                </span>
                <span className={styles.daySummaryMeta}>
                  {checkedCount} / {dayRows.length} 项 · {dayTotal} 分钟
                  <ChevronDown
                    size={16}
                    className={`${styles.chev}${open ? ` ${styles.chevOpen}` : ""}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
              {open && (
                <div className={styles.dayRows}>
                  {dayRows.length === 0 && (
                    <p className={styles.emptyDayRow}>
                      这一天还没有安排任务，请把其他日期的任务改到这一天，或调整后重新生成。
                    </p>
                  )}
                  {dayRows.map(({ item, index }) =>
                    editing === index && !draft.adopted ? (
                      <div className={styles.draftRow} key={index}>
                        <div className={styles.editFields}>
                          <label className={styles.field}>
                            <span>任务名称</span>
                            <input
                              aria-label={`计划任务${index + 1}`}
                              value={editTitle}
                              maxLength={200}
                              autoFocus
                              onChange={(event) => setEditTitle(event.target.value)}
                              onKeyDown={(event) => editKeyDown(event, index)}
                            />
                          </label>
                          <div className={styles.editPair}>
                            <label className={styles.field}>
                              <span>日期</span>
                              <select
                                aria-label={`任务日期${index + 1}`}
                                value={editDate}
                                onChange={(event) => setEditDate(event.target.value)}
                              >
                                {sortedDates.map((option) => (
                                  <option key={option} value={option}>
                                    {formatMonthDay(option)} {weekdayLabel(option)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className={styles.field}>
                              <span>分钟</span>
                              <input
                                aria-label={`任务分钟${index + 1}`}
                                type="number"
                                min={1}
                                max={TASK_MINUTES_MAX}
                                value={editMinutes}
                                onChange={(event) => setEditMinutes(event.target.value)}
                                onKeyDown={(event) => editKeyDown(event, index)}
                              />
                            </label>
                          </div>
                          {editError && (
                            <p className={styles.fieldError} role="alert">
                              {editError}
                            </p>
                          )}
                          <div className={styles.formActions}>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.primary}`}
                              onClick={() => applyEdit(index)}
                            >
                              保存修改
                            </button>
                            <button type="button" className={styles.btn} onClick={cancelEdit}>
                              取消
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.draftRow} key={index}>
                        {draft.adopted ? (
                          <span className={styles.checkLabel}>
                            <Check size={16} aria-hidden="true" />
                            <span className={styles.checkText}>
                              <span>{item.title}</span>
                              <span className={styles.unit}>{item.minutes} 分钟</span>
                            </span>
                          </span>
                        ) : (
                          <>
                            <label className={styles.checkLabel}>
                              <input
                                type="checkbox"
                                aria-label={`采用任务${index + 1}`}
                                checked={selectedSet.has(index)}
                                onChange={(event) => toggleItem(index, event.target.checked)}
                              />
                              <span className={styles.checkText}>
                                <span>{item.title || "（未填写标题）"}</span>
                                <span className={styles.unit}>{item.minutes} 分钟</span>
                              </span>
                            </label>
                            <button
                              type="button"
                              className={styles.iconBtn}
                              aria-label={`编辑草稿任务 ${index + 1}`}
                              onClick={() => startEdit(index)}
                            >
                              <Pencil size={16} strokeWidth={1.8} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
      <section
        className={`${styles.panel} ${styles.side}`}
        id={sideId}
        tabIndex={-1}
        ref={sideRef}
        aria-labelledby={`${sideId}-impact`}
      >
        <div className={styles.panelHead}>
          <h3 className={styles.panelTitle} id={`${sideId}-impact`}>
            {draft.adopted ? "正式任务见备考路线" : "加入我的计划"}
          </h3>
        </div>
        {draft.adopted ? (
          <div className={styles.sideActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.primary} ${styles.grow}`}
              onClick={onOpenRoadmap}
            >
              <Check size={18} strokeWidth={1.8} aria-hidden="true" />
              查看备考路线
            </button>
            <button type="button" className={styles.linkBtn} onClick={() => onRegenerate(draft)}>
              <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
              调整时间并重新生成
            </button>
          </div>
        ) : (
          <>
            <div className={styles.selectedBox}>
              <strong>
                已选 {selectedDays} 天 · {selectedItems.length} 项 · {selectedMinutes} 分钟
              </strong>
              <small>每天不超过 {draft.minutes} 分钟</small>
            </div>
            <label className={styles.replaceLabel}>
              <input
                type="checkbox"
                checked={replace}
                onChange={(event) => {
                  setReplace(event.target.checked);
                  setActionError("");
                }}
              />
              替换所选日期的未完成任务
            </label>
            <p className={styles.helpText}>
              {replace
                ? "保留已完成、已锁定和其他日期的任务。"
                : "默认合并，同日同名的任务会跳过。"}
            </p>
            <p className={styles.counts}>
              新增 {impact.added.length} 项 · 替换 {impact.removed.length} 项 · 跳过{" "}
              {impact.skipped.length} 项
            </p>
            {impact.removed.length > 0 && (
              <div className={`${styles.impactBox} ${styles.impactWarn}`}>
                <strong>将移除</strong>
                <ul className={styles.clip}>
                  {impact.removed.map((task) => (
                    <li className={styles.impactLine} key={task.id}>
                      <span>{prettyDay(task.date, today)}</span>
                      <span>· {task.title}</span>
                      <span className={styles.unit}>· {task.minutes} 分钟</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {impact.protectedRows.length > 0 && (
              <div className={`${styles.impactBox} ${styles.impactOk}`}>
                <strong>继续保留</strong>
                <ul className={styles.clip}>
                  {impact.protectedRows.map((task) => (
                    <li className={styles.impactLine} key={task.id}>
                      <span>{prettyDay(task.date, today)}</span>
                      <span>· {task.title}</span>
                      <span className={styles.unit}>
                        · {task.minutes} 分钟
                        {task.locked ? " · 已锁定" : ""}
                        {task.doneOn ? " · 已完成" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {impact.error && (
              <p className={styles.notice} role="alert">
                {impact.error}
              </p>
            )}
            {actionError && actionError !== impact.error && (
              <p className={styles.notice} role="alert">
                {actionError}
              </p>
            )}
            {dirty && !impact.error && !actionError && (
              <p className={`${styles.notice} ${styles.warn}`} role="status">
                草稿有未保存的修改，请先保存草稿调整，再采用。
              </p>
            )}
            <div className={styles.sideActions}>
              <button
                type="button"
                className={`${styles.btn} ${styles.primary}`}
                disabled={busy || saving || adopting || selected.length === 0 || !!impact.error}
                onClick={() => void adoptDraft()}
              >
                <Check size={18} strokeWidth={1.8} aria-hidden="true" />
                {adopting ? "正在采用…" : "采用并开始"}
              </button>
              <button
                type="button"
                className={styles.linkBtn}
                disabled={saving || adopting}
                onClick={() => onRegenerate(draft)}
              >
                <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
                调整时间并重新生成
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
