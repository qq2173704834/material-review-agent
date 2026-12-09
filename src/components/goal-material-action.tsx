"use client";
import { useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { StudentGoal } from "@/domain/student-goal";

export function GoalMaterialAction({
  goal,
  prominent = true,
}: {
  goal: StudentGoal;
  prominent?: boolean;
}): ReactElement {
  const buttonClass = prominent ? "button-primary" : "button-secondary";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (goal.taskId)
    return (
      <Link className={buttonClass + " min-h-11"} href={"/tasks/" + goal.taskId}>
        报名前检查材料
      </Link>
    );
  if (!goal.noticeId || goal.state !== "active")
    return (
      <Link className={buttonClass + " min-h-11"} href={"/me/goals/" + goal.id}>
        查看目标与关联公告
      </Link>
    );
  async function open(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/goals/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goalId: goal.id, auto: false }),
      });
      const result = await response.json();
      if (!response.ok || !result.taskId) throw new Error(result.error || "无法打开材料任务。");
      router.push("/tasks/" + result.taskId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "请稍后重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button className={buttonClass + " min-h-11"} disabled={busy} onClick={() => void open()}>
        {busy ? "正在打开…" : "报名前检查材料"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
