import { AssistantMascot } from "./assistant-mascot";
import { StudyHeroScene } from "./study-hero-scene";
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
import { AssistantStartup } from "./assistant-startup";
export async function HomeProgress({ now }: { now: number }): Promise<ReactElement | null> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account)
    return (
      <section className="home-hero home-hero-guest">
        <div className="home-hero-copy">
          <p className="text-sm font-medium text-primary">大学生 AI 备考中心</p>
          <h1 className="mt-2 font-semibold tracking-tight">从一条备考航线开始</h1>
          <p className="my-4 max-w-xl text-muted-foreground">
            设定考试目标，安排学习计划，再通过练习和长难句拆解持续调整。
          </p>
          <SampleButton variant="primary" />
          <p className="mt-2 text-xs text-muted-foreground">无需注册 · 示例数据独立保存 24 小时</p>
        </div>
        <div className="home-hero-art">
          <StudyHeroScene />
        </div>
      </section>
    );
  const goal = studentGoals(account.id).find((g) => g.state === "active");
  const today = scheduleDate(new Date(now).toISOString());
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const monday = new Date(Date.parse(today) - weekday * 86400000).toISOString().slice(0, 10);
  const sunday = new Date(Date.parse(monday) + 6 * 86400000).toISOString().slice(0, 10);
  const preparation = goal ? preparationState(account.id, goal.id) : undefined;
  const tasks = preparation
    ? preparation.tasks.filter((t) => t.date >= monday && t.date <= sunday)
    : [];
  const studyHistory = goal ? practiceHistory(account.id, goal.id) : undefined;
  const allTopics = studyHistory?.topics ?? [];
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
  const countdown = next ? countdownLabel(next.value, now) : "时间待公布";
  const remainingDays = next
    ? Math.max(0, Math.ceil((Date.parse(scheduleDate(next.value)) - Date.parse(today)) / 86400000))
    : null;
  const ringOffset =
    remainingDays === null ? 188 : 188 - (Math.max(0, 30 - remainingDays) / 30) * 188;
  return (
    <>
      <AssistantStartup />
      <section className="home-hero">
        <div className="home-hero-copy">
          <h1 className="font-semibold tracking-tight">我的考试进度</h1>
          {sampleKind(account.id) && <SampleButton reset />}
          {goal ? (
            <>
              <h2 className="my-3 text-2xl">{CATEGORY_LABELS[goal.category]}</h2>
              <div className="home-deadline">
                <div
                  className="home-deadline-ring"
                  aria-label={`${next?.label ?? "下一个截止"}：${countdown}`}
                >
                  <svg viewBox="0 0 72 72" aria-hidden="true">
                    <circle className="home-deadline-track" cx="36" cy="36" r="30" />
                    <circle
                      className="home-deadline-progress"
                      cx="36"
                      cy="36"
                      r="30"
                      strokeDasharray="188"
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <span>{remainingDays === null ? "—" : remainingDays}</span>
                  <small>{remainingDays === null ? "待定" : "天"}</small>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">{next?.label ?? "下一项截止"}</p>
                  <p className="mt-1 text-xl font-semibold">{countdown}</p>
                </div>
              </div>
              <p className="my-3">
                本周完成 {tasks.filter((t) => t.doneOn).length} / {tasks.length} 项 ·{" "}
                {weak ? "优先复习 " + weak.topic : "暂无足够的薄弱项记录"}
              </p>
              <div className="flex flex-wrap gap-2">
                <OpenStudyAssistant goalId={goal.id} />
                <Link className="button-secondary min-h-11" href={"/practice?goal=" + goal.id}>
                  练 5 题
                </Link>
                <Link className="button-secondary min-h-11" href="/learn/sentence">
                  长难句拆解
                </Link>
              </div>
              <Link
                className="mt-3 inline-flex min-h-11 items-center underline"
                href={`/me/voyage?goal=${goal.id}`}
              >
                查看完整备考航线 →
              </Link>
              <div className="mt-2">
                <GoalMaterialAction goal={goal} prominent={false} />
              </div>
            </>
          ) : (
            <>
              <div className="whale-hero">
                <AssistantMascot />
              </div>
              <p className="my-4">选择你想参加的考试，就可以查看日程、练习和报名材料。</p>
              <Link className="button-primary min-h-11" href="/welcome">
                完成首次设置
              </Link>
              <SampleButton variant="primary" />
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
          reviewDueCount={
            studyHistory?.mistakes.filter((item) => !item.mastered && item.nextReviewAt <= now)
              .length ?? 0
          }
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
