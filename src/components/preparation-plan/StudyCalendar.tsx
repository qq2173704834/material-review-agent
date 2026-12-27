"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { DAYS_MAX } from "@/domain/preparation";
import styles from "./plan.module.css";
import {
  ariaDayLabel,
  formatMonthDay,
  isValidMonth,
  monthCells,
  monthKey,
  monthLabel,
  nextDays,
  resolveRange,
  shiftDay,
  summarizeDates,
} from "./date-selection";

const WEEK_HEADERS = ["一", "二", "三", "四", "五", "六", "日"] as const;

function subscribeCoarse(): () => void {
  return () => {};
}
function coarseSnapshot(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

interface DragState {
  base: string[];
  a: string;
  op: "add" | "remove";
  pid: number;
}

interface KeyboardState {
  base: string[];
  a: string;
  op: "add" | "remove";
  end: string;
}

export interface StudyCalendarProps {
  selected: string[];
  today: string;
  busy?: boolean;
  onChange: (dates: string[]) => void;
  onBlockingChange?: (blocked: boolean) => void;
  onErrorChange?: (message: string) => void;
}

function firstEnabledDay(month: string, today: string): string {
  if (month < monthKey(today)) return today;
  if (month === monthKey(today)) return today;
  return `${month}-01`;
}

export function StudyCalendar({
  selected,
  today,
  busy = false,
  onChange,
  onBlockingChange,
  onErrorChange,
}: StudyCalendarProps): ReactElement {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const kbRef = useRef<KeyboardState | null>(null);
  const suppressClickRef = useRef(false);
  const guideId = useId();
  const errorId = useId();
  const todayMonth = monthKey(today);
  const [weekMode, setWeekMode] = useState(() => {
    const thisMonth = today.slice(0, 7);
    if (selected.some((day) => monthKey(day) === thisMonth)) return thisMonth;
    const upcoming = [...selected].sort().find((day) => day >= today);
    return upcoming ? monthKey(upcoming) : thisMonth;
  });
  const month = isValidMonth(weekMode) ? weekMode : todayMonth;
  const [focusDay, setFocusDay] = useState(() => {
    const cells = monthCells(month);
    return cells.some((cell) => cell.day === today) ? today : firstEnabledDay(month, today);
  });
  const [focusTick, setFocusTick] = useState(0);
  const focusTargetRef = useRef<string | null>(null);
  const coarse = useSyncExternalStore(subscribeCoarse, coarseSnapshot, () => false);
  const [rangeMode, setRangeMode] = useState(false);
  const [anchor, setAnchor] = useState("");
  const [rangeOp, setRangeOp] = useState<"add" | "remove">("add");
  const [previewDates, setPreviewDates] = useState<string[] | null>(null);
  const [error, setError] = useState("");

  function requestFocus(day: string): void {
    focusTargetRef.current = day;
    setFocusTick((tick) => tick + 1);
  }

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const displaySet = useMemo(() => new Set(previewDates ?? selected), [previewDates, selected]);
  const cells = useMemo(() => monthCells(month), [month]);

  const tabDay = useMemo(() => {
    if (cells.some((cell) => cell.day === focusDay && cell.day >= today)) return focusDay;
    if (cells.some((cell) => cell.day === today)) return today;
    return firstEnabledDay(month, today);
  }, [cells, focusDay, today, month]);

  useEffect(() => {
    onErrorChange?.(error);
  }, [error, onErrorChange]);

  const blocked = rangeMode || previewDates !== null;
  useEffect(() => {
    onBlockingChange?.(blocked);
  }, [blocked, onBlockingChange]);

  useEffect(() => {
    if (!focusTick) return;
    const target = focusTargetRef.current;
    if (!target) return;
    const node = gridRef.current?.querySelector<HTMLButtonElement>(`button[data-day="${target}"]`);
    if (node && !node.disabled) node.focus({ preventScroll: true });
  }, [focusTick]);

  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key !== "Shift" || !kbRef.current) return;
      const state = kbRef.current;
      kbRef.current = null;
      setPreviewDates(null);
      const result = resolveRange(state.base, state.a, state.end, state.op);
      if (!result.ok) {
        setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
        return;
      }
      setError("");
      onChange(result.dates);
    };
    const onBlur = (): void => {
      if (dragRef.current || kbRef.current) {
        dragRef.current = null;
        kbRef.current = null;
        setPreviewDates(null);
        setError("");
      }
    };
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [onChange]);

  function previewWith(base: string[], a: string, b: string, op: "add" | "remove"): void {
    const result = resolveRange(base, a, b, op);
    if (!result.ok) {
      setPreviewDates(null);
      setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
      return;
    }
    setError("");
    setPreviewDates(result.dates);
  }

  function moveFocus(day: string): void {
    if (day < today) return;
    if (monthKey(day) !== month) setWeekMode(monthKey(day));
    setFocusDay(day);
    requestFocus(day);
  }

  function goMonth(delta: number): void {
    if (busy || previewDates !== null) return;
    const year = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7));
    const total = year * 12 + (m - 1) + delta;
    const nextMonth = `${String(Math.floor(total / 12)).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}`;
    if (nextMonth < todayMonth) return;
    setWeekMode(nextMonth);
    const nextFocus =
      monthKey(focusDay) === nextMonth && focusDay >= today
        ? focusDay
        : firstEnabledDay(nextMonth, today);
    setFocusDay(nextFocus);
    requestFocus(nextFocus);
    if (!rangeMode) setAnchor("");
  }

  function goToday(): void {
    if (busy) return;
    setWeekMode(todayMonth);
    setFocusDay(today);
    requestFocus(today);
  }

  function leaveRange(): void {
    setRangeMode(false);
    setAnchor("");
    setRangeOp("add");
    setPreviewDates(null);
  }

  function selectNextSeven(): void {
    if (busy) return;
    dragRef.current = null;
    kbRef.current = null;
    leaveRange();
    setError("");
    onChange(nextDays(today, 7));
    setWeekMode(todayMonth);
    setFocusDay(today);
    requestFocus(today);
  }

  function clearSelection(): void {
    if (busy) return;
    dragRef.current = null;
    kbRef.current = null;
    leaveRange();
    setError("");
    onChange([]);
  }

  function toggleRange(): void {
    if (busy) return;
    if (rangeMode) {
      leaveRange();
      setError("");
      return;
    }
    dragRef.current = null;
    kbRef.current = null;
    setPreviewDates(null);
    setRangeMode(true);
    setAnchor("");
    setRangeOp("add");
    setError("");
  }

  function dayFromPoint(clientX: number, clientY: number): string | null {
    const element = document.elementFromPoint(clientX, clientY);
    const button = element?.closest<HTMLButtonElement>("button[data-day]");
    if (!button || !gridRef.current?.contains(button) || button.disabled) return null;
    return button.dataset.day ?? null;
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.pointerType === "touch") {
      suppressClickRef.current = false;
      return;
    }
    if (busy || event.button !== 0 || !event.isPrimary) return;
    if (rangeMode || kbRef.current || dragRef.current) return;
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-day]");
    if (!button || button.disabled) return;
    const day = button.dataset.day;
    if (!day) return;
    const base = [...selected];
    dragRef.current = {
      base,
      a: day,
      op: selectedSet.has(day) ? "remove" : "add",
      pid: event.pointerId,
    };
    suppressClickRef.current = false;
    try {
      gridRef.current?.setPointerCapture(event.pointerId);
    } catch {
      /* 捕获失败时仍可完成单击 */
    }
    setFocusDay(day);
    button.focus({ preventScroll: true });
    previewWith(base, day, day, dragRef.current.op);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pid !== event.pointerId) return;
    const hit = dayFromPoint(event.clientX, event.clientY);
    if (!hit) return;
    previewWith(drag.base, drag.a, hit, drag.op);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pid !== event.pointerId) return;
    const hit = dayFromPoint(event.clientX, event.clientY);
    dragRef.current = null;
    suppressClickRef.current = true;
    try {
      if (gridRef.current?.hasPointerCapture(event.pointerId))
        gridRef.current.releasePointerCapture(event.pointerId);
    } catch {
      /* 忽略释放异常 */
    }
    setPreviewDates(null);
    if (!hit) {
      setError("");
      return;
    }
    const result = resolveRange(drag.base, drag.a, hit, drag.op);
    if (!result.ok) {
      setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
      return;
    }
    setError("");
    onChange(result.dates);
    if (hit >= today) {
      if (monthKey(hit) !== month) setWeekMode(monthKey(hit));
      setFocusDay(hit);
      requestFocus(hit);
    }
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pid !== event.pointerId) return;
    dragRef.current = null;
    setPreviewDates(null);
    setError("");
  }

  function handleLostCapture(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pid !== event.pointerId) return;
    dragRef.current = null;
    setPreviewDates(null);
    setError("");
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      const drag = dragRef.current;
      const kb = kbRef.current;
      if (drag || kb || rangeMode || anchor) {
        event.preventDefault();
        const back = drag?.a ?? kb?.a ?? focusDay;
        dragRef.current = null;
        kbRef.current = null;
        setPreviewDates(null);
        setRangeMode(false);
        setAnchor("");
        setRangeOp("add");
        setError("");
        if (back >= today) {
          if (monthKey(back) !== month) setWeekMode(monthKey(back));
          setFocusDay(back);
          requestFocus(back);
        }
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const delta =
      event.key === "ArrowUp"
        ? -7
        : event.key === "ArrowDown"
          ? 7
          : event.key === "ArrowLeft"
            ? -1
            : event.key === "ArrowRight"
              ? 1
              : 0;
    if (!delta) return;
    const button = (event.target as Element).closest<HTMLElement>("button[data-day]");
    if (!button) return;
    const current = button.dataset.day;
    if (!current) return;
    event.preventDefault();
    const next = shiftDay(current, delta);
    if (next < today) return;
    if (rangeMode) {
      moveFocus(next);
      return;
    }
    if (event.shiftKey) {
      if (!kbRef.current) {
        kbRef.current = {
          base: [...selected],
          a: current,
          op: selectedSet.has(current) ? "remove" : "add",
          end: current,
        };
      }
      kbRef.current.end = next;
      moveFocus(next);
      previewWith(kbRef.current.base, kbRef.current.a, next, kbRef.current.op);
      return;
    }
    if (kbRef.current) {
      const state = kbRef.current;
      kbRef.current = null;
      setPreviewDates(null);
      const result = resolveRange(state.base, state.a, state.end, state.op);
      if (result.ok) {
        setError("");
        onChange(result.dates);
      } else setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
    }
    moveFocus(next);
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>): void {
    if (!kbRef.current) return;
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    kbRef.current = null;
    setPreviewDates(null);
    setError("");
  }

  function handleDayClick(event: ReactMouseEvent<HTMLButtonElement>): void {
    const day = event.currentTarget.dataset.day;
    if (!day || busy || day < today) return;
    if (event.detail !== 0 && suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    suppressClickRef.current = false;
    if (kbRef.current) return;
    if (rangeMode) {
      if (!anchor) {
        setAnchor(day);
        setRangeOp(selectedSet.has(day) ? "remove" : "add");
        setError("");
        setFocusDay(day);
        return;
      }
      const result = resolveRange(selected, anchor, day, rangeOp);
      if (!result.ok) {
        setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
        return;
      }
      setError("");
      onChange(result.dates);
      setPreviewDates(null);
      setRangeMode(false);
      setAnchor("");
      setRangeOp("add");
      setFocusDay(day);
      return;
    }
    const result = resolveRange(selected, day, day, selectedSet.has(day) ? "remove" : "add");
    if (!result.ok) {
      setError(`一次最多选 ${DAYS_MAX} 天，已保留原选择。`);
      return;
    }
    setError("");
    onChange(result.dates);
    setFocusDay(day);
  }

  const guide = rangeMode
    ? anchor
      ? `从 ${formatMonthDay(anchor)} ${rangeOp === "add" ? "加选" : "减选"}，请点结束日，可翻月。`
      : "请点开始日。点已选日开始减选，可跨月。"
    : coarse
      ? "点按增减单日，跨月请用「选一段」。"
      : "单击增减一天，拖动增减一段。跨月请用「选一段」。";
  const countText = `${previewDates ? "预览 " : "已选 "}${(previewDates ?? selected).length} 天`;
  const dragging = previewDates !== null;

  return (
    <section className={styles.panel} aria-labelledby={`${guideId}-title`}>
      <div className={styles.panelHead}>
        <h3 className={styles.panelTitle} id={`${guideId}-title`}>
          <CalendarDays size={18} strokeWidth={1.8} aria-hidden="true" />
          可学习日期
        </h3>
        <span className={styles.pill} aria-live="polite">
          {countText}
        </span>
      </div>
      <div className={styles.month}>
        <div className={styles.monthBar}>
          <span className={styles.monthName} aria-live="polite">
            {monthLabel(month)}
          </span>
          <button
            type="button"
            className={styles.todayBtn}
            onClick={goToday}
            disabled={busy || dragging}
            aria-label="回到今天"
          >
            今天
          </button>
          <button
            type="button"
            className={styles.monthBtn}
            onClick={() => goMonth(-1)}
            disabled={busy || dragging || month <= todayMonth}
            aria-label="上个月"
          >
            <ChevronLeft size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.monthBtn}
            onClick={() => goMonth(1)}
            disabled={busy || dragging}
            aria-label="下个月"
          >
            <ChevronRight size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.week} aria-hidden="true">
          {WEEK_HEADERS.map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>
        <div
          ref={gridRef}
          className={styles.grid}
          role="group"
          aria-label="可学习日期，方向键移动，空格选择，Shift 加方向键选一段"
          aria-describedby={`${guideId} ${errorId}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handleLostCapture}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
        >
          {cells.map(({ day, inMonth }, index) => {
            const column = index % 7;
            const on = displaySet.has(day);
            const hasPrev = column > 0 && displaySet.has(shiftDay(day, -1));
            const hasNext = column < 6 && displaySet.has(shiftDay(day, 1));
            const preview = previewDates !== null && on !== selectedSet.has(day);
            const classes = [
              styles.day,
              inMonth ? "" : styles.out,
              anchor === day ? styles.anchor : "",
              preview ? styles.previewDate : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={day}
                type="button"
                className={classes}
                data-day={day}
                data-band={on && (hasPrev || hasNext) ? "on" : undefined}
                style={
                  {
                    "--l": hasPrev ? "0" : "50%",
                    "--r": hasNext ? "0" : "50%",
                  } as CSSProperties
                }
                tabIndex={day === tabDay ? 0 : -1}
                aria-label={ariaDayLabel(day, today)}
                aria-pressed={on}
                aria-current={day === today ? "date" : undefined}
                disabled={busy || day < today}
                onClick={handleDayClick}
              >
                <span>
                  {inMonth
                    ? Number(day.slice(8))
                    : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`}
                </span>
              </button>
            );
          })}
        </div>
        <div className={styles.quick}>
          <button
            type="button"
            className={`${styles.btn} ${styles.quickBtn}`}
            onClick={selectNextSeven}
            disabled={busy}
          >
            未来 7 天
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.quickBtn}`}
            aria-pressed={rangeMode}
            onClick={toggleRange}
            disabled={busy}
          >
            选一段
          </button>
          <button
            type="button"
            className={`${styles.linkBtn} ${styles.clearBtn}`}
            onClick={clearSelection}
            disabled={busy || !selected.length}
          >
            清空
          </button>
        </div>
        <p id={guideId} className={styles.hint} aria-live="polite">
          {guide}
        </p>
        {error ? (
          <p id={errorId} className={styles.errorText} role="alert">
            {error}
          </p>
        ) : (
          <span id={errorId} className={styles.srOnly} aria-live="polite">
            {selected.length ? `已选 ${selected.length} 天` : "还没有选择学习日"}
          </span>
        )}
        <p className={styles.srOnly} aria-live="polite">
          {previewDates ? "" : summarizeDates(selected, today)}
        </p>
      </div>
    </section>
  );
}
