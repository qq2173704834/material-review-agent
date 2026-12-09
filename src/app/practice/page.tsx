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
  if ((query.goal && !goal) || (query.resource && !learningEntry(query.resource))) notFound();
  return (
    <AppShell activePage="learn">
      {goal || query.resource ? (
        <PracticeSession
          key={goal?.id || query.resource}
          accountId={user.id}
          goalId={goal?.id}
          resourceId={query.resource}
          initialTopic={(query.topic || "").slice(0, 90)}
          initialCount={/^(?:[1-9]|10)$/.test(query.count || "") ? Number(query.count) : 5}
          initialHistory={practiceHistory(user.id, goal?.id)}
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
