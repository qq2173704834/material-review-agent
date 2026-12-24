import { WhaleEmptyState } from "@/components/whale-empty-state";
import { TopicProgressList } from "./topic-progress";
import { practiceHistory } from "@/lib/server/practice-store";
import { personalSchedule } from "@/lib/server/personal-schedule";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import type { ReactElement } from "react";
import { AppShell } from "@/components/app-shell";
import { PreparationCenter, type PrepMaterial } from "@/components/preparation-center";
import { sessionAccount } from "@/lib/server/account-auth";
import { studentGoals } from "@/lib/server/student-goals";
import { preparationState, preparationResources } from "@/lib/server/preparation-store";
import { requestTime } from "@/lib/server/request-time";
import { getReviewStore } from "@/lib/server/review-store";
import { annotateLinkedExecutions } from "@/lib/server/exam-execution-validity";
export default async function Page({
  searchParams,
  recordsOnly = false,
}: {
  recordsOnly?: boolean;
  searchParams: Promise<Record<string, string | undefined>>;
}): Promise<ReactElement> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) redirect("/login?next=%2Fme%2Fpreparation");
  const filters = await searchParams,
    goals = studentGoals(account.id),
    goal = filters.goal
      ? goals.find((goal) => goal.id === filters.goal)
      : (goals.find((goal) => goal.state === "active") ?? goals[0]);
  if (filters.goal && !goal) notFound();
  if (!recordsOnly && (filters.view === "calendar" || filters.view === "records")) {
    const query = new URLSearchParams();
    if (goal) query.set("goal", goal.id);
    if (filters.view === "calendar" && filters.day) query.set("day", filters.day);
    redirect(`/me/${filters.view === "calendar" ? "schedule" : "records"}?${query}`);
  }
  if (!goal)
    return (
      <AppShell activePage="me">
        <section className="surface">
          <h1 className="text-3xl font-semibold">{recordsOnly ? "学习记录" : "考试目标"}</h1>
          <WhaleEmptyState message="添加一个考试目标，开始安排自己的备考路线。">
            <Link className="button-primary" href="/me#goals">
              ＋ 添加考试目标
            </Link>
          </WhaleEmptyState>
        </section>
      </AppShell>
    );
  const store = getReviewStore(),
    task =
      goal.taskId && store.canAccessTask(goal.taskId, account.id)
        ? store.getTask(goal.taskId)
        : undefined;
  const execution = task
    ? annotateLinkedExecutions(
        task,
        store.listRuleSets(task.id),
        store.listReviewExecutions(task.id),
      )[0]
    : undefined;
  const materials: PrepMaterial[] =
    execution?.results.map((result, index) => ({
      id: `${result.ruleId}-${index}`,
      name: result.requirement,
      verdict: result.verdict,
      taskId: task!.id,
      executionId: execution.id,
      sourceVersion: execution.sourceVersion,
      source: result.source,
      recommendation: result.recommendation,
      references: result.evidence,
      evidence: [
        result.reason,
        ...result.evidence.map((evidence) => {
          const file = task!.materials.find((material) => material.id === evidence.materialId);
          return `${file?.originalFileName ?? "材料"} · v${evidence.materialVersion} · ${evidence.location}\n${evidence.quotedText}`;
        }),
      ].join("\n\n"),
      href: `/tasks/${task!.id}?view=results&returnTo=${encodeURIComponent(`/me/preparation?goal=${goal.id}&view=materials`)}`,
    })) ?? [];
  if (task) {
    const rules = store
      .listRuleSets(task.id)
      .find((set) => (execution ? set.id === execution.ruleSetId : set.status === "completed"));
    for (const rule of rules?.rules ?? []) {
      if (materials.some((item) => item.id.startsWith(`${rule.id}-`))) continue;
      materials.push({
        id: rule.id,
        name: rule.description,
        verdict: "not_started",
        taskId: task.id,
        executionId: "",
        sourceVersion: rules!.sourceVersion,
        source: rule.source,
        recommendation: "上传对应材料并运行自查。",
        references: [],
        evidence: `要求原文：${rule.source.quotedText}`,
        href: `/tasks/${task.id}?view=prepare&returnTo=${encodeURIComponent(`/me/preparation?goal=${goal.id}&view=materials`)}`,
      });
    }
  }
  const status = execution
    ? execution.validity === "needs_recheck"
      ? "材料或要求有变化，结果待复检"
      : `${execution.status === "running" ? "自查进行中" : execution.status === "cancelled" ? "自查已取消" : execution.status === "completed" ? "自查已完成" : "自查中断"} · 已检查${execution.results.length}项；未执行${execution.unexecutedCount}项`
    : "尚未运行自查";
  return (
    <AppShell activePage="me">
      {!recordsOnly && (
        <Link className="button-secondary" href={`/practice?goal=${goal.id}`}>
          练 5 题
        </Link>
      )}
      {(!filters.view || filters.view === "overview" || recordsOnly) && (
        <TopicProgressList
          goalId={goal.id}
          topics={practiceHistory(account.id, goal.id).topics}
          mistakes={practiceHistory(account.id, goal.id).mistakes}
        />
      )}
      <PreparationCenter
        key={`${account.id}-${goal.id}`}
        goal={goal}
        goals={goals}
        initialState={preparationState(account.id, goal.id)}
        initialView={recordsOnly ? "records" : (filters.view ?? "overview")}
        initialStage={filters.stage ?? ""}
        recordsOnly={recordsOnly}
        events={personalSchedule(account.id)
          .filter((node) => node.goalIds.includes(goal.id) && !node.done)
          .map((node) => ({
            id: node.id,
            date: node.value,
            label: node.label,
            title: node.title,
            href: `/me/schedule?goal=${goal.id}`,
          }))}
        resources={preparationResources(account.id, goal.id).map((item) => ({
          id: item.id,
          version: item.version,
          title: item.content.title,
          stage: item.content.studyStage,
          subject: item.content.subject,
          reason: `${item.content.subject || "目标相关资料"} · ${item.content.studyStage}阶段`,
        }))}
        materials={materials}
        files={
          task?.materials.map((file) => ({
            id: file.id,
            name: file.originalFileName,
            version: file.version,
            parseStatus: file.parseStatus,
            taskId: task.id,
          })) ?? []
        }
        topics={practiceHistory(account.id, goal.id).topics}
        materialStatus={`${execution?.metadata?.mode === "mock" ? "模拟自查 · " : ""}${status} · 当前已上传${task?.materials.length ?? 0}份材料`}
        initialNow={await requestTime()}
      />
    </AppShell>
  );
}
