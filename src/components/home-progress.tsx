import { AssistantMascot } from "./assistant-mascot";
import { SampleButton } from "./sample-button";
import { sampleKind } from "@/lib/server/sample-account";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactElement } from "react";
import { studentGoals } from "@/lib/server/student-goals";
import { sessionAccount } from "@/lib/server/account-auth";
import { preparationState } from "@/lib/server/preparation-store";
import { practiceHistory } from "@/lib/server/practice-store";
import { personalSchedule } from "@/lib/server/personal-schedule";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import { countdownLabel } from "@/lib/goal-schedule";
import { scheduleDate } from "@/lib/schedule";
import { GoalMaterialAction } from "./goal-material-action";
import { OpenStudyAssistant } from "./open-study-assistant";
import { PreparationVoyage } from "./preparation-voyage";
export async function HomeProgress({ now }: { now: number }): Promise<ReactElement | null> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) return null;
  const goal = studentGoals(account.id).find((g) => g.state === "active");
  const today = scheduleDate(new Date(now).toISOString());
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const monday = new Date(Date.parse(today) - weekday * 86400000).toISOString().slice(0, 10);
  const sunday = new Date(Date.parse(monday) + 6 * 86400000).toISOString().slice(0, 10);
  const preparation = goal ? preparationState(account.id, goal.id) : undefined;
  const tasks = preparation
    ? preparation.tasks.filter((t) => t.date >= monday && t.date <= sunday)
    : [];
  const allTopics = goal ? practiceHistory(account.id, goal.id).topics : [];
  const weak = goal ? allTopics.find((t) => t.count >= 5 && t.correct / t.count < 0.75) : undefined;
  const next = goal
    ? personalSchedule(account.id)
        .filter(
          (n) =>
            !n.done &&
            n.goalIds.includes(goal.id) &&
            /截止|结束/.test(n.label) &&
            scheduleDate(n.value) >= today,
        )
        .sort((a, b) => a.value.localeCompare(b.value))[0]
    : undefined;
  return (
    <>
      <section className="home-hero">
        <div className="home-hero-copy">
          {sampleKind(account.id) && <SampleButton reset />}
          <h1 className="font-semibold tracking-tight">我的考试进度</h1>
          {goal ? (
            <>
              <h2 className="my-3 text-2xl">{CATEGORY_LABELS[goal.category]}</h2>
              <p>
                {next
                  ? next.label + " · " + countdownLabel(next.value, now)
                  : "尚无已公布的下一项截止时间"}
              </p>
              <p className="my-3">
                本周完成 {tasks.filter((t) => t.doneOn).length} / {tasks.length} 项 ·{" "}
                {weak ? "优先复习 " + weak.topic : "暂无足够的薄弱项记录"}
              </p>
              <div className="flex flex-wrap gap-2">
                <OpenStudyAssistant goalId={goal.id} />
                <Link className="button-secondary min-h-11" href={"/practice?goal=" + goal.id}>
                  练 5 题
                </Link>
                <GoalMaterialAction goal={goal} />
              </div>
              <Link
                className="mt-3 inline-flex min-h-11 items-center underline"
                href={`/me/voyage?goal=${goal.id}`}
              >
                查看完整备考航线 →
              </Link>
            </>
          ) : (
            <>
              <div className="whale-hero">
                <AssistantMascot />
              </div>
              <p className="my-4">选择你想参加的考试，就可以查看日程、练习和报名材料。</p>
              <Link className="button-primary min-h-11" href="/me#goals">
                建立第一个考试目标
              </Link>
              {process.env.AI_MODE !== "live" && <SampleButton />}
            </>
          )}
        </div>
      </section>
      {goal && preparation && (
        <PreparationVoyage
          title="我的备考航线"
          stages={preparation.stages}
          tasks={preparation.tasks}
          topics={allTopics}
          today={today}
          events={personalSchedule(account.id)
            .filter((item) => !item.done && item.goalIds.includes(goal.id))
            .map((item) => ({
              date: item.value,
              label: item.label,
              href: `/me/schedule?goal=${goal.id}`,
            }))}
        />
      )}
    </>
  );
}
