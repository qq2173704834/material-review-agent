"use client";

import { useId, useRef, useState, type FormEvent, type ReactElement } from "react";
import Link from "next/link";
import { ChevronDown, Clock3, LoaderCircle, Sparkles } from "lucide-react";
import { DAILY_MAX, DAILY_MIN, DAYS_MAX, sortPlanDays } from "@/domain/preparation";
import { dailyMinutesError, minutesText as formatDuration, summarizeDates } from "./date-selection";
import { StudyCalendar } from "./StudyCalendar";
import styles from "./plan.module.css";

const PRESETS = [15, 30, 45, 60] as const;

export interface PlanSetupProps {
  goalName: string;
  goalMeta: string;
  today: string;
  dates: string[];
  onDatesChange: (dates: string[]) => void;
  minutesText: string;
  onMinutesTextChange: (value: string) => void;
  preference: string;
  onPreferenceChange: (value: string) => void;
  generating: boolean;
  genError: string;
  onGenerate: () => void;
  onCancelGenerate: () => void;
}

export function PlanSetup({
  goalName,
  goalMeta,
  today,
  dates,
  onDatesChange,
  minutesText,
  onMinutesTextChange,
  preference,
  onPreferenceChange,
  generating,
  genError,
  onGenerate,
  onCancelGenerate,
}: PlanSetupProps): ReactElement {
  const customId = useId();
  const minutesErrorId = useId();
  const preferenceId = useId();
  const reasonId = useId();
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const customRef = useRef<HTMLInputElement | null>(null);
  const [customMode, setCustomMode] = useState(
    () => !PRESETS.some((value) => minutesText.trim() !== "" && Number(minutesText) === value),
  );
  const [blocked, setBlocked] = useState(false);

  const numeric = minutesText.trim() === "" ? null : Number(minutesText);
  const minutesError = dailyMinutesError(numeric);
  const validMinutes = !minutesError && numeric !== null;
  const sortedDates = sortPlanDays(dates);
  const overMax = sortedDates.length > DAYS_MAX;
  const totalMinutes = validMinutes ? sortedDates.length * numeric : 0;
  const blockReason = blocked
    ? "请先完成或取消当前日期选择。"
    : sortedDates.length === 0
      ? "请至少选择 1 个学习日，再生成计划草稿。"
      : overMax
        ? `一次最多选择 ${DAYS_MAX} 个学习日。`
        : minutesError
          ? minutesError
          : "";

  function selectPreset(value: number): void {
    setCustomMode(false);
    onMinutesTextChange(String(value));
  }

  function selectCustom(): void {
    setCustomMode(true);
    requestAnimationFrame(() => {
      customRef.current?.focus();
      customRef.current?.select();
    });
  }

  function jumpToSummary(): void {
    const node = summaryRef.current;
    if (!node) return;
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    node.focus({ preventScroll: true });
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (generating || blockReason) return;
    onGenerate();
  }

  const minutesLabel = validMinutes ? `${numeric} 分钟/天` : "时长待填写";

  return (
    <form className={styles.board} onSubmit={submit} noValidate>
      {sortedDates.map((day) => (
        <input key={day} type="hidden" name="date" value={day} />
      ))}
      <StudyCalendar
        selected={sortedDates}
        today={today}
        busy={generating}
        onChange={onDatesChange}
        onBlockingChange={setBlocked}
      />
      <section className={`${styles.panel} ${styles.side}`} aria-labelledby={`${customId}-title`}>
        <div className={styles.panelHead}>
          <h3 className={styles.panelTitle} id={`${customId}-title`}>
            <Clock3 size={18} strokeWidth={1.8} aria-hidden="true" />
            每天学习多久？
          </h3>
        </div>
        <p className={styles.small}>
          当前目标：{goalName}
          {goalMeta ? ` · ${goalMeta}` : ""}
        </p>
        <div className={styles.presetRow} role="group" aria-label="每天学习时长">
          {PRESETS.map((value) => (
            <button
              key={value}
              type="button"
              className={styles.preset}
              aria-pressed={!customMode && validMinutes && numeric === value}
              onClick={() => selectPreset(value)}
              disabled={generating}
            >
              {value} 分钟
            </button>
          ))}
          <button
            type="button"
            className={styles.preset}
            aria-pressed={customMode}
            onClick={selectCustom}
            disabled={generating}
          >
            自定义
          </button>
        </div>
        {customMode && (
          <>
            <div className={styles.customRow}>
              <label className={styles.srOnly} htmlFor={customId}>
                自定义每天学习分钟
              </label>
              <input
                ref={customRef}
                id={customId}
                className={styles.customInput}
                type="number"
                inputMode="numeric"
                min={DAILY_MIN}
                max={DAILY_MAX}
                step={1}
                value={minutesText}
                disabled={generating}
                aria-invalid={!!minutesError}
                aria-describedby={minutesError ? minutesErrorId : undefined}
                onChange={(event) => onMinutesTextChange(event.target.value)}
              />
              <span>分钟 / 天</span>
            </div>
            {minutesError && (
              <p id={minutesErrorId} className={styles.errorText} role="alert">
                {minutesError}
              </p>
            )}
          </>
        )}
        <details className={styles.extra}>
          <summary>
            补充学习重点（选填）
            <span className={styles.chev} aria-hidden="true">
              <ChevronDown size={18} />
            </span>
          </summary>
          <label className={styles.srOnly} htmlFor={preferenceId}>
            补充学习重点（选填）
          </label>
          <textarea
            id={preferenceId}
            name="preference"
            className={styles.textarea}
            rows={3}
            maxLength={1000}
            value={preference}
            disabled={generating}
            onChange={(event) => onPreferenceChange(event.target.value)}
            placeholder="例如：周末复习错题，重点练听力"
          />
          <p className={styles.small}>会作为计划生成的参考，不会自动修改目标信息。</p>
        </details>
        <div className={styles.summaryBox} ref={summaryRef} tabIndex={-1}>
          <p className={styles.summaryTitle}>
            <Sparkles size={16} strokeWidth={1.8} aria-hidden="true" />
            本次安排
          </p>
          <div className={styles.numbers}>
            <span>
              <strong className={styles.numberValue}>{sortedDates.length}</strong> 天
            </span>
            <span>
              {validMinutes && sortedDates.length > 0
                ? formatDuration(totalMinutes)
                : validMinutes
                  ? "尚未选择日期"
                  : "时长待确认"}
            </span>
          </div>
          <p className={styles.rangeText}>{summarizeDates(sortedDates, today)}</p>
        </div>
        <div className={styles.action}>
          {genError && (
            <div className={styles.genError} role="alert">
              {genError}
            </div>
          )}
          {blockReason && (
            <p id={reasonId} className={styles.reason} role="status">
              {blockReason}
            </p>
          )}
          <div className={`${styles.submitBar} ${styles.tabletBar}`}>
            {!generating && (
              <button
                type="button"
                className={styles.jumpBtn}
                onClick={jumpToSummary}
                aria-label={`查看本次安排：${sortedDates.length} 天，${minutesLabel}`}
              >
                <span>
                  {sortedDates.length} 天 · {validMinutes ? `${numeric} 分钟/天` : "时长待填写"}
                </span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            )}
            {generating && (
              <button type="button" className={styles.cancelBtn} onClick={onCancelGenerate}>
                取消生成
              </button>
            )}
            <button
              type="submit"
              className={`${styles.btn} ${styles.primary} ${styles.generateBtn}`}
              disabled={generating || !!blockReason}
              aria-describedby={blockReason ? reasonId : undefined}
            >
              {generating ? (
                <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={18} strokeWidth={1.8} aria-hidden="true" />
              )}
              {generating ? "正在生成…" : genError ? "重试生成" : "生成计划草稿"}
            </button>
          </div>
          <span className={styles.caption}>先核对草稿，采用后才会加入备考路线。</span>
          <Link className={styles.link} href="/learn#assistant-privacy">
            学习与AI偏好
          </Link>
        </div>
      </section>
    </form>
  );
}
