"use client";
import { AssistantMascot } from "./assistant-mascot";
import { LockKeyhole, Route } from "lucide-react";
import Link from "next/link";
import { useState, type ReactElement } from "react";
import type { PlanCard } from "@/domain/agent-plan";
import type { AgentCardState } from "@/domain/agent-result-card";

export function AgentPlanCard({
  card,
  conversationId,
  cardState,
  onAction,
  selectedIndices,
  onSelectionChange,
  validationError = "",
  onConfirmed,
  onRetrySaved,
  onDismissed,
}: {
  card: PlanCard;
  conversationId?: string | null;
  cardState?: AgentCardState;
  onAction?: () => void;
  selectedIndices?: number[];
  onSelectionChange?: (indices: number[]) => void;
  validationError?: string;
  onConfirmed?: () => void | Promise<void>;
  onRetrySaved?: () => void | Promise<void>;
  onDismissed?: () => void;
}): ReactElement {
  const { plan } = card;
  const [localSelected, setLocalSelected] = useState(
    cardState?.selected ?? plan.items.map((_, index) => index),
  );
  const selected = selectedIndices ?? localSelected;
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "dismissed">(
    cardState?.status === "confirmed"
      ? "saved"
      : cardState?.status === "dismissed"
        ? "dismissed"
        : "ready",
  );
  const [error, setError] = useState("");
  async function confirm(): Promise<void> {
    if (status !== "ready" || !selected.length) return;
    setStatus("saving");
    setError("");
    try {
      const response = await fetch("/api/assistant/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...card,
          selected,
          conversationId: conversationId || undefined,
          cardType: "plan",
        }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "保存失败，请重试。");
      setStatus("saved");
      window.dispatchEvent(new CustomEvent("study-assistant:celebrate"));
      onAction?.();
      try {
        await onConfirmed?.();
      } catch {
        setError("计划已保存，重新加载后可查看最新航线。");
      }
    } catch (cause) {
      setStatus("ready");
      setError(cause instanceof Error ? cause.message : "保存失败，请重试。");
    }
  }
  async function dismiss(): Promise<void> {
    if (!conversationId || status !== "ready") {
      setStatus("dismissed");
      onAction?.();
      onDismissed?.();
      return;
    }
    const response = await fetch("/api/assistant/card-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId,
        cardId: plan.id,
        type: "plan",
        state: { status: "dismissed", selected },
        eventType: "dismissed",
        eventText: "暂不采用这份学习计划",
        acknowledgement: "好的，这份计划没有写入日程。",
      }),
    });
    if (!response.ok) throw new Error("状态保存失败。");
    setStatus("dismissed");
    onAction?.();
    onDismissed?.();
  }
  async function retrySaved(): Promise<void> {
    if (!onRetrySaved) return;
    setError("");
    try {
      await onRetrySaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "计划已保存，重新加载后可查看最新航线。");
    }
  }
  return (
    <fieldset
      className="assistant-card mt-3 overflow-hidden rounded-[20px] border"
      aria-label="本周学习计划"
    >
      <header className="assistant-card-head">
        <Route size={20} strokeWidth={1.8} aria-hidden="true" />
        <span>本周学习计划</span>
        <small>可勾选后确认</small>
      </header>
      <div className="assistant-card-body">
        <AssistantMascot
          mood={
            error
              ? "error"
              : status === "saving"
                ? "thinking"
                : status === "saved"
                  ? "complete"
                  : "adjusted"
          }
        />
        {plan.reason && <p>{plan.reason}</p>}
        {plan.items.map((item, index) => (
          <label key={index} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(index)}
              disabled={status !== "ready"}
              onChange={(event) => {
                const checked = event.target.checked;
                const values = checked
                  ? [...selected, index].sort((a, b) => a - b)
                  : selected.filter((value) => value !== index);
                setLocalSelected(values);
                onSelectionChange?.(values);
              }}
            />
            {item.change === "remove"
              ? "－ 移除重复任务"
              : item.change === "update"
                ? "调整"
                : "＋ 新增"}{" "}
            {item.date} ·{" "}
            {item.change === "update" && (
              <>
                {item.previousTitle}（{item.previousMinutes} 分钟） →{" "}
              </>
            )}
            {item.title} · {item.minutes} 分钟
            {item.reason && (
              <span className="assistant-card-reason text-sm text-muted-foreground">
                <LockKeyhole size={15} strokeWidth={1.8} aria-hidden="true" />
                {item.reason}
              </span>
            )}
          </label>
        ))}
        {status === "saved" ? (
          <div className="flex flex-wrap gap-2">
            <Link className="button-secondary" href={`/me/preparation?goal=${plan.goalId}`}>
              已采用，查看或撤销计划
            </Link>
            {error && onRetrySaved && (
              <button
                type="button"
                className="button-secondary min-h-11"
                onClick={() => void retrySaved()}
              >
                重新加载计划
              </button>
            )}
          </div>
        ) : status === "dismissed" ? (
          <p role="status">已跳过这份计划。</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="button-secondary min-h-11"
              disabled={status !== "ready"}
              onClick={() =>
                void dismiss().catch((cause: unknown) =>
                  setError(cause instanceof Error ? cause.message : "状态保存失败。"),
                )
              }
            >
              再想想
            </button>
            <button
              type="button"
              className="button-primary min-h-11"
              disabled={!selected.length || status !== "ready" || !!validationError}
              onClick={() => void confirm()}
            >
              {status === "saving" ? "保存中…" : "确认加入计划"}
            </button>
          </div>
        )}
        {validationError && <p role="alert">{validationError}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </fieldset>
  );
}
