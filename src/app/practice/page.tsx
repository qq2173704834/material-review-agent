import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { PracticeSession } from "@/components/practice-session";
import { sessionAccount } from "@/lib/server/account-auth";
import { studentGoal, studentGoals } from "@/lib/server/student-goals";
import { learningEntry } from "@/lib/server/learning-store";
import { practiceHistory } from "@/lib/server/practice-store";
import { preparationState } from "@/lib/server/preparation-store";
import { getRetryTrace } from "@/lib/server/retry-trace";
import { getCoachRetryTarget } from "@/lib/server/coach-evidence-retry";
import type { CoachRetryTarget } from "@/lib/coach-retry";
import { requestTime } from "@/lib/server/request-time";
import type { ReactElement } from "react";
export const dynamic = "force-dynamic";
export default async function PracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const user = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!user) redirect("/login?next=%2Fpractice");
  const query = await searchParams;
  const now = await requestTime();
  const goal = query.goal
    ? studentGoal(user.id, query.goal)
    : query.resource
      ? undefined
      : studentGoals(user.id).find((g) => g.state === "active");
  if (query.goal && !goal && query.retry === undefined) notFound();
  // 只读确认态：仅校验本人当前目标的未掌握错题与资料，不在这里调用出题或模型。
  // 错题无效（含无权限、跨目标、跨人、非 uuid）统一回本人错题本，不区分原因。
  let retryTarget: CoachRetryTarget | null = null;
  if (query.retry !== undefined) {
    if (!query.goal || !goal) redirect("/practice");
    retryTarget = getCoachRetryTarget(user.id, goal.id, query.retry);
    if (!retryTarget) redirect(`/practice?goal=${encodeURIComponent(goal.id)}`);
  }
  if (query.resource && !learningEntry(query.resource)) notFound();
  return (
    <AppShell activePage="learn">
      {goal || query.resource ? (
        <PracticeSession
          key={[user.id, goal?.id || query.resource || "practice", retryTarget?.factId].join("/")}
          accountId={user.id}
          goalId={goal?.id}
          resourceId={retryTarget ? undefined : query.resource}
          initialTopic={retryTarget ? "" : (query.topic || "").slice(0, 90)}
          initialCount={
            retryTarget ? 1 : /^(?:[1-9]|10)$/.test(query.count || "") ? Number(query.count) : 5
          }
          initialRetryTarget={retryTarget}
          retryTrace={
            retryTarget ? getRetryTrace(user.id, retryTarget.goalId, retryTarget.factId) : undefined
          }
          initialHistory={
            retryTarget ? { mistakes: [], topics: [] } : practiceHistory(user.id, goal?.id)
          }
          initialDueOnly={query.due === "1"}
          initialNow={now}
          initialStages={goal ? preparationState(user.id, goal.id).stages : []}
          initialTasks={goal ? preparationState(user.id, goal.id).tasks : []}
        />
      ) : (
        <section className="surface">
          <h1>专项练习</h1>
          <Link className="button-primary" href="/learn">
            选择一份学习资料
          </Link>{" "}
          <Link className="button-secondary" href="/me">
            添加考试目标
          </Link>
        </section>
      )}
    </AppShell>
  );
}
