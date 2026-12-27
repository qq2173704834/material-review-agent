"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Clock3,
  Headphones,
  Info,
  LayoutList,
  LockKeyhole,
  RotateCcw,
  Waves,
  X,
} from "lucide-react";
import type { Entry } from "@/lib/today-plan";
import { TodayIntent } from "@/components/today-intent";
import styles from "./coach.module.css";

type Plan = { selected: Entry[]; deferred: Entry[]; total: number; warning: string | null };
type Fact = {
  id: string;
  stem: string;
  response: string;
  correct: string;
  quote: string | null;
  retryHref: string | null;
};
type Advice = {
  title: string;
  detail: string;
  facts: Fact[];
  retryHref: string | null;
  source: "rule" | "model";
};
type Props = {
  scene: ReactNode;
  goalTitle: string;
  dateLabel: string;
  weekDone: number;
  weekTotal: number;
  advice: Advice | null;
  /** 一句可核验的建议摘要，不整段输出 advice.detail。 */
  adviceBrief: string | null;
  /** 抽屉内精简后的细节，保留判断边界、来源与未完成说明。 */
  drawerDetail: string;
  /** 依据抽屉中换题操作的文案：同主题可核对与仅资料可用时不同。 */
  retryLabel: string;
  plan: Plan;
  entries: Entry[];
  budget: number;
  /** 本次会话预算的简短来源说明（仅工作台展示，不写长期设置）。 */
  budgetNote: string;
  /** 账户 + 目标 + 日期摘要；只用于按账户目标重挂一句话试排，不随预算变化。 */
  scopeKey: string;
  /** 完整 ISO 时间（含时分秒与时区）。 */
  nowIso: string;
  onBudget: (minutes: number) => void;
  onFeedback: (reason: string) => void;
  onVerify: () => void;
  /** “进一步分析”插槽（规则建议有效时由桥接层传入）。 */
  analysis?: ReactNode;
  /** 首页快捷入口（练 5 题 / 长难句 / 报名前检查材料），由服务端渲染。 */
  shortcuts?: ReactNode;
  /** 助手入口按钮（复用现有 study-assistant:open 事件）。 */
  assistantAction?: ReactNode;
};

const BUDGET_PRESETS = [10, 25, 40] as const;

function duration(entry: Entry): string {
  return entry.minutes === null ? "时长待定" : entry.minutes + " 分钟";
}

export function CoachView({
  scene,
  goalTitle,
  dateLabel,
  weekDone,
  weekTotal,
  advice,
  adviceBrief,
  drawerDetail,
  retryLabel,
  plan,
  entries,
  budget,
  budgetNote,
  scopeKey,
  nowIso,
  onBudget,
  onFeedback,
  onVerify,
  analysis,
  shortcuts,
  assistantAction,
}: Props): ReactNode {
  const [isDesk, setDesk] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const first = plan.selected.find(
    (item) => item.href.trim() && (item.minutes === null || item.minutes <= budget),
  );
  const reviews = [...plan.selected, ...plan.deferred].filter((item) => item.kind === "review");
  const evidence = advice && advice.facts.length > 0;
  const isPresetBudget = BUDGET_PRESETS.some((preset) => preset === budget);
  const warning = plan.warning && (
    <p className={styles.warning} role="alert">
      <Info aria-hidden />
      {plan.warning}
    </p>
  );
  const suggestion = (
    <section className={styles.suggestion}>
      <div className={styles.copy}>
        <strong className={styles.label}>
          <Headphones aria-hidden />
          小鲸鱼的建议
        </strong>
        <h2>
          {isDesk
            ? (advice?.title ?? first?.title ?? "暂时没有新建议")
            : (first?.title ?? "本次暂无可开始的任务")}
        </h2>
        {!isDesk && first && (
          <p>
            <b>{duration(first)}</b> · {first.reason}
          </p>
        )}
        {adviceBrief && <p className={styles.brief}>{adviceBrief}</p>}
        {!first && !advice && <p>可以查看学习工作台，确认任务和可用时间。</p>}
      </div>
      <div className={styles.actions}>
        {evidence && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              dialog.current?.showModal();
              dialog.current?.scrollTo(0, 0);
            }}
          >
            <Info aria-hidden />
            为什么推荐？
          </button>
        )}
        {!isDesk && first && (
          <a className={styles.primary} href={first.href}>
            开始学习
            <ArrowRight aria-hidden />
          </a>
        )}
        {!isDesk && !first && (
          <button type="button" onClick={() => setDesk(true)}>
            查看工作台
          </button>
        )}
      </div>
    </section>
  );
  const metrics = (
    <div className={styles.metrics}>
      <section>
        <div className={styles.line}>
          <h2>本周进度</h2>
          <b>{weekTotal > 0 ? weekDone + " / " + weekTotal : "已完成 " + weekDone + " 项"}</b>
        </div>
        {weekTotal > 0 && <progress aria-label="本周进度" value={weekDone} max={weekTotal} />}
      </section>
      <section className={styles.review}>
        <RotateCcw aria-hidden />
        <div>
          <h2>{reviews.length ? "待复习 · " + reviews.length + " 项" : "暂无待复习项"}</h2>
          {reviews.map((item) => (
            <p key={item.id}>
              {item.title} · {item.reason}
            </p>
          ))}
        </div>
      </section>
    </div>
  );
  function row(item: Entry, index: number, isDeferred: boolean): ReactNode {
    return (
      <li key={item.id}>
        <span className={styles.number}>
          {item.locked ? <LockKeyhole aria-label="已锁定" /> : String(index + 1).padStart(2, "0")}
        </span>
        <div className={styles.copy}>
          <h3>{item.title}</h3>
          <p>
            {duration(item)} · {item.reason}
          </p>
        </div>
        {isDeferred ? (
          <small>本次暂缓</small>
        ) : !item.href.trim() ? (
          "暂无入口"
        ) : item.minutes !== null && item.minutes > budget ? (
          "超出时间"
        ) : (
          <a
            aria-label={"开始：" + item.title}
            href={item.href}
            className={first === item ? styles.primary : undefined}
          >
            开始
            <ArrowRight aria-hidden />
          </a>
        )}
      </li>
    );
  }
  return (
    <div className={styles.root}>
      <header className={styles.top}>
        <div className={styles.titleBlock}>
          <h1>我的考试进度</h1>
          <p>
            {goalTitle}
            {dateLabel ? " · " + dateLabel : ""}
          </p>
        </div>
        <div className={styles.topActions}>
          {assistantAction}
          <div className={styles.toggle} role="group" aria-label="首页视图">
            <button type="button" aria-pressed={!isDesk} onClick={() => setDesk(false)}>
              <Waves aria-hidden />
              沉浸世界
            </button>
            <button type="button" aria-pressed={isDesk} onClick={() => setDesk(true)}>
              <LayoutList aria-hidden />
              学习工作台
            </button>
          </div>
        </div>
      </header>
      {isDesk ? (
        <div key="desk" className={styles.desk}>
          <section className={styles.plan}>
            <div className={styles.line}>
              <h2>今日安排</h2>
              <small>仅本次预览</small>
            </div>
            <div className={styles.budget}>
              <div className={styles.line}>
                <strong>
                  <Clock3 aria-hidden />
                  你有多少时间？
                </strong>
                <div className={styles.actions}>
                  {BUDGET_PRESETS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      aria-pressed={budget === minutes}
                      onClick={() => onBudget(minutes)}
                    >
                      {minutes} 分
                    </button>
                  ))}
                </div>
              </div>
              <p aria-live="polite">
                本次可用 <b>{budget} 分钟</b>
                {isPresetBudget ? "" : ""} · 已选 {plan.selected.length} 项 · 共{" "}
                <b>{plan.total} 分钟</b>，计划不变
              </p>
              <p className={styles.budgetNote}>{budgetNote}</p>
            </div>
            <div className={styles.intent}>
              <TodayIntent
                key={scopeKey}
                entries={entries}
                budget={budget}
                onBudget={onBudget}
                nowIso={nowIso}
              />
            </div>
            {warning}
            {plan.selected.length ? (
              <ol>{plan.selected.map((item, index) => row(item, index, false))}</ol>
            ) : (
              <p>暂时没有匹配的任务。</p>
            )}
            {plan.deferred.length > 0 && (
              <>
                <h3 className={styles.divider}>暂缓安排</h3>
                <ol>{plan.deferred.map((item, index) => row(item, index, true))}</ol>
              </>
            )}
          </section>
          <aside>
            {suggestion}
            {metrics}
          </aside>
        </div>
      ) : (
        <div key="world" className={styles.world}>
          <div className={styles.surface}>
            <div className={styles.scene} data-coach-world="true">
              {scene}
            </div>
            {warning}
            {suggestion}
            {shortcuts && (
              <nav className={styles.shortcuts} aria-label="备考快捷入口">
                {shortcuts}
              </nav>
            )}
          </div>
          {metrics}
        </div>
      )}
      {evidence && (
        <dialog ref={dialog} className={styles.drawer} aria-labelledby={heading}>
          <div className={styles.bar}>
            <strong className={styles.label}>
              <Headphones aria-hidden />
              小鲸鱼 · {advice.source === "rule" ? "根据练习记录" : "AI 分析"}
            </strong>
            <button type="button" aria-label="关闭" onClick={() => dialog.current?.close()}>
              <X aria-hidden />
            </button>
          </div>
          <h2 id={heading}>{advice.title}</h2>
          <p>{drawerDetail}</p>
          {advice.facts.map((fact, index) => (
            <section className={styles.fact} key={fact.id} data-coach-fact={fact.id} tabIndex={-1}>
              <h3>
                <b>{String(index + 1).padStart(2, "0")}</b>&emsp;{fact.stem}
              </h3>
              {fact.quote && (
                <blockquote>
                  <small>原文</small>
                  {fact.quote}
                </blockquote>
              )}
              <p>你的选择&emsp;{fact.response}</p>
              <p>
                <b>正确答案&emsp;{fact.correct}</b>
              </p>
              {fact.retryHref && (
                <a
                  className={styles.primary}
                  href={fact.retryHref}
                  onClick={() => {
                    dialog.current?.close();
                    onVerify();
                  }}
                >
                  <RotateCcw aria-hidden />
                  {retryLabel}
                </a>
              )}
            </section>
          ))}
          {analysis}
          <h3>需要纠正原因吗？</h3>
          <p>选择更符合当时情况的原因。</p>
          <div className={styles.actions}>
            {["没听清", "没理解", "点错了"].map((reason) => (
              <button
                type="button"
                key={reason}
                onClick={() => {
                  dialog.current?.close();
                  onFeedback(reason);
                }}
              >
                {reason}
              </button>
            ))}
          </div>
        </dialog>
      )}
    </div>
  );
}
