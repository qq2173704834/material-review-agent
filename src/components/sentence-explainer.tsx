"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { TeachingPermission } from "./teaching-permission";
import { consentHeaders, receiptText, teachingReceiptSchema } from "@/lib/teaching-receipt";
import { FilePicker } from "@/components/file-picker";
import {
  SENTENCE_DEMO,
  mockSentenceExplanation,
  sentenceExplanationSchema,
  validateSentenceExplanation,
  type SentenceExplanation,
} from "@/domain/sentence-explanation";
import { linkedQuestion, wordRanges } from "@/lib/sentence-lab";
import { SentenceLab, type LessonMode } from "./sentence-lab/sentence-lab";
import styles from "./sentence/sentence-reader.module.css";

type SentenceComponent = SentenceExplanation["components"][number];
type RolePalette = { paper: string; underline: string; dim: string };
type LayerKind = "main" | "clause" | "modifier";
type LayerGeometry = { depth: string; indent: string; flatIndent: string };
type SentenceStyle = CSSProperties & { [key: `--${string}`]: string };

const ROLE_PALETTES: Record<string, RolePalette> = {
  主干: { paper: "#D9D0F7", underline: "#6D4FD8", dim: "#EDE9FC" },
  让步状语从句: { paper: "#FFE3C7", underline: "#B4570B", dim: "#FFF3E6" },
  定语从句: { paper: "#D6F1EC", underline: "#0B6E61", dim: "#E9F8F5" },
  宾语从句: { paper: "#DCE7FB", underline: "#2F6FDE", dim: "#EEF4FD" },
  其他修饰: { paper: "#FBE8F0", underline: "#C2417A", dim: "#FDF2F6" },
  待分析: { paper: "#EEE9FF", underline: "#6D4FD8", dim: "#F5F2FF" },
};
const FALLBACK_PALETTE: RolePalette = ROLE_PALETTES["待分析"] ?? {
  paper: "#EEE9FF",
  underline: "#6D4FD8",
  dim: "#F5F2FF",
};
const LAYER_GEOMETRY: Record<LayerKind, LayerGeometry> = {
  main: { depth: "24px", indent: "0px", flatIndent: "0px" },
  clause: { depth: "12px", indent: "16px", flatIndent: "8px" },
  modifier: { depth: "0px", indent: "32px", flatIndent: "16px" },
};

function paletteFor(label: string): RolePalette {
  return ROLE_PALETTES[label] ?? FALLBACK_PALETTE;
}

function layerFor(label: string): LayerKind {
  if (label === "主干") return "main";
  if (label === "让步状语从句" || label === "定语从句" || label === "宾语从句") return "clause";
  return "modifier";
}

function usePrefersReducedMotion(): boolean {
  const [isReduced, setIsReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const frame = window.requestAnimationFrame(() => setIsReduced(query.matches));
    const onChange = (): void => setIsReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => {
      window.cancelAnimationFrame(frame);
      query.removeEventListener("change", onChange);
    };
  }, []);
  return isReduced;
}

export function SentenceExplainer({
  accountId,
  imageOcrAvailable,
}: {
  accountId: string;
  imageOcrAvailable: boolean;
}): ReactElement {
  const [sentence, setSentence] = useState(SENTENCE_DEMO);
  const [lesson, setLesson] = useState<LessonMode | null>(null);
  const practiceTrigger = useRef<HTMLButtonElement>(null);
  const teachTrigger = useRef<HTMLButtonElement>(null);
  const analysis = useRef<AbortController | null>(null);
  const [explanation, setExplanation] = useState<SentenceExplanation | null>(null);
  const [mode, setMode] = useState<"mock" | "live" | "preview">("mock");
  const [confirmed, setConfirmed] = useState(false);
  const [processing, setProcessing] = useState("");
  const [scriptValid, setScriptValid] = useState(false);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [spatialView, setSpatialView] = useState(false);
  const [spatialOpen, setSpatialOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPaused, setHasPaused] = useState(false);
  const [practiceAnswer, setPracticeAnswer] = useState("");
  const [practiceSubmitted, setPracticeSubmitted] = useState(false);
  const [savedSentences, setSavedSentences] = useState<
    Array<{ sentence: string; savedAt: string }>
  >([]);
  const [recognizedText, setRecognizedText] = useState("");
  const [imageLoading, setImageLoading] = useState(false);
  const [spatialLayout, setSpatialLayout] = useState({ width: 0, isSingleLine: false });
  const [isSpatialVisible, setIsSpatialVisible] = useState(true);
  const isReducedMotion = usePrefersReducedMotion();
  const playTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef<number | null>(null);
  const spatialBoxRef = useRef<HTMLDivElement | null>(null);
  const sentencePaperRef = useRef<HTMLParagraphElement | null>(null);
  const bookKey = `sentence-book:${accountId}`;

  const trimmedSentence = sentence.trim();
  const words = useMemo(() => trimmedSentence.split(/\s+/u), [trimmedSentence]);
  const sourceWordRanges = useMemo(() => wordRanges(trimmedSentence), [trimmedSentence]);
  const isDemo = sentence === SENTENCE_DEMO;
  const custom = useMemo(
    () => (!isDemo && scriptValid ? linkedQuestion(sentence, explanation) : null),
    [isDemo, scriptValid, sentence, explanation],
  );
  const activeIds = useMemo(
    () => new Set(explanation?.steps[step]?.componentIds ?? []),
    [explanation, step],
  );
  const tokenRoles = useMemo(
    () =>
      words.map((_, index) =>
        explanation?.components.find(
          (component) => index >= component.start && index <= component.end,
        ),
      ),
    [words, explanation],
  );
  const orderedComponents = useMemo(
    () => explanation?.components.slice().sort((left, right) => left.start - right.start) ?? [],
    [explanation],
  );
  const activeComponents = useMemo(
    () => orderedComponents.filter((component) => activeIds.has(component.id)),
    [orderedComponents, activeIds],
  );
  const legendLabels = useMemo(
    () => [...new Set(orderedComponents.map((component) => component.label))],
    [orderedComponents],
  );
  const recognizedSentences =
    recognizedText
      .match(/[^.!?\n]+[.!?]?/gu)
      ?.map((value) => value.trim())
      .filter(Boolean) ?? [];
  const hasPerspective =
    spatialLayout.width >= 760 && spatialLayout.isSingleLine && !isReducedMotion;

  useEffect(
    () => () => {
      analysis.current?.abort();
      if (playTimer.current) clearTimeout(playTimer.current);
      if (revealTimer.current) clearTimeout(revealTimer.current);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
      window.speechSynthesis?.cancel();
    },
    [],
  );
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const stored: unknown = JSON.parse(localStorage.getItem(bookKey) ?? "[]");
        setSavedSentences(Array.isArray(stored) ? (stored as typeof savedSentences) : []);
      } catch {
        localStorage.removeItem(bookKey);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [bookKey]);

  useEffect(() => {
    if (!spatialView || lesson) return;
    const box = spatialBoxRef.current;
    const paper = sentencePaperRef.current;
    if (!box || !paper) return;
    const measure = (): void => {
      const width = box.clientWidth;
      const lineHeight = Number.parseFloat(window.getComputedStyle(paper).lineHeight) || 48;
      const isSingleLine = paper.getBoundingClientRect().height <= lineHeight * 1.5;
      setSpatialLayout((current) =>
        current.width === width && current.isSingleLine === isSingleLine
          ? current
          : { width, isSingleLine },
      );
    };
    const frame = window.requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(box);
    observer?.observe(paper);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [spatialView, explanation, lesson]);

  useEffect(() => {
    if (lesson || !spatialView || typeof IntersectionObserver === "undefined") return;
    const box = spatialBoxRef.current;
    if (!box) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsSpatialVisible(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [spatialView, lesson]);

  function stopPlayback(): void {
    if (playTimer.current) clearTimeout(playTimer.current);
    playTimer.current = null;
    setIsPlaying(false);
  }

  function scheduleNextStep(currentStep: number, totalSteps: number): void {
    playTimer.current = setTimeout(() => {
      const next = currentStep + 1;
      if (next >= totalSteps) {
        playTimer.current = null;
        setIsPlaying(false);
        return;
      }
      setStep(next);
      scheduleNextStep(next, totalSteps);
    }, 3200);
  }

  function startPlayback(fromStart: boolean): void {
    if (!explanation || explanation.steps.length === 0) return;
    stopPlayback();
    const startStep = fromStart ? 0 : step;
    setStep(startStep);
    setIsPlaying(true);
    setHasPaused(false);
    scheduleNextStep(startStep, explanation.steps.length);
  }

  function pausePlayback(): void {
    stopPlayback();
    setHasPaused(true);
  }

  function selectStep(index: number): void {
    stopPlayback();
    setStep(index);
  }

  function openSpatial(): void {
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = null;
    setSpatialView(true);
    if (isReducedMotion || !isSpatialVisible) {
      setSpatialOpen(true);
      return;
    }
    setSpatialOpen(false);
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setSpatialOpen(true);
    });
  }

  function closeSpatial(): void {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (revealTimer.current) clearTimeout(revealTimer.current);
    if (isReducedMotion) {
      setSpatialOpen(false);
      setSpatialView(false);
      return;
    }
    setSpatialOpen(false);
    revealTimer.current = setTimeout(() => {
      revealTimer.current = null;
      setSpatialView(false);
    }, 240);
  }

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

  function changeSource(next: string, isSaved = false): void {
    analysis.current?.abort();
    setConfirmed(false);
    setProcessing("");
    setLoading(false);
    stopPlayback();
    window.speechSynthesis?.cancel();
    setExplanation(null);
    setScriptValid(false);
    setSaved(isSaved);
    setMessage("");
    setSentence(next);
  }

  function startLesson(mode: LessonMode): void {
    if (isPlaying) pausePlayback();
    window.speechSynthesis?.cancel();
    setConfirmed(false);
    setLesson(mode);
  }

  async function analyze(): Promise<void> {
    if (loading || (analysis.current && !analysis.current.signal.aborted)) return;
    setConfirmed(false);
    setProcessing("正在核对权限与句子…");
    const controller = new AbortController();
    analysis.current = controller;
    setLoading(true);
    setMessage("");
    setExplanation(null);
    setScriptValid(false);
    setStep(0);
    stopPlayback();
    setHasPaused(false);
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = null;
    setSpatialView(false);
    setSpatialOpen(false);
    setPracticeOpen(false);
    setPracticeAnswer("");
    setPracticeSubmitted(false);
    try {
      const response = await fetch("/api/learn/sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...consentHeaders("sentence", confirmed) },
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({ sentence }),
      });
      const result: unknown = await response.json();
      if (controller.signal.aborted) return;
      setProcessing("外发状态未核实 · 未采纳");
      if (!response.ok) {
        setMessage(
          response.status === 401
            ? "请先登录。"
            : response.status === 400
              ? "请输入 8—80 个词组成的英文单句。"
              : "拆解暂不可用，请稍后再试。",
        );
        return;
      }
      if (
        !result ||
        typeof result !== "object" ||
        !("explanation" in result) ||
        !("mode" in result) ||
        !("valid" in result)
      )
        return;
      const parsed = sentenceExplanationSchema.safeParse(result.explanation);
      if (!parsed.success || !validateSentenceExplanation(sentence, parsed.data)) {
        setMessage("拆解结构无法对应原句，请检查输入后重试。");
        return;
      }
      const receipt = teachingReceiptSchema.safeParse("receipt" in result ? result.receipt : null);
      const live = result.mode === "live";
      if (typeof result.valid !== "boolean" || (!live && result.mode !== "mock")) return;
      if (receipt.success) {
        const adopted = receipt.data.state === "adopted";
        if (
          live !== adopted ||
          (adopted &&
            (!confirmed ||
              !result.valid ||
              parsed.data.components.some((part) => part.label === "待分析") ||
              !parsed.data.components.some((part) => part.label === "主干") ||
              parsed.data.steps.some((step) => !step.componentIds.length)))
        )
          return;
        setProcessing(receiptText(receipt.data));
        if (!adopted) {
          // A rejected model response must never supply the local teaching script.
          const local = mockSentenceExplanation(sentence);
          const usable = sentence.trim() === SENTENCE_DEMO;
          setMode("mock");
          setExplanation(local);
          setScriptValid(usable);
          setMessage(usable ? "" : "自定义句子的结构与译文待分析，暂时只能查看原句。");
          return;
        }
        setMode("live");
      } else {
        if (confirmed || "receipt" in result || !result.valid) return;
        setProcessing("无外发回执 · 未采纳，仅供对照");
        setMode("preview");
      }
      setExplanation(parsed.data);
      setScriptValid(result.valid);
      setMessage("");
    } catch {
      if (!controller.signal.aborted) {
        setProcessing("外发状态未核实 · 未采纳");
        setMessage("未收到可用结果，请稍后再试。");
      }
    } finally {
      if (analysis.current === controller) {
        analysis.current = null;
        setLoading(false);
      }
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

  function renderSentence(): ReactElement[] {
    const parts: ReactElement[] = [];
    let cursor = 0;
    words.forEach((word, index) => {
      const range = sourceWordRanges[index];
      if (!range) return;
      if (range.start > cursor) {
        parts.push(<span key={`gap-${index}`}>{trimmedSentence.slice(cursor, range.start)}</span>);
      }
      const role = tokenRoles[index];
      const palette = role ? paletteFor(role.label) : null;
      const isActive = scriptValid && !!role && activeIds.has(role.id);
      const wordStyle: SentenceStyle = {};
      if (palette) {
        wordStyle["--underline"] = palette.underline;
        wordStyle.backgroundColor = isActive
          ? palette.paper
          : scriptValid
            ? palette.dim
            : "transparent";
      }
      parts.push(
        <span
          key={`word-${index}-${word}`}
          lang="en"
          className={`${styles.word} ${isActive ? styles.wordActive : ""}`}
          style={wordStyle}
        >
          {trimmedSentence.slice(range.start, range.end)}
        </span>,
      );
      cursor = range.end;
    });
    if (cursor < trimmedSentence.length) {
      parts.push(<span key="gap-tail">{trimmedSentence.slice(cursor)}</span>);
    }
    return parts;
  }

  if (lesson) {
    return (
      <SentenceLab
        key={accountId}
        initial={lesson}
        custom={custom}
        onExit={() => {
          setLesson(null);
          window.requestAnimationFrame(() =>
            (lesson === "teach" ? teachTrigger : practiceTrigger).current?.focus(),
          );
        }}
      />
    );
  }

  return (
    <div className={styles.root}>
      <section className={`${styles.panel} ${styles.inputPanel} ${styles.inputSection}`}>
        {!imageOcrAvailable && (
          <p className={styles.wordCount}>图片识别暂不可用，可以粘贴句子继续拆解。</p>
        )}
        {imageOcrAvailable && (
          <div className={styles.imageBox}>
            <label className={styles.imageLabel} htmlFor="sentence-image">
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
              <p role="status" className={styles.wordCount}>
                正在识别图片…
              </p>
            )}
            {recognizedText && (
              <>
                <label className={styles.imageLabel} htmlFor="sentence-image-text">
                  识别文字（可修改）
                  <textarea
                    id="sentence-image-text"
                    value={recognizedText}
                    onChange={(event) => setRecognizedText(event.target.value.slice(0, 2600))}
                    maxLength={2600}
                    rows={4}
                    className={styles.textarea}
                  />
                </label>
                {recognizedSentences.length > 0 && (
                  <div className={styles.candidates}>
                    <p className={styles.wordCount}>选择要拆解的句子</p>
                    <ul className={styles.candidates}>
                      {recognizedSentences.map((candidate, index) => {
                        const count = candidate.split(/\s+/u).filter(Boolean).length;
                        return (
                          <li key={`${index}-${candidate}`} className={styles.candidateItem}>
                            <span lang="en" className={styles.candidateText}>
                              {candidate}
                            </span>
                            <button
                              type="button"
                              className={styles.candidateAction}
                              disabled={count < 8 || count > 80 || loading}
                              onClick={() => {
                                changeSource(candidate);
                                setMessage("已选中句子，可编辑后开始拆解。");
                              }}
                            >
                              使用这句
                            </button>
                            {(count < 8 || count > 80) && (
                              <span className={styles.wordCount}>{count} 词，需 8—80 词</span>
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
        <label className={styles.imageLabel} htmlFor="sentence-input">
          输入一个英文长句
          <textarea
            id="sentence-input"
            value={sentence}
            onChange={(event) => changeSource(event.target.value)}
            maxLength={1000}
            rows={4}
            className={styles.textarea}
          />
        </label>
        <TeachingPermission
          action="sentence"
          status={processing}
          confirmed={confirmed}
          onChange={setConfirmed}
          locked={loading}
        />
        <div className={styles.inputFooter}>
          <span className={styles.wordCount}>{words.length} 个词 · 支持 8—80 个词</span>
          <button
            type="button"
            className={styles.primaryAction}
            disabled={loading || imageLoading}
            onClick={() => void analyze()}
          >
            {loading ? "正在拆解…" : "开始拆解"}
          </button>
          {loading && (
            <button
              type="button"
              className={styles.toggleButton}
              onClick={() => {
                analysis.current?.abort();
                setLoading(false);
                setProcessing("已取消 · 外发状态未核实，未采纳");
              }}
            >
              取消拆解
            </button>
          )}
          {(isDemo || custom) && (
            <button
              type="button"
              className={styles.toggleButton}
              disabled={loading || imageLoading}
              ref={practiceTrigger}
              onClick={() => startLesson("practice")}
            >
              我先试试
            </button>
          )}
          {isDemo && (
            <button
              type="button"
              className={styles.toggleButton}
              disabled={loading || imageLoading}
              ref={teachTrigger}
              onClick={() => startLesson("teach")}
            >
              教会小鲸鱼
            </button>
          )}
          <span role="status" className={styles.statusText}>
            {message}
          </span>
        </div>
      </section>

      {explanation && (
        <div className={styles.resultColumn}>
          <section className={`${styles.panel} ${styles.paper}`}>
            <p ref={sentencePaperRef} lang="en" className={styles.sentenceText}>
              {renderSentence()}
            </p>
            {scriptValid && activeComponents.length > 0 && (
              <div className={styles.activeLabels} aria-live="polite">
                <span>当前成分</span>
                {activeComponents.map((component) => {
                  const palette = paletteFor(component.label);
                  return (
                    <span key={component.id} className={styles.activeLabel}>
                      <span
                        aria-hidden="true"
                        className={styles.legendSwatch}
                        style={{ backgroundColor: palette.paper }}
                      />
                      {component.label}
                    </span>
                  );
                })}
              </div>
            )}
            {scriptValid && (
              <div className={styles.toolbar}>
                <div className={styles.stepRow} aria-label="讲解步骤">
                  {explanation.steps.map((item, index) => (
                    <button
                      type="button"
                      key={item.title}
                      aria-label={`跳到第 ${index + 1} 步：${item.title}`}
                      aria-current={step === index ? "step" : undefined}
                      className={`${styles.stepButton} ${step === index ? styles.stepButtonActive : ""}`}
                      onClick={() => selectStep(index)}
                    >
                      {index + 1}
                    </button>
                  ))}
                  <span className={styles.modeTag}>
                    {mode === "preview" ? "结构对照" : mode === "mock" ? "本地模板" : "AI 拆解"}
                  </span>
                </div>
                <div className={styles.toolRow} role="group" aria-label="句子结构视图">
                  <button
                    type="button"
                    className={`${styles.toggleButton} ${!spatialView ? styles.toggleActive : ""}`}
                    aria-pressed={!spatialView}
                    onClick={closeSpatial}
                  >
                    原句
                  </button>
                  <button
                    type="button"
                    className={`${styles.toggleButton} ${spatialView ? styles.toggleActive : ""}`}
                    aria-pressed={spatialView}
                    onClick={openSpatial}
                  >
                    空间拆解
                  </button>
                  <button type="button" className={styles.toolButton} onClick={speak}>
                    <Volume2 size={18} strokeWidth={1.8} aria-hidden="true" />
                    朗读这一步
                  </button>
                  <button
                    type="button"
                    className={styles.toolButton}
                    onClick={() => {
                      if (isPlaying) pausePlayback();
                      else startPlayback(hasPaused);
                    }}
                  >
                    {isPlaying ? (
                      <Pause size={18} strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Play size={18} strokeWidth={1.8} aria-hidden="true" />
                    )}
                    {isPlaying ? "暂停" : hasPaused ? "继续播放" : "从头播放"}
                  </button>
                  <button
                    type="button"
                    className={styles.toolButton}
                    onClick={() => startPlayback(true)}
                  >
                    <RotateCcw size={18} strokeWidth={1.8} aria-hidden="true" />
                    重新播放
                  </button>
                  <button
                    type="button"
                    className={styles.toolButton}
                    disabled={step === 0}
                    onClick={() => selectStep(Math.max(0, step - 1))}
                  >
                    上一步
                  </button>
                  <button
                    type="button"
                    className={styles.toolButton}
                    disabled={step + 1 >= explanation.steps.length}
                    onClick={() => selectStep(Math.min(explanation.steps.length - 1, step + 1))}
                  >
                    下一步
                  </button>
                </div>
              </div>
            )}
            {scriptValid && spatialView && (
              <div
                ref={spatialBoxRef}
                className={`${styles.book} ${spatialOpen ? styles.bookOpen : ""} ${
                  isReducedMotion || !isSpatialVisible ? styles.bookInstant : ""
                }`}
                style={hasPerspective ? { perspective: "1000px" } : undefined}
                aria-label="句子空间结构"
              >
                <p className={styles.bookHint}>选择一张纸条，查看对应讲解步骤</p>
                <div className={styles.bookStage}>
                  {orderedComponents.map((component: SentenceComponent) => {
                    const firstWord = sourceWordRanges[component.start];
                    const lastWord = sourceWordRanges[component.end];
                    const componentText =
                      firstWord && lastWord
                        ? trimmedSentence.slice(firstWord.start, lastWord.end)
                        : explanation.tokens.slice(component.start, component.end + 1).join(" ");
                    const instruction = explanation.steps.findIndex((item) =>
                      item.componentIds.includes(component.id),
                    );
                    const isActive = activeIds.has(component.id);
                    const palette = paletteFor(component.label);
                    const layer = layerFor(component.label);
                    const geometry = LAYER_GEOMETRY[layer];
                    const modifiedRange =
                      component.modifies !== undefined
                        ? sourceWordRanges[component.modifies]
                        : undefined;
                    const modifiedWord = modifiedRange
                      ? trimmedSentence.slice(modifiedRange.start, modifiedRange.end)
                      : undefined;
                    const stripStyle: SentenceStyle = {
                      "--paper": palette.paper,
                      "--depth": hasPerspective ? geometry.depth : "0px",
                      "--indent": hasPerspective ? geometry.indent : geometry.flatIndent,
                    };
                    return (
                      <button
                        type="button"
                        key={component.id}
                        data-layer={layer}
                        data-has-modifier={modifiedWord ? "true" : "false"}
                        className={`${styles.strip} ${isActive ? styles.stripActive : ""}`}
                        aria-pressed={isActive}
                        style={stripStyle}
                        onClick={() => {
                          if (instruction >= 0) selectStep(instruction);
                        }}
                      >
                        <span className={styles.stripLabel}>
                          <span className={styles.stripName}>{component.label}</span>
                          {modifiedWord && (
                            <span className={styles.stripModifier}>
                              修饰 <span lang="en">{modifiedWord}</span>
                            </span>
                          )}
                        </span>
                        <span lang="en" className={styles.stripText}>
                          {componentText}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {spatialOpen && (
                  <button type="button" className={styles.mergeButton} onClick={closeSpatial}>
                    合并回原句
                  </button>
                )}
              </div>
            )}
            <div className={styles.legend}>
              {legendLabels.map((label) => (
                <span key={label} className={styles.legendItem}>
                  <span
                    aria-hidden="true"
                    className={styles.legendSwatch}
                    style={{ backgroundColor: paletteFor(label).paper }}
                  />
                  {label}
                </span>
              ))}
            </div>
          </section>

          {scriptValid && (
            <section className={styles.explanationPanel}>
              <div className={styles.explanationHeader}>
                <h2 className={styles.explanationTitle}>
                  第 {step + 1} 步 · {explanation.steps[step]?.title}
                </h2>
                <span className={styles.stepCount}>
                  {step + 1} / {explanation.steps.length}
                </span>
              </div>
              <p className={styles.narration}>{explanation.steps[step]?.narration}</p>
            </section>
          )}

          <section className={styles.panel}>
            <h2 className={styles.sectionHeading}>整句译文</h2>
            <p className={styles.translationText}>{explanation.translation}</p>
          </section>

          <section className={styles.panel}>
            <h2 className={styles.sectionHeading}>拆完之后</h2>
            <div className={styles.toolRow}>
              <button
                type="button"
                className={styles.toggleButton}
                disabled={!scriptValid}
                onClick={() => {
                  setPracticeOpen((open) => !open);
                  setPracticeSubmitted(false);
                }}
              >
                用这个句型练一道翻译
              </button>
              <button
                type="button"
                className={styles.primaryAction}
                disabled={!explanation || saved}
                onClick={saveSentence}
              >
                {saved ? "已收进句子本" : "收进我的句子本"}
              </button>
            </div>
            {practiceOpen && (
              <div className={styles.answerBox}>
                <p className={styles.translationText}>将译文译回英文，完成后再对照原句。</p>
                <p className={styles.referenceLine}>{explanation.translation}</p>
                <label className={styles.answerLabel} htmlFor="sentence-translation-answer">
                  你的翻译
                  <textarea
                    id="sentence-translation-answer"
                    value={practiceAnswer}
                    onChange={(event) => setPracticeAnswer(event.target.value)}
                    rows={3}
                    className={styles.answerTextarea}
                  />
                </label>
                <button
                  type="button"
                  className={styles.primaryAction}
                  disabled={!practiceAnswer.trim()}
                  onClick={() => setPracticeSubmitted(true)}
                >
                  查看对照
                </button>
                {practiceSubmitted && (
                  <p role="status" className={styles.referenceLine}>
                    参考句：{sentence}
                  </p>
                )}
              </div>
            )}
            {mode === "mock" && (
              <p className={styles.mockNote}>
                本地示例可分步查看。自定义句子需要本次授权，并在学习页开启 AI 生成。
              </p>
            )}
          </section>
        </div>
      )}
      {savedSentences.length > 0 && (
        <div className={styles.resultColumn}>
          <section className={styles.panel}>
            <h2 className={styles.sectionHeading}>我的句子本</h2>
            <ul className={styles.bookList}>
              {savedSentences.map((item) => (
                <li key={item.sentence}>
                  <button
                    type="button"
                    className={styles.bookItem}
                    onClick={() => {
                      changeSource(item.sentence, true);
                      setMessage("已载入句子，请重新拆解。");
                    }}
                  >
                    {item.sentence}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
