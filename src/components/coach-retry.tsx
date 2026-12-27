"use client";
import { ArrowLeft, BookOpen, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ReactElement } from "react";
import type { PracticeGrade, PracticeQuestion } from "@/domain/practice";
import type { CoachRetryTarget } from "@/lib/coach-retry";
import styles from "./coach-retry.module.css";

export function CoachRetryConfirm({
  target,
  pending,
  notice,
  onStart,
  onBack,
}: {
  target: CoachRetryTarget;
  pending: boolean;
  notice: string;
  onStart: () => void;
  onBack: () => void;
}): ReactElement {
  return (
    <section className={styles.panel} aria-labelledby="coach-retry-heading">
      <div className={styles.head}>
        <span className={styles.icon} aria-hidden="true">
          <RefreshCw size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className={styles.headText}>
          <p className={styles.eyebrow}>错题诊断 · 换题验证</p>
          <h2 id="coach-retry-heading" className={styles.title}>
            换一道同主题题
          </h2>
        </div>
      </div>
      <dl className={styles.meta}>
        <div>
          <dt>主题</dt>
          <dd>{target.topic}</dd>
        </div>
        <div>
          <dt>资料</dt>
          <dd>{target.resourceTitle}</dd>
        </div>
      </dl>
      <p className={styles.description}>
        根据你错题本中这道未掌握的错题，换一道同主题题验证理解，只出 1
        题。点击“换一道题”后才会出题；交卷后显示对错、实际原文依据和下一步，不会自动修改原题的掌握状态。
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={"button-primary " + styles.button}
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onStart}
        >
          <RefreshCw size={18} strokeWidth={1.8} aria-hidden="true" />
          {pending ? "正在准备换题…" : "换一道题"}
        </button>
        <button
          type="button"
          className={"button-secondary " + styles.button}
          disabled={pending}
          onClick={onBack}
        >
          <ArrowLeft size={18} strokeWidth={1.8} aria-hidden="true" />
          返回错题本
        </button>
      </div>
      {notice ? (
        <p className={styles.notice} role="status" aria-live="polite">
          {notice}
        </p>
      ) : null}
      <p className={styles.hint}>按 Esc 可取消并返回错题本。</p>
    </section>
  );
}

export function CoachRetryFeedback({
  target,
  question,
  grade,
  onBack,
}: {
  target: CoachRetryTarget;
  question: PracticeQuestion;
  grade: PracticeGrade;
  onBack: () => void;
}): ReactElement {
  const correct = grade.correct;
  return (
    <section
      className={styles.feedback}
      aria-labelledby="coach-retry-feedback-heading"
      data-testid="coach-retry-feedback"
    >
      <div className={styles.head}>
        <span className={styles.icon} aria-hidden="true">
          <RefreshCw size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className={styles.headText}>
          <p className={styles.eyebrow}>换题验证反馈 · {target.topic}</p>
          <h2 id="coach-retry-feedback-heading" className={styles.title}>
            本次换题验证
          </h2>
        </div>
        <p className={correct ? styles.badgeCorrect : styles.badgeWrong}>
          {correct ? "答对了" : "答错了"}
        </p>
      </div>
      <p className={styles.summary}>
        {correct
          ? "这道换题答对了，说明你能对照原文排除干扰。"
          : "这道换题还没有答对，先核对原文依据再巩固。"}
      </p>
      <div className={styles.evidence}>
        <h3 className={styles.subtitle}>
          <span aria-hidden="true">
            <BookOpen size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          实际原文依据
        </h3>
        <blockquote className={styles.quote}>{question.quote}</blockquote>
        <p className={styles.explanation}>解析：{grade.reason}</p>
        <Link
          className={styles.sourceLink}
          href={"/learn/" + question.resourceId + "#learning-content"}
        >
          <span aria-hidden="true">
            <BookOpen size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          查看资料原文
        </Link>
      </div>
      <div className={styles.next}>
        <h3 className={styles.subtitle}>下一步</h3>
        <p>
          {correct
            ? "这道换题只验证本次理解；原题是否掌握仍需你回错题本核对后自行标记，掌握状态与复习间隔没有被自动修改。"
            : "回看上面的原文依据后，回到错题本对这道错题换一道同主题题再验证；原题掌握状态与复习间隔没有被自动修改。"}
        </p>
        <div className={styles.actions}>
          <button type="button" className={"button-secondary " + styles.button} onClick={onBack}>
            <span aria-hidden="true">
              <ArrowLeft size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            返回错题本
          </button>
        </div>
      </div>
    </section>
  );
}
