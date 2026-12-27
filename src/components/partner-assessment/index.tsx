"use client";

import { ArrowLeft, ArrowRight, BookOpen, Check, RotateCcw } from "lucide-react";
import { useRef, useState, type ReactElement } from "react";
import {
  ASSESSMENT_DIMENSIONS,
  ASSESSMENT_DISCLAIMER,
  ASSESSMENT_QUESTIONS,
  ASSESSMENT_SAMPLE_LABEL,
  ASSESSMENT_FREE_TEXT_MAX,
  SELF_DESCRIPTION_PROMPTS,
  buildAssessmentResult,
  createEmptyAssessmentAnswers,
  formatDimensionScore,
  type AssessmentAnswers,
  type AssessmentDimensionScore,
  type AssessmentQuestionResult,
  type AssessmentResult,
  type SelfDescriptionPrompt,
} from "@/lib/partner-assessment";
import styles from "./partner-assessment.module.css";

type AssessmentStage = "questions" | "self" | "result";

export interface QuickAssessmentProps {
  goalId: string;
  onComplete: (result: AssessmentResult) => void;
  onSkip: () => void;
}

export function QuickAssessment({
  goalId,
  onComplete,
  onSkip,
}: QuickAssessmentProps): ReactElement {
  const [trackedGoalId, setTrackedGoalId] = useState(goalId);
  const [stage, setStage] = useState<AssessmentStage>("questions");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AssessmentAnswers>(() => createEmptyAssessmentAnswers());
  const [selfSelections, setSelfSelections] = useState<Record<string, string[]>>({});
  const [selfFreeText, setSelfFreeText] = useState("");
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const submittedRef = useRef(false);
  const skipGuardRef = useRef(false);

  // Switching goal immediately clears all answers, self-description and submission guard.
  if (trackedGoalId !== goalId) {
    setTrackedGoalId(goalId);
    resetAssessment();
  }

  function resetAssessment(): void {
    setStage("questions");
    setCurrentIndex(0);
    setAnswers(createEmptyAssessmentAnswers());
    setSelfSelections({});
    setSelfFreeText("");
    setResult(null);
    submittedRef.current = false;
    skipGuardRef.current = false;
  }

  function handleSkip(): void {
    if (skipGuardRef.current) return;
    skipGuardRef.current = true;
    onSkip();
  }

  function handleSelectOption(questionId: string, optionId: string): void {
    setAnswers((previous) => ({ ...previous, [questionId]: optionId }));
  }

  function handleToggleSelfOption(prompt: SelfDescriptionPrompt, optionId: string): void {
    setSelfSelections((previous) => {
      const current = previous[prompt.id] ?? [];
      const next = prompt.allowMultiple
        ? current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId]
        : current[0] === optionId
          ? []
          : [optionId];
      return { ...previous, [prompt.id]: next };
    });
  }

  function handleSubmit(): void {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const assessmentResult = buildAssessmentResult({
      goalId,
      answers,
      selfDescription: { selections: selfSelections, freeText: selfFreeText },
    });
    setResult(assessmentResult);
    setStage("result");
    onComplete(assessmentResult);
  }

  const currentQuestion = ASSESSMENT_QUESTIONS[currentIndex];
  const answeredCount = ASSESSMENT_QUESTIONS.filter((question) => !!answers[question.id]).length;
  const currentDimensionLabel =
    ASSESSMENT_DIMENSIONS.find((definition) => definition.id === currentQuestion?.dimension)
      ?.label ?? "";

  return (
    <section
      className={styles.assessment}
      aria-label="六级快速摸底与自我描述"
      data-testid="quick-assessment"
      data-goal-id={goalId}
      data-stage={stage}
    >
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.pill}>
            <BookOpen size={18} aria-hidden="true" />
            {ASSESSMENT_SAMPLE_LABEL}
          </span>
          <h2 className={styles.title}>六级快速摸底</h2>
          <p className={styles.disclaimer}>{ASSESSMENT_DISCLAIMER}</p>
        </div>
        {stage !== "result" && (
          <button type="button" className={styles.ghostButton} onClick={handleSkip}>
            先跳过
          </button>
        )}
      </header>

      {stage === "questions" && currentQuestion && (
        <div className={styles.body} aria-live="polite">
          <div className={styles.progressRow}>
            <span className={styles.progressText}>
              第 {currentIndex + 1} / {ASSESSMENT_QUESTIONS.length} 题 · {currentDimensionLabel}
            </span>
            <div className={styles.questionNumbers} role="group" aria-label="题号进度">
              {ASSESSMENT_QUESTIONS.map((question, index) => {
                const isAnswered = !!answers[question.id];
                const isCurrent = index === currentIndex;
                return (
                  <button
                    key={question.id}
                    type="button"
                    className={`${styles.numberChip} ${isCurrent ? styles.numberChipActive : ""} ${isAnswered ? styles.numberChipAnswered : ""}`}
                    aria-label={`第 ${question.number} 题，${isAnswered ? "已作答" : "未作答"}`}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => setCurrentIndex(index)}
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
              <span className={styles.dimensionTag}>{currentDimensionLabel}</span>
              <span className={styles.sourceHint}>原创文字样题 · 交卷后显示解析</span>
            </div>
            <blockquote className={styles.passage}>{currentQuestion.passage}</blockquote>
            <h3 className={styles.stem}>{currentQuestion.stem}</h3>
            <div className={styles.options} role="radiogroup" aria-label={currentQuestion.stem}>
              {currentQuestion.options.map((option) => {
                const isSelected = answers[currentQuestion.id] === option.id;
                return (
                  <label
                    key={option.id}
                    className={`${styles.option} ${isSelected ? styles.optionSelected : ""}`}
                  >
                    <input
                      type="radio"
                      name={currentQuestion.id}
                      value={option.id}
                      checked={isSelected}
                      className={styles.srOnly}
                      onChange={() => handleSelectOption(currentQuestion.id, option.id)}
                    />
                    <span className={styles.optionLetter} aria-hidden="true">
                      {option.id.toUpperCase()}
                    </span>
                    <span className={styles.optionLabel}>{option.label}</span>
                    {isSelected && (
                      <Check size={18} className={styles.optionCheck} aria-hidden="true" />
                    )}
                  </label>
                );
              })}
            </div>
          </article>

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              上一题
            </button>
            <span className={styles.footerStatus}>
              已作答 {answeredCount} / {ASSESSMENT_QUESTIONS.length}，交卷前可随时更改
            </span>
            {currentIndex < ASSESSMENT_QUESTIONS.length - 1 ? (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setCurrentIndex((index) => index + 1)}
              >
                下一题
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setStage("self")}
              >
                说说自己
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {stage === "self" && (
        <div className={styles.body} aria-live="polite">
          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle}>自我描述（不计分）</h3>
            <p className={styles.sectionHint}>
              选一项或多项描述你的现状；自由自述单列保存于当前页面，不写入正式记录。
            </p>
          </div>
          <div className={styles.selfPrompts}>
            {SELF_DESCRIPTION_PROMPTS.map((prompt) => (
              <fieldset key={prompt.id} className={styles.selfFieldset}>
                <legend className={styles.selfLegend}>{prompt.question}</legend>
                <div className={styles.selfOptions}>
                  {prompt.options.map((option) => {
                    const isSelected = (selfSelections[prompt.id] ?? []).includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        className={`${styles.selfOption} ${isSelected ? styles.selfOptionSelected : ""}`}
                        aria-pressed={isSelected}
                        onClick={() => handleToggleSelfOption(prompt, option.id)}
                      >
                        {isSelected && <Check size={18} aria-hidden="true" />}
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          <div className={styles.freeTextGroup}>
            <label htmlFor="partner-assessment-free-text" className={styles.selfLegend}>
              想补充的一句话（选填，不计分）
            </label>
            <textarea
              id="partner-assessment-free-text"
              className={styles.textarea}
              rows={2}
              maxLength={ASSESSMENT_FREE_TEXT_MAX}
              value={selfFreeText}
              onChange={(event) => setSelfFreeText(event.target.value)}
              placeholder="例如：我总是先看选项，想先练读完整句。"
            />
            <span className={styles.charCount}>
              {selfFreeText.length} / {ASSESSMENT_FREE_TEXT_MAX}
            </span>
          </div>
          <div className={styles.footer}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setStage("questions")}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              返回改答案
            </button>
            <span className={styles.footerStatus}>交卷后显示逐题理由与一个建议</span>
            <button type="button" className={styles.primaryButton} onClick={handleSubmit}>
              <Check size={18} aria-hidden="true" />
              交卷并查看观察
            </button>
          </div>
        </div>
      )}

      {stage === "result" && result && (
        <div className={styles.body} aria-live="polite">
          <div className={styles.resultIntro}>
            <span className={styles.pill}>初步观察 · 少量样本</span>
            <h3 className={styles.sectionTitle}>
              本次已作答 {result.answeredCount} / {result.totalQuestions} 题
            </h3>
            <p className={styles.sectionHint}>{result.observation.note}</p>
          </div>

          <div className={styles.dimensionGrid}>
            {ASSESSMENT_DIMENSIONS.map((definition) => {
              const score: AssessmentDimensionScore = result.dimensions[definition.id];
              const isObserved = score.status === "observed";
              const ratio = isObserved && score.correct !== null ? score.correct / score.total : 0;
              return (
                <div key={definition.id} className={styles.dimensionCard}>
                  <div className={styles.dimensionCardHead}>
                    <span className={styles.dimensionCardLabel}>{score.label}</span>
                    <span
                      className={isObserved ? styles.dimensionValue : styles.dimensionUnevaluated}
                    >
                      {formatDimensionScore(score)}
                    </span>
                  </div>
                  <div className={styles.barTrack} aria-hidden="true">
                    <div
                      className={styles.barFill}
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                  <p className={styles.dimensionNote}>
                    {isObserved
                      ? `证据：第 ${score.evidenceQuestionNumbers.join("、")} 题`
                      : score.note}
                  </p>
                </div>
              );
            })}
          </div>

          <div className={styles.suggestionCard}>
            <span className={styles.suggestionIcon}>
              <Check size={18} aria-hidden="true" />
            </span>
            <div>
              <h4 className={styles.suggestionTitle}>给你的一个小建议</h4>
              <p className={styles.suggestionText}>{result.observation.suggestion}</p>
            </div>
          </div>

          <div className={styles.selfSummary}>
            <h4 className={styles.suggestionTitle}>你的自我描述（不计分，单列展示）</h4>
            <ul className={styles.selfList}>
              {result.selfDescription.selections.map((selection) => (
                <li key={selection.promptId}>
                  <span className={styles.selfQuestion}>{selection.question}</span>
                  <span className={styles.selfAnswer}>
                    {selection.selectedLabels.length ? selection.selectedLabels.join("、") : "未选"}
                  </span>
                </li>
              ))}
            </ul>
            <p className={styles.selfFreeText}>
              <span className={styles.selfQuestion}>自由自述：</span>
              {result.selfDescription.freeText || "未填写"}
            </p>
          </div>

          <div className={styles.explanations}>
            <h4 className={styles.explanationsTitle}>逐题解释</h4>
            {result.questionResults.map((item: AssessmentQuestionResult) => (
              <article key={item.questionId} className={styles.explanationCard}>
                <div className={styles.explanationHead}>
                  <span className={styles.explanationNumber}>第 {item.questionNumber} 题</span>
                  <span className={styles.dimensionTag}>{item.dimensionLabel}</span>
                  <span className={item.correct ? styles.resultCorrect : styles.resultWrong}>
                    {item.answered ? (item.correct ? "答对" : "再看一下") : "未作答"}
                  </span>
                </div>
                <blockquote className={styles.explanationPassage}>{item.passage}</blockquote>
                <p className={styles.explanationStem}>{item.stem}</p>
                <p className={styles.explanationAnswers}>
                  <span>
                    你的选择：{item.answered ? optionLabel(item, item.selectedOptionId) : "未作答"}
                  </span>
                  <span>参考答案：{optionLabel(item, item.correctOptionId)}</span>
                </p>
                <p className={styles.explanationRationale}>{item.rationale}</p>
                <p className={styles.explanationSource}>
                  样题来源：{item.sourceTitle}（站内自有原创文字材料，非真实考试成绩）
                </p>
              </article>
            ))}
          </div>

          <div className={styles.footer}>
            <button type="button" className={styles.primaryButton} onClick={resetAssessment}>
              <RotateCcw size={18} aria-hidden="true" />
              重新测
            </button>
            <span className={styles.footerStatus}>
              本次结果仅用于自我了解，未保存为正式练习或成绩记录。
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

function optionLabel(item: AssessmentQuestionResult, optionId: string | null): string {
  if (!optionId) return "未作答";
  const option = item.options.find((candidate) => candidate.id === optionId);
  return option ? `${option.id.toUpperCase()}. ${option.label}` : "未作答";
}

export default QuickAssessment;
