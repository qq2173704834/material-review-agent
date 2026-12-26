"use client";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { useState, type ReactElement } from "react";
import type { AgentCardState, PracticeCard } from "@/domain/agent-result-card";
import { ContentFeedback } from "@/components/content-feedback";
import { ListeningPlayer } from "./listening-player";

type SavedAnswer = NonNullable<AgentCardState["answers"]>[string];

export function AgentPracticeCard({
  card,
  cardState,
  conversationId,
  onAction,
}: {
  card: PracticeCard;
  cardState?: AgentCardState;
  conversationId?: string | null;
  onAction?: () => void;
}): ReactElement {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, SavedAnswer>>(cardState?.answers ?? {});
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const item = card.items[index]!;
  const saved = answers[item.id];
  const answeredCount = Object.keys(answers).length;

  async function submit(response: string[]): Promise<void> {
    if (busy || !response.some((value) => value.trim())) {
      setError("请先选择或填写答案。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/api/practice?action=answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: card.sessionId,
          itemId: item.id,
          response,
          conversationId: conversationId || undefined,
        }),
      });
      const value = await result.json();
      if (!result.ok) throw new Error(value.error || "提交失败，请重试。");
      const answer: SavedAnswer = {
        response,
        expected: value.item.answers,
        correct: value.grade.correct,
        reason: value.grade.reason,
        evidence: value.grade.evidence,
      };
      setAnswers((previous) => ({ ...previous, [item.id]: answer }));
      setDraft(response[0] ?? "");
      onAction?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function chooseOption(option: string, checked: boolean): void {
    if (saved || busy) return;
    if (item.kind === "多选") {
      setDraft((current) => {
        const selected = current ? current.split("\u0000") : [];
        return (
          checked ? [...selected, option] : selected.filter((value) => value !== option)
        ).join("\u0000");
      });
      return;
    }
    void submit([option]);
  }

  const selected = draft ? draft.split("\u0000") : [];
  return (
    <section
      aria-label="原文练习题"
      className="assistant-card mt-3 overflow-hidden rounded-[20px] border bg-white"
    >
      <header className="assistant-card-head">
        <ListChecks size={20} strokeWidth={1.8} aria-hidden="true" />
        <span>原文练习题</span>
        <small>{card.mode === "mock" ? "资料练习" : "AI 生成"}</small>
      </header>
      <div className="assistant-card-body space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">
            {card.mode === "mock" ? "资料练习" : "AI 生成"}
          </span>
          <span className="rounded-full bg-violet-50 px-2.5 py-1 text-muted-foreground">
            依据：{item.topic}
          </span>
          <span className="ml-auto text-muted-foreground">
            {answeredCount} / {card.items.length} 已完成
          </span>
        </div>
        {item.audioScript && <ListeningPlayer script={item.audioScript} revealed={!!saved} />}
        <p className="text-xs text-muted-foreground">
          {item.kind} · 第 {index + 1} / {card.items.length} 题
        </p>
        <h3 className="text-base font-semibold leading-7">{item.stem}</h3>
        {item.options.length ? (
          <div className="space-y-2">
            {item.options.map((option, optionIndex) => {
              const optionKey = String.fromCharCode(65 + optionIndex);
              const isSelected = selected.includes(option);
              const isCorrect = saved?.expected.includes(option) ?? false;
              const isWrongChoice = saved?.response.includes(option) && !isCorrect;
              return (
                <label
                  key={option}
                  className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm ${
                    saved && isCorrect
                      ? "border-emerald-600 bg-emerald-50"
                      : saved && isWrongChoice
                        ? "border-rose-500 bg-rose-50"
                        : isSelected
                          ? "border-violet-500 bg-violet-50"
                          : "border-border"
                  }`}
                >
                  <input
                    type={item.kind === "多选" ? "checkbox" : "radio"}
                    name={`agent-practice-${item.id}`}
                    checked={saved ? saved.response.includes(option) : isSelected}
                    disabled={!!saved || busy}
                    onChange={(event) => chooseOption(option, event.target.checked)}
                  />
                  <span className="font-mono text-xs">{optionKey}</span>
                  <span>{option}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <label className="block space-y-1 text-sm">
            我的答案
            <input
              className="min-h-11 w-full rounded-lg border px-3"
              value={saved?.response[0] ?? draft}
              disabled={!!saved || busy}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
        )}
        {!saved && (item.kind === "多选" || !item.options.length) && (
          <button
            type="button"
            className="button-primary min-h-11"
            disabled={busy || !draft}
            onClick={() => void submit(item.kind === "多选" ? selected : [draft])}
          >
            {busy ? "判分中…" : "检查答案"}
          </button>
        )}
        {saved && (
          <div
            className={`space-y-2 rounded-xl p-3 text-sm ${saved.correct ? "bg-emerald-50" : "bg-rose-50"}`}
          >
            <p className="font-semibold">
              {saved.correct ? "答对了" : `再看一下 · 参考答案：${saved.expected.join("、")}`}
            </p>
            <p>{saved.reason}</p>
            <blockquote className="border-l-2 border-violet-400 pl-3 text-muted-foreground">
              {saved.evidence}
            </blockquote>
            <div className="flex flex-wrap gap-3">
              <Link className="underline" href={`/learn/${item.resourceId}#learning-content`}>
                查看资料原文
              </Link>
              <ContentFeedback
                id={item.resourceId}
                label="报告题目问题"
                answer={item.stem}
                citations={[
                  {
                    id: item.resourceId,
                    version: item.version,
                    title: item.topic,
                    url: `/learn/${item.resourceId}`,
                    quote: saved.evidence,
                    scope: "站内原创资料",
                    checkedAt: "",
                  },
                ]}
              />
            </div>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {card.items.length > 1 && (
          <div className="flex justify-between gap-2 border-t pt-3">
            <button
              type="button"
              className="button-secondary min-h-11"
              disabled={index === 0 || busy}
              onClick={() => setIndex((value) => value - 1)}
            >
              上一题
            </button>
            <button
              type="button"
              className="button-secondary min-h-11"
              disabled={index + 1 === card.items.length || busy}
              onClick={() => {
                setIndex((value) => value + 1);
                setDraft("");
                setError("");
              }}
            >
              下一题
            </button>
          </div>
        )}
        {answeredCount === card.items.length && (
          <p role="status" className="text-sm font-medium text-emerald-700">
            这组题已完成。
          </p>
        )}
      </div>
    </section>
  );
}
