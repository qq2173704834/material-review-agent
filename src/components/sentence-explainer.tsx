"use client";

import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { SENTENCE_DEMO, type SentenceExplanation } from "@/domain/sentence-explanation";
import { FilePicker } from "@/components/file-picker";

const colors: Record<string, string> = {
  主干: "bg-[#D9D0F7] decoration-[#6D4FD8]",
  让步状语从句: "bg-[#FFE3C7] decoration-[#B4570B]",
  定语从句: "bg-[#D6F1EC] decoration-[#0B6E61]",
  宾语从句: "bg-[#DCE7FB] decoration-[#2F6FDE]",
  其他修饰: "bg-[#FBE8F0] decoration-[#C2417A]",
  待分析: "bg-[#EEE9FF] decoration-[#6D4FD8]",
};

export function SentenceExplainer({
  accountId,
  imageOcrAvailable,
}: {
  accountId: string;
  imageOcrAvailable: boolean;
}): ReactElement {
  const [sentence, setSentence] = useState(SENTENCE_DEMO);
  const [explanation, setExplanation] = useState<SentenceExplanation | null>(null);
  const [mode, setMode] = useState<"mock" | "live">("mock");
  const [scriptValid, setScriptValid] = useState(false);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [spatialView, setSpatialView] = useState(false);
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceSubmitted, setPracticeSubmitted] = useState(false);
  const [savedSentences, setSavedSentences] = useState<
    Array<{ sentence: string; savedAt: string }>
  >([]);
  const [recognizedText, setRecognizedText] = useState("");
  const [imageLoading, setImageLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const bookKey = `sentence-book:${accountId}`;

  const words = useMemo(() => sentence.trim().split(/\s+/u), [sentence]);
  const sourceWordRanges = useMemo(
    () =>
      [...sentence.trim().matchAll(/\S+/gu)].map((match) => ({
        start: match.index!,
        end: match.index! + match[0].length,
      })),
    [sentence],
  );
  const activeIds = new Set(explanation?.steps[step]?.componentIds ?? []);
  const tokenRoles = words.map((_, index) =>
    explanation?.components.find((component) => index >= component.start && index <= component.end),
  );
  const recognizedSentences =
    recognizedText
      .match(/[^.!?\n]+[.!?]?/gu)
      ?.map((value) => value.trim())
      .filter(Boolean) ?? [];

  async function readSentenceImage(file?: File): Promise<void> {
    if (!file) return;
    setImageLoading(true);
    setMessage("");
    const form = new FormData();
    form.set("image", file);
    try {
      const response = await fetch("/api/study-image", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "图片识别失败。");
      setRecognizedText(typeof result.text === "string" ? result.text : "");
      setMessage(
        result.text ? "文字已识别，可以修改后选择一句。" : "没有识别到文字，可以手动输入句子。",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "图片识别失败。");
    } finally {
      setImageLoading(false);
    }
  }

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
        {!imageOcrAvailable && (
          <p className="text-sm text-muted-foreground">图片识别暂不可用，可以粘贴句子继续拆解。</p>
        )}
        {imageOcrAvailable && (
          <div className="space-y-3 rounded-2xl border border-dashed p-4">
            <label className="block space-y-2 font-medium" htmlFor="sentence-image">
              从图片识别句子
              <FilePicker
                id="sentence-image"
                accept="image/jpeg,image/png"
                disabled={loading || imageLoading}
                onChange={(event) => {
                  void readSentenceImage(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }}
                className="block min-h-11 w-full"
              />
            </label>
            {imageLoading && (
              <p role="status" className="text-sm">
                正在识别图片…
              </p>
            )}
            {recognizedText && (
              <>
                <label
                  className="block space-y-2 text-sm font-medium"
                  htmlFor="sentence-image-text"
                >
                  识别文字（可修改）
                  <textarea
                    id="sentence-image-text"
                    value={recognizedText}
                    onChange={(event) => setRecognizedText(event.target.value.slice(0, 2600))}
                    maxLength={2600}
                    rows={4}
                    className="w-full rounded-xl border bg-card p-3 font-normal leading-7"
                  />
                </label>
                {recognizedSentences.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">选择要拆解的句子</p>
                    <ul className="space-y-2">
                      {recognizedSentences.map((candidate, index) => {
                        const count = candidate.split(/\s+/u).filter(Boolean).length;
                        return (
                          <li
                            key={`${index}-${candidate}`}
                            className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/60 p-3"
                          >
                            <span lang="en" className="min-w-0 flex-1 text-sm leading-6">
                              {candidate}
                            </span>
                            <button
                              type="button"
                              className="button-secondary min-h-9"
                              disabled={count < 8 || count > 80 || loading}
                              onClick={() => {
                                setSentence(candidate);
                                setExplanation(null);
                                setSaved(false);
                                setMessage("已选中句子，可编辑后开始拆解。");
                              }}
                            >
                              使用这句
                            </button>
                            {(count < 8 || count > 80) && (
                              <span className="text-xs text-muted-foreground">
                                {count} 词，需 8—80 词
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}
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
              {scriptValid && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="句子结构视图">
                  <button
                    type="button"
                    className={
                      spatialView ? "button-secondary min-h-11" : "button-primary min-h-11"
                    }
                    aria-pressed={!spatialView}
                    onClick={() => setSpatialView(false)}
                  >
                    原句
                  </button>
                  <button
                    type="button"
                    className={
                      spatialView ? "button-primary min-h-11" : "button-secondary min-h-11"
                    }
                    aria-pressed={spatialView}
                    onClick={() => setSpatialView(true)}
                  >
                    空间拆解
                  </button>
                </div>
              )}
              {scriptValid && spatialView && (
                <div
                  className="grid gap-3 overflow-hidden rounded-3xl bg-gradient-to-br from-[#eaf5ff] via-[#f4efff] to-[#fff3e5] p-4 sm:p-7"
                  style={{ perspective: "1000px" }}
                  aria-label="句子空间结构"
                >
                  <p className="text-sm text-muted-foreground">选择一个成分，查看对应讲解步骤</p>
                  {explanation.components
                    .slice()
                    .sort((left, right) => left.start - right.start)
                    .map((component, componentIndex) => {
                      const firstWord = sourceWordRanges[component.start];
                      const lastWord = sourceWordRanges[component.end];
                      const componentText =
                        firstWord && lastWord
                          ? sentence.trim().slice(firstWord.start, lastWord.end)
                          : explanation.tokens.slice(component.start, component.end + 1).join(" ");
                      const instruction = explanation.steps.findIndex((item) =>
                        item.componentIds.includes(component.id),
                      );
                      const isActive = activeIds.has(component.id);
                      return (
                        <button
                          type="button"
                          key={component.id}
                          className={
                            "mx-auto grid min-h-16 w-full max-w-3xl gap-1 rounded-2xl border px-4 py-3 text-left shadow-sm transition-transform duration-300 motion-reduce:transition-none sm:grid-cols-[12rem_1fr] sm:items-center " +
                            (colors[component.label]?.split(" ")[0] ?? "bg-slate-100") +
                            (isActive ? " ring-2 ring-violet-600" : " opacity-75")
                          }
                          style={{
                            transform: `translateZ(${(componentIndex % 4) * 16}px) translateX(${componentIndex % 2 ? "2%" : "-2%"})`,
                          }}
                          onClick={() => {
                            if (instruction >= 0) setStep(instruction);
                          }}
                        >
                          <span className="text-xs font-semibold">{component.label}</span>
                          <span lang="en" className="font-serif text-base leading-7 sm:text-lg">
                            {componentText}
                          </span>
                        </button>
                      );
                    })}
                  <button
                    type="button"
                    className="button-secondary mx-auto min-h-11"
                    onClick={() => setSpatialView(false)}
                  >
                    合并回原句
                  </button>
                </div>
              )}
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
