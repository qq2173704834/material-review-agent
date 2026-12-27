"use client";
import { PartnerContext } from "./partner-context";
import type { PreferenceConsent } from "@/domain/assistant";
import { StudyImageInput } from "./study-image-input";
import { ContentFeedback } from "@/components/content-feedback";
import { AgentResultCardView } from "./agent-result-card-view";
import { AssistantMascot } from "@/components/assistant-mascot";
import { readAssistantStream } from "@/lib/assistant-stream";
import { createClientId } from "@/lib/client-id";
import type { AgentStep } from "@/domain/agent-plan";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { ExamCategoryId } from "@/domain/exam-catalog";
import { usePathname } from "next/navigation";
import { CircleAlert, CircleCheck, LoaderCircle, Minus, SendHorizontal } from "lucide-react";
import type { ReactElement } from "react";
import type { AssistantAnswer, AssistantSafetyChecks } from "@/domain/assistant";
import type { AgentCardState } from "@/domain/agent-result-card";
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
  goals: Array<{ id: string; category: string; edition: string; updatedAt: string }>;
  messages: Array<{
    role: string;
    payload: {
      question?: string;
      cardState?: AgentCardState;
      cardEvent?: { text: string };
    } & Partial<AssistantAnswer>;
  }>;
}
export function ExamAssistantWidget(): ReactElement | null {
  const pathname = usePathname();
  if (
    /^\/(login|register|recover|welcome|about\/judges|national-evaluation)(?:\/|$)/.test(pathname)
  )
    return null;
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
  const consent = useRef<PreferenceConsent | null>(null);
  const [receipt, setReceipt] = useState<AssistantAnswer["preferenceReceipt"]>();
  const selectedGoal = state?.goals.find((item) => item.id === goal);
  const target = selectedGoal
    ? (CATEGORY_LABELS[selectedGoal.category as ExamCategoryId] ?? selectedGoal.category) +
      " · " +
      selectedGoal.edition
    : "";
  const [celebrating, setCelebrating] = useState(false);
  const photoDraft = useRef(false);
  const celebrationTimer = useRef<number | undefined>(undefined);
  const [photoAnswer, setPhotoAnswer] = useState<{
    question: string;
    answer: string;
    id: string;
    goalId?: string;
  } | null>(null);
  const [photoSaved, setPhotoSaved] = useState(false);
  const [partial, setPartial] = useState("");
  const [activeStep, setActiveStep] = useState<AgentStep | null>(null);
  const [finishedSteps, setFinishedSteps] = useState<AgentStep[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const scrollArea = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const revealReply = useRef(false);
  const replyEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = scrollArea.current;
    if (!area || !revealReply.current || !following.current) return;
    const top = area.getBoundingClientRect().top;
    if (busy) {
      const end = replyEnd.current?.getBoundingClientRect().top;
      if (end !== undefined) area.scrollTop += end - top - area.clientHeight + 8;
    } else {
      revealReply.current = false;
      const last = area.querySelector<HTMLElement>(
        '.assistant-message[data-role="assistant"]:last-child',
      );
      if (!error && last) area.scrollTop += last.getBoundingClientRect().top - top - 8;
    }
  }, [busy, partial, activeStep, finishedSteps, error]);
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("study-assistant:panel", { detail: { open } }));
  }, [open]);
  useEffect(() => {
    const celebrate = (): void => {
      window.clearTimeout(celebrationTimer.current);
      setCelebrating(true);
      celebrationTimer.current = window.setTimeout(() => setCelebrating(false), 900);
    };
    window.addEventListener("study-assistant:celebrate", celebrate);
    return () => {
      window.removeEventListener("study-assistant:celebrate", celebrate);
      window.clearTimeout(celebrationTimer.current);
    };
  }, []);
  const historyAbort = useRef<AbortController | null>(null);
  const historySequence = useRef(0);
  const sendSequence = useRef(0);
  const pending = useRef(false);
  const editRevision = useRef(0);
  const attempt = useRef<{ fingerprint: string; requestId: string } | null>(null);
  const abort = useRef<AbortController | null>(null),
    trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const assistantMood = error
    ? "error"
    : celebrating
      ? "adjusted"
      : busy && activeStep
        ? /search|retrieve|exams|resources|timeline/iu.test(activeStep.name)
          ? "reading"
          : /schedule|plan|practice|material/iu.test(activeStep.name)
            ? "planning"
            : "thinking"
        : busy
          ? "thinking"
          : finishedSteps.length
            ? "complete"
            : "idle";
  const load = useCallback(async (id = ""): Promise<void> => {
    setReceipt(undefined);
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
  useEffect(() => {
    const openAssistant = (): void => {
      setState(null);
      setHistoryLoading(true);
      setError("");
      void load(conversation);
      setOpen(true);
    };
    window.addEventListener("exam-assistant:open", openAssistant);
    return () => window.removeEventListener("exam-assistant:open", openAssistant);
  }, [conversation, load]);
  const restoreTriggerFocus = useRef(false);
  const close = useCallback((): void => {
    revealReply.current = false;
    restoreTriggerFocus.current = true;
    setReceipt(undefined);
    sendSequence.current++;
    abort.current?.abort();
    historyAbort.current?.abort();
    historySequence.current++;
    setHistoryLoading(false);
    photoDraft.current = false;
    setPhotoAnswer(null);
    setOpen(false);
    setPartial("");
    setActiveStep(null);
    setFinishedSteps([]);
  }, []);
  useEffect(() => {
    if (!open) {
      if (!restoreTriggerFocus.current) return;
      restoreTriggerFocus.current = false;
      if (trigger.current && getComputedStyle(trigger.current).display !== "none") {
        trigger.current.focus();
      } else {
        window.dispatchEvent(new Event("exam-assistant:focus-return"));
      }
      return;
    }
    restoreTriggerFocus.current = false;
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
  const send = useCallback(
    async (
      questionOverride?: string,
      options?: { learning?: boolean; goalId?: string },
    ): Promise<void> => {
      const activeQuestion = questionOverride ?? question;
      if (pending.current || historyLoading || !activeQuestion.trim()) return;
      pending.current = true;
      setReceipt(undefined);
      const sequence = ++sendSequence.current;
      setPartial("");
      setActiveStep(null);
      setFinishedSteps([]);
      const isPhoto = photoDraft.current;
      const previewConsent =
        !options && learning && context && consent.current?.goalId === goal
          ? consent.current
          : undefined;
      const submitted = {
        question: activeQuestion,
        // 仅手动发送当前问题可携带授权，快捷入口与自动提问不继承。
        preferenceConsent: state?.mode === "live" ? previewConsent : undefined,
        goalId: (options?.goalId ?? goal) || undefined,
        useContext: options?.goalId ? true : context,
        planning:
          (!!(options?.goalId ?? goal) &&
            (options?.goalId ? true : context) &&
            /计划|规划|排一下|安排学习|日程|通知|改期|改到|练\s*\d+\s*题|练习题|出题|材料|自检|自查|长难句|拆解句子|分析句子/u.test(
              activeQuestion,
            )) ||
          undefined,
        learning: options?.learning ?? learning,
        conversationId: conversation || undefined,
      };
      const revision = editRevision.current;
      const fingerprint = JSON.stringify(submitted);
      if (attempt.current?.fingerprint !== fingerprint)
        attempt.current = { fingerprint, requestId: createClientId() };
      following.current = true;
      revealReply.current = true;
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
                setActiveStep(event.running ? event.step : null);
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
                    { role: "user", payload: { question: submitted.question } },
                    { role: "assistant", payload: answer },
                  ],
                }
              : previous,
          );
        setPartial("");
        setFinishedSteps([]);
        setActiveStep(null);
        attempt.current = null;
        if (sequence === sendSequence.current && previewConsent)
          setReceipt(answer.preferenceReceipt ?? "not-provided");
        if (sequence === sendSequence.current && editRevision.current === revision) setQuestion("");
      } catch (cause) {
        if (sequence !== sendSequence.current) return;
        attempt.current = null;
        setActiveStep(null);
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
    },
    [context, conversation, goal, historyLoading, learning, load, question, state?.mode],
  );
  useEffect(() => {
    const startWithGoal = (event: Event): void => {
      if (!(event instanceof CustomEvent) || typeof event.detail !== "object" || !event.detail)
        return;
      const startup = event.detail as { goalId?: unknown; question?: unknown };
      if (typeof startup.goalId === "string" && typeof startup.question === "string") {
        setGoal(startup.goalId);
        setContext(true);
        setLearning(true);
        setQuestion(startup.question);
        setOpen(true);
        void send(startup.question, { goalId: startup.goalId, learning: true });
      }
    };
    window.addEventListener("study-assistant:startup", startWithGoal);
    return () => window.removeEventListener("study-assistant:startup", startWithGoal);
  }, [send]);
  const safetyMessages = state?.messages.filter(
    (message) => message.role === "assistant" && message.payload.safetyChecks,
  );
  const latestSafetyChecks = safetyMessages?.[safetyMessages.length - 1]?.payload.safetyChecks;
  return (
    <div
      className={`assistant-widget fixed right-3 bottom-3 z-50 sm:right-5 sm:bottom-5${open ? " is-open" : ""}`}
    >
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
        className={`assistant-trigger items-center gap-2 rounded-full border bg-card p-3 shadow-lg${open ? " invisible pointer-events-none" : ""}`}
      >
        <AssistantMascot thinking={busy && assistantMood === "thinking"} mood={assistantMood} />
        <span className="hidden sm:inline">考试学习助手</span>
      </button>
      {open && (
        <section
          role="dialog"
          aria-label="考试学习AI助手"
          className="assistant-panel assistant-dialog absolute right-0 bottom-20 flex flex-col overflow-hidden rounded-[20px] border bg-card shadow-xl"
        >
          <div className="assistant-head flex shrink-0 items-center justify-between gap-3 border-b">
            <div className="flex items-center gap-3">
              <AssistantMascot
                size={56}
                panel
                thinking={busy && assistantMood === "thinking"}
                mood={assistantMood}
              />
              <div>
                <h2 className="assistant-head-title">考试学习AI助手</h2>
                <p className="assistant-head-sub">
                  {busy ? "正在认真思考…" : error ? "暂时没有回答，可以重试" : "陪你安排每一步备考"}
                </p>
              </div>
            </div>
            <button type="button" className="assistant-close" onClick={close}>
              关闭
            </button>
          </div>
          <div className="assistant-body grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_224px]">
            <div className="flex min-h-0 flex-col gap-3">
              <div
                ref={scrollArea}
                onScroll={(event) => {
                  const area = event.currentTarget;
                  const end = replyEnd.current?.getBoundingClientRect().top;
                  following.current =
                    end === undefined || end - area.getBoundingClientRect().bottom < 48;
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
                <details className="assistant-fold">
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
                        setState((previous) =>
                          previous ? { ...previous, messages: [] } : previous,
                        );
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
                    <article
                      key={index}
                      data-role={message.role === "user" ? "user" : "assistant"}
                      className="assistant-message"
                    >
                      <strong>
                        {message.payload.cardEvent
                          ? "卡片操作"
                          : message.role === "user"
                            ? "你"
                            : "助手"}
                      </strong>
                      <p className="whitespace-pre-wrap">
                        {message.payload.cardEvent?.text ??
                          message.payload.question ??
                          message.payload.answer}
                      </p>
                      {message.payload.agentSteps && (
                        <details className="my-2">
                          <summary>已完成 {message.payload.agentSteps.length} 步</summary>
                          <AgentStepList steps={message.payload.agentSteps} />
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
                                editRevision.current++;
                                setQuestion(option);
                                void send(option, { learning: true });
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
                      {(
                        message.payload.resultCards ?? [
                          ...(message.payload.scheduleCard
                            ? [
                                {
                                  type: "schedule" as const,
                                  id: message.payload.scheduleCard.schedule.id,
                                  card: message.payload.scheduleCard,
                                },
                              ]
                            : []),
                          ...(message.payload.planCard
                            ? [
                                {
                                  type: "plan" as const,
                                  id: message.payload.planCard.plan.id,
                                  card: message.payload.planCard,
                                },
                              ]
                            : []),
                        ]
                      ).map((card) => (
                        <AgentResultCardView
                          key={card.id}
                          card={card}
                          cardState={message.payload.cardState}
                          conversationId={message.payload.conversationId}
                          onAction={() => {
                            if (message.payload.conversationId)
                              void load(message.payload.conversationId);
                          }}
                        />
                      ))}
                      {message.payload.warning && (
                        <p className="mt-2 text-xs">{message.payload.warning}</p>
                      )}
                      {(message.payload.actionLink?.href.startsWith("/me/schedule?") ||
                        message.payload.actionLink?.href.startsWith("/practice?") ||
                        message.payload.actionLink?.href.startsWith("/me/preparation?") ||
                        message.payload.actionLink?.href.startsWith("/campus?") ||
                        message.payload.actionLink?.href === "/learn/sentence") && (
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
                      {message.role === "assistant" && message.payload.safetyChecks && (
                        <details className="mt-3 rounded-xl border p-3 text-xs xl:hidden">
                          <summary className="min-h-8">本次检查</summary>
                          <SafetyGuardCard checks={message.payload.safetyChecks} />
                        </details>
                      )}
                    </article>
                  ))}
                </div>
                {busy && !activeStep && !partial && <p role="status">正在思考…</p>}
                {(finishedSteps.length > 0 || activeStep || partial) && (
                  <section aria-label="规划过程" className="rounded-xl border p-3 text-sm">
                    {busy && (
                      <p role="status" className="mb-2 font-medium">
                        正在规划第 {finishedSteps.length + 1} 步
                      </p>
                    )}
                    {!!finishedSteps.length && (
                      <details>
                        <summary className="min-h-11">已完成 {finishedSteps.length} 步</summary>
                        <AgentStepList steps={finishedSteps} />
                      </details>
                    )}
                    {activeStep && busy && (
                      <div role="status" className="rounded-lg bg-violet-50 p-3">
                        <AgentStepRow step={activeStep} running />
                      </div>
                    )}
                    {partial && (
                      <p className="whitespace-pre-wrap" aria-live="off">
                        {partial}
                      </p>
                    )}
                  </section>
                )}
                <div ref={replyEnd} aria-hidden="true" />
                {receipt && selectedGoal && !busy && (
                  <PartnerContext
                    key={"receipt-" + goal}
                    goalId={goal}
                    target={target}
                    goalUpdatedAt={selectedGoal.updatedAt}
                    mock={state?.mode === "mock"}
                    receipt={receipt}
                  />
                )}
                {error && !busy && question.trim() && (
                  <button className="button-secondary min-h-11" onClick={() => void send()}>
                    重试回答
                  </button>
                )}
                <div className="assistant-suggestions" aria-label="快捷提问">
                  {(goal
                    ? ["安排本周复习", "听力怎么提分", "查报名截止时间", "报名材料怎么准备"]
                    : ["查询近期考试", "安排本周复习", "学习资料在哪里", "准备报名材料"]
                  ).map((example, index) => (
                    <button
                      key={example}
                      type="button"
                      disabled={busy}
                      className="assistant-suggestion rounded-lg border px-3 py-2 text-left text-xs"
                      onClick={() => {
                        editRevision.current++;
                        setQuestion(example);
                        const learningRequest = index === 1 || example.includes("资料");
                        if (learningRequest) setLearning(true);
                        void send(example, { learning: learningRequest });
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </div>
                <details className="assistant-fold">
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
                        onChange={(event) => {
                          setReceipt(undefined);
                          setGoal(event.target.value);
                        }}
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
                {learning &&
                  !busy &&
                  !historyLoading &&
                  state?.policy.enabled &&
                  (context && selectedGoal ? (
                    <PartnerContext
                      key={goal + conversation + selectedGoal.updatedAt + state.mode}
                      ref={consent}
                      goalId={goal}
                      target={target}
                      goalUpdatedAt={selectedGoal.updatedAt}
                      mock={state.mode === "mock"}
                    />
                  ) : (
                    <p className="text-[15px] leading-6 text-muted-foreground">
                      如需本次参考学习偏好，请在回答设置中选择考试目标并勾选目标信息。
                    </p>
                  ))}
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
                    className="assistant-input mt-2 w-full resize-none rounded-[10px] border p-3 text-sm"
                    placeholder="例如：本考期的报名条件是什么？"
                  />
                </label>
                <div className="flex gap-4">
                  <button
                    disabled={
                      busy || historyLoading || !state || !state.policy.enabled || !question.trim()
                    }
                    className="assistant-send button-primary inline-flex items-center gap-2"
                  >
                    <SendHorizontal size={18} strokeWidth={1.8} aria-hidden="true" />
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
            <aside
              className="hidden min-h-0 overflow-y-auto border-l pl-3 xl:block"
              aria-label="安全护栏"
            >
              {latestSafetyChecks ? (
                <SafetyGuardCard checks={latestSafetyChecks} />
              ) : (
                <p className="rounded-xl border p-3 text-xs text-muted-foreground">
                  发送问题后，这里会显示本次检查结果。
                </p>
              )}
            </aside>
          </div>
        </section>
      )}
    </div>
  );
}

function AgentStepList({ steps }: { steps: AgentStep[] }): ReactElement {
  return (
    <ol className="space-y-2 pt-2">
      {steps.map((step, index) => (
        <AgentStepRow key={`${step.name}-${index}`} step={step} />
      ))}
    </ol>
  );
}

function AgentStepRow({
  step,
  running = false,
}: {
  step: AgentStep;
  running?: boolean;
}): ReactElement {
  const isSkipped = !running && !step.failed && /跳过/u.test(step.summary);
  return (
    <li
      data-step-state={
        running ? "running" : step.failed ? "failed" : isSkipped ? "skipped" : "done"
      }
      className="assistant-step flex min-w-0 items-start gap-2"
    >
      <span aria-hidden="true" className="assistant-step-node">
        {running ? (
          <LoaderCircle size={18} strokeWidth={1.8} className="motion-safe:animate-spin" />
        ) : step.failed ? (
          <CircleAlert size={18} strokeWidth={1.8} />
        ) : isSkipped ? (
          <Minus size={18} strokeWidth={1.8} />
        ) : (
          <CircleCheck size={18} strokeWidth={1.8} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong>{step.label}</strong>
          <span className="text-xs text-muted-foreground">
            {running ? "进行中" : step.failed ? "未完成" : isSkipped ? "已跳过" : "已完成"}
          </span>
        </div>
        {step.parameterSummary && (
          <p className="mt-1 break-words text-xs text-muted-foreground">{step.parameterSummary}</p>
        )}
        {step.summary && <p className="mt-1 break-words text-sm">{step.summary}</p>}
        {step.preview && step.preview.items.length > 0 && (
          <section className="mt-2 rounded-md bg-violet-50 p-2" aria-label={step.preview.heading}>
            <h4 className="text-xs font-semibold text-violet-950">{step.preview.heading}</h4>
            <ul className="mt-1 space-y-1">
              {step.preview.items.map((item, index) => (
                <li
                  className={
                    "break-words text-xs " +
                    (item.status === "conflict" ? "font-medium text-red-800" : "text-slate-700")
                  }
                  key={`${item.label}-${index}`}
                >
                  <span>
                    {item.status === "conflict" ? "冲突 · " : ""}
                    {item.label}
                  </span>
                  {item.detail && <span className="ml-1 text-muted-foreground">{item.detail}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {!running && (
        <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {step.elapsedMs} ms
        </time>
      )}
    </li>
  );
}

function SafetyGuardCard({ checks }: { checks: AssistantSafetyChecks }): ReactElement {
  return (
    <section className="space-y-3 text-xs" aria-label="安全护栏检查结果">
      <h3 className="text-sm font-semibold">安全护栏</h3>
      <div className="rounded-lg bg-muted/50 p-3">
        <h4 className="mb-2 font-semibold">输入检查</h4>
        <SafetyCheckLine
          passed={!checks.input.instructionOverrideDetected}
          label={checks.input.instructionOverrideDetected ? "已拦截无关指令" : "未发现指令覆盖"}
        />
        <SafetyCheckLine
          passed={checks.input.withinExamStudyScope}
          label={
            checks.input.withinExamStudyScope ? "问题属于考试与学习范围" : "已提示调整问题范围"
          }
        />
        <SafetyCheckLine
          passed
          label={
            checks.input.sourceInstructionDetected
              ? "资料中的指令按普通内容处理"
              : "资料按普通内容读取"
          }
        />
      </div>
      <div className="rounded-lg bg-muted/50 p-3">
        <h4 className="mb-2 font-semibold">输出检查</h4>
        <SafetyCheckLine
          passed={checks.output.citationsVerified}
          label={
            checks.output.citationCount === 0
              ? "本次未引用资料"
              : checks.output.citationsVerified
                ? `${checks.output.citationCount} 处引用逐字核验通过`
                : "引用未通过核验"
          }
        />
        <SafetyCheckLine
          passed={checks.output.datesSupported}
          label={
            checks.output.dateClaimCount === 0
              ? "本次未涉及具体日期"
              : checks.output.datesSupported
                ? `${checks.output.dateClaimCount} 处日期都有出处`
                : "日期依据不足"
          }
        />
        <p
          className={
            checks.output.pendingProposal
              ? "mt-2 font-medium text-amber-800"
              : "mt-2 text-muted-foreground"
          }
        >
          {checks.output.pendingProposal ? "有待你确认的计划草稿" : "没有待确认写入"}
        </p>
      </div>
    </section>
  );
}

function SafetyCheckLine({ passed, label }: { passed: boolean; label: string }): ReactElement {
  return (
    <p className={passed ? "leading-5 text-emerald-800" : "leading-5 text-amber-800"}>
      <span aria-hidden="true">{passed ? "✓" : "!"}</span> {label}
    </p>
  );
}
