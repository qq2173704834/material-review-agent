import { AppShell } from "@/components/app-shell";
import { PreparationVoyage } from "@/components/preparation-voyage";
import { WhaleEmptyState } from "@/components/whale-empty-state";
import { studentGoals } from "@/lib/server/student-goals";
import { sessionAccount } from "@/lib/server/account-auth";
import { preparationState } from "@/lib/server/preparation-store";
import { practiceHistory } from "@/lib/server/practice-store";
import { personalSchedule } from "@/lib/server/personal-schedule";
import { requestTime } from "@/lib/server/request-time";
import { scheduleDate } from "@/lib/schedule";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import type { ReactElement } from "react";

export const dynamic = "force-dynamic";

export default async function VoyagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) redirect("/login?next=%2Fme%2Fvoyage");
  const query = await searchParams;
  const goals = studentGoals(account.id);
  const goal = query.goal
    ? goals.find((item) => item.id === query.goal)
    : goals.find((item) => item.state === "active");
  if (query.goal && !goal) notFound();
  if (!goal)
    return (
      <AppShell activePage="me">
        <WhaleEmptyState message="添加考试目标后，航线会根据你的计划和学习记录生成。">
          <Link className="button-primary" href="/me#goals">
            ＋ 添加考试目标
          </Link>
        </WhaleEmptyState>
      </AppShell>
    );
  const now = await requestTime();
  const studyHistory = practiceHistory(account.id, goal.id);
  return (
    <AppShell activePage="me">
      <div className="voyage-page-header mb-4">
        <div>
          <h1>备考航线</h1>
          <p>
            {CATEGORY_LABELS[goal.category]} · {goal.edition}
          </p>
        </div>
        <Link className="voyage-back-link" href="/me#goals">
          返回关联目标 →
        </Link>
      </div>
      <PreparationVoyage
        key={goal.id}
        goalId={goal.id}
        view="full"
        hideHeading
        stages={preparationState(account.id, goal.id).stages}
        tasks={preparationState(account.id, goal.id).tasks}
        topics={studyHistory.topics}
        reviewDueCount={
          studyHistory.mistakes.filter((item) => !item.mastered && item.nextReviewAt <= now).length
        }
        today={scheduleDate(new Date(now).toISOString())}
        events={personalSchedule(account.id)
          .filter((item) => !item.done && item.goalIds.includes(goal.id))
          .map((item) => ({
            date: item.value,
            label: item.label,
            href: `/me/schedule?goal=${goal.id}`,
          }))}
      />
      <Link
        className="mt-4 inline-flex min-h-11 items-center underline"
        href={`/me/preparation?goal=${goal.id}&view=roadmap`}
      >
        编辑阶段与任务 →
      </Link>
    </AppShell>
  );
}
