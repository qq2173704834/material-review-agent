"use client";
import { notifyScheduleChanged } from "@/components/schedule-refresh";
import { useRouter } from "next/navigation";
import type { ReactElement } from "react";
import { useState } from "react";
import styles from "./exams/exam-center.module.css";

export function ExamActions({
  id,
  saved = false,
  withdrawn = false,
}: {
  id: string;
  saved?: boolean;
  withdrawn?: boolean;
}): ReactElement {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [isSaved, setSaved] = useState(saved);
  async function act(action: string, extra: Record<string, string> = {}): Promise<void> {
    setBusy(true);
    try {
      const response = await fetch(`/api/exams/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error);
        return;
      }
      if (payload.taskId) {
        router.replace(`/tasks/${payload.taskId}`);
        return;
      }
      if (action === "favorite" || action === "unfavorite") setSaved(action === "favorite");
      setMessage(payload.message ?? "已保存。");
      notifyScheduleChanged();
      router.refresh();
    } catch {
      setMessage("网络失败，请重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.readingSection} aria-label="公告操作">
      <div className={styles.readingActions}>
        <button
          type="button"
          className={styles.secondaryLink}
          disabled={busy}
          onClick={() => void act(isSaved ? "unfavorite" : "favorite")}
        >
          {isSaved ? "取消收藏" : "收藏公告"}
        </button>
      </div>
      {!withdrawn && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<
              string,
              string
            >;
            void act("task", values);
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <label className={styles.filterField}>
            预审阶段
            <select name="stage" className={styles.filterControl}>
              <option>报名</option>
              <option>资格复审</option>
              <option>其他</option>
            </select>
          </label>
          <label className={`${styles.filterField} ${styles.filterFieldWide}`}>
            岗位 / 科目
            <input
              name="target"
              placeholder="不明确可填待确认"
              maxLength={200}
              className={styles.filterControl}
            />
          </label>
          <button disabled={busy} className={styles.primaryLink}>
            报名前检查材料
          </button>
        </form>
      )}
      <p role="status" className={styles.deadlineNormal}>
        {message}
      </p>
    </section>
  );
}

export function LinkVersionActions({
  noticeId,
  taskId,
}: {
  noticeId: string;
  taskId: string;
}): ReactElement {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <button
        disabled={busy}
        className={`${styles.secondaryLink} w-full`}
        onClick={async () => {
          setBusy(true);
          try {
            const response = await fetch(`/api/exams/${noticeId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "adopt", taskId }),
            });
            const payload = await response.json();
            setMessage(payload.message ?? payload.error ?? "已保存");
          } catch {
            setMessage("操作未完成，请重试。");
          } finally {
            setBusy(false);
          }
        }}
      >
        已核对，采用新版作为补充来源
      </button>
      <p role="status" className={styles.deadlineNormal}>
        {message}
      </p>
    </div>
  );
}
