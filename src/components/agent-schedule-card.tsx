"use client";
import { useState, type ReactElement } from "react";
import { CalendarDays } from "lucide-react";
import Link from "next/link";
import type { ScheduleCard } from "@/domain/agent-schedule";
import type { AgentCardState } from "@/domain/agent-result-card";
export function AgentScheduleCard({
  card,
  conversationId,
  cardState,
  onAction,
}: {
  card: ScheduleCard;
  conversationId?: string | null;
  cardState?: AgentCardState;
  onAction?: () => void;
}): ReactElement {
  const [selected, setSelected] = useState(
    cardState?.selected ?? card.schedule.items.map((_, i) => i),
  );
  const [moveTo, setMoveTo] = useState(cardState?.moveTo);
  const [phase, setPhase] = useState<"preview" | "saved" | "undone" | "dismissed">(
    cardState?.status === "confirmed"
      ? "saved"
      : cardState?.status === "undone"
        ? "undone"
        : cardState?.status === "dismissed"
          ? "dismissed"
          : "preview",
  );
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
          body: JSON.stringify(
            undo
              ? {
                  id: card.schedule.id,
                  conversationId: conversationId || undefined,
                  cardType: "schedule",
                }
              : {
                  ...card,
                  selected,
                  moveTo,
                  conversationId: conversationId || undefined,
                  cardType: "schedule",
                },
          ),
        },
      );
      if (!response.ok) throw new Error((await response.json()).error || "保存失败。");
      setPhase(undo ? "undone" : "saved");
      onAction?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "请重试。");
    } finally {
      setBusy(false);
    }
  }
  async function dismiss(): Promise<void> {
    if (conversationId) {
      const response = await fetch("/api/assistant/card-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          cardId: card.schedule.id,
          type: "schedule",
          state: { status: "dismissed", selected },
          eventType: "dismissed",
          eventText: "暂不采用这份日程变更",
          acknowledgement: "好的，这份日程没有写入。",
        }),
      });
      if (!response.ok) throw new Error("状态保存失败。");
    }
    setPhase("dismissed");
    onAction?.();
  }
  return (
    <fieldset className="assistant-card mt-3 overflow-hidden rounded-[20px] border">
      <legend className="sr-only">核对个人日程</legend>
      <header className="assistant-card-head">
        <CalendarDays size={20} strokeWidth={1.8} aria-hidden="true" />
        <span>核对个人日程</span>
        <small>按真实空闲时段确认</small>
      </header>
      <div className="assistant-card-body space-y-2">
        {card.schedule.move && (
          <section aria-label="本周空闲时段" className="rounded-xl bg-violet-50/70 p-3">
            <h3 className="font-medium">
              {card.schedule.items[card.schedule.move.itemIndex]?.title} · 选择改期时间
            </h3>
            <p className="text-sm text-muted-foreground">冲突时段已标出，选择空闲时间后再确认。</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-7">
              {Array.from({ length: 7 }, (_, dayIndex) => {
                const date = new Date(
                  Date.parse(card.schedule.move!.weekStart + "T00:00:00Z") + dayIndex * 86400000,
                )
                  .toISOString()
                  .slice(0, 10);
                const label = new Intl.DateTimeFormat("zh-CN", {
                  weekday: "short",
                  timeZone: "Asia/Shanghai",
                }).format(new Date(date + "T12:00:00+08:00"));
                const slots = card.schedule.move!.slots.filter((slot) =>
                  slot.start.startsWith(date),
                );
                const conflicts = card.schedule.move!.conflicts.filter((slot) =>
                  slot.start.startsWith(date),
                );
                return (
                  <div key={date} className="space-y-1 rounded-lg border bg-white p-2">
                    <h4 className="text-center text-xs font-medium">
                      {label} {date.slice(5)}
                    </h4>
                    {slots.map((slot) => {
                      const active = moveTo?.start === slot.start;
                      const time = slot.start.slice(11);
                      return (
                        <button
                          key={slot.start}
                          type="button"
                          aria-pressed={active}
                          aria-label={`选择 ${date} ${time}`}
                          className={
                            active
                              ? "button-primary min-h-10 w-full px-2 text-xs"
                              : "button-secondary min-h-10 w-full px-2 text-xs"
                          }
                          disabled={busy || phase !== "preview"}
                          onClick={() => setMoveTo({ start: slot.start, end: slot.end })}
                        >
                          {time}
                        </button>
                      );
                    })}
                    {conflicts.map((slot) => (
                      <p
                        key={slot.start}
                        className="assistant-conflict rounded px-1 py-2 text-center text-[11px]"
                      >
                        {slot.start.slice(11)} · 冲突：{slot.title}
                      </p>
                    ))}
                    {!slots.length && !conflicts.length && (
                      <p className="py-2 text-center text-xs text-muted-foreground">无可选时段</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {card.schedule.items.map((item, i) => (
          <div key={item.eventId}>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={selected.includes(i)}
                disabled={busy || phase !== "preview"}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSelected((values) =>
                    checked ? [...values, i] : values.filter((v) => v !== i),
                  );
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
          <div className="flex flex-wrap gap-2">
            <button
              className="button-secondary min-h-11"
              disabled={busy}
              onClick={() =>
                void dismiss().catch((cause: unknown) =>
                  setError(cause instanceof Error ? cause.message : "状态保存失败。"),
                )
              }
            >
              再想想
            </button>
            <button
              className="button-primary min-h-11"
              disabled={busy || !selected.length || (!!card.schedule.move && !moveTo)}
              onClick={() => void apply(false)}
            >
              确认保存日程
            </button>
          </div>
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
          <p role="status">{phase === "undone" ? "已撤销。" : "已跳过这份日程变更。"}</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </fieldset>
  );
}
