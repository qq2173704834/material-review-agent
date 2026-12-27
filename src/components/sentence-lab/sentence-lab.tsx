"use client";

import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CornerDownRight,
  Lightbulb,
  MessageCircle,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { AssistantMascot } from "../assistant-mascot";
import { SENTENCE_DEMO } from "@/domain/sentence-explanation";
import {
  DEMO_QUESTIONS,
  EMPTY_ATTEMPT,
  TRANSFER,
  outcome,
  quote,
  respond,
  wordRanges,
  type Question,
  type Attempt,
} from "@/lib/sentence-lab";
import { EXPLANATION_LIMIT, reviewLesson, type ReviewPoint } from "@/lib/sentence-lab-review";
import styles from "./lesson.module.css";

export type LessonMode = "practice" | "teach";

type Props = { initial: LessonMode; custom: Question | null; onExit: () => void };

function labelFor(question: Question, index: number): string {
  return question.meanings?.[index] ?? quote(question.source, index).replace(/[,.;!?]+$/u, "");
}

function Source({
  source,
  renderWord,
}: {
  source: string;
  renderWord: (word: string, index: number) => ReactNode;
}): ReactElement {
  const ranges = wordRanges(source);
  return (
    <p className={styles.source} lang="en" role="group" aria-label="练习原文">
      {ranges.map(({ start, end }, index) => (
        <Fragment key={start}>
          {source.slice(ranges[index - 1]?.end ?? 0, start)}
          {renderWord(source.slice(start, end), index)}
        </Fragment>
      ))}
      {source.slice(ranges[ranges.length - 1]?.end ?? 0)}
    </p>
  );
}

function Strips({
  question,
  solved,
  custom,
}: {
  question: Question;
  solved: boolean;
  custom: boolean;
}): ReactElement {
  const transfer = question.source === TRANSFER;
  const clause = question.clause ?? (transfer && solved ? quote(TRANSFER, 6, 9) : null);
  const subject = custom
    ? quote(question.source, question.answer)
    : transfer
      ? "the report"
      : "research";
  const isReference = !!question.clause && !question.meanings;
  const slot = (
    <span className={styles.slot} aria-hidden="true">
      ?
    </span>
  );
  return (
    <div className={styles.papers}>
      <div className={styles.strip}>
        <small>{custom ? "修饰对象" : "主句骨架"}</small>
        <div lang="en">
          {isReference && !solved ? slot : subject}
          {!custom && (
            <>
              {" "}
              {!isReference && !question.meanings && !solved
                ? slot
                : transfer
                  ? "shows"
                  : "suggests"}{" "}
              …
            </>
          )}
        </div>
      </div>
      {clause && (
        <div className={styles.clause}>
          <small>
            <CornerDownRight size={18} aria-hidden="true" />
            {solved || question.meanings
              ? "修饰 " + (transfer ? "report" : subject)
              : "定语从句 · 它修饰谁？"}
          </small>
          <div lang="en">{clause}</div>
        </div>
      )}
    </div>
  );
}

function Guide({
  mood,
  practice = false,
  title,
  children,
}: {
  mood: "idle" | "thinking" | "complete" | "adjusted";
  title: string;
  practice?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <aside className={styles.guide} data-practice={practice} aria-label="阿屿的课堂提示">
      <div className={styles.identity}>
        <AssistantMascot mood={mood} size={70} />
        <strong>
          阿屿<span> · 陪你读句子</span>
        </strong>
      </div>
      <h3>{title}</h3>
      {children}
    </aside>
  );
}

export function SentenceLab({ initial, custom, onExit }: Props): ReactElement {
  const questions = custom ? [custom] : DEMO_QUESTIONS;
  const [screen, setScreen] = useState<LessonMode | "result">(initial);
  const [records, setRecords] = useState<Attempt[]>([]);
  const [current, setCurrent] = useState(0);
  const [round, setRound] = useState(0);
  const top = useRef<HTMLHeadingElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const question = questions[current];
  const record = records[current] ?? EMPTY_ATTEMPT;
  const completed = records.filter((item) => item.done).length;

  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start" });
  }, [current, round, screen]);
  useEffect(() => {
    if (screen === "practice" && (record.selected !== null || record.hints > 0)) {
      status.current?.scrollIntoView({ block: "nearest" });
    }
  }, [record, screen]);

  function restart(): void {
    setRecords([]);
    setCurrent(0);
    setScreen("practice");
    setRound((value) => value + 1);
  }
  if (!question)
    return (
      <button type="button" onClick={onExit}>
        返回拆解
      </button>
    );
  const { selected, done, hints } = record;
  const hasError = selected !== null && !done;
  const message = question.options.find((option) => option.index === selected)?.reason;
  const isLast = current === questions.length - 1;
  function update(action: number | "hint" | "retry"): void {
    if (!question) return;
    setRecords((previous) => {
      const next = [...previous];
      next[current] = respond(question, previous[current] ?? EMPTY_ATTEMPT, action);
      return next;
    });
    if (action === "retry") choices.current?.querySelector("button")?.focus();
  }

  function option(index: number, text: string): ReactElement {
    const isSelected = selected === index;
    return (
      <button
        type="button"
        key={index}
        className={styles.choice}
        data-state={isSelected ? (done ? "correct" : "incorrect") : undefined}
        aria-pressed={isSelected}
        aria-disabled={done}
        tabIndex={done ? -1 : undefined}
        aria-label={question?.meanings ? text : `${text}，第 ${index + 1} 个词`}
        onClick={() => {
          if (!done) update(index);
        }}
      >
        {text}
      </button>
    );
  }

  const teach = (
    <button type="button" className={styles.primary} onClick={() => setScreen("teach")}>
      <MessageCircle size={18} />
      教会小鲸鱼
    </button>
  );
  return (
    <section className={styles.lab} aria-label="互动课堂">
      <div className={styles.toolbar}>
        <h2 ref={top} tabIndex={-1}>
          {screen === "teach"
            ? "教会小鲸鱼"
            : screen === "result"
              ? "本次练习回顾"
              : "阿屿的英语课堂"}
        </h2>
        <div className={styles.tools}>
          {screen !== "teach" && (
            <button
              type="button"
              onClick={restart}
              title="重新开始"
              aria-label="重新开始"
              className={styles.restart}
            >
              <RotateCcw size={18} />
              <span>重新开始</span>
            </button>
          )}
          <button type="button" onClick={onExit}>
            <ArrowLeft size={18} />
            返回拆解
          </button>
        </div>
      </div>
      <p className={styles.note}>
        {custom ? "按本次拆解定位" : "六级阅读 · 固定例题"} ·
        {screen === "teach" ? "本地规则自查" : "预设反馈"}，不计成绩
      </p>
      {screen === "teach" ? (
        <TeachBack
          onBack={() => (completed === questions.length ? setScreen("result") : restart())}
          finished={completed === questions.length}
        />
      ) : screen === "result" ? (
        <div className={styles.columns}>
          <article className={styles.paper}>
            <h3>每一步是怎样答出来的？</h3>
            <ol className={styles.records}>
              {questions.map((item, index) => {
                const answer = records[index];
                if (!answer || answer.first === null) return null;
                return (
                  <li key={item.topic}>
                    <div className={styles.line}>
                      <strong>
                        {index + 1}. {item.topic}
                      </strong>
                      <span>{outcome(answer)}</span>
                    </div>
                    <p>
                      首次选择 {labelFor(item, answer.first)}
                      {answer.first !== item.answer && <> → {labelFor(item, item.answer)}</>}
                    </p>
                    <small>
                      共尝试 {answer.count} 次 ·
                      {answer.hints ? `看过 ${answer.hints} 级提示` : "未查看提示"}
                    </small>
                  </li>
                );
              })}
            </ol>
          </article>
          <Guide mood="complete" title={custom ? "已完成定位练习" : "这次换句练习完成了"}>
            <p>
              {custom
                ? "回到空间拆解，选择原来的纸条，再读一次它和前面名词的关系。"
                : "一次练习只能反映这次作答。试着告诉我，第一句里为什么有两个看起来像谓语的地方？"}
            </p>
            {custom ? (
              <button type="button" className={styles.primary} onClick={onExit}>
                回看讲解
              </button>
            ) : (
              teach
            )}
          </Guide>
        </div>
      ) : (
        <>
          <div
            className={styles.progress}
            aria-label={`已完成 ${completed} / ${questions.length} 步`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={questions.length}
            aria-valuenow={completed}
          >
            {questions.map((item, i) => (
              <span key={item.topic} data-active={i <= current} />
            ))}
          </div>
          <div className={styles.columns}>
            <article className={styles.paper} key={current}>
              <div className={styles.eyebrow}>
                第 {current + 1} 步 / {questions.length}
              </div>
              <h3>{question.title}</h3>
              <p>{question.prompt}</p>
              <div ref={choices}>
                <Source
                  source={question.source}
                  renderWord={(word, index) => {
                    if (
                      question.meanings ||
                      !question.options.some((entry) => entry.index === index)
                    )
                      return word;
                    const label = labelFor(question, index);
                    return (
                      <>
                        {option(index, label)}
                        {word.slice(label.length)}
                      </>
                    );
                  }}
                />
                {question.meanings && (
                  <div className={styles.meanings}>
                    {question.meanings.map((text, index) => option(index, text))}
                  </div>
                )}
              </div>
              <Strips key={String(done)} question={question} custom={!!custom} solved={done} />
              <div ref={status} role="status" aria-live="polite" aria-atomic="true">
                {message && (
                  <div key={record.count} className={done ? styles.success : styles.error}>
                    <strong>
                      {done ? (
                        <>
                          <Check size={18} />
                          {outcome(record)}
                        </>
                      ) : (
                        <>再看一下 {labelFor(question, selected ?? 0)}</>
                      )}
                    </strong>
                    <p>{message}</p>
                    {!done && (
                      <button type="button" onClick={() => update("retry")}>
                        <RotateCcw size={18} />
                        再试一次
                      </button>
                    )}
                  </div>
                )}
                {!done &&
                  question.hints.slice(0, hints).map((hint, index) => (
                    <p key={hint} className={styles.hint}>
                      <Lightbulb size={18} />
                      <span>
                        提示 {index + 1} {hint}
                      </span>
                    </p>
                  ))}
              </div>
            </article>
            <Guide
              practice
              mood={done ? "complete" : hasError ? "thinking" : "idle"}
              title={done ? "答对了，看看原因" : hasError ? "这一处容易混淆" : "先观察，再判断"}
            >
              <p>
                {done ? "把答案放回原句，再读一遍。看看主句和从句各自表达了什么。" : question.guide}
              </p>
              <div className={styles.stats}>
                <div>
                  本步尝试<strong>{record.count} 次</strong>
                </div>
                <div>
                  已完成
                  <strong>
                    {completed} / {questions.length}
                  </strong>
                </div>
                {hints > 0 && (
                  <div>
                    已看提示<strong>{hints} / 2</strong>
                  </div>
                )}
              </div>
              {done ? (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    if (isLast) setScreen("result");
                    else setCurrent(current + 1);
                  }}
                >
                  {isLast ? "查看结果" : current === 2 ? "换句验证" : "下一步"}
                  <ArrowRight size={18} />
                </button>
              ) : (
                <button type="button" disabled={hints === 2} onClick={() => update("hint")}>
                  <Lightbulb size={18} />
                  {["给我一个提示", "再给一个提示", "已查看两级提示"][hints]}
                </button>
              )}
            </Guide>
          </div>
        </>
      )}
    </section>
  );
}

function TeachBack({ onBack, finished }: { onBack: () => void; finished: boolean }): ReactElement {
  const [draft, setDraft] = useState("");
  const [points, setPoints] = useState<ReviewPoint[]>([]);
  const [marked, setMarked] = useState<ReviewPoint | null>(null);
  const source = useRef<HTMLDivElement>(null);
  const checklist = useRef<HTMLDivElement>(null);
  const length = Array.from(draft).length;
  const tooLong = length > EXPLANATION_LIMIT;
  useEffect(() => {
    if (points.length) checklist.current?.scrollIntoView({ block: "nearest" });
  }, [points]);
  return (
    <div className={styles.columns}>
      <article className={styles.paper}>
        <div ref={source} tabIndex={-1} className={styles.anchor}>
          <div className={styles.eyebrow}>回看第一句</div>
          <Source
            source={SENTENCE_DEMO}
            renderWord={(word, index) =>
              marked && index >= marked.start && index <= marked.end ? <mark>{word}</mark> : word
            }
          />
        </div>
        <label className={styles.field}>
          <strong>用自己的话给阿屿讲一遍</strong>
          <textarea
            rows={4}
            value={draft}
            aria-invalid={tooLong}
            aria-label="你的讲解"
            placeholder="主句的主语和谓语分别是什么？夹在中间的从句修饰谁？"
            onChange={(event) => {
              setDraft(event.target.value);
              setPoints([]);
              setMarked(null);
            }}
          />
        </label>
        <div className={styles.line}>
          <small>只在本页自查，不上传或保存。</small>
          <small>
            {length} / {EXPLANATION_LIMIT}
          </small>
        </div>
        {tooLong && (
          <p className={styles.warning} role="alert">
            超过 300 字，请删减 {length - EXPLANATION_LIMIT} 字后再自查。
          </p>
        )}
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.primary}
            disabled={!draft.trim() || tooLong || !!points.length}
            onClick={() => setPoints(reviewLesson(draft))}
          >
            <Check size={18} />
            对照要点
          </button>
          <button type="button" onClick={onBack}>
            <Undo2 size={18} />
            {finished ? "返回回顾" : "去做四步练习"}
          </button>
        </div>
      </article>
      <Guide
        mood={
          points.length && points.every((point) => point.finding === "已提到") ? "adjusted" : "idle"
        }
        title={points.length ? "一起回到原句核对" : "这次换你当老师"}
      >
        {points.length === 0 ? (
          <>
            <p>我看到好几个动词，有点分不清。你能告诉我，谁得出了结论，中间那一段又在讲谁吗？</p>
            <div className={styles.stats}>保留英文原词，用短句分别讲清主语、谓语和修饰关系。</div>
          </>
        ) : (
          <div ref={checklist} role="status" className={styles.checklist}>
            <p>本地规则只识别部分明确说法。点击原词看位置，其他表达请自己对照。</p>
            {points.map((point) => (
              <div key={point.label}>
                <div className={styles.line}>
                  <strong>{point.label}</strong>
                  <span data-finding={point.finding}>{point.finding}</span>
                </div>
                <button
                  type="button"
                  aria-pressed={marked === point}
                  onClick={() => {
                    setMarked(point);
                    source.current?.focus({ preventScroll: true });
                    source.current?.scrollIntoView({ block: "nearest" });
                  }}
                >
                  第 {point.start + 1}
                  {point.end !== point.start ? "–" + (point.end + 1) : ""} 词 ·{" "}
                  {quote(SENTENCE_DEMO, point.start, point.end)}
                </button>
                <p>{point.reference}</p>
              </div>
            ))}
          </div>
        )}
      </Guide>
    </div>
  );
}
