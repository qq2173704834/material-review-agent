"use client";

import { useId, type ReactElement, type ReactNode } from "react";
import { ChevronDown, History, ListChecks, Settings2 } from "lucide-react";
import type { PrepDraft, PrepState } from "@/domain/preparation";
import { createdAtText } from "./date-selection";
import type { SendCommand } from "./types";
import styles from "./plan.module.css";

export interface PlanToolsProps {
  drafts: PrepDraft[];
  history: PrepState["history"];
  tasksCount: number;
  busy: boolean;
  send: SendCommand;
  openDraftId?: string | null;
  onOpenDraft: (id: string) => void;
  manage?: ReactNode;
  manageOpen?: boolean;
  onManageToggle?: (open: boolean) => void;
}

export function PlanTools({
  drafts,
  history,
  tasksCount,
  busy,
  send,
  openDraftId,
  onOpenDraft,
  manage,
  manageOpen = false,
  onManageToggle,
}: PlanToolsProps): ReactElement {
  const baseId = useId();
  const recentDrafts = [...drafts].reverse();
  return (
    <div className={styles.tools}>
      {manage !== undefined && (
        <details
          className={styles.toolDetails}
          open={manageOpen}
          onToggle={(event) => onManageToggle?.(event.currentTarget.open)}
        >
          <summary>
            <Settings2 size={17} strokeWidth={1.8} aria-hidden="true" />
            <span>阶段管理与手动添加</span>
            <span className={styles.chev} aria-hidden="true">
              <ChevronDown size={18} />
            </span>
          </summary>
          <div className={styles.toolBody}>{manage}</div>
        </details>
      )}
      <details className={styles.toolDetails}>
        <summary>
          <ListChecks size={17} strokeWidth={1.8} aria-hidden="true" />
          <span>最近草稿</span>
          <small>({drafts.length})</small>
          <span className={styles.chev} aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </summary>
        <div className={styles.toolBody}>
          {recentDrafts.length === 0 ? (
            <p className={styles.small}>
              还没有草稿。生成后会保留最近 5 份，采用前不会写入备考路线。
            </p>
          ) : (
            recentDrafts.map((draft) => (
              <div className={styles.toolRow} key={draft.id}>
                <div className={styles.toolMeta}>
                  <span>
                    {draft.mode === "mock" ? "模拟计划草稿" : "AI学习建议"} · {draft.dates.length}{" "}
                    天 · {draft.items.length} 项
                  </span>
                  <small>
                    {createdAtText(draft.createdAt)} · {draft.adopted ? "已采用" : "待核对"}
                  </small>
                </div>
                <div className={styles.toolActions}>
                  <button
                    type="button"
                    className={styles.btn}
                    aria-label={`${draft.adopted ? "查看" : "继续核对"}草稿：${createdAtText(draft.createdAt)}`}
                    aria-current={openDraftId === draft.id ? "true" : undefined}
                    onClick={() => onOpenDraft(draft.id)}
                  >
                    {draft.adopted ? "查看" : "继续核对"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </details>
      <details className={styles.toolDetails} id={`${baseId}-history`}>
        <summary>
          <History size={17} strokeWidth={1.8} aria-hidden="true" />
          <span>计划版本与撤销</span>
          <small>({history.length})</small>
          <span className={styles.chev} aria-hidden="true">
            <ChevronDown size={18} />
          </span>
        </summary>
        <div className={styles.toolBody}>
          {history.length === 0 ? (
            <p className={styles.small}>采用计划后，这里会保存版本，可预览并撤销。</p>
          ) : (
            [...history].reverse().map((item) => (
              <div className={styles.toolRow} key={item.id}>
                <div className={styles.toolMeta}>
                  <span>{createdAtText(item.at)}</span>
                  <small>
                    任务 {item.tasks.length} 项 → {item.afterTasks.length} 项
                    {item.undone ? " · 已撤销" : ""}
                  </small>
                </div>
                <div className={styles.toolActions}>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy || item.undone}
                    onClick={() => {
                      if (
                        window.confirm(
                          `撤销此次采用：当前${tasksCount}项任务将恢复为${item.tasks.length}项。之后修改过任务时将拒绝覆盖。确认撤销？`,
                        )
                      )
                        void send(
                          { action: "undo", id: item.id },
                          { successMessage: "已撤销此次采用。" },
                        );
                    }}
                  >
                    {item.undone ? "已撤销" : "预览并撤销"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </details>
    </div>
  );
}
