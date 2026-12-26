"use client";
import { WhaleEmptyState } from "./whale-empty-state";
import { AssistantMascot } from "./assistant-mascot";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import Link from "next/link";
import { AgentPlanCard } from "./agent-plan-card";
import type { AssistantAnswer } from "@/domain/assistant";
import { TopicProgressList } from "./topic-progress";
import { ContentFeedback } from "./content-feedback";
import { ListeningPlayer } from "./listening-player";
import { PreparationVoyage } from "./preparation-voyage";
import type { PrepStage, PrepTask } from "@/domain/preparation";
import type { PracticeItem, PracticeQuestion, PracticeGrade } from "@/domain/practice";
import type { practiceHistory } from "@/lib/server/practice-store";
import { MistakeSemanticSearch } from "./mistake-semantic-search";
import { createClientId } from "@/lib/client-id";
import { checkStudyChanges } from "@/lib/adaptive-plan";
import { CircleCheck, CircleX, ClipboardCheck } from "lucide-react";

interface Session {
  id: string;
  items: PracticeItem[];
  mode: string;
}
interface Result {
  questions: PracticeQuestion[];
  grades: PracticeGrade[];
}
export function PracticeSession({
  accountId,
  goalId,
  resourceId,
  initialHistory,
  initialDueOnly = false,
  initialNow,
  initialCount = 5,
  initialTopic = "",
  initialStages,
  initialTasks,
}: {
  accountId: string;
  goalId?: string;
  resourceId?: string;
  initialCount?: number;
  initialTopic?: string;
  initialHistory: ReturnType<typeof practiceHistory>;
  initialDueOnly?: boolean;
  initialNow: number;
  initialStages: PrepStage[];
  initialTasks: PrepTask[];
}): ReactElement {
  const [count, setCount] = useState(initialCount),
    [topic, setTopic] = useState(initialTopic),
    [session, setSession] = useState<Session | null>(null),
    [answers, setAnswers] = useState<string[][]>([]),
    [index, setIndex] = useState(0),
    [result, setResult] = useState<Result | null>(null),
    [history, setHistory] = useState(initialHistory),
    [showMastered, setShowMastered] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [confirmMissing, setConfirmMissing] = useState(false);
  const [dueOnly, setDueOnly] = useState(initialDueOnly);
  const [searchIds, setSearchIds] = useState<string[] | null>(null);
  const onSearchResults = useCallback((ids: string[] | null) => setSearchIds(ids), []);
  const searchableMistakes = useMemo(
    () =>
      history.mistakes
        .filter((mistake) => !mistake.mastered)
        .map(({ id, stem, topic, answers, response }) => ({ id, stem, topic, answers, response })),
    [history.mistakes],
  );
  const [adjustment, setAdjustment] = useState<AssistantAnswer | null>(null);
  const [planSelection, setPlanSelection] = useState<{ id: string; indices: number[] } | null>(
    null,
  );
  const [savedPlanId, setSavedPlanId] = useState("");
  const [previewBaseline, setPreviewBaseline] = useState<{
    stages: PrepStage[];
    tasks: PrepTask[];
  } | null>(null);
  const [previewLeaving, setPreviewLeaving] = useState(false);
  const [selectionTick, setSelectionTick] = useState(0);
  const [preparation, setPreparation] = useState({ stages: initialStages, tasks: initialTasks });
  const isMounted = useRef(false);
  const leaveTimer = useRef<number | null>(null);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    };
  }, []);
  const plan = adjustment?.planCard?.plan;
  const selectedPlanIndices = useMemo(
    () =>
      plan && planSelection?.id === plan.id
        ? planSelection.indices
        : (plan?.items.map((_, itemIndex) => itemIndex) ?? []),
    [plan, planSelection],
  );
  const planValidationError = useMemo(() => {
    if (!plan?.weekStart || savedPlanId === plan.id) return "";
    const selectedItems = selectedPlanIndices.flatMap((itemIndex) => {
      const item = plan.items[itemIndex];
      return item ? [item] : [];
    });
    if (!selectedItems.length) return "";
    try {
      checkStudyChanges(
        (previewBaseline ?? preparation).tasks,
        selectedItems,
        plan.weekStart,
        plan.minutes,
      );
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "所选任务暂时无法验证。";
    }
  }, [plan, savedPlanId, previewBaseline, preparation, selectedPlanIndices]);
  async function refreshPreparation(): Promise<void> {
    if (!goalId) return;
    const response = await fetch(`/api/preparation?${new URLSearchParams({ goal: goalId })}`);
    if (!response.ok) throw new Error("计划已保存，重新加载后可查看最新航线。");
    const value = (await response.json()) as {
      state: { stages: PrepStage[]; tasks: PrepTask[] };
    };
    if (!isMounted.current) return;
    setPreparation({ stages: value.state.stages, tasks: value.state.tasks });
    if (plan) setSavedPlanId(plan.id);
  }
  async function adjustPlan(): Promise<void> {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        goalId,
        useContext: true,
        learning: true,
        planning: true,
        question: "根据我的练习和完成记录调整学习计划",
        requestId: createClientId(),
      }),
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || "计划生成失败。");
    if (!isMounted.current) return;
    if (leaveTimer.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setPreviewLeaving(false);
    if (value?.planCard) {
      setPreviewBaseline({ stages: preparation.stages, tasks: preparation.tasks });
      setSelectionTick(0);
    }
    setAdjustment(value);
  }
  const current = session?.items[index];
  async function post<T>(action: string, data: unknown): Promise<T> {
    const response = await fetch("/api/practice?action=" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || "请重试。");
    return value;
  }
  async function refresh(): Promise<void> {
    const response = await fetch("/api/practice" + (goalId ? "?goal=" + goalId : ""), {
      cache: "no-store",
    });
    if (response.ok) setHistory(await response.json());
  }
  async function run(operation: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await operation();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  async function start(focus = topic, source = resourceId, retryItemId?: string): Promise<void> {
    const next = await post<Session>("start", {
      goalId,
      resourceId: source,
      count,
      topic: focus,
      retryItemId,
    });
    setSession(next);
    setAnswers(next.items.map(() => []));
    setResult(null);
    setAdjustment(null);
    setPreviewBaseline(null);
    setPreviewLeaving(false);
    setSelectionTick(0);
    setSavedPlanId("");
    if (leaveTimer.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setIndex(0);
    setConfirmMissing(false);
    if (next.items.length < count)
      setMessage(
        next.items.length
          ? "资料不足，只生成了 " + next.items.length + " 题。"
          : "未找到可出题的原文。请更换知识点或选择其他学习资料。",
      );
  }
  async function submit(): Promise<void> {
    if (!session) return;
    if (answers.some((a) => !a.some((value) => value.trim())) && !confirmMissing) {
      setConfirmMissing(true);
      setMessage("还有题目未答，可返回补充，或再次点击提交。");
      return;
    }
    setResult(await post<Result>("submit", { id: session.id, responses: answers }));
    await refresh();
  }
  function change(values: string[]): void {
    setAnswers((previous) => previous.map((a, i) => (i === index ? values : a)));
    setConfirmMissing(false);
  }
  function changePlanSelection(planId: string, selected: number[]): void {
    setPlanSelection({ id: planId, indices: selected });
    setSelectionTick((tick) => tick + 1);
  }
  function dismissAdjustment(): void {
    if (leaveTimer.current) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAdjustment(null);
      setPreviewBaseline(null);
      setPreviewLeaving(false);
      return;
    }
    setPreviewLeaving(true);
    leaveTimer.current = window.setTimeout(() => {
      if (!isMounted.current) return;
      leaveTimer.current = null;
      setAdjustment(null);
      setPreviewBaseline(null);
      setPreviewLeaving(false);
    }, 200);
  }
  return (
    <div className="practice-book mx-auto space-y-5">
      <h1 className="practice-title">专项练习</h1>
      <section className="practice-entry surface">
        <label>
          知识点（选填）
          <input
            className="block w-full rounded border p-3"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            maxLength={90}
          />
        </label>
        <label>
          题量{" "}
          <select
            value={count}
            className="min-h-11 rounded border px-2"
            onChange={(e) => setCount(Number(e.target.value))}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>{" "}
        <button
          className="button-primary min-h-11"
          disabled={busy || (!!current && !result)}
          onClick={() => void run(() => start())}
        >
          练 {count} 题
        </button>
      </section>
      {message && <p role="status">{message}</p>}
      {current && !result && (
        <section className="practice-question surface">
          <p className="practice-meta">
            {session?.mode === "mock" ? "模拟练习" : "AI 生成"} · 第 {index + 1} /{" "}
            {session?.items.length} 题 · {current.kind}
          </p>
          <div className="practice-progress" aria-hidden="true">
            <span style={{ width: `${((index + 1) / (session?.items.length || 1)) * 100}%` }} />
          </div>
          {current.audioScript && <ListeningPlayer script={current.audioScript} />}
          <h2 className="practice-stem">{current.stem}</h2>
          {current.options.length ? (
            <div className="practice-options">
              {current.options.map((option) => (
                <label
                  key={option}
                  className={
                    answers[index]?.includes(option)
                      ? "practice-option is-selected"
                      : "practice-option"
                  }
                >
                  <input
                    type={current.kind === "多选" ? "checkbox" : "radio"}
                    checked={answers[index]?.includes(option) || false}
                    onChange={(e) =>
                      change(
                        current.kind === "多选"
                          ? e.target.checked
                            ? [...(answers[index] || []), option]
                            : (answers[index] || []).filter((a) => a !== option)
                          : [option],
                      )
                    }
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          ) : (
            <textarea
              aria-label="我的答案"
              className="practice-textarea w-full rounded-[10px] border p-3"
              maxLength={1500}
              value={answers[index]?.[0] || ""}
              onChange={(e) => change([e.target.value])}
            />
          )}
          <div className="practice-footer">
            <button
              className="button-secondary"
              disabled={busy || index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              上一题
            </button>
            {index + 1 < (session?.items.length || 0) ? (
              <button className="button-primary" onClick={() => setIndex((i) => i + 1)}>
                下一题
              </button>
            ) : (
              <button className="button-primary" disabled={busy} onClick={() => void run(submit)}>
                {confirmMissing ? "确认提交" : "提交答案"}
              </button>
            )}
          </div>
        </section>
      )}
      {result && (
        <section className="practice-result surface">
          <div className="practice-summary">
            <div className="whale-hero">
              <AssistantMascot
                mood={result.grades.some((grade) => grade.points > 0) ? "complete" : "idle"}
              />
            </div>
            <h2>
              本次得分{" "}
              <span className="practice-score-num">
                {Number(result.grades.reduce((a, g) => a + g.points, 0).toFixed(2))}
              </span>{" "}
              / <span className="practice-score-total">{result.questions.length}</span>
            </h2>
          </div>
          {goalId && (
            <button
              className="button-secondary min-h-11"
              disabled={busy}
              onClick={() => void run(adjustPlan)}
            >
              结合本次练习调整计划
            </button>
          )}
          {adjustment?.planCard ? (
            <PreparationVoyage
              key={`voyage-${adjustment.planCard.plan.id}`}
              stages={(previewBaseline ?? preparation).stages}
              tasks={(previewBaseline ?? preparation).tasks}
              topics={history.topics}
              today={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(
                new Date(initialNow),
              )}
              proposal={adjustment.planCard.plan}
              selectedIndices={selectedPlanIndices}
              goalId={goalId}
              title="航线调整预览"
              view="preview"
              saved={adjustment.planCard.plan.id === savedPlanId}
              leaving={previewLeaving}
              selectionTick={selectionTick}
            />
          ) : null}
          {adjustment?.planCard ? (
            <AgentPlanCard
              key={`plan-${adjustment.planCard.plan.id}`}
              card={adjustment.planCard}
              selectedIndices={selectedPlanIndices}
              validationError={planValidationError}
              onSelectionChange={(indices) =>
                changePlanSelection(adjustment.planCard!.plan.id, indices)
              }
              onConfirmed={refreshPreparation}
              onRetrySaved={refreshPreparation}
              onDismissed={dismissAdjustment}
            />
          ) : (
            adjustment && <p>{adjustment.answer}</p>
          )}
          {result.questions.map((q, i) => (
            <details key={i} className="practice-result-item">
              <summary className="practice-result-summary">
                <span
                  className={
                    result.grades[i]?.correct
                      ? "practice-result-icon"
                      : "practice-result-icon is-wrong"
                  }
                >
                  {result.grades[i]?.correct ? (
                    <CircleCheck size={20} strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <CircleX size={20} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </span>
                <span>{result.grades[i]?.correct ? "答对" : "需复习"}</span>
                {q.kind === "简答" && (
                  <span className="practice-selfcheck">
                    <ClipboardCheck size={18} strokeWidth={1.8} aria-hidden="true" />
                    需自评
                  </span>
                )}
                <span className="practice-result-stem">{q.stem}</span>
              </summary>
              <p className="practice-original">原题：{q.stem}</p>
              <p className="practice-mine">我的作答：{answers[i]?.join("、") || "未答"}</p>
              <p>参考答案：{q.answers.join("、")}</p>
              {q.audioScript && <ListeningPlayer script={q.audioScript} revealed />}
              <p>
                {q.kind === "简答" ? "AI 评分，仅供参考 · " : ""}
                {result.grades[i]?.reason}
              </p>
              {result.grades[i]?.evidence && <blockquote>{result.grades[i]?.evidence}</blockquote>}
              <blockquote>{q.quote}</blockquote>
              <Link className="underline" href={"/learn/" + q.resourceId + "#learning-content"}>
                查看资料原文
              </Link>
              <ContentFeedback
                id={q.resourceId}
                label="报告此题问题"
                answer={q.stem}
                citations={[
                  {
                    id: q.resourceId,
                    version: q.version,
                    quote: q.quote,
                    title: q.topic,
                    url: "/learn/" + q.resourceId,
                    scope: "",
                    checkedAt: "",
                  },
                ]}
              />
            </details>
          ))}
        </section>
      )}
      <TopicProgressList goalId={goalId} topics={history.topics} mistakes={history.mistakes} />
      {!history.mistakes.length && !current && (
        <WhaleEmptyState message="错题本还是空的，完成一次练习后可以在这里复习。">
          <button
            className="button-primary"
            disabled={busy}
            onClick={() => void run(() => start())}
          >
            开始第一次练习
          </button>
        </WhaleEmptyState>
      )}
      {!!history.mistakes.length && (
        <section className="practice-mistakes surface">
          <h2>错题本</h2>
          <div className="practice-filters">
            <MistakeSemanticSearch
              accountId={accountId}
              mistakes={searchableMistakes}
              onVisibleChange={onSearchResults}
            />
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={showMastered}
                onChange={(event) => setShowMastered(event.target.checked)}
              />
              查看已掌握
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={dueOnly}
                onChange={(event) => setDueOnly(event.target.checked)}
              />
              只看今天到期
            </label>
          </div>
          {history.mistakes
            .filter((m) => m.mastered === showMastered)
            .filter((m) => !searchIds || searchIds.includes(m.id))
            .filter((m) => !dueOnly || (m.nextReviewAt <= initialNow && !m.mastered))
            .map((m) => (
              <details key={m.id} className="practice-mistake-item">
                <summary className="practice-mistake-summary">
                  <span className="practice-mistake-state">{m.mastered ? "已掌握" : "待复习"}</span>
                  <span className="practice-mistake-stem">{m.stem}</span>
                  <span className="practice-mistake-meta">
                    {m.mastered
                      ? "已掌握"
                      : m.nextReviewAt <= initialNow
                        ? `已到期 · 间隔 ${m.intervalDays} 天`
                        : `下次复习：${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "medium" }).format(m.nextReviewAt)}`}
                  </span>
                </summary>
                <p>
                  {new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai" }).format(
                    m.submittedAt,
                  )}{" "}
                  · {m.topic} · 我的答案：{m.response.join("、") || "未答"} · 参考答案：
                  {m.answers.join("、")}
                </p>
                <p className="text-sm text-muted-foreground">
                  {m.mastered
                    ? "已掌握"
                    : m.nextReviewAt <= initialNow
                      ? `复习浮标 · 已到期 · 当前间隔 ${m.intervalDays} 天`
                      : `下次复习：${new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "medium" }).format(m.nextReviewAt)}`}
                </p>
                {!m.mastered && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={busy}
                      className="button-secondary min-h-11"
                      onClick={() =>
                        void run(async () => {
                          await post("review", { id: m.id, correct: true });
                          await refresh();
                        })
                      }
                    >
                      记住了 · 延后复习
                    </button>
                    <button
                      disabled={busy}
                      className="button-secondary min-h-11"
                      onClick={() =>
                        void run(async () => {
                          await post("review", { id: m.id, correct: false });
                          await refresh();
                        })
                      }
                    >
                      还不熟 · 明天再复习
                    </button>
                  </div>
                )}
                <button
                  disabled={busy}
                  className="button-secondary"
                  onClick={() =>
                    void run(async () => {
                      await post("mastery", { id: m.id, mastered: !m.mastered });
                      await refresh();
                    })
                  }
                >
                  {m.mastered ? "恢复复习" : "标记已掌握"}
                </button>{" "}
                {m.resourceId && (
                  <button
                    disabled={busy || (!!current && !result)}
                    className="button-secondary"
                    onClick={() => void run(() => start(m.topic, m.resourceId, m.id))}
                  >
                    再练一次
                  </button>
                )}
              </details>
            ))}
        </section>
      )}
    </div>
  );
}
