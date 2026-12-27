"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, LoaderCircle, Sparkles } from "lucide-react";
import {
  analysisFailure,
  canAnalyze,
  requestAnalysis,
  type AnalysisFact,
  type AnalysisResult,
} from "../../lib/coach-analysis-client";
import { TeachingPermission } from "../teaching-permission";
import styles from "./analysis.module.css";

type Props = { goalId: string; facts: readonly AnalysisFact[]; active: boolean };
type State = { kind: "idle" | "pending" | "cancelled" } | AnalysisResult;
const TIMEOUT_MS = 30000;

export function CoachAnalysis({ goalId, facts, active }: Props): ReactNode {
  if (!active || !canAnalyze(goalId, facts)) return null;
  return <AnalysisPanel key={JSON.stringify([goalId, facts])} goalId={goalId} facts={facts} />;
}

function AnalysisPanel({ goalId, facts }: Omit<Props, "active">): ReactNode {
  const panel = useRef<HTMLElement>(null);
  const current = useRef<AbortController | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });

  useLayoutEffect(() => {
    const dialog = panel.current?.closest("dialog");
    function discard(): void {
      current.current?.abort();
      current.current = null;
    }
    function reset(): void {
      discard();
      setConfirmed(false);
      setState({ kind: "idle" });
    }
    // close() leaves the dialog mounted. Observe removal even on a same-frame reopen.
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.oldValue !== null)) reset();
    });
    if (dialog)
      observer.observe(dialog, {
        attributes: true,
        attributeFilter: ["open"],
        attributeOldValue: true,
      });
    return () => {
      observer.disconnect();
      discard();
    };
  }, []);

  async function analyze(): Promise<void> {
    const dialog = panel.current?.closest("dialog");
    if (current.current || (dialog && !dialog.open)) return;
    const controller = new AbortController();
    current.current = controller;
    setConfirmed(false);
    setState({ kind: "pending" });
    const timeout = window.setTimeout(() => {
      if (current.current !== controller) return;
      current.current = null;
      controller.abort();
      setState(analysisFailure(408));
    }, TIMEOUT_MS);
    controller.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });
    const result = await requestAnalysis(goalId, facts, controller.signal, confirmed);
    window.clearTimeout(timeout);
    if (current.current !== controller) return;
    current.current = null;
    if (!dialog || dialog.open) setState(result);
  }

  function review(index: number): void {
    const id = facts[index]?.id;
    const dialog = panel.current?.closest("dialog");
    if (!dialog || !id) return;
    const target = Array.from(dialog.querySelectorAll<HTMLElement>("[data-coach-fact]")).find(
      (item) => item.dataset.coachFact === id,
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }
  const pending = state.kind === "pending";
  const model = state.kind === "model" ? state : null;
  const message =
    state.kind === "failure"
      ? state.message
      : pending
        ? "正在核对错题依据…"
        : state.kind === "cancelled"
          ? "已取消本次分析。"
          : "根据上面的错题分析可能原因";
  const blocked = state.kind === "failure" && !state.canRetry;
  const status = pending
    ? "正在核对权限与依据…"
    : state.kind === "idle"
      ? "默认不外发"
      : ("status" in state && state.status) || "外发状态未核实 · 未采纳";
  const buttons = model ? model.references : [-1];
  return (
    <section ref={panel} className={styles.panel} aria-label="错题分析">
      <div aria-live="polite" aria-atomic="true">
        <div key={state.kind} className={styles.feedback}>
          <strong className={styles.title}>
            {pending ? (
              <LoaderCircle className={styles.spinner} size={18} aria-hidden />
            ) : model ? (
              <Sparkles size={18} aria-hidden />
            ) : (
              <BookOpen size={18} aria-hidden />
            )}
            {model ? (
              <>
                <span>AI 分析</span>
                {model.preview && <span>（对照内容，未采纳）</span>}
              </>
            ) : (
              "根据练习记录 · 规则观察"
            )}
          </strong>
          {model ? (
            <>
              <div>
                <strong>可能原因</strong>
                <div>{model.reason}</div>
              </div>
              <div className={styles.action}>
                <strong>验证动作</strong>
                <div>{model.action}</div>
              </div>
            </>
          ) : (
            <span className={styles.message}>{message}</span>
          )}
        </div>
      </div>

      <TeachingPermission
        action="coach"
        status={status}
        confirmed={confirmed}
        onChange={setConfirmed}
        locked={pending || !!model || blocked}
      />
      <div className={styles.controls}>
        {buttons.map((index, position) => (
          <button
            key={position}
            type="button"
            className={model || blocked ? styles.reference : pending ? styles.cancel : styles.start}
            onClick={(event) => {
              if (event.detail > 1) return;
              if (model || blocked) {
                review(blocked ? 0 : index);
                return;
              }
              if (pending) {
                current.current?.abort();
                current.current = null;
                setState({ kind: "cancelled" });
                return;
              }
              void analyze();
            }}
          >
            {model || blocked ? (
              <>
                <BookOpen size={18} aria-hidden />
                {blocked ? "回看原记录" : "回看第 " + (index + 1) + " 题"}
              </>
            ) : pending ? (
              "取消"
            ) : (
              <>
                <Sparkles size={18} aria-hidden />
                {state.kind === "failure" ? "重试" : "进一步分析"}
              </>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
