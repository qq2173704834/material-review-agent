"use client";
import { useState, type ReactElement } from "react";
import Link from "next/link";
import type { ScheduleCard } from "@/domain/agent-schedule";
export function AgentScheduleCard({ card }: { card: ScheduleCard }): ReactElement {
  const [selected, setSelected] = useState(card.schedule.items.map((_, i) => i));
  const [phase, setPhase] = useState<"preview" | "saved" | "undone">("preview");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function apply(undo: boolean): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api/assistant/confirm?kind=" + (undo ? "undo-schedule" : "schedule"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(undo ? { id: card.schedule.id } : { ...card, selected }),
        },
      );
      if (!response.ok) throw new Error((await response.json()).error || "保存失败。");
      setPhase(undo ? "undone" : "saved");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="mt-3 space-y-2 rounded-xl border p-3">
      <legend>核对个人日程</legend>
      {card.schedule.items.map((item, i) => (
        <div key={item.eventId}>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(i)}
              disabled={busy || phase !== "preview"}
              onChange={(e) => {
                const checked = e.target.checked;
                setSelected((values) => (checked ? [...values, i] : values.filter((v) => v !== i)));
              }}
            />
            <span>
              {item.previousTitle ? "改期" : "新增"} · {item.title}
              <br />
              {[item.start, item.end].filter(Boolean).join(" 至 ") || "时间待定"}
            </span>
          </label>
          <details>
            <summary>查看依据</summary>
            <p>{item.quote}</p>
            <p>{item.warning}</p>
          </details>
        </div>
      ))}
      {phase === "preview" ? (
        <button
          className="button-primary min-h-11"
          disabled={busy || !selected.length}
          onClick={() => void apply(false)}
        >
          确认保存日程
        </button>
      ) : phase === "saved" ? (
        <div>
          <Link className="button-secondary" href="/me/schedule">
            查看我的日程
          </Link>
          <button
            className="button-secondary min-h-11"
            disabled={busy}
            onClick={() => void apply(true)}
          >
            撤销本次变更
          </button>
        </div>
      ) : (
        <p role="status">已撤销。</p>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
