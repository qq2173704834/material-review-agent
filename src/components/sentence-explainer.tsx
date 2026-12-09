"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { SENTENCE_DEMO, type SentenceExplanation } from "@/domain/sentence-explanation";

const colors: Record<string, string> = {
  主干: "bg-[#D9D0F7] decoration-[#6D4FD8]",
  让步状语从句: "bg-[#FFE3C7] decoration-[#B4570B]",
  定语从句: "bg-[#D6F1EC] decoration-[#0B6E61]",
  宾语从句: "bg-[#DCE7FB] decoration-[#2F6FDE]",
  其他修饰: "bg-[#FBE8F0] decoration-[#C2417A]",
  待分析: "bg-[#EEE9FF] decoration-[#6D4FD8]",
};

export function SentenceExplainer({ accountId }: { accountId: string }): ReactElement {
  const [sentence, setSentence] = useState(SENTENCE_DEMO);
  const [explanation, setExplanation] = useState<SentenceExplanation | null>(null);
  const [mode, setMode] = useState<"mock" | "live">("mock");
  const [scriptValid, setScriptValid] = useState(false);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceSubmitted, setPracticeSubmitted] = useState(false);
  const [savedSentences, setSavedSentences] = useState<
    Array<{ sentence: string; savedAt: string }>
  >([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const bookKey = `sentence-book:${accountId}`;

  const words = useMemo(() => sentence.trim().split(/\s+/u), [sentence]);
  const activeIds = new Set(explanation?.steps[step]?.componentIds ?? []);
  const tokenRoles = words.map((_, index) =>
    explanation?.components.find((component) => index >= component.start && index <= component.end),
  );

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      window.speechSynthesis?.cancel();
    },
    [],
  );
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        setSavedSentences(JSON.parse(localStorage.getItem(bookKey) ?? "[]"));
      } catch {
        localStorage.removeItem(bookKey);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [bookKey]);

  async function analyze(): Promise<void> {
    setLoading(true);
    setMessage("");
    setExplanation(null);
    setStep(0);
    setPracticeOpen(false);
    setPracticeAnswer("");
    setPracticeSubmitted(false);
    try {
      const response = await fetch("/api/learn/sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "拆解失败，请重试。");
      setExplanation(result.explanation as SentenceExplanation);
      setMode(result.mode);
      setScriptValid(result.valid === true);
      setMessage(result.warning ?? (result.mode === "mock" ? "模拟示例" : "拆解完成"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "拆解失败，请重试。");
    } finally {
      setLoading(false);
    }
  }

  function speak(): void {
    const narration = explanation?.steps[step]?.narration;
    if (!narration || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(narration);
    utterance.lang = "zh-CN";
    window.speechSynthesis.speak(utterance);
  }

  function play(): void {
    if (!explanation) return;
    if (timer.current) clearInterval(timer.current);
    setStep(0);
    timer.current = setInterval(() => {
      setStep((current) => {
        if (current + 1 >= explanation.steps.length) {
          if (timer.current) clearInterval(timer.current);
          timer.current = null;
          return current;
        }
        return current + 1;
      });
    }, 3200);
  }

  function saveSentence(): void {
    if (!explanation) return;
    const prior = savedSentences;
    const next = prior.some((item) => item.sentence === sentence)
      ? prior
      : [{ sentence, savedAt: new Date().toISOString() }, ...prior].slice(0, 100);
    localStorage.setItem(bookKey, JSON.stringify(next));
    setSavedSentences(next);
    setSaved(true);
    setMessage("已收进本机句子本");
  }

  return (
    <div className="space-y-5">
      <section className="surface space-y-4 rounded-3xl p-5 sm:p-8">
        <label className="block space-y-2 font-medium" htmlFor="sentence-input">
          输入一个英文长句
          <textarea
            id="sentence-input"
            value={sentence}
            onChange={(event) => setSentence(event.target.value)}
            maxLength={1000}
            rows={4}
            className="w-full rounded-xl border bg-card p-3 font-normal leading-7"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {words.length} 个词 · 支持 8—80 个词
          </span>
          <button
            type="button"
            className="button-primary"
            disabled={loading}
            onClick={() => void analyze()}
          >
            {loading ? "正在拆解…" : "开始拆解"}
          </button>
          <span role="status" className="text-sm text-muted-foreground">
            {message}
          </span>
        </div>
      </section>

      {explanation && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <main className="space-y-5">
            <section className="surface space-y-5 rounded-3xl p-5 sm:p-8">
              {scriptValid && (
                <div className="flex flex-wrap gap-2" aria-label="讲解步骤">
                  {explanation.steps.map((item, index) => (
                    <button
                      type="button"
                      key={item.title}
                      aria-label={`跳到第 ${index + 1} 步：${item.title}`}
                      aria-current={step === index ? "step" : undefined}
                      onClick={() => setStep(index)}
                      className={`min-h-9 min-w-9 rounded-full px-3 text-sm ${step === index ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                    >
                      {index + 1}
                    </button>
                  ))}
                  <span className="ml-auto self-center text-xs text-muted-foreground">
                    {mode === "mock" ? "模拟示例" : "AI 拆解"}
                  </span>
                </div>
              )}
              <p lang="en" className="font-serif text-xl leading-[2.1] sm:text-2xl">
                {words.map((word, index) => {
                  const role = tokenRoles[index];
                  const active = scriptValid && !!role && activeIds.has(role.id);
                  return (
                    <span
                      key={`${index}-${word}`}
                      className={`mr-1 inline-block max-w-full rounded-md px-0.5 [overflow-wrap:anywhere] transition-colors duration-200 motion-reduce:transition-none ${active ? `${colors[role.label]} underline decoration-2 underline-offset-4` : "opacity-45"}`}
                    >
                      {word}
                    </span>
                  );
                })}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                {[...new Set(explanation.components.map((component) => component.label))].map(
                  (label) => (
                    <span key={label} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={`h-3 w-3 rounded-sm ${colors[label]?.split(" ")[0]}`}
                      />
                      {label}
                    </span>
                  ),
                )}
              </div>
            </section>
            {scriptValid && (
              <section className="rounded-3xl bg-[#1F1B3A] p-5 text-white sm:p-6">
                <h2 className="font-semibold text-[#C9BFF2]">
                  第 {step + 1} 步 · {explanation.steps[step]?.title}
                </h2>
                <p className="my-3 text-base leading-8">{explanation.steps[step]?.narration}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="button-secondary" onClick={speak}>
                    朗读这一步
                  </button>
                  <button type="button" className="button-secondary" onClick={play}>
                    从头播放
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={step === 0}
                    onClick={() => setStep((value) => Math.max(0, value - 1))}
                  >
                    上一步
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={step + 1 >= explanation.steps.length}
                    onClick={() =>
                      setStep((value) => Math.min(explanation.steps.length - 1, value + 1))
                    }
                  >
                    下一步
                  </button>
                </div>
              </section>
            )}
            <section className="surface rounded-2xl p-5">
              <h2 className="font-semibold">整句译文</h2>
              <p className="mt-2 leading-7">{explanation.translation}</p>
            </section>
          </main>
          <aside className="surface h-fit space-y-3 rounded-2xl p-5">
            <h2 className="font-semibold">拆完之后</h2>
            <button
              type="button"
              className="button-secondary w-full"
              disabled={!scriptValid}
              onClick={() => {
                setPracticeOpen((open) => !open);
                setPracticeSubmitted(false);
              }}
            >
              用这个句型练一道翻译
            </button>
            {practiceOpen && (
              <div className="space-y-3 rounded-xl border p-3">
                <p className="text-sm leading-6">将译文译回英文，完成后再对照原句。</p>
                <p className="rounded-lg bg-muted p-3 text-sm leading-6">
                  {explanation.translation}
                </p>
                <label className="block text-sm" htmlFor="sentence-translation-answer">
                  你的翻译
                  <textarea
                    id="sentence-translation-answer"
                    value={practiceAnswer}
                    onChange={(event) => setPracticeAnswer(event.target.value)}
                    rows={3}
                    className="mt-2 w-full rounded-lg border bg-card p-2"
                  />
                </label>
                <button
                  type="button"
                  className="button-primary w-full"
                  disabled={!practiceAnswer.trim()}
                  onClick={() => setPracticeSubmitted(true)}
                >
                  查看对照
                </button>
                {practiceSubmitted && (
                  <p role="status" className="text-sm leading-6">
                    参考句：{sentence}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              className="button-secondary w-full"
              disabled={!explanation || saved}
              onClick={saveSentence}
            >
              {saved ? "已收进句子本" : "收进我的句子本"}
            </button>
            {mode === "mock" && (
              <p className="text-sm text-muted-foreground">
                模拟模式展示分步交互示例。连接模型后可分析自定义句子。
              </p>
            )}
          </aside>
        </div>
      )}
      {savedSentences.length > 0 && (
        <section className="surface space-y-3 rounded-2xl p-5">
          <h2 className="font-semibold">我的句子本</h2>
          <ul className="space-y-2">
            {savedSentences.map((item) => (
              <li key={item.sentence}>
                <button
                  type="button"
                  className="w-full rounded-xl border p-3 text-left text-sm leading-6 hover:bg-muted"
                  onClick={() => {
                    setSentence(item.sentence);
                    setExplanation(null);
                    setSaved(true);
                    setMessage("已载入句子，请重新拆解。");
                  }}
                >
                  {item.sentence}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
