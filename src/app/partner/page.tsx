import { AssistantMascot } from "@/components/assistant-mascot";
import { AssistantStartup } from "@/components/assistant-startup";
import { AppShell } from "@/components/app-shell";
import { PartnerHub } from "@/components/partner-hub";
import styles from "@/components/partner-hub/partner-hub.module.css";
import { SampleButton } from "@/components/sample-button";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import { sessionAccount } from "@/lib/server/account-auth";
import { getPartnerJourney } from "@/lib/server/partner-followup";
import { practiceHistory } from "@/lib/server/practice-store";
import { requestTime } from "@/lib/server/request-time";
import { studentGoals } from "@/lib/server/student-goals";
import type { PartnerJourney } from "@/lib/partner-timeline";
import { headers } from "next/headers";
import Link from "next/link";
import { LockKeyhole, Sparkles } from "lucide-react";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

const EMPTY_JOURNEY: PartnerJourney = { next: null, milestones: [] };

function loadPartnerJourney(userId: string, goalId: string, now: number): PartnerJourney {
  try {
    return getPartnerJourney(userId, goalId, now);
  } catch {
    return EMPTY_JOURNEY;
  }
}

function loadPartnerPractice(
  userId: string,
  goalId: string,
): {
  topicProgress: Array<{ topic: string; correct: number; count: number }>;
  totalSubmittedAnswers: number;
} {
  try {
    const history = practiceHistory(userId, goalId);
    const topicProgress = history.topics.map((item) => ({
      topic: item.topic,
      correct: item.correct,
      count: item.count,
    }));
    return {
      topicProgress,
      totalSubmittedAnswers: topicProgress.reduce((sum, item) => sum + item.count, 0),
    };
  } catch {
    return { topicProgress: [], totalSubmittedAnswers: 0 };
  }
}

/** 独立伙伴页：沿用平台登录校验与活动目标选择，不接入他人身份参数。 */
export default async function PartnerPage(): Promise<ReactElement> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));

  if (!account) {
    return (
      <AppShell activePage="partner">
        <section className={styles.partnerFallback} data-testid="partner-guest">
          <div className={styles.partnerFallbackIcon} aria-hidden="true">
            <LockKeyhole size={22} />
          </div>
          <h1>登录后查看我的伙伴</h1>
          <p>设定考试目标，安排学习计划，让纸帽鲸鱼按你的真实练习记录给出可核对的跟进建议。</p>
          <div className={styles.partnerFallbackActions}>
            <Link href="/login?next=%2Fpartner" className={styles.partnerFallbackPrimary}>
              登录账号
            </Link>
            <SampleButton variant="primary" />
          </div>
          <p className={styles.partnerFallbackNote}>无需注册 · 示例数据独立保存 24 小时</p>
        </section>
      </AppShell>
    );
  }

  const goals = studentGoals(account.id);
  const goal = goals.find((item) => item.state === "active");

  if (!goal) {
    return (
      <AppShell activePage="partner">
        <AssistantStartup />
        <section className={styles.partnerFallback} data-testid="partner-no-goal">
          <div className={styles.partnerFallbackWhale} aria-hidden="true">
            <AssistantMascot size={96} interactive />
          </div>
          <h1>先设定一个考试目标</h1>
          <p>
            还没有处于「备考中」的目标。完成首次设置后，我就能跟着这个目标查看真实练习记录，
            给你一条可核对的跟进建议。
          </p>
          <div className={styles.partnerFallbackActions}>
            <Link href="/welcome" className={styles.partnerFallbackPrimary}>
              完成首次设置
            </Link>
            <Link href="/me#goals" className={styles.partnerFallbackSecondary}>
              查看我的备考
            </Link>
          </div>
          <p className={styles.partnerFallbackNote}>
            目标设置页仍由现有备考模块负责；本页不会自行创建或更改目标。
          </p>
        </section>
      </AppShell>
    );
  }

  const now = await requestTime();
  const journey = loadPartnerJourney(account.id, goal.id, now);
  const { topicProgress, totalSubmittedAnswers } = loadPartnerPractice(account.id, goal.id);
  const goalTitle = CATEGORY_LABELS[goal.category] ?? goal.category;
  const goalEdition = goal.edition || "待确认考期";

  return (
    <AppShell activePage="partner">
      <AssistantStartup />
      <div className={styles.partnerStandaloneHead} data-testid="partner-goal-head">
        <span className={styles.partnerStandaloneGoal} data-testid="partner-goal-title">
          <Sparkles size={18} aria-hidden="true" />
          {goalTitle}
          <span className={styles.partnerStandaloneEdition}>{goalEdition}</span>
        </span>
      </div>
      <PartnerHub
        key={goal.id}
        accountKey={account.id}
        goalId={goal.id}
        goalTitle={goalTitle}
        goalEdition={goalEdition}
        isCet6={goal.category === "cet6"}
        nowMs={now}
        journey={journey}
        topicProgress={topicProgress}
        totalSubmittedAnswers={totalSubmittedAnswers}
      />
    </AppShell>
  );
}
