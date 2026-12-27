"use client";

import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { CoachAnalysis } from "./coach-analysis";
import { CoachView } from "./coach-view";
import {
  buildTodayPlan,
  isInternalEntryHref,
  isValidBudgetMinutes,
  type Entry,
  type Plan,
} from "@/lib/today-plan";

/**
 * 首页小鲸鱼的客户端桥接层：只持有“本次会话”的临时状态并完成数据适配。
 *
 * - 预算、纠错反馈与换题确认记录只存在于当前挂载实例；按账户/目标/日期
 *   （stateKey）隔离，不写 localStorage / sessionStorage / 数据库，刷新即恢复默认，
 *   界面不会声称已保存到长期记录。
 * - 视图切换（沉浸世界 / 学习工作台）共用同一份 plan 与 budget，只渲染当前视图，
 *   因此隐藏视图不会残留第二个 3D 画布。
 * - 建议只在与当前第一个可执行任务相关时展示；不相关或预算硬冲突时改由计划理由承接。
 * - 每条错题事实的换题入口独立做客户端二次校验；凭据缺失只隐藏该条入口。
 * - “进一步分析”只在学生显式点击时由 CoachAnalysis 发起，默认零模型请求。
 */

export interface CoachBridgeFact {
  id: string;
  stem: string;
  response: string;
  correct: string;
  quote: string | null;
  retryHref: string | null;
}

export interface CoachBridgeAdvice {
  title: string;
  detail: string;
  facts: CoachBridgeFact[];
  retryHref: string | null;
  source: "rule" | "model";
}

export interface CoachBridgeProps {
  /** 账户 + 目标 + 日期摘要，用于隔离本次会话状态。 */
  stateKey: string;
  /** 服务端渲染的原有首页场景（备考航线 / 3D / 校园通知 / 日程 / 原有入口）。 */
  scene: ReactNode;
  goalId: string;
  goalTitle: string;
  dateLabel: string;
  weekDone: number;
  weekTotal: number;
  entries: Entry[];
  initialBudget: number;
  budgetKnown: boolean;
  advice: CoachBridgeAdvice | null;
  /** 与建议相关的条目 id；由服务端依据真实数据预计算。 */
  relatedEntryIds: string[];
  /** 当前请求时间的完整 ISO 字符串（含时分秒与时区），供一句话试排按真实时间计算。 */
  nowIso: string;
  /** 服务端渲染的首页快捷入口（练 5 题 / 长难句 / 报名前检查材料）。 */
  shortcuts?: ReactNode;
  /** 服务端渲染的助手入口按钮（复用现有 study-assistant:open 事件）。 */
  assistantAction?: ReactNode;
}

const FALLBACK_BUDGET_MINUTES = 25;
const FEEDBACK_REASONS = ["没听清", "没理解", "点错了"] as const;
const OTHER_REASON = "其他原因";

const FEEDBACK_STYLE = {
  margin: "12px 0 0",
  padding: "10px 14px",
  borderRadius: "12px",
  background: "#d9f5f2",
  color: "#24605d",
  fontSize: "13px",
  lineHeight: "20px",
} as const;

interface SessionState {
  key: string;
  budget: number;
  feedback: string | null;
  retryRequested: boolean;
}

function createSession(key: string, initialBudget: number): SessionState {
  return {
    key,
    budget: isValidBudgetMinutes(initialBudget) ? initialBudget : FALLBACK_BUDGET_MINUTES,
    feedback: null,
    retryRequested: false,
  };
}

function normalizeFeedback(reason: string): string {
  const label = typeof reason === "string" ? reason.trim() : "";
  return (FEEDBACK_REASONS as readonly string[]).includes(label) ? label : OTHER_REASON;
}

function safePlan(entries: Entry[], budget: number): Plan {
  try {
    return buildTodayPlan(entries, budget);
  } catch {
    return {
      selected: [],
      deferred: [],
      total: 0,
      warning: "今日安排暂时无法生成，请稍后在原计划中查看。",
    };
  }
}

/**
 * 客户端再次校验换题确认页：必须指向当前目标本人的只读确认页，
 * 且仅含 goal 与 retry 两个参数，retry 必须等于当前事实 id。
 */
function verifiedRetryHref(href: unknown, goalId: string, factId: string): string | null {
  if (typeof href !== "string" || !isInternalEntryHref(href)) return null;
  if (typeof factId !== "string" || factId.trim() === "") return null;
  try {
    const url = new URL(href, "https://local.invalid");
    if (url.origin !== "https://local.invalid" || url.pathname !== "/practice") return null;
    if (url.hash !== "") return null;
    if (url.searchParams.getAll("goal").length !== 1) return null;
    if (url.searchParams.get("goal") !== goalId) return null;
    if (url.searchParams.getAll("retry").length !== 1) return null;
    if (url.searchParams.get("retry") !== factId) return null;
    if (url.searchParams.size !== 2) return null;
    return href;
  } catch {
    return null;
  }
}

/** 仅接受当前目标本人的普通站内练习地址（不含 retry）；B 当前恒为 null，保留防御。 */
function verifiedAdviceRetryHref(advice: CoachBridgeAdvice, goalId: string): string | null {
  const href = advice.retryHref;
  if (typeof href !== "string" || !isInternalEntryHref(href)) return null;
  try {
    const url = new URL(href, "https://local.invalid");
    if (url.origin !== "https://local.invalid" || url.pathname !== "/practice") return null;
    if (url.hash !== "") return null;
    if (url.searchParams.size !== 1) return null;
    if (url.searchParams.getAll("goal").length !== 1) return null;
    return url.searchParams.get("goal") === goalId ? href : null;
  } catch {
    return null;
  }
}

function verifiedFacts(advice: CoachBridgeAdvice, goalId: string): CoachBridgeFact[] {
  return advice.facts.map((fact) => ({
    ...fact,
    retryHref: verifiedRetryHref(fact.retryHref, goalId, fact.id),
  }));
}

/**
 * 一句话可核验建议：只用真实错题数量与服务端给出的主题判断，
 * 不整段输出 advice.detail，不同主题不归为同类错因。
 */
export function briefAdvice(advice: CoachBridgeAdvice | null): string | null {
  if (!advice || advice.facts.length === 0) return null;
  const count = advice.facts.length;
  const scope = advice.title.startsWith("近期") ? "近期" : "本次练习";
  const differentTopics = /主题不同|缺少可靠主题/u.test(advice.title);
  return differentTopics
    ? `${scope}有 ${count} 道错题，主题不同，请分别核看作答依据。`
    : `${scope}有 ${count} 道错题，先回看作答依据。`;
}

/** 同主题可核对时用“再练一道同主题的题”，否则只能用资料口径。 */
export function retryActionLabel(advice: CoachBridgeAdvice): string {
  const sameTopic = /同主题「/u.test(advice.title) && !/主题不同|缺少可靠主题/u.test(advice.title);
  return sameTopic ? "再练一道同主题的题" : "用这份资料再练一道";
}

/** 抽屉细节：删除冗余的“作答与参考答案不一致”，保留判断边界、来源与未完成说明。 */
export function briefDrawerDetail(detail: string): string {
  return detail
    .replace(/记录显示你的作答与参考答案不一致[；。]?\s*/gu, "")
    .replace(/观察：\s*；/gu, "观察：")
    .replace(/；\s*。/gu, "。")
    .trim();
}

/** 本次时间说明只提示一处，分钟动态取值，不隐藏预算冲突。 */
export function budgetNote(budget: number, budgetKnown: boolean, initialBudget: number): string {
  if (!budgetKnown) return `未设置每日时长，本次按 ${budget} 分钟试排`;
  if (budget === initialBudget) return "";
  return `已按 ${budget} 分钟试排，仅本次有效`;
}

function feedbackMessage(reason: string): string {
  if (reason === "点错了") {
    return "已按「点错了」纠正：点错不视为知识薄弱，本次会话不再重复这条推断，也不会写入长期学习记录。";
  }
  return `已按「${reason}」纠正：本次会话不再重复这条推断，也不会写入长期学习记录。`;
}

export function CoachBridge({
  stateKey,
  scene,
  goalId,
  goalTitle,
  dateLabel,
  weekDone,
  weekTotal,
  entries,
  initialBudget,
  budgetKnown,
  advice,
  relatedEntryIds,
  nowIso,
  shortcuts,
  assistantAction,
}: CoachBridgeProps): ReactElement {
  const initial = useMemo(() => createSession(stateKey, initialBudget), [stateKey, initialBudget]);
  // 父级用 key={stateKey} 重挂载；这里再按 key 派生当前状态，保证账户 / 目标 / 日期变化时
  // 旧临时状态不会被读取，下一次写入直接以新 key 的初始状态为基线。
  const [state, setState] = useState<SessionState>(initial);
  const active = state.key === stateKey ? state : initial;

  const plan = useMemo(() => safePlan(entries, active.budget), [entries, active.budget]);
  const relatedIds = useMemo(() => new Set(relatedEntryIds), [relatedEntryIds]);
  const first = plan.selected[0];
  const consumed = active.feedback !== null || active.retryRequested;
  const suppressed = consumed || plan.warning !== null;
  const related = first ? relatedIds.has(first.id) : true;
  const effectiveAdvice = suppressed || !related ? null : advice;
  const viewAdvice = useMemo<CoachBridgeAdvice | null>(() => {
    if (!effectiveAdvice) return null;
    return {
      ...effectiveAdvice,
      retryHref: verifiedAdviceRetryHref(effectiveAdvice, goalId),
      facts: verifiedFacts(effectiveAdvice, goalId),
    };
  }, [effectiveAdvice, goalId]);

  const analysis = useMemo<ReactNode>(() => {
    if (!viewAdvice || viewAdvice.source !== "rule") return null;
    const analysisActive = !suppressed && related;
    return (
      <CoachAnalysis
        key={JSON.stringify([
          stateKey,
          goalId,
          viewAdvice.title,
          viewAdvice.detail,
          viewAdvice.retryHref,
          viewAdvice.facts.map((fact) => [fact.id, fact.retryHref]),
          analysisActive,
        ])}
        goalId={goalId}
        facts={viewAdvice.facts}
        active={analysisActive}
      />
    );
  }, [goalId, related, stateKey, suppressed, viewAdvice]);

  const handleBudget = useCallback(
    (minutes: number): void => {
      if (!isValidBudgetMinutes(minutes)) return;
      setState((previous) => {
        const base = previous.key === stateKey ? previous : initial;
        return { ...base, budget: minutes };
      });
    },
    [initial, stateKey],
  );

  const handleFeedback = useCallback(
    (reason: string): void => {
      const normalized = normalizeFeedback(reason);
      setState((previous) => {
        const base = previous.key === stateKey ? previous : initial;
        return { ...base, feedback: normalized };
      });
    },
    [initial, stateKey],
  );

  const handleVerify = useCallback((): void => {
    // 链接本身由 CoachView 的事实锚点按已验证的 retryHref 导航；
    // 这里只确认“仅前往校验过的站内换题确认页”，并在本次会话撤下该推断。
    setState((previous) => {
      const base = previous.key === stateKey ? previous : initial;
      return { ...base, retryRequested: true };
    });
  }, [initial, stateKey]);

  return (
    <div data-coach-bridge={stateKey}>
      <CoachView
        scene={scene}
        goalTitle={goalTitle}
        dateLabel={dateLabel}
        weekDone={weekDone}
        weekTotal={weekTotal}
        advice={viewAdvice}
        adviceBrief={briefAdvice(viewAdvice)}
        drawerDetail={viewAdvice ? briefDrawerDetail(viewAdvice.detail) : ""}
        retryLabel={viewAdvice ? retryActionLabel(viewAdvice) : "用这份资料再练一道"}
        plan={plan}
        entries={entries}
        budget={active.budget}
        budgetNote={budgetNote(active.budget, budgetKnown, initial.budget)}
        scopeKey={stateKey}
        nowIso={nowIso}
        onBudget={handleBudget}
        onFeedback={handleFeedback}
        onVerify={handleVerify}
        analysis={analysis}
        shortcuts={shortcuts}
        assistantAction={assistantAction}
      />
      {active.feedback && (
        <p role="status" style={FEEDBACK_STYLE}>
          {feedbackMessage(active.feedback)}
        </p>
      )}
    </div>
  );
}
