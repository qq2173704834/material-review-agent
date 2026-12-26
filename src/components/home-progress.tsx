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
import { scheduleDate } from "@/lib/schedule";
import { campusState, campusNotices } from "@/lib/server/campus-store";
import { CAMPUS_SCHOOLS } from "@/domain/campus-schools";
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

  const goal = studentGoals(account.id).find((item) => item.state === "active");
  const today = scheduleDate(new Date(now).toISOString());
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const monday = new Date(Date.parse(today) - weekday * 86400000).toISOString().slice(0, 10);
  const sunday = new Date(Date.parse(monday) + 6 * 86400000).toISOString().slice(0, 10);
  const preparation = goal ? preparationState(account.id, goal.id) : undefined;
  const weekTasks =
    preparation?.tasks.filter((task) => task.date >= monday && task.date <= sunday) ?? [];
  const weekDone = weekTasks.filter((task) => task.doneOn).length;
  const history = goal ? practiceHistory(account.id, goal.id) : undefined;
  const campusPreferences = campusState(account.id).preferences;
  const selectedSchool = CAMPUS_SCHOOLS.find((school) => school.id === campusPreferences.schoolId);
  const schoolNotices = selectedSchool
    ? campusNotices(selectedSchool.id)
        .filter((notice) => !notice.withdrawn)
        .slice(0, 3)
        .map(({ id, title, publishedAt }) => ({ id, title, publishedAt }))
    : [];
  const schedule = personalSchedule(account.id);
  const next = goal
    ? schedule
        .filter(
          (item) =>
            !item.done &&
            item.goalIds.includes(goal.id) &&
            /报名|截止|作业|考试/.test(item.label) &&
            /^\d{4}-\d{2}-\d{2}/u.test(item.value) &&
            scheduleDate(item.value) >= today,
        )
        .sort((a, b) => a.value.localeCompare(b.value))[0]
    : undefined;

  return (
    <>
      <AssistantStartup />
      {sampleKind(account.id) && (
        <div className="mb-3 flex justify-end">
          <SampleButton reset />
        </div>
      )}
      {goal && preparation ? (
        <PreparationVoyage
          key={goal.id}
          title="我的备考航线"
          view="home"
          goalId={goal.id}
          campus={{
            schoolId: selectedSchool?.id,
            schoolName: selectedSchool?.name,
            notices: schoolNotices,
          }}
          stages={preparation.stages}
          tasks={preparation.tasks}
          topics={history?.topics ?? []}
          reviewDueCount={
            history?.mistakes.filter((item) => !item.mastered && item.nextReviewAt <= now).length ??
            0
          }
          today={today}
          events={schedule
            .filter((item) => !item.done && item.goalIds.includes(goal.id))
            .map((item) => ({
              date: item.value,
              label: item.label,
              href: `/me/schedule?goal=${goal.id}`,
            }))}
          summary={
            <div className="bay-summary">
              <div className="bay-summary-info">
                <h1 className="bay-summary-eyebrow">我的考试进度</h1>
                <h2 className="bay-summary-exam">{CATEGORY_LABELS[goal.category]}</h2>
                <p className="bay-summary-date">
                  {next ? `${next.label} · ${next.value.slice(0, 10)}` : "考试时间待公布"}
                </p>
                <p className="bay-summary-count">
                  本周完成 {weekDone} / {weekTasks.length} 项
                </p>
                {weekTasks.length > 0 && (
                  <div className="bay-summary-progress" aria-hidden="true">
                    <span style={{ width: `${(weekDone / weekTasks.length) * 100}%` }} />
                  </div>
                )}
              </div>
              <div className="bay-summary-actions">
                <Link
                  className="button-primary"
                  href={`/practice?${new URLSearchParams({ goal: goal.id })}`}
                >
                  练 5 题
                </Link>
                <OpenStudyAssistant goalId={goal.id} />
              </div>
              <div className="bay-summary-more">
                <Link href="/learn/sentence">长难句拆解</Link>
                <GoalMaterialAction goal={goal} prominent={false} />
              </div>
            </div>
          }
        />
      ) : (
        <section className="home-hero">
          <div className="home-hero-copy">
            <h1 className="font-semibold tracking-tight">我的考试进度</h1>
            <div className="whale-hero">
              <AssistantMascot />
            </div>
            <p className="my-4">选择你想参加的考试，就可以查看日程、练习和报名材料。</p>
            <Link className="button-primary min-h-11" href="/welcome">
              完成首次设置
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
