"use client";
import dynamic from "next/dynamic";
import { StudyImageInput } from "./study-image-input";
import { ContentFeedback } from "@/components/content-feedback";
const AgentScheduleCard = dynamic(() =>
  import("./agent-schedule-card").then((m) => m.AgentScheduleCard),
);
const AgentPlanCard = dynamic(() => import("./agent-plan-card").then((m) => m.AgentPlanCard));
import { AssistantMascot } from "@/components/assistant-mascot";
import { readAssistantStream } from "@/lib/assistant-stream";
import type { AgentStep } from "@/domain/agent-plan";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { ExamCategoryId } from "@/domain/exam-catalog";
import { usePathname } from "next/navigation";
import type { ReactElement } from "react";
import type { AssistantAnswer } from "@/domain/assistant";
interface State {
  mode: string;
  policy: { enabled: boolean; hourlyLimit: number };
  usage: {
    questions: number;
    failed: number;
    modelRequests: number;
    inputTokens: number;
    outputTokens: number;
    unknownTokenCalls: number;
  };
  conversations: Array<{ id: string; title: string }>;
  goals: Array<{ id: string; category: string; edition: string }>;
  messages: Array<{ role: string; payload: { question?: string } & Partial<AssistantAnswer> }>;
}
export function ExamAssistantWidget(): ReactElement | null {
  const pathname = usePathname();
  if (/^\/(login|register|recover|welcome)(?:\/|$)/.test(pathname)) return null;
  return <AssistantPanel />;
}
function AssistantPanel(): ReactElement {
  const [open, setOpen] = useState(false),
    [state, setState] = useState<State | null>(null),
    [conversation, setConversation] = useState(""),
    [question, setQuestion] = useState(""),
    [goal, setGoal] = useState(""),
    [context, setContext] = useState(false),
    [learning, setLearning] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const photoDraft = useRef(false);
  const [photoAnswer, setPhotoAnswer] = useState<{
    question: string;
    answer: string;
    id: string;
    goalId?: string;
  } | null>(null);
  const [photoSaved, setPhotoSaved] = useState(false);
  const [partial, setPartial] = useState("");
  const [activeStep, setActiveStep] = useState("");
  const [finishedSteps, setFinishedSteps] = useState<AgentStep[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const scrollArea = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useEffect(() => {
    const area = scrollArea.current;
    if (area && busy && following.current) area.scrollTop = area.scrollHeight;
  }, [busy, partial, activeStep, finishedSteps]);
  const historyAbort = useRef<AbortController | null>(null);
  const historySequence = useRef(0);
  const sendSequence = useRef(0);
  const pending = useRef(false);
  const editRevision = useRef(0);
  const attempt = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const abort = useRef<AbortController | null>(null),
    trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(async (id = ""): Promise<void> => {
    historyAbort.current?.abort();
    const controller = new AbortController();
    historyAbort.current = controller;
    const sequence = ++historySequence.current;
    try {
      const response = await fetch(
        `/api/assistant${id ? `?conversation=${encodeURIComponent(id)}` : ""}`,
        {
          cache: "no-store",
          signal: controller.signal,
        },
      );
      if (!response.ok) throw new Error("助手暂不可用，请稍后重试。");
      const latest: State = await response.json();
      if (!controller.signal.aborted && sequence === historySequence.current) setState(latest);
    } catch {
      if (!controller.signal.aborted && sequence === historySequence.current)
        setError("无法读取助手，请重试。");
    } finally {
      if (!controller.signal.aborted && sequence === historySequence.current)
        setHistoryLoading(false);
    }
  }, []);
  const close = useCallback((): void => {
    sendSequence.current++;
    abort.current?.abort();
    historyAbort.current?.abort();
    historySequence.current++;
    setHistoryLoading(false);
    photoDraft.current = false;
    setPhotoAnswer(null);
    setOpen(false);
    setPartial("");
    setActiveStep("");
    setFinishedSteps([]);
    trigger.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, close]);
  useEffect(
    () => () => {
      abort.current?.abort();
      historyAbort.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const openForGoal = (event: Event): void => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "string") return;
      setGoal(event.detail);
      setContext(true);
      setOpen(true);
      setError("");
      setLearning(true);
      void load(conversation);
    };
    window.addEventListener("study-assistant:open", openForGoal);
    return () => window.removeEventListener("study-assistant:open", openForGoal);
  }, [conversation, load]);
  async function send(): Promise<void> {
    if (pending.current || historyLoading || !question.trim()) return;
    pending.current = true;
    const sequence = ++sendSequence.current;
    setPartial("");
    setActiveStep("");
    setFinishedSteps([]);
    const isPhoto = photoDraft.current;
    const submitted = {
      question,
      goalId: goal || undefined,
      useContext: context,
      planning:
        (!!goal &&
          context &&
          /计划|规划|排一下|安排学习|日程|通知|改期|改到|练\s*\d+\s*题|练习题|出题|材料|自检|自查/u.test(
            question,
          )) ||
        undefined,
      learning,
      conversationId: conversation || undefined,
    };
    const revision = editRevision.current;
    const fingerprint = JSON.stringify(submitted);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, requestId: crypto.randomUUID() };
    setBusy(true);
    setError("");
    abort.current = new AbortController();
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        signal: abort.current.signal,
        body: JSON.stringify({ requestId: attempt.current.requestId, ...submitted }),
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "回答失败");
      const answer = response.headers.get("Content-Type")?.includes("text/event-stream")
        ? await readAssistantStream(response, (event) => {
            if (sequence !== sendSequence.current) return;
            if (event.type === "text") setPartial((value) => value + event.text);
            if (event.type === "step") {
              setActiveStep(
                event.running
                  ? [event.step.label, event.step.parameterSummary].filter(Boolean).join(" · ")
                  : "",
              );
              if (!event.running) setFinishedSteps((values) => [...values, event.step]);
            }
          })
        : ((await response.json()) as AssistantAnswer);
      if (sequence !== sendSequence.current) return;
      if (isPhoto) {
        setPhotoAnswer({
          question: submitted.question,
          answer: answer.answer,
          id: attempt.current!.requestId,
          goalId: submitted.goalId,
        });
        setPhotoSaved(false);
        photoDraft.current = false;
      }
      if (answer.conversationId) {
        setHistoryLoading(true);
        setConversation(answer.conversationId);
        await load(answer.conversationId);
      } else
        setState((previous) =>
          previous
            ? {
                ...previous,
                messages: [
                  ...previous.messages,
                  { role: "user", payload: { question } },
                  { role: "assistant", payload: answer },
                ],
              }
            : previous,
        );
      setPartial("");
      setFinishedSteps([]);
      setActiveStep("");
      attempt.current = null;
      if (sequence === sendSequence.current && editRevision.current === revision) setQuestion("");
    } catch (cause) {
      if (sequence !== sendSequence.current) return;
      attempt.current = null;
      setError(
        cause instanceof Error && cause.name === "AbortError"
          ? "已停止等待回复。"
          : cause instanceof Error
            ? cause.message
            : "请求失败，可重试。",
      );
    } finally {
      pending.current = false;
      setBusy(false);
      abort.current = null;
      void fetch("/api/assistant")
        .then(async (response) => {
          if (!response.ok) return;
          const latest = await response.json();
          setState((previous) => (previous ? { ...previous, usage: latest.usage } : previous));
        })
        .catch(() => undefined);
    }
  }
  return (
    <div className="assistant-widget fixed right-3 bottom-3 z-50 sm:right-5 sm:bottom-5">
      <button
        ref={trigger}
        aria-label="打开考试学习AI助手"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            setState(null);
            setHistoryLoading(true);
            setError("");
            void load(conversation);
          }
          if (open) close();
          else setOpen(true);
        }}
        className="assistant-trigger flex items-center gap-2 rounded-full border bg-card p-3 shadow-lg"
      >
        <AssistantMascot thinking={busy} />
        <span className="hidden sm:inline">考试学习助手</span>
      </button>
      {open && (
        <section
          role="dialog"
          aria-label="考试学习AI助手"
          className="assistant-panel absolute right-0 bottom-20 flex h-[min(82dvh,800px)] w-[min(30rem,calc(100vw-3rem))] flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b pb-3">
            <div className="flex items-center gap-2">
              <AssistantMascot thinking={busy} />
              <div>
                <h2 className="text-base font-semibold">考试学习AI助手</h2>
                <p className="text-xs text-muted-foreground">
                  {busy ? "正在认真思考…" : error ? "暂时没有回答，可以重试" : "陪你安排每一步备考"}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="rounded-lg px-3 text-sm text-muted-foreground"
              onClick={close}
            >
              关闭
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <div
              ref={scrollArea}
              onScroll={(event) => {
                const area = event.currentTarget;
                following.current = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
              }}
              className="assistant-scroll min-h-0 flex-1 space-y-4 overflow-y-auto pr-1"
            >
              {historyLoading && <p role="status">正在读取会话…</p>}
              <p className="text-xs leading-6 text-muted-foreground">
                {state?.mode === "mock"
                  ? "演示模式 · 资料检索"
                  : "问考试、找资料，也可以一起制定学习计划。"}
              </p>
              {state && !state.policy.enabled && (
                <p role="status" className="text-xs">
                  助手暂不可用，你仍可浏览考试与资料。
                </p>
              )}
              <details className="text-sm">
                <summary>历史会话</summary>
                <label>
                  私有会话
                  <select
                    disabled={busy}
                    value={conversation}
                    onChange={(event) => {
                      setHistoryLoading(true);
                      setConversation(event.target.value);
                      setError("");
                      void load(event.target.value);
                    }}
                    className="w-full rounded border p-2"
                  >
                    <option value="">新会话</option>
                    {state?.conversations.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex gap-4 text-sm">
                  <button
                    disabled={busy}
                    className="underline"
                    onClick={() => {
                      setHistoryLoading(true);
                      setConversation("");
                      void load();
                      setState((previous) => (previous ? { ...previous, messages: [] } : previous));
                    }}
                  >
                    新建会话
                  </button>
                  <button
                    disabled={busy || historyLoading || !conversation}
                    className="underline"
                    onClick={async () => {
                      if (pending.current) return;
                      pending.current = true;
                      const sequence = ++sendSequence.current;
                      setBusy(true);
                      setError("");
                      try {
                        const response = await fetch("/api/assistant", {
                          method: "DELETE",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ id: conversation }),
                        });
                        if (!response.ok) throw new Error("删除失败");
                        if (sequence !== sendSequence.current) return;
                        setHistoryLoading(true);
                        setConversation("");
                        await load();
                      } catch {
                        if (sequence === sendSequence.current) setError("删除失败，请重试。");
                      } finally {
                        pending.current = false;
                        setBusy(false);
                      }
                    }}
                  >
                    删除当前历史
                  </button>
                </div>
              </details>
              <div className="space-y-4" aria-live="polite">
                {state?.messages.map((message, index) => (
                  <article key={index} className="rounded border p-3 text-sm">
                    <strong>{message.role === "user" ? "你" : "助手"}</strong>
                    <p className="whitespace-pre-wrap">
                      {message.payload.question ?? message.payload.answer}
                    </p>
                    {message.payload.agentSteps && (
                      <details className="my-2">
                        <summary>查看规划步骤（{message.payload.agentSteps.length}）</summary>
                        <ol>
                          {message.payload.agentSteps.map((step, i) => (
                            <li key={i}>
                              {step.failed ? "×" : "✓"} {step.label} · {step.parameterSummary}{" "}
                              {step.summary} · {step.elapsedMs} ms
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                    {message.payload.agentSteps?.some((step) => step.name === "askStudent") && (
                      <div className="flex flex-wrap gap-2">
                        {[
                          "每天30分钟，继续规划",
                          "每周能学10小时，继续规划",
                          "跳过，先按默认时间规划",
                        ].map((option) => (
                          <button
                            type="button"
                            className="button-secondary min-h-11"
                            disabled={busy}
                            key={option}
                            onClick={() => {
                              setQuestion(option);
                              editRevision.current++;
                              input.current?.focus();
                            }}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                    {!message.payload.conversationId &&
                      (message.payload.planCard || message.payload.scheduleCard) && (
                        <p className="mt-2 text-xs">本次会话未保存，刷新页面后请重新生成提案。</p>
                      )}
                    {message.payload.scheduleCard && (
                      <AgentScheduleCard
                        key={message.payload.scheduleCard.schedule.id}
                        card={message.payload.scheduleCard}
                      />
                    )}
                    {message.payload.planCard && (
                      <AgentPlanCard
                        key={message.payload.planCard.plan.id}
                        card={message.payload.planCard}
                      />
                    )}
                    {message.payload.warning && (
                      <p className="mt-2 text-xs">{message.payload.warning}</p>
                    )}
                    {(message.payload.actionLink?.href.startsWith("/me/schedule?") ||
                      message.payload.actionLink?.href.startsWith("/practice?") ||
                      message.payload.actionLink?.href.startsWith("/me/preparation?") ||
                      message.payload.actionLink?.href.startsWith("/campus?")) && (
                      <Link
                        className="button-secondary mt-3"
                        href={message.payload.actionLink.href}
                      >
                        {message.payload.actionLink.label}
                      </Link>
                    )}
                    {message.payload.answer && (
                      <ContentFeedback
                        answer={message.payload.answer}
                        citations={message.payload.citations}
                      />
                    )}
                    {message.payload.citations?.map((citation) => (
                      <details key={citation.id}>
                        <summary>
                          {citation.title}
                          {citation.sourceType === "非官方参考" && " · 第三方参考"}
                        </summary>
                        <blockquote className="whitespace-pre-wrap">{citation.quote}</blockquote>
                        <p>
                          {citation.scope} · 更新：{citation.checkedAt}
                        </p>
                        <a className="underline" href={citation.url}>
                          核对来源详情
                        </a>
                      </details>
                    ))}
                  </article>
                ))}
              </div>
              {busy && !activeStep && !partial && <p role="status">正在思考…</p>}
              {(finishedSteps.length > 0 || activeStep || partial) && (
                <section className="rounded-xl border p-3 text-sm">
                  {!!finishedSteps.length && (
                    <details>
                      <summary className="min-h-11">已完成 {finishedSteps.length} 步</summary>
                      <ol>
                        {finishedSteps.map((s, i) => (
                          <li key={i}>
                            {s.failed ? "×" : "✓"} {s.label} · {s.parameterSummary}{" "}
                            {s.failed ? "失败" : s.summary} · {s.elapsedMs} ms
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {activeStep && busy && <p role="status">{activeStep}…</p>}
                  {partial && (
                    <p className="whitespace-pre-wrap" aria-live="off">
                      {partial}
                    </p>
                  )}
                </section>
              )}
              {error && !busy && question.trim() && (
                <button className="button-secondary min-h-11" onClick={() => void send()}>
                  重试回答
                </button>
              )}
              <div className="flex flex-wrap gap-2" aria-label="示例问题">
                {[
                  "本考期的报名条件和截止时间是什么？",
                  "请帮我安排一周的基础复习计划。",
                  "我需要准备哪些报名材料？",
                ].map((example, index) => (
                  <button
                    key={example}
                    type="button"
                    disabled={busy}
                    className="assistant-suggestion rounded-lg border px-3 py-2 text-left text-xs"
                    onClick={() => {
                      editRevision.current++;
                      setQuestion(example);
                      setLearning(index === 1);
                      input.current?.focus();
                    }}
                  >
                    {example}
                  </button>
                ))}
              </div>
              <details>
                <summary>回答设置</summary>
                <div className="mt-3 space-y-3">
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      disabled={busy}
                      type="checkbox"
                      checked={learning}
                      onChange={(event) => setLearning(event.target.checked)}
                    />{" "}
                    学习讲解/练习建议（AI生成）
                  </label>
                  <label className="block text-sm">
                    考试目标
                    <select
                      value={goal}
                      disabled={busy}
                      onChange={(event) => setGoal(event.target.value)}
                      className="mt-2 w-full rounded-lg border p-2"
                    >
                      <option value="">不选择</option>
                      {state?.goals.map((item) => (
                        <option value={item.id} key={item.id}>
                          {CATEGORY_LABELS[item.category as ExamCategoryId] ?? item.category} ·{" "}
                          {item.edition}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={context}
                      onChange={(event) => setContext(event.target.checked)}
                    />{" "}
                    本次使用所选目标的考试、地区、考期
                  </label>
                </div>
              </details>
            </div>
            <form
              className="shrink-0 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <StudyImageInput
                disabled={busy}
                onText={(text, isPhoto) => {
                  photoDraft.current = isPhoto;
                  setLearning(true);
                  editRevision.current++;
                  setQuestion(text);
                  input.current?.focus();
                }}
              />
              {photoAnswer && (
                <button
                  type="button"
                  className="button-secondary min-h-11"
                  disabled={photoSaved || busy}
                  onClick={async () => {
                    try {
                      const res = await fetch("/api/practice?action=save-photo", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(photoAnswer),
                      });
                      if (!res.ok) throw Error("保存失败，请重试。");
                      setPhotoSaved(true);
                    } catch {
                      setError("错题未保存，请重试。");
                    }
                  }}
                >
                  {photoSaved ? "已加入错题本" : "将拍题讲解加入错题本"}
                </button>
              )}
              <label className="block shrink-0 text-sm">
                你的问题
                <textarea
                  ref={input}
                  maxLength={3000}
                  required
                  value={question}
                  onChange={(event) => {
                    editRevision.current++;
                    setQuestion(event.target.value);
                  }}
                  className="mt-2 h-20 min-h-16 w-full resize-none rounded-xl border p-3 text-sm"
                  placeholder="例如：本考期的报名条件是什么？"
                />
              </label>
              <div className="flex gap-4">
                <button
                  disabled={
                    busy || historyLoading || !state || !state.policy.enabled || !question.trim()
                  }
                  className="button-primary"
                >
                  {busy ? "正在回答…" : "发送"}
                </button>
                {busy && (
                  <button type="button" onClick={() => abort.current?.abort()}>
                    取消
                  </button>
                )}
              </div>
              <p className="text-xs leading-6 text-muted-foreground">
                回答由AI生成，你的问题及相关参考信息会用于生成回答。
                <Link className="ml-1 text-primary underline" href="/learn#assistant-privacy">
                  隐私设置
                </Link>
              </p>
              <p role="status" className="text-sm text-red-700">
                {error}
                {error && !busy && (
                  <button
                    type="button"
                    className="ml-2 underline"
                    onClick={() => {
                      setHistoryLoading(true);
                      setError("");
                      void load(conversation);
                    }}
                  >
                    重试
                  </button>
                )}
              </p>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
