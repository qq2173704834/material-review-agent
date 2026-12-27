"use client";
import { WhaleEmptyState } from "@/components/whale-empty-state";
import { examTimeline } from "@/lib/exam-timeline";
import { useEffect, useRef, useState } from "react";
import { notifyScheduleChanged } from "@/components/schedule-refresh";
import type { ScheduleNode } from "@/lib/schedule";
import { formatScheduleTime, missingScheduleDateLabel } from "@/lib/schedule";
import { Dialog, DropdownMenu } from "radix-ui";
import { Plus, CheckCircle2, Target, ArrowRight, MoreHorizontal, AlertCircle } from "lucide-react";
import type { ReactElement } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EXAM_CATEGORIES, EXAM_GROUPS, EXAM_REGIONS, CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { StudentGoal } from "@/domain/student-goal";
import type { ExamNotice } from "@/lib/server/exam-store";
import styles from "./student-goals.module.css";

const RECEIPT_KEY = "goals-save-receipt";
const RECEIPT_TTL_MS = 3000;

function mergeGoal(rows: StudentGoal[], saved: StudentGoal, isNew: boolean): StudentGoal[] {
  const without = rows.filter((item) => item.id !== saved.id);
  if (!isNew && rows.some((item) => item.id === saved.id)) {
    return rows.map((item) => (item.id === saved.id ? saved : item));
  }
  return isNew ? [saved, ...without] : without;
}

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
  const router = useRouter();
  const [rows, setRows] = useState<StudentGoal[]>(goals);
  const [editing, setEditing] = useState<StudentGoal | null>(
    goals.find((goal) => goal.id === editingGoalId) ?? null,
  );
  const [editorOpen, setEditorOpen] = useState(!!(newCategory || noticeId || editingGoalId));
  const [editorDirty, setEditorDirty] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [pendingReturn, setPendingReturn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [archiveError, setArchiveError] = useState("");
  const [detailGoal, setDetailGoal] = useState<StudentGoal | null>(null);
  const [archiveGoalTarget, setArchiveGoalTarget] = useState<StudentGoal | null>(null);
  const [compact, setCompact] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const editor = useRef<HTMLDetailsElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const saving = useRef(false);
  const mutationSeq = useRef(0);
  const pendingSync = useRef(false);
  const returnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [category, setCategory] = useState(
    editing?.category ??
      newCategory ??
      notices.find((item) => item.id === noticeId)?.content.category ??
      "cet4",
  );

  function showToast(text: string, error = false): void {
    setToast({ text, error });
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(RECEIPT_KEY, JSON.stringify({ text, error, at: Date.now() }));
      } catch {
        /* Session storage is optional for cross-page receipts. */
      }
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const raw = window.sessionStorage.getItem(RECEIPT_KEY);
        window.sessionStorage.removeItem(RECEIPT_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { text?: string; error?: boolean; at?: number };
        if (
          typeof parsed.text === "string" &&
          typeof parsed.at === "number" &&
          Date.now() - parsed.at < RECEIPT_TTL_MS
        ) {
          setToast({ text: parsed.text, error: !!parsed.error });
        }
      } catch {
        /* Ignore malformed receipts. */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(null), RECEIPT_TTL_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(
    () => () => {
      if (returnTimer.current) clearTimeout(returnTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (pendingSync.current) return;
    setRows(goals);
  }, [goals]);

  useEffect(() => {
    const element = list.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setCompact(width < 600);
      setNarrow(width < 244);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [rows.length]);

  useEffect(() => {
    if (!pendingReturn || !returnTo) return;
    returnTimer.current = setTimeout(() => {
      router.replace(returnTo);
    }, RECEIPT_TTL_MS);
    return () => {
      if (returnTimer.current) clearTimeout(returnTimer.current);
    };
  }, [pendingReturn, returnTo, router]);

  useEffect(() => {
    if (!editing) return;
    editor.current?.scrollIntoView({ block: "center", behavior: "instant" });
    editor.current?.querySelector<HTMLInputElement>("input[name=edition]")?.focus();
  }, [editing]);

  const selected = notices.find((item) => item.id === noticeId);
  const stateLabel = (state: StudentGoal["state"]): string =>
    state === "active" ? "备考中" : state === "paused" ? "已暂停" : "已归档";
  const dateText = (goal: StudentGoal): string => {
    const node = scheduleNodes.find(
      (item) => item.goalIds.includes(goal.id) && /考试|笔试|口试|面试/u.test(item.label),
    );
    if (node?.value) {
      return `${node.label}：${formatScheduleTime(node.value)}${node.endValue ? ` 至 ${formatScheduleTime(node.endValue)}` : ""}`;
    }
    if (node) return missingScheduleDateLabel(node);
    return goal.edition === "待确认考期" ? "尚未选择考期" : "考试日期未收录";
  };
  const goalName = (goal: StudentGoal): string => {
    const label = CATEGORY_LABELS[goal.category] ?? goal.category;
    const edition = goal.edition && goal.edition !== "待确认考期" ? ` · ${goal.edition}` : "";
    const subject = goal.subject ? ` · ${goal.subject}` : "";
    return goal.edition && goal.edition !== "待确认考期"
      ? `${label}${edition}${subject}`
      : `${label}${subject}`;
  };
  const metaText = (goal: StudentGoal): string => {
    const parts: string[] = [];
    if (goal.state !== "active") parts.push(stateLabel(goal.state));
    if (goal.region) parts.push(goal.region);
    if (goal.studyStage) parts.push(goal.studyStage);
    parts.push(goal.minutesPerDay > 0 ? `每天 ${goal.minutesPerDay} 分钟` : "每日时长未设置");
    const date = dateText(goal);
    parts.push(
      date === "尚未选择考期" || date === "尚未关联考试公告" || date === "考试日期未收录"
        ? "考期待确认"
        : date,
    );
    return parts.join(" · ");
  };
  async function syncAuthoritative(seq: number, savedId: string): Promise<boolean> {
    try {
      const response = await fetch("/api/goals", { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.goals)) return false;
      const list = result.goals as StudentGoal[];
      if (seq !== mutationSeq.current || !list.some((item) => item.id === savedId)) return false;
      setRows(list);
      return true;
    } catch {
      return false;
    }
  }
  async function save(form: HTMLFormElement): Promise<void> {
    if (saving.current) return;
    saving.current = true;
    const seq = ++mutationSeq.current;
    pendingSync.current = true;
    setBusy(true);
    setToast(null);
    setSubmitError("");
    const formData = new FormData(form);
    const values = Object.fromEntries(formData);
    const isNew = !editing?.id;
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing?.id,
          goal: {
            ...values,
            minutesPerDay: Number(values.minutesPerDay ?? 0),
            formats: formData.getAll("formats"),
            ...(values.noticeId ? {} : { noticeId: undefined }),
          },
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) throw new Error("登录已失效，请重新登录。");
        throw new Error(result.error || "未能确认保存结果，请核对后重试。");
      }
      const saved = result?.goal as StudentGoal | undefined;
      if (!saved || typeof saved.id !== "string") {
        // Never replay a non-idempotent POST; reconcile against the authoritative list first.
        const reconcile = await fetch("/api/goals", { cache: "no-store" });
        const reconciled = await reconcile.json().catch(() => ({}));
        const list = Array.isArray(reconciled.goals) ? (reconciled.goals as StudentGoal[]) : [];
        const match = list.find(
          (item) =>
            item.category === values.category &&
            item.edition === values.edition &&
            item.region === values.region,
        );
        if (match && seq === mutationSeq.current) {
          setRows(list);
          setEditing(null);
          setEditorOpen(false);
          setEditorDirty(false);
          showToast("考试目标已保存");
          return;
        }
        throw new Error("未能确认保存结果，请核对后重试。");
      }
      if (seq !== mutationSeq.current) return;
      setRows((previous) => mergeGoal(previous, saved, isNew));
      notifyScheduleChanged();
      router.refresh();
      const synced = await syncAuthoritative(seq, saved.id);
      if (seq !== mutationSeq.current) return;
      if (!synced) {
        setSubmitError("已保存，列表同步失败，重试同步");
        showToast("已保存，列表同步失败，重试同步", true);
      } else {
        showToast("考试目标已保存");
      }
      setEditing(null);
      setEditorOpen(false);
      setEditorDirty(false);
      if (editingGoalId && returnTo) {
        setPendingReturn(true);
      } else {
        requestAnimationFrame(() => {
          document.getElementById(`goal-title-${saved.id}`)?.focus();
        });
      }
    } catch (error) {
      if (seq !== mutationSeq.current) return;
      setSubmitError(error instanceof Error ? error.message : "未能确认保存结果，请核对后重试。");
    } finally {
      if (seq === mutationSeq.current) {
        saving.current = false;
        pendingSync.current = false;
        setBusy(false);
      }
    }
  }
  const startEdit = (goal: StudentGoal): void => {
    if (editorDirty && !window.confirm("放弃当前未保存的修改？")) return;
    setEditing(goal);
    setCategory(goal.category);
    setEditorOpen(true);
    setSubmitError("");
  };
  async function archiveGoal(goal: StudentGoal): Promise<void> {
    if (saving.current || archiveBusy) return;
    saving.current = true;
    setArchiveBusy(true);
    const seq = ++mutationSeq.current;
    pendingSync.current = true;
    setBusy(true);
    setArchiveError("");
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
      if (!response.ok) throw new Error("归档失败，请重试。");
      const result = await response.json().catch(() => ({}));
      if (seq !== mutationSeq.current) return;
      if (result?.goal?.id)
        setRows((previous) => mergeGoal(previous, result.goal as StudentGoal, false));
      notifyScheduleChanged();
      router.refresh();
      await syncAuthoritative(seq, goal.id);
      setArchiveGoalTarget(null);
      showToast("目标已归档，学习记录与材料任务已保留。");
      requestAnimationFrame(() => {
        document.getElementById(`goal-record-${goal.id}`)?.focus();
      });
    } catch (error) {
      if (seq !== mutationSeq.current) return;
      setArchiveError(error instanceof Error ? error.message : "归档失败，请重试。");
    } finally {
      if (seq === mutationSeq.current) {
        saving.current = false;
        setArchiveBusy(false);
        pendingSync.current = false;
        setBusy(false);
      }
    }
  }
  const goalTitle = (goal: StudentGoal): string => goalName(goal);
  const moreLabel = "更多操作";

  return (
    <section id="goals" className={`surface goals-panel ${styles.goalsRoot}`}>
      <header className={styles.head}>
        <h2 className={styles.title}>我的考试目标</h2>
        <span className={styles.count} data-testid="goals-count">
          共 {rows.length} 个目标
        </span>
      </header>
      <div
        className={styles.statusSlot}
        role="status"
        aria-live="polite"
        data-visible={toast && !toast.error ? "true" : "false"}
      >
        {toast && !toast.error && (
          <>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{toast.text}</span>
            {pendingReturn && returnTo && (
              <button
                type="button"
                className={styles.returnNow}
                onClick={() => router.replace(returnTo)}
              >
                立即返回
              </button>
            )}
          </>
        )}
      </div>
      {!rows.length && (
        <div className="goals-empty">
          <WhaleEmptyState message="还没有考试目标，选一门想准备的考试吧。">
            <button
              type="button"
              className="button-primary"
              onClick={() => {
                setEditorOpen(true);
                requestAnimationFrame(() =>
                  editor.current?.querySelector<HTMLSelectElement>("select")?.focus(),
                );
              }}
            >
              选择考试目标
            </button>
          </WhaleEmptyState>
        </div>
      )}
      {rows.length > 0 && (
        <ul
          ref={list}
          className={styles.list}
          data-compact={compact ? "true" : "false"}
          data-narrow={narrow ? "true" : "false"}
        >
          {rows.map((goal) => {
            const name = goalTitle(goal);
            const encoded = encodeURIComponent(goal.id);
            const primaryHref =
              goal.state === "archived"
                ? `/me/records?goal=${encoded}`
                : `/me/preparation?goal=${encoded}`;
            const primaryLabel = goal.state === "archived" ? "查看记录" : "继续准备";
            return (
              <li key={goal.id} className={styles.listItem}>
                <article className={styles.row} aria-labelledby={`goal-title-${goal.id}`}>
                  <span className={styles.icon} aria-hidden="true">
                    <Target size={18} strokeWidth={1.8} />
                  </span>
                  <div className={styles.copy}>
                    <h3
                      id={`goal-title-${goal.id}`}
                      className={styles.name}
                      tabIndex={-1}
                      title={name}
                    >
                      {name}
                    </h3>
                    <p className={styles.meta} title={metaText(goal)}>
                      {metaText(goal)}
                    </p>
                  </div>
                  <div className={styles.actions}>
                    <Link
                      className={styles.primaryAction}
                      href={primaryHref}
                      id={`goal-record-${goal.id}`}
                      aria-label={`${primaryLabel} ${name}`}
                    >
                      {primaryLabel}
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      className={styles.editAction}
                      disabled={busy}
                      aria-label={`编辑目标 ${name}`}
                      onClick={() => startEdit(goal)}
                    >
                      编辑目标
                    </button>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger
                        className={styles.moreAction}
                        aria-label={`${moreLabel} ${name}`}
                      >
                        <MoreHorizontal size={18} aria-hidden="true" />
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          className={styles.menu}
                          sideOffset={6}
                          align="end"
                          collisionPadding={12}
                        >
                          <DropdownMenu.Item
                            className={styles.menuItem}
                            onSelect={() => setDetailGoal(goal)}
                          >
                            查看目标详情
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className={styles.menuItem} asChild>
                            <Link href={`/me/schedule?goal=${encoded}`}>查看相关日程</Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className={styles.menuItem} asChild>
                            <Link href={`/learn?goal=${encoded}`}>目标学习资源</Link>
                          </DropdownMenu.Item>
                          <DropdownMenu.Item className={styles.menuItem} asChild>
                            <Link href={`/me/goals/${goal.id}`}>检查报名材料</Link>
                          </DropdownMenu.Item>
                          {goal.state !== "archived" && (
                            <DropdownMenu.Item className={styles.menuItem} asChild>
                              <Link href={`/me/records?goal=${encoded}`}>查看学习记录</Link>
                            </DropdownMenu.Item>
                          )}
                          {goal.state !== "archived" && (
                            <>
                              <DropdownMenu.Separator className={styles.menuSep} />
                              <DropdownMenu.Item
                                className={styles.menuItem}
                                disabled={busy}
                                onSelect={() => {
                                  setArchiveError("");
                                  setArchiveGoalTarget(goal);
                                }}
                              >
                                归档目标
                              </DropdownMenu.Item>
                            </>
                          )}
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
      <details
        id="goal-editor"
        ref={editor}
        open={editorOpen}
        onToggle={(event) => setEditorOpen(event.currentTarget.open)}
        className="goal-editor"
      >
        <summary className="goal-summary goal-editor-summary">
          <Plus size={17} aria-hidden="true" />
          {editing ? "编辑考试目标" : "添加考试目标"}
        </summary>
        <form
          key={editing?.id ?? noticeId ?? "new"}
          onSubmit={(event) => {
            event.preventDefault();
            void save(event.currentTarget);
          }}
          onInput={() => setEditorDirty(true)}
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
          <div className={styles.submitRow}>
            <button disabled={busy} className={styles.submitButton}>
              {busy ? "保存中…" : "保存目标"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(false);
                  setEditorDirty(false);
                  setSubmitError("");
                }}
                className={styles.cancelEdit}
              >
                取消编辑
              </button>
            )}
            {submitError && (
              <p role="alert" className={styles.submitError}>
                <AlertCircle size={16} aria-hidden="true" /> {submitError}
              </p>
            )}
          </div>
        </form>
      </details>

      <Dialog.Root open={!!detailGoal} onOpenChange={(open) => !open && setDetailGoal(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className={styles.dialogOverlay} />
          <Dialog.Content className={styles.dialogContent}>
            <Dialog.Title className={styles.dialogTitle}>
              目标详情 · {detailGoal ? goalName(detailGoal) : ""}
            </Dialog.Title>
            <Dialog.Description className={styles.dialogBody}>
              按当前目标记录展示，可用于核对与复制。
            </Dialog.Description>
            {detailGoal && (
              <ul className={styles.dialogList}>
                <li>考试名称：{goalName(detailGoal)}</li>
                <li>地区：{detailGoal.region || "未填写"}</li>
                <li>科目 / 岗位：{detailGoal.subject || "未填写"}</li>
                <li>考试日期：{dateText(detailGoal)}</li>
                <li>备考阶段：{detailGoal.studyStage || "未设置"}</li>
                <li>
                  每天学习时长：
                  {detailGoal.minutesPerDay > 0 ? `${detailGoal.minutesPerDay} 分钟` : "未设置"}
                </li>
                <li>状态：{stateLabel(detailGoal.state)}</li>
                <li>个人进度：{detailGoal.progress || "暂无个人进度记录"}</li>
              </ul>
            )}
            <div className={styles.dialogActions}>
              <Dialog.Close className={styles.dialogCancel}>关闭</Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={!!archiveGoalTarget}
        onOpenChange={(open) => !open && !busy && setArchiveGoalTarget(null)}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={styles.dialogOverlay} />
          <Dialog.Content className={styles.dialogContent}>
            <Dialog.Title className={styles.dialogTitle}>
              归档「{archiveGoalTarget ? goalName(archiveGoalTarget) : ""}」？
            </Dialog.Title>
            <Dialog.Description className={styles.dialogBody}>
              归档后停止提醒，练习、错题、材料与收藏继续保留。
            </Dialog.Description>
            {archiveError && (
              <p role="alert" className={styles.submitError}>
                {archiveError}
              </p>
            )}
            <div className={styles.dialogActions}>
              <Dialog.Close className={styles.dialogCancel} disabled={busy}>
                取消
              </Dialog.Close>
              <button
                type="button"
                className={styles.dialogConfirm}
                disabled={busy}
                onClick={() => {
                  if (archiveGoalTarget) void archiveGoal(archiveGoalTarget);
                }}
              >
                {busy ? "归档中…" : "确认归档"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
