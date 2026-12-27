"use client";

import { ArrowLeft, ArrowRight, BookOpen, Check, Info, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";

import {
  GENERAL_ASSESSMENT_DISCLAIMER,
  GENERAL_ASSESSMENT_QUESTION_COUNT,
  GENERAL_ASSESSMENT_SAMPLE_LABEL,
  type GeneralAssessmentError,
  type GeneralAssessmentGoalContext,
  type GeneralAssessmentQuestion,
  type GeneralAssessmentResult,
} from "@/lib/partner-assessment-general";
import styles from "./partner-assessment.module.css";

type GeneralStage = "loading" | "questions" | "done" | "error";

interface StartResponse {
  sessionId: string;
  mode: "mock" | "live";
  sampleLabel: string;
  goal: GeneralAssessmentGoalContext;
  questions: GeneralAssessmentQuestion[];
}

export interface GeneralQuickAssessmentProps {
  goalId: string;
  goalTitle: string;
  onComplete: (result: GeneralAssessmentResult) => void;
  onSkip: () => void;
}

const OPTION_LETTERS = "ABCDEFGH";

function readableResponse(response: string[]): string {
  return response.length ? response.join(" / ") : "未作答";
}

export function GeneralQuickAssessment({
  goalId,
  goalTitle,
  onComplete,
  onSkip,
}: GeneralQuickAssessmentProps): ReactElement {
  const [stage, setStage] = useState<GeneralStage>("loading");
  const [session, setSession] = useState<StartResponse | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [responses, setResponses] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<GeneralAssessmentResult | null>(null);
  const [error, setError] = useState<GeneralAssessmentError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selfDescription, setSelfDescription] = useState("");
  const [savedSelfDescription, setSavedSelfDescription] = useState("");
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const submitGuardRef = useRef(false);

  const requestAssessment = useCallback(
    async (seq: number, signal: AbortSignal): Promise<void> => {
      try {
        const response = await fetch("/api/partner/quick-assessment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start", goalId }),
          signal,
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (seq !== requestSeq.current || signal.aborted) return;
        if (
          !response.ok ||
          typeof payload !== "object" ||
          payload === null ||
          !("questions" in payload)
        ) {
          const failure = payload as Partial<GeneralAssessmentError> & { error?: string };
          setError({
            code: (failure.code as GeneralAssessmentError["code"]) ?? "error",
            message: failure.error ?? "暂时无法准备摸底题，请稍后重试。",
            suggestedSubjects: failure.suggestedSubjects,
            retryable: failure.retryable,
          });
          setStage("error");
          return;
        }
        setSession(payload as StartResponse);
        setStage("questions");
      } catch {
        if (seq !== requestSeq.current || signal.aborted) return;
        setError({
          code: "error",
          message: "暂时无法连接服务，请检查网络后重试，或先写下自我描述。",
          retryable: true,
        });
        setStage("error");
      }
    },
    [goalId],
  );

  const startAssessment = useCallback(async (): Promise<void> => {
    const seq = ++requestSeq.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    submitGuardRef.current = false;
    setStage("loading");
    setError(null);
    setResult(null);
    setQuestionIndex(0);
    setResponses({});
    setSession(null);
    await requestAssessment(seq, controller.signal);
  }, [requestAssessment]);

  useEffect(() => {
    // 首次渲染即为 loading，挂载后只在异步回调中更新状态。
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeq.current;
    void requestAssessment(seq, controller.signal);
    return () => {
      requestSeq.current += 1;
      abortRef.current?.abort();
    };
  }, [requestAssessment]);

  async function submitAssessment(): Promise<void> {
    if (!session || submitGuardRef.current) return;
    submitGuardRef.current = true;
    setIsSubmitting(true);
    setError(null);
    const seq = ++requestSeq.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await fetch("/api/partner/quick-assessment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "grade",
          goalId,
          sessionId: session.sessionId,
          answers: session.questions.map((question) => ({
            questionId: question.id,
            response: responses[question.id] ?? [],
          })),
        }),
        signal: controller.signal,
        cache: "no-store",
      });
      const payload: unknown = await response.json();
      if (seq !== requestSeq.current || controller.signal.aborted) return;
      if (!response.ok || typeof payload !== "object" || payload === null || !("result" in payload)) {
        const failure = payload as Partial<GeneralAssessmentError> & { error?: string };
        setError({
          code: (failure.code as GeneralAssessmentError["code"]) ?? "error",
          message: failure.error ?? "判分暂时失败，请重试。",
          retryable: failure.code !== "session_expired",
        });
        setStage("error");
        return;
      }
      const graded = payload.result as GeneralAssessmentResult;
      setResult(graded);
      setStage("done");
      onComplete(graded);
    } catch {
      if (seq !== requestSeq.current || controller.signal.aborted) return;
      setError({
        code: "error",
        message: "判分请求没有送达服务，请重试。你的作答仍保留在本页。",
        retryable: true,
      });
      setStage("error");
    } finally {
      submitGuardRef.current = false;
      setIsSubmitting(false);
    }
  }

  function selectSingle(questionId: string, option: string): void {
    setResponses((previous) => ({ ...previous, [questionId]: [option] }));
  }

  function toggleMultiple(questionId: string, option: string): void {
    setResponses((previous) => {
      const current = previous[questionId] ?? [];
      const next = current.includes(option)
        ? current.filter((value) => value !== option)
        : [...current, option];
      return { ...previous, [questionId]: next };
    });
  }

  function setFill(questionId: string, value: string): void {
    setResponses((previous) => ({ ...previous, [questionId]: value.trim() ? [value] : [] }));
  }

  const goalContext = session?.goal;
  const currentQuestion = session?.questions[questionIndex];
  const totalQuestions = session?.questions.length ?? GENERAL_ASSESSMENT_QUESTION_COUNT;
  const answeredCount = session
    ? session.questions.filter((question) => (responses[question.id] ?? []).some((value) => value.trim()))
        .length
    : 0;

  return (
    <section
      className={styles.assessment}
      aria-label={`${goalTitle}快速摸底`}
      data-testid="general-quick-assessment"
      data-goal-id={goalId}
      data-stage={stage}
    >
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.pill}>
            <BookOpen size={18} aria-hidden="true" />
            {session?.sampleLabel ?? GENERAL_ASSESSMENT_SAMPLE_LABEL}
          </span>
          <h2 className={styles.title}>{goalTitle} · 快速摸底</h2>
          <p className={styles.disclaimer}>{GENERAL_ASSESSMENT_DISCLAIMER}</p>
        </div>
        <button type="button" className={styles.ghostButton} onClick={onSkip}>
          收起摸底
        </button>
      </header>

      {stage === "loading" && (
        <div className={styles.body} role="status" aria-live="polite">
          <p className={styles.sectionHint}>
            正在按当前目标的科目、阶段与基础准备 {GENERAL_ASSESSMENT_QUESTION_COUNT} 道小样本短题…
          </p>
        </div>
      )}

      {stage === "error" && error && (
        <div className={styles.body} role="alert" data-testid="general-assessment-error">
          <div className={styles.suggestionCard}>
            <span className={styles.suggestionIcon}>
              <Info size={18} aria-hidden="true" />
            </span>
            <div>
              <h3 className={styles.suggestionTitle}>
                {error.code === "missing_subject" ? "先补充科目，再开始摸底" : "暂时无法生成或判分"}
              </h3>
              <p className={styles.suggestionText}>{error.message}</p>
              {error.suggestedSubjects && error.suggestedSubjects.length > 0 && (
                <p className={styles.sectionHint}>
                  {error.code === "missing_subject" ? "该考试可补充的科目：" : "当前可用的资料科目："}
                  {error.suggestedSubjects.join("、")}
                </p>
              )}
            </div>
          </div>

          {error.code === "missing_subject" ? (
            <div className={styles.footer}>
              <Link href={`/me/goals/${encodeURIComponent(goalId)}`} className={styles.primaryButton}>
                去目标设置补充科目
              </Link>
              <button type="button" className={styles.secondaryButton} onClick={() => void startAssessment()}>
                重新检查
              </button>
            </div>
          ) : (
            <>
              <div className={styles.selfPrompts}>
                <label className={styles.freeTextGroup}>
                  <span className={styles.selfLegend}>先写下你的自我描述（不计分，也不计作答题）</span>
                  <textarea
                    className={styles.textarea}
                    value={selfDescription}
                    maxLength={300}
                    placeholder="例如：目前学到什么程度、哪些内容最没把握。"
                    data-testid="general-assessment-self-description"
                    onChange={(event) => setSelfDescription(event.target.value)}
                  />
                </label>
                {savedSelfDescription ? (
                  <p className={styles.selfFreeText} data-testid="general-assessment-self-saved">
                    已保留你的自我描述（不计分）：{savedSelfDescription}
                  </p>
                ) : null}
              </div>
              <div className={styles.footer}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={!selfDescription.trim()}
                  onClick={() => setSavedSelfDescription(selfDescription.trim())}
                >
                  保留自我描述
                </button>
                <span className={styles.footerStatus}>
                  自我描述只保存在当前页面，不会被算作答题，也不会生成分数。
                </span>
                {error.code === "session_expired" ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => void startAssessment()}
                  >
                    <RotateCcw size={18} aria-hidden="true" />
                    重新开始
                  </button>
                ) : stage === "error" && session ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={isSubmitting}
                    onClick={() => void submitAssessment()}
                  >
                    重试查看结果
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={isSubmitting}
                    onClick={() => void startAssessment()}
                  >
                    <RotateCcw size={18} aria-hidden="true" />
                    重试
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {stage === "questions" && session && currentQuestion && (
        <div className={styles.body} aria-live="polite">
          {goalContext && (
            <div className={styles.sourceHint} data-testid="general-assessment-goal">
              目标：{goalContext.goalTitle} · 科目：{goalContext.subject} · 阶段：{goalContext.studyStage}
              {goalContext.foundation ? ` · 基础：${goalContext.foundation}` : ""}
              {goalContext.progress ? ` · 进度：${goalContext.progress}` : ""}
            </div>
          )}
          <div className={styles.progressRow}>
            <span className={styles.progressText}>
              第 {questionIndex + 1} / {totalQuestions} 题 · {currentQuestion.kind} · {currentQuestion.topic}
            </span>
            <div className={styles.questionNumbers} role="group" aria-label="题号进度">
              {session.questions.map((question, index) => {
                const isAnswered = (responses[question.id] ?? []).some((value) => value.trim());
                const isCurrent = index === questionIndex;
                return (
                  <button
                    key={question.id}
                    type="button"
                    className={`${styles.numberChip} ${isCurrent ? styles.numberChipActive : ""} ${isAnswered ? styles.numberChipAnswered : ""}`}
                    aria-label={`第 ${question.number} 题，${isAnswered ? "已作答" : "未作答"}`}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => setQuestionIndex(index)}
                  >
                    {question.number}
                    {isAnswered && <Check size={18} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <article className={styles.questionCard} key={currentQuestion.id}>
            <div className={styles.dimensionRow}>
              <span className={styles.dimensionTag}>{currentQuestion.kind}</span>
              <span className={styles.sourceHint}>
                {session.mode === "mock" ? "本地合成示例题 · 交卷后显示解析" : "本次小样本 · 交卷后显示解析"}
              </span>
            </div>
            <h3 className={styles.stem}>{currentQuestion.stem}</h3>
            {currentQuestion.kind === "填空" ? (
              <label className={styles.freeTextGroup}>
                <span className={styles.selfLegend}>你的答案</span>
                <input
                  type="text"
                  className={styles.textarea}
                  value={responses[currentQuestion.id]?.[0] ?? ""}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="填写原文中被横线替代的 4 个字"
                  onChange={(event) => setFill(currentQuestion.id, event.target.value)}
                />
              </label>
            ) : (
              <div
                className={styles.options}
                role={currentQuestion.kind === "多选" ? "group" : "radiogroup"}
                aria-label={currentQuestion.stem}
              >
                {currentQuestion.options.map((option, optionIndex) => {
                  const selected = (responses[currentQuestion.id] ?? []).includes(option);
                  const letter = OPTION_LETTERS[optionIndex] ?? String(optionIndex + 1);
                  return (
                    <label
                      key={option}
                      className={`${styles.option} ${selected ? styles.optionSelected : ""}`}
                    >
                      <input
                        type={currentQuestion.kind === "多选" ? "checkbox" : "radio"}
                        name={currentQuestion.id}
                        value={option}
                        checked={selected}
                        className={styles.srOnly}
                        onChange={() =>
                          currentQuestion.kind === "多选"
                            ? toggleMultiple(currentQuestion.id, option)
                            : selectSingle(currentQuestion.id, option)
                        }
                      />
                      <span className={styles.optionLetter} aria-hidden="true">
                        {letter}
                      </span>
                      <span className={styles.optionLabel}>{option}</span>
                      {selected && (
                        <Check size={18} className={styles.optionCheck} aria-hidden="true" />
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </article>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={questionIndex === 0}
              onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              上一题
            </button>
            <span className={styles.footerStatus}>
              已作答 {answeredCount} / {totalQuestions}；未作答也可以直接查看结果
            </span>
            {questionIndex < totalQuestions - 1 ? (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setQuestionIndex((index) => Math.min(totalQuestions - 1, index + 1))}
              >
                下一题
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className={styles.primaryButton}
                disabled={isSubmitting}
                onClick={() => void submitAssessment()}
              >
                {isSubmitting ? "正在判分…" : "查看结果"}
                {!isSubmitting && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
      )}

      {stage === "done" && result && (
        <div className={styles.body} aria-live="polite" data-testid="general-assessment-result">
          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle}>
              本次小样本：已作答 {result.answeredCount} / {result.totalQuestions} 题，答对{" "}
              {result.correctCount} 题
            </h3>
            <p className={styles.sectionHint}>
              {result.sampleLabel} · 仅本次结果 · 未保存。不按比例折算总分，也不代表考试分数或正式练习成绩。
            </p>
          </div>

          <div className={styles.sourceHint}>
            目标：{result.goal.goalTitle} · 科目：{result.goal.subject} · 阶段：{result.goal.studyStage}
            {result.goal.foundation ? ` · 基础：${result.goal.foundation}` : ""}
          </div>
          {result.unansweredNumbers.length > 0 && (
            <p className={styles.sectionHint}>
              未作答：第 {result.unansweredNumbers.join("、")} 题（不计为答对，也不猜分）。
            </p>
          )}

          <div className={styles.suggestionCard}>
            <span className={styles.suggestionIcon}>
              <Check size={18} aria-hidden="true" />
            </span>
            <div>
              <h4 className={styles.suggestionTitle}>下一步建议</h4>
              <p className={styles.suggestionText}>{result.nextStep}</p>
            </div>
          </div>

          <div className={styles.explanations}>
            <h4 className={styles.explanationsTitle}>逐题解释</h4>
            {result.questionResults.map((item) => (
              <article key={item.questionId} className={styles.explanationCard}>
                <div className={styles.explanationHead}>
                  <span className={styles.explanationNumber}>第 {item.questionNumber} 题</span>
                  <span className={styles.dimensionTag}>{item.kind}</span>
                  <span className={item.correct ? styles.resultCorrect : styles.resultWrong}>
                    {item.answered ? (item.correct ? "答对" : "再看一下") : "未作答"}
                  </span>
                </div>
                <p className={styles.explanationStem}>{item.stem}</p>
                <p className={styles.explanationAnswers}>
                  <span>你的作答：{readableResponse(item.response)}</span>
                  <span>参考答案：{item.correctAnswers.join(" / ")}</span>
                </p>
                <p className={styles.explanationRationale}>{item.explanation}</p>
                <p className={styles.explanationSource}>题目主题：{item.topic}</p>
              </article>
            ))}
          </div>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={isSubmitting}
              onClick={() => void startAssessment()}
            >
              <RotateCcw size={18} aria-hidden="true" />
              重新测
            </button>
            <Link href={`/practice?goal=${encodeURIComponent(goalId)}`} className={styles.secondaryButton}>
              去正式练习
            </Link>
            <span className={styles.footerStatus}>
              本次结果仅保存在当前页面，刷新或关闭后不保留，也未写入正式练习或成绩记录。
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

/** 学习画像左卡中的通用摸底摘要；只展示小样本计数与建议，不展示六级维度。 */
export function GeneralAssessmentSummary({
  result,
}: {
  result: GeneralAssessmentResult;
}): ReactElement {
  return (
    <div className={styles.selfSummary} data-testid="general-assessment-summary">
      <p className={styles.explanationSource}>
        {result.sampleLabel} · 仅本次结果 · 未保存
      </p>
      <p className={styles.sectionTitle}>
        {result.goal.goalTitle} · {result.goal.subject}
      </p>
      <p className={styles.sectionHint}>
        本次小样本作答：已作答 {result.answeredCount} / {result.totalQuestions} 题，答对{" "}
        {result.correctCount} 题
        {result.unansweredNumbers.length > 0
          ? `；未作答第 ${result.unansweredNumbers.join("、")} 题`
          : ""}
        。不推算总分，也不计入正式练习记录。
      </p>
      <ul className={styles.selfList}>
        {result.questionResults.map((item) => (
          <li key={item.questionId}>
            <span className={styles.selfQuestion}>第 {item.questionNumber} 题</span>
            <span className={styles.selfAnswer}>
              {item.answered ? (item.correct ? "答对" : "答错") : "未作答"}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.suggestionText}>{result.nextStep}</p>
    </div>
  );
}
