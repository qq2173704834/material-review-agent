"use client";
import { AssistantMascot } from "./assistant-mascot";
import Link from "next/link";
import { useState, type ReactElement } from "react";
import type { PlanCard } from "@/domain/agent-plan";

export function AgentPlanCard({ card }: { card: PlanCard }): ReactElement {
  const { plan } = card;
  const [selected, setSelected] = useState(plan.items.map((_, index) => index));
  const [status, setStatus] = useState<"ready" | "saving" | "saved">("ready");
  const [error, setError] = useState("");
  async function confirm(): Promise<void> {
    if (status !== "ready" || !selected.length) return;
    setStatus("saving");
    setError("");
    try {
      const response = await fetch("/api/assistant/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...card, selected }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "保存失败，请重试。");
      setStatus("saved");
    } catch (cause) {
      setStatus("ready");
      setError(cause instanceof Error ? cause.message : "保存失败，请重试。");
    }
  }
  return (
    <fieldset className="mt-3 rounded-xl border bg-card p-3">
      <legend>本周学习计划</legend>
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
              setSelected((values) =>
                checked ? [...values, index] : values.filter((value) => value !== index),
              );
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
        </label>
      ))}
      {status === "saved" ? (
        <Link className="button-secondary" href={`/me/preparation?goal=${plan.goalId}`}>
          已采用，查看或撤销计划
        </Link>
      ) : (
        <button
          type="button"
          className="button-primary min-h-11"
          disabled={!selected.length || status === "saving"}
          onClick={() => void confirm()}
        >
          {status === "saving" ? "保存中…" : "确认加入计划"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
