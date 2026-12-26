"use client";

import styles from "./upload-queue.module.css";
import type { UploadEntry } from "@/lib/use-upload-queue";
import type { ReactElement } from "react";

export function UploadQueue({
  entries,
  retry,
  remove,
  cancel,
  isBusy,
}: {
  entries: UploadEntry[];
  retry: (id: string) => void;
  remove: (id: string) => void;
  cancel: () => void;
  isBusy: boolean;
}): ReactElement | null {
  if (!entries.length) return null;
  const labels = {
    waiting: "等待上传",
    reading: "上传并读取中",
    success: "读取成功",
    partial: "部分读取",
    failed: "上传或读取失败",
    cancelled: "已取消",
  };
  return (
    <div className={styles.queue}>
      <div className={styles.queueHead}>
        {entries.length > 1 ? (
          <span className={styles.stack} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : null}
        <p role="status" className={styles.summary}>
          本批成功 {entries.filter((entry) => entry.status === "success").length} · 待处理{" "}
          {entries.filter((entry) => entry.status !== "success").length}
        </p>
        {isBusy && (
          <button className={styles.cancelButton} onClick={cancel}>
            取消等待与当前上传
          </button>
        )}
      </div>
      <ul aria-label="逐文件上传状态" className={styles.list}>
        {entries.map((entry) => (
          <li key={entry.id} className={styles.item} data-upload-status={entry.status}>
            <span
              className={`${styles.paper} ${entry.status === "reading" ? styles.scanning : ""}`}
              aria-hidden="true"
            />
            <div className={styles.itemBody}>
              <p className={styles.fileName}>
                {entry.file.name} · {labels[entry.status]}
              </p>
              <p className={styles.itemMessage}>{entry.message}</p>
              {["failed", "partial", "cancelled"].includes(entry.status) && (
                <div className={styles.itemActions}>
                  <button onClick={() => retry(entry.id)}>重试此文件</button>
                  <button onClick={() => remove(entry.id)}>移出队列</button>
                </div>
              )}
              {entry.status !== "reading" &&
              entry.status !== "waiting" &&
              !["failed", "partial", "cancelled"].includes(entry.status) ? (
                <div className={styles.itemActions}>
                  <button onClick={() => remove(entry.id)}>移出队列</button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
