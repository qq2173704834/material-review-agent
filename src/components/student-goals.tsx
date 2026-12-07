"use client";
import { WhaleEmptyState } from "@/components/whale-empty-state";
import { examTimeline } from "@/lib/exam-timeline";
import { useEffect, useRef, useState } from "react";
import { notifyScheduleChanged } from "@/components/schedule-refresh";
import type { ScheduleNode } from "@/lib/schedule";
import { formatScheduleTime, missingScheduleDateLabel } from "@/lib/schedule";
import { Plus, Minus, LoaderCircle, Check } from "lucide-react";
import type { ReactElement } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EXAM_CATEGORIES, EXAM_GROUPS, EXAM_REGIONS, CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { StudentGoal } from "@/domain/student-goal";
import type { ExamNotice } from "@/lib/server/exam-store";
export function StudentGoals({
  goals,
  notices,
  newCategory,
  noticeId,
  scheduleNodes = [],
  editingGoalId,
  returnTo,
}: {
  editingGoalId?: string;
  returnTo?: string;
  scheduleNodes?: ScheduleNode[];
  goals: StudentGoal[];
  notices: ExamNotice[];
  newCategory?: string;
  noticeId?: string;
}): ReactElement {
  const router = useRouter(),
    [editing, setEditing] = useState<StudentGoal | null>(
      goals.find((goal) => goal.id === editingGoalId) ?? null,
    ),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const editor = useRef<HTMLDetailsElement>(null),
    saving = useRef(false);
  // 成功反馈短暂显示后收起；错误反馈保留，便于用户查看和重试。
  useEffect(() => {
    if (!message || failed) return;
    const timer = setTimeout(() => setMessage(""), 2200);
    return () => clearTimeout(timer);
  }, [message, failed]);
  useEffect(() => {
    if (editing) {
      editor.current?.scrollIntoView({ block: "center", behavior: "instant" });
      editor.current?.querySelector<HTMLInputElement>("input[name=edition]")?.focus();
    }
  }, [editing]);
  const selected = notices.find((item) => item.id === noticeId);
  const [category, setCategory] = useState(
    editing?.category ?? newCategory ?? selected?.content.category ?? "cet4",
  );
  async function save(form: HTMLFormElement): Promise<void> {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    const values = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing?.id,
          goal: {
            ...values,
            minutesPerDay: Number(values.minutesPerDay ?? 0),
            formats: new FormData(form).getAll("formats"),
            ...(values.noticeId ? {} : { noticeId: undefined }),
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setMessage("考试目标已保存。");
      setEditing(null);
      // 目标会改变日程投影，保存成功后同时通知日程视图并刷新当前服务端数据。
      notifyScheduleChanged();
      if (editingGoalId && returnTo) router.replace(returnTo);
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <section id="goals" className="surface space-y-5">
      <h2 className="text-xl font-semibold">我的考试目标</h2>
      <Link href="/me/preparation" className="button-primary">
        继续准备 →
      </Link>
      <div className="grid gap-3 md:grid-cols-2">
        {!goals.length && (
          <WhaleEmptyState message="还没有考试目标，选一门想准备的考试吧。">
            <button
              type="button"
              className="button-primary"
              onClick={() => {
                if (editor.current) {
                  editor.current.open = true;
                  editor.current.querySelector("select")?.focus();
                }
              }}
            >
              选择考试目标
            </button>
          </WhaleEmptyState>
        )}
        {goals.map((goal) => (
          <article key={goal.id} className="space-y-2 rounded-xl border p-4">
            <h3 className="font-semibold">
              {CATEGORY_LABELS[goal.category]} · {goal.edition}
            </h3>
            <p>
              {goal.region} · {goal.subject || "科目/岗位待确认"} ·{" "}
              {goal.state === "active" ? "备考中" : goal.state === "paused" ? "已暂停" : "已归档"}
            </p>
            <p className="text-sm">
              {goal.studyStage} ·{" "}
              {goal.minutesPerDay ? `每天学习${goal.minutesPerDay}分钟` : "每日学习时长未设置"}
            </p>
            <p className="text-sm">{goal.progress || "暂无个人进度记录"}</p>
            <p className="text-sm text-muted-foreground">
              {goal.state !== "active"
                ? "当前提醒已停止"
                : (() => {
                    const node = scheduleNodes.find(
                      (node) =>
                        node.goalIds.includes(goal.id) && /考试|笔试|口试|面试/u.test(node.label),
                    );
                    return node?.value
                      ? `${node.label}：${formatScheduleTime(node.value)}${node.endValue ? ` 至 ${formatScheduleTime(node.endValue)}` : ""}`
                      : node
                        ? missingScheduleDateLabel(node)
                        : goal.edition === "待确认考期"
                          ? "尚未选择考期"
                          : "考试日期未收录";
                  })()}
            </p>
            <details>
              <summary className="goal-summary">
                <Minus size={16} aria-hidden="true" />
                归档目标
              </summary>
              <p>
                归档后停止提醒，练习、错题、材料与收藏继续保留。删除目标后，练习和错题仍可在专项练习中查看。
              </p>
              <button
                disabled={busy}
                className="underline"
                onClick={async () => {
                  setBusy(true);
                  setFailed(false);
                  setMessage("");
                  try {
                    const response = await fetch("/api/goals", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        id: goal.id,
                        goal: {
                          category: goal.category,
                          region: goal.region,
                          edition: goal.edition,
                          subject: goal.subject,
                          state: "archived",
                          foundation: goal.foundation,
                          studyStage: goal.studyStage,
                          minutesPerDay: goal.minutesPerDay,
                          targetScore: goal.targetScore,
                          formats: goal.formats,
                          education: goal.education,
                          progress: goal.progress,
                          noticeId: goal.noticeId,
                        },
                      }),
                    });
                    if (!response.ok) throw new Error("归档失败");
                    notifyScheduleChanged();
                    router.refresh();
                    setMessage("目标已归档，学习记录与材料任务已保留。");
                  } catch {
                    setFailed(true);
                    setMessage("归档失败，请重试。");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                确认归档此目标
              </button>
            </details>
            <div className="goal-actions">
              <Link className="button-secondary" href={`/me/preparation?goal=${goal.id}`}>
                继续准备
              </Link>
              <Link className="button-secondary" href={`/me/schedule?goal=${goal.id}`}>
                查看相关日程
              </Link>
              <Link className="button-secondary" href={`/learn?goal=${goal.id}`}>
                目标学习资源
              </Link>
              <Link className="button-secondary" href={`/me/goals/${goal.id}`}>
                检查报名材料
              </Link>
              <button
                className="button-secondary"
                disabled={busy}
                onClick={() => {
                  setEditing(goal);
                  setCategory(goal.category);
                }}
              >
                编辑目标
              </button>
            </div>
          </article>
        ))}
      </div>
      <details
        id="goal-editor"
        ref={editor}
        open={!!(newCategory || noticeId || editing)}
        className="rounded-xl border bg-card p-5"
      >
        <summary className="goal-summary font-medium">
          <Plus size={17} aria-hidden="true" />
          {editing ? "编辑考试目标" : "添加考试目标"}
        </summary>
        <form
          key={editing?.id ?? noticeId ?? "new"}
          onSubmit={(event) => {
            event.preventDefault();
            void save(event.currentTarget);
          }}
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          <label>
            考试类别
            <select
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="mt-1 w-full rounded border p-2"
            >
              {EXAM_GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {EXAM_CATEGORIES.filter((item) => item[2] === group).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            适用地区
            <select
              name="region"
              defaultValue={editing?.region ?? selected?.content.region ?? "全国"}
              className="mt-1 w-full rounded border p-2"
            >
              {EXAM_REGIONS.map((region) => (
                <option key={region}>{region}</option>
              ))}
            </select>
          </label>
          <label>
            考期
            <input
              name="edition"
              maxLength={80}
              defaultValue={editing?.edition ?? selected?.content.edition ?? "待确认考期"}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label>
            级别 / 科目 / 岗位
            <input
              name="subject"
              maxLength={120}
              defaultValue={editing?.subject}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label>
            关联公告
            <select
              name="noticeId"
              defaultValue={editing?.noticeId ?? noticeId ?? ""}
              className="mt-1 w-full rounded border p-2"
            >
              <option value="">先关注，稍后确认公告</option>
              {notices
                .filter(
                  (item) =>
                    item.content.category === category ||
                    item.content.categories?.some((id) => id === category) ||
                    ((category === "cet4" || category === "cet6") &&
                      (item.content.category === "cet4" || item.content.category === "cet6") &&
                      /四、六级|四六级|四级.*六级/.test(item.content.title)),
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.content.title} · {item.content.region} · {item.content.edition} ·{" "}
                    {examTimeline(item.content)[0]?.value || "本公告未列日程"}
                  </option>
                ))}
            </select>
          </label>
          <label>
            目标状态
            <select
              name="state"
              defaultValue={editing?.state ?? "active"}
              className="mt-1 w-full rounded border p-2"
            >
              <option value="active">备考中</option>
              <option value="paused">暂停</option>
              <option value="archived">归档</option>
            </select>
          </label>
          <label>
            备考阶段
            <select
              name="studyStage"
              defaultValue={editing?.studyStage ?? "入门"}
              className="mt-1 w-full rounded border p-2"
            >
              {["入门", "基础", "强化", "冲刺"].map((stage) => (
                <option key={stage}>{stage}</option>
              ))}
            </select>
          </label>
          <label>
            每天可投入分钟
            <input
              name="minutesPerDay"
              type="number"
              min={0}
              max={720}
              defaultValue={editing?.minutesPerDay ?? 0}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label>
            学习基础（选填）
            <input
              name="foundation"
              maxLength={200}
              defaultValue={editing?.foundation}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label>
            目标分数（选填）
            <input
              name="targetScore"
              maxLength={80}
              defaultValue={editing?.targetScore}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label>
            专业 / 年级（选填）
            <input
              name="education"
              maxLength={120}
              defaultValue={editing?.education}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <fieldset>
            <legend>资源形式偏好（选填）</legend>
            <div className="flex flex-wrap gap-3">
              {["考纲", "课程", "资料", "练习", "资讯"].map((format) => (
                <label key={format}>
                  <input
                    type="checkbox"
                    name="formats"
                    value={format}
                    defaultChecked={editing?.formats.includes(
                      format as StudentGoal["formats"][number],
                    )}
                  />{" "}
                  {format}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            个人进度
            <input
              name="progress"
              maxLength={1000}
              defaultValue={editing?.progress}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <div className="flex items-center gap-4">
            <button
              disabled={busy}
              className="rounded bg-primary px-4 py-2 text-primary-foreground"
            >
              {busy ? "保存中…" : "保存目标"}
            </button>
            {editing && (
              <button type="button" onClick={() => setEditing(null)} className="underline">
                取消编辑
              </button>
            )}
          </div>
        </form>
      </details>
      {(busy || message) && (
        <div className="save-toast" role={failed ? "alert" : "status"} aria-live="polite">
          {busy ? (
            <LoaderCircle size={17} className="animate-spin" />
          ) : !failed ? (
            <Check size={17} />
          ) : null}
          {busy ? "保存中…" : message}
        </div>
      )}
    </section>
  );
}
