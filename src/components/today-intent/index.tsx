"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, KeyboardEvent, ReactElement } from "react";
import { Check, Clock3, X } from "lucide-react";
import { buildTodayPlan } from "@/lib/today-plan";
import type { Entry, Plan } from "@/lib/today-plan";
import { parseTodayIntent, shanghaiDateKey } from "@/lib/today-intent";
import type { TodayIntentOk } from "@/lib/today-intent";
import styles from "./today-intent.module.css";

export interface TodayIntentProps {
  entries: Entry[];
  budget: number;
  onBudget: (minutes: number) => void;
  nowIso: string;
}

type StatusTone = "info" | "warning" | "error" | "success";

interface PreviewState {
  id: number;
  text: string;
  nowIsoUsed: string;
  createdRealMs: number;
  scopeKey: string;
  result: TodayIntentOk;
  plan: Plan;
}

type Status =
  | { kind: "none" }
  | { kind: "message"; tone: StatusTone; text: string }
  | {
      kind: "applied";
      minutes: number;
      summary: string;
      entriesKey: string;
      dateKey: string;
    };

interface StatusView {
  tone: StatusTone;
  text: string;
  isAlert: boolean;
}

const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  info: styles.statusInfo ?? "",
  warning: styles.statusWarning ?? "",
  error: styles.statusError ?? "",
  success: styles.statusSuccess ?? "",
};

function fingerprintEntries(entries: Entry[]): string {
  if (!Array.isArray(entries)) return "";
  return entries
    .map((entry) =>
      [
        entry.id,
        entry.title,
        entry.minutes ?? "",
        entry.href,
        entry.reason,
        entry.locked ? "1" : "0",
        entry.kind,
        entry.priority,
      ].join("\u001f"),
    )
    .join("\u001e");
}

function toTimestamp(value: string): number | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function TodayIntent({ entries, budget, onBudget, nowIso }: TodayIntentProps): ReactElement {
  const [query, setQuery] = useState("");
  const [storedPreview, setStoredPreview] = useState<PreviewState | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "none" });
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previewSequenceRef = useRef(0);
  const applyLockRef = useRef<number | null>(null);
  const clockBaseRef = useRef<{ nowMs: number; realMs: number } | null>(null);

  useEffect(() => {
    const parsed = toTimestamp(nowIso);
    clockBaseRef.current = { nowMs: parsed ?? Date.now(), realMs: Date.now() };
  }, [nowIso]);

  const baseId = useId();
  const titleId = `${baseId}-title`;
  const inputId = `${baseId}-input`;
  const hintId = `${baseId}-hint`;
  const feedbackId = `${baseId}-feedback`;
  const confirmReasonId = `${baseId}-confirm-reason`;

  const dateKey = shanghaiDateKey(nowIso);
  const entriesKey = fingerprintEntries(entries);
  const scopeKey = `${dateKey}\u001d${entriesKey}\u001d${String(budget)}`;
  const [knownScope, setKnownScope] = useState(scopeKey);

  // Clear the preview permanently (not only while the scope differs) when the
  // entries, budget or calendar day changes. Adjusting state during render is
  // React's supported pattern for deriving state from changed props.
  if (knownScope !== scopeKey) {
    setKnownScope(scopeKey);
    if (storedPreview !== null) {
      setStoredPreview(null);
      setStatus({
        kind: "message",
        tone: "info",
        text: "任务、预算或日期已变化，旧预览已失效，请重新试排。",
      });
    }
  }

  // A preview is only valid for the same entries, budget and calendar day.
  const activePreview =
    storedPreview !== null && storedPreview.scopeKey === scopeKey ? storedPreview : null;
  const hasStalePreview = storedPreview !== null && activePreview === null;
  const appliedValid =
    status.kind === "applied" &&
    status.entriesKey === entriesKey &&
    status.dateKey === dateKey &&
    budget === status.minutes;

  let statusView: StatusView | null = null;
  if (status.kind === "message") {
    statusView = {
      tone: status.tone,
      text: status.text,
      isAlert: status.tone === "warning" || status.tone === "error",
    };
  } else if (status.kind === "applied") {
    // 成功提示由上方预算区统一呈现“已按 N 分钟试排，仅本次有效”，此处不重复播报。
    statusView = appliedValid
      ? null
      : { tone: "info", text: "任务、预算或日期已变化，请重新试排。", isAlert: false };
  } else if (hasStalePreview) {
    statusView = {
      tone: "info",
      text: "任务、预算或日期已变化，旧预览已失效，请重新试排。",
      isAlert: false,
    };
  }

  const confirmReason = activePreview
    ? (activePreview.plan.warning ??
      (activePreview.plan.selected.length === 0
        ? "当前没有可排入的任务，本次预算暂不能应用。"
        : ""))
    : "";
  const canApply = activePreview !== null && confirmReason === "";
  const hasInputError =
    status.kind === "message" && (status.tone === "error" || status.tone === "warning");
  const describedBy = `${hintId}${hasInputError ? ` ${feedbackId}` : ""}`;

  function effectiveNowIso(): string {
    const propMs = toTimestamp(nowIso);
    if (propMs === null) return nowIso;
    const base = clockBaseRef.current;
    if (base === null) return nowIso;
    const elapsedMs = Math.max(0, Date.now() - base.realMs);
    return new Date(base.nowMs + elapsedMs).toISOString();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const submittedRealMs = Date.now();
    const nowForParse = effectiveNowIso();
    const raw = query.normalize("NFKC").trim();
    const guess = raw.match(/^(?:今晚|今天|现在|我|有|只有|还剩|可以|能|学|学习|大概|约|想学|\s)+(\d{1,3})[。！]?$/u);
    let phrase = /^\d+$/.test(raw) ? raw + "分钟" : raw;
    if (guess && Number(guess[1])>0 && Number(guess[1])<=720) {
      if (!window.confirm("小鲸鱼想确认一下，你是说可以学 " + guess[1] + " 分钟吗？")) { setStoredPreview(null); return; }
      phrase = guess[1]+"分钟";
    }
    const result = parseTodayIntent(phrase, nowForParse);
    applyLockRef.current = null;
    if (result.kind !== "ok") {
      setStoredPreview(null);
      setStatus({
        kind: "message",
        tone: result.kind === "clarify" ? "warning" : "error",
        text: result.message,
      });
      return;
    }
    const nextId = previewSequenceRef.current + 1;
    previewSequenceRef.current = nextId;
    setStoredPreview({
      id: nextId,
      text: phrase,
      nowIsoUsed: nowForParse,
      createdRealMs: submittedRealMs,
      scopeKey,
      result,
      plan: buildTodayPlan(entries, result.minutes),
    });
    setStatus({ kind: "none" });
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    setQuery(event.target.value);
    applyLockRef.current = null;
    if (storedPreview !== null) {
      setStoredPreview(null);
      setStatus({
        kind: "message",
        tone: "info",
        text: "输入已修改，旧预览已失效，请重新试排。",
      });
    } else if (status.kind !== "none") {
      setStatus({ kind: "none" });
    }
  }

  function handleCancel(): void {
    applyLockRef.current = null;
    setStoredPreview(null);
    setQuery("");
    setStatus({
      kind: "message",
      tone: "info",
      text: "已取消本次试排，未修改任务、日期或长期每日预算。",
    });
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== "Escape") return;
    if (activePreview === null && storedPreview === null && query === "") return;
    event.preventDefault();
    handleCancel();
  }

  function handleApply(): void {
    if (!activePreview || !canApply) return;
    if (applyLockRef.current === activePreview.id) return;
    applyLockRef.current = activePreview.id;
    const nowMs = Date.now();
    const elapsedMs = Math.max(0, nowMs - activePreview.createdRealMs);
    let confirmMs = Date.parse(activePreview.nowIsoUsed) + elapsedMs;
    const propMs = toTimestamp(effectiveNowIso());
    if (propMs !== null && propMs > confirmMs) confirmMs = propMs;
    const confirmNowIso = new Date(confirmMs).toISOString();
    const recheck = parseTodayIntent(activePreview.text, confirmNowIso);
    if (recheck.kind !== "ok") {
      setStoredPreview(null);
      setStatus({
        kind: "message",
        tone: "warning",
        text: `按最新时间重新核对后无法应用：${recheck.message}`,
      });
      applyLockRef.current = null;
      return;
    }
    if (recheck.minutes !== activePreview.result.minutes) {
      const nextId = previewSequenceRef.current + 1;
      previewSequenceRef.current = nextId;
      setStoredPreview({
        id: nextId,
        text: activePreview.text,
        nowIsoUsed: confirmNowIso,
        createdRealMs: nowMs,
        scopeKey,
        result: recheck,
        plan: buildTodayPlan(entries, recheck.minutes),
      });
      setStatus({
        kind: "message",
        tone: "info",
        text: `时间已变化：已按最新时间把本次可用时间从 ${activePreview.result.minutes} 分钟重算为 ${recheck.minutes} 分钟，预览已更新，请再次确认后再应用。`,
      });
      applyLockRef.current = null;
      return;
    }
    try {
      onBudget(recheck.minutes);
    } catch {
      setStatus({
        kind: "message",
        tone: "error",
        text: "应用到本次时出现异常，当前预览未改动，请重试。",
      });
      applyLockRef.current = null;
      return;
    }
    setStoredPreview(null);
    setQuery("");
    setStatus({
      kind: "applied",
      minutes: recheck.minutes,
      summary: recheck.summary,
      entriesKey,
      dateKey,
    });
  }

  const firstSelected = activePreview?.plan.selected[0] ?? null;

  return (
    <section className={styles.todayIntent} aria-labelledby={titleId} onKeyDown={handleKeyDown}>
      <div className={styles.head}>
        <h3 className={styles.title} id={titleId}>
          <Clock3 className={styles.titleIcon} size={18} strokeWidth={1.8} aria-hidden="true" />
          一句话试排今晚的学习
        </h3>
        <p className={styles.note}>仅本次有效</p>
      </div>

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <label className={styles.label} htmlFor={inputId}>
          用一句话说说这次能学多久
        </label>
        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.input}
            type="text"
            value={query}
            onChange={handleChange}
            placeholder="今晚只有 20 分钟"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={describedBy}
            aria-invalid={hasInputError || undefined}
          />
          <button type="submit" className={styles.submitButton}>
            <Clock3 size={18} strokeWidth={1.8} aria-hidden="true" />
            试排
          </button>
        </div>
        <p id={hintId} className={styles.hint}>
          例如“今晚只有 20 分钟”，或直接输入 1–720 分钟。
        </p>
      </form>

      {statusView ? (
        <p
          key={statusView.text}
          id={feedbackId}
          className={`${styles.status} ${STATUS_TONE_CLASS[statusView.tone]}`}
          role={statusView.isAlert ? "alert" : "status"}
          aria-live={statusView.isAlert ? "assertive" : "polite"}
        >
          {statusView.text}
        </p>
      ) : null}

      {activePreview ? (
        <div
          key={activePreview.id}
          className={styles.preview}
          role="region"
          aria-label="本次试排预览"
        >
          <p className={styles.previewSummary}>{activePreview.result.summary}</p>
          <dl className={styles.metrics}>
            <div className={styles.metric}>
              <dt>可用时间</dt>
              <dd>{activePreview.result.minutes} 分钟</dd>
            </div>
            <div className={styles.metric}>
              <dt>已排入</dt>
              <dd>{activePreview.plan.total} 分钟</dd>
            </div>
            <div className={styles.metric}>
              <dt>剩余</dt>
              <dd>{Math.max(0, activePreview.result.minutes - activePreview.plan.total)} 分钟</dd>
            </div>
          </dl>

          {activePreview.plan.warning !== null ? (
            <p id={confirmReasonId} className={styles.warning} role="alert">
              {activePreview.plan.warning}
            </p>
          ) : null}

          {activePreview.plan.selected.length > 0 ? (
            <>
              <p className={styles.firstLine}>
                先做：{firstSelected?.title}（{firstSelected?.minutes} 分钟）
              </p>
              <ol className={styles.selectedList} aria-label="已排入的任务">
                {activePreview.plan.selected.map((entry, index) => (
                  <li
                    key={`${entry.id}:${index}`}
                    className={index === 0 ? `${styles.item} ${styles.itemFirst}` : styles.item}
                  >
                    <div className={styles.itemTop}>
                      {index === 0 ? (
                        <span className={styles.firstBadge}>先做</span>
                      ) : (
                        <span className={styles.orderBadge}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      )}
                      <span className={styles.itemTitle}>{entry.title}</span>
                      <span className={styles.itemMinutes}>{entry.minutes} 分钟</span>
                    </div>
                    <p className={styles.itemReason}>{entry.reason}</p>
                  </li>
                ))}
              </ol>
            </>
          ) : null}

          {activePreview.plan.deferred.length > 0 ? (
            <div className={styles.deferredBlock}>
              <h4 className={styles.blockTitle}>
                暂缓安排 · {activePreview.plan.deferred.length} 项
              </h4>
              <ul className={styles.deferredList} aria-label="暂缓的任务">
                {activePreview.plan.deferred.map((entry, index) => (
                  <li key={`${entry.id}:${index}`} className={styles.deferredItem}>
                    <span className={styles.deferredTitle}>{entry.title}</span>
                    <span className={styles.deferredReason}>{entry.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {confirmReason !== "" && activePreview.plan.warning === null ? (
            <p id={confirmReasonId} className={styles.disabledHint}>
              {confirmReason}
            </p>
          ) : null}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.applyButton}
              onClick={handleApply}
              disabled={!canApply}
              aria-describedby={canApply ? undefined : confirmReasonId}
            >
              <Check size={18} strokeWidth={1.8} aria-hidden="true" />
              应用到本次
            </button>
            <button type="button" className={styles.cancelButton} onClick={handleCancel}>
              <X size={18} strokeWidth={1.8} aria-hidden="true" />
              取消
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
