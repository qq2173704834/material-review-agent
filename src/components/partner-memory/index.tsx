"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import {
  BookOpen,
  Check,
  Clock3,
  Eraser,
  Info,
  PencilLine,
  Plus,
  RefreshCw,
  Shell,
} from "lucide-react";
import { failureMessage, KINDS, readMemories, type Change, type Memory } from "./memory-api";
import { buildMemoryReceipt, type MemoryReceipt } from "./memory-receipt";
import { MemoryEditor, type Editor } from "./memory-editor";
import { Seascape } from "./seascape";
import styles from "./memory-bay.module.css";

type BayProps = { goalId: string; partnerName: string };
type Filter = "all" | Memory["kind"];
const FILTERS = { all: "全部", ...KINDS };
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

// The host also sets key={account.id} when switching authenticated users.
export function MemoryBay(props: BayProps): ReactElement {
  return <BayContent key={props.goalId} {...props} />;
}

function BayContent({ goalId, partnerName }: BayProps): ReactElement {
  const [items, setItems] = useState<Memory[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [receipt, setReceipt] = useState<MemoryReceipt | null>(null);
  const [celebration, setCelebration] = useState(0);
  const bottle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const label = useId();
  const isLoading = items === null && !error;
  const shown = items?.filter((item) => filter === "all" || item.kind === filter) ?? [];
  const name = partnerName.trim() || "学习伙伴";

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void readMemories(goalId, signal).then(
      (result) => {
        if (!signal.aborted) setItems(result);
      },
      (reason) => {
        if (!signal.aborted) setError(failureMessage(reason));
      },
    );
    return () => controller.abort();
  }, [goalId, attempt]);

  function open(next: Editor): void {
    setReceipt(null);
    setEditor(next);
  }

  function add(opener: HTMLButtonElement): void {
    open({ mode: "new", kind: filter === "time" ? "time" : "teaching", opener });
  }

  function save(change: Change, saved: Memory | null): void {
    if (change.method === "DELETE") {
      setReceipt(buildMemoryReceipt(change, null, name));
      setItems((previous) => previous?.filter((item) => item.id !== change.item.id) ?? null);
      setCelebration(0);
    } else if (saved) {
      setReceipt(buildMemoryReceipt(change, saved, name));
      if (filter !== "all" && filter !== saved.kind) setFilter("all");
      setItems((previous) => {
        const list = (previous ?? []).filter((item) => item.id !== saved.id);
        return [saved, ...list];
      });
      setCelebration((token) => token + 1);
    }
    setEditor(null);
  }

  return (
    <section className={styles.bay} aria-labelledby={label}>
      <div className={styles.hero}>
        <Seascape bottle={bottle} onAdd={add} disabled={!items} celebration={celebration} />
        <h2 id={label}>记忆海湾</h2>
        <p className={styles.summary}>
          {items
            ? items.length
              ? `我记住了 ${items.length} 条偏好。偏好由你确认保存，需要发给助手时再由你单独授权。`
              : `告诉${name}，你喜欢怎样学习。`
            : "这里收着你亲自确认的学习偏好。"}
        </p>
        <div className={styles.controls}>
          <div className={styles.filters} role="group" aria-label="按偏好类型筛选">
            {(["all", "teaching", "time"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {FILTERS[value]}
              </button>
            ))}
          </div>
          <button
            className={styles.add}
            type="button"
            aria-haspopup="dialog"
            disabled={!items}
            onClick={(event) => add(event.currentTarget)}
          >
            <Plus size={18} />
            新记忆
          </button>
        </div>
      </div>
      <h3 className={styles.heading} tabIndex={-1} ref={heading}>
        我记得的事
      </h3>
      <div className={styles.shelf}>
        {receipt && (
          <p
            className={styles.receipt}
            role="status"
            aria-live="polite"
            data-testid="memory-receipt"
          >
            <Check size={18} aria-hidden="true" />
            <span>{receipt.text}</span>
          </p>
        )}
        <div aria-busy={isLoading}>
          {isLoading ? (
            <div className={styles.state} role="status">
              <Shell size={20} />
              正在读取记忆…
            </div>
          ) : error ? (
            <div className={styles.state}>
              <p role="alert">{error}</p>
              <button
                className={styles.secondary}
                type="button"
                onClick={() => {
                  setError("");
                  setAttempt((count) => count + 1);
                }}
              >
                <RefreshCw size={18} />
                重新加载
              </button>
            </div>
          ) : shown.length ? (
            <div className={styles.cards}>
              {shown.map((item) => (
                <MemoryCard key={item.id} item={item} onOpen={open} />
              ))}
            </div>
          ) : (
            <div className={styles.state}>
              <Shell size={20} />
              <p>
                {filter === "all"
                  ? "还没有记忆。点一下漂流瓶，存入第一条学习偏好。"
                  : `还没有「${KINDS[filter]}」记忆。`}
              </p>
              {filter !== "all" && (
                <button type="button" className={styles.secondary} onClick={() => setFilter("all")}>
                  查看全部
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {!!items?.length && (
        <p className={styles.hint}>
          <Info size={18} />
          忘记后，这条偏好将不再用于学习建议，原始练习记录仍会保留。
        </p>
      )}
      {editor && (
        <MemoryEditor
          editor={editor}
          goalId={goalId}
          partnerName={name}
          onClose={() => setEditor(null)}
          restoreFocus={() => {
            const trigger = editor.opener;
            (trigger.isConnected && !trigger.disabled ? trigger : heading.current)?.focus({
              preventScroll: true,
            });
          }}
          onRefresh={(result) => {
            setItems(result);
            setError("");
          }}
          onUnavailable={(message) => {
            setItems(null);
            setError(message);
          }}
          onSuccess={save}
        />
      )}
    </section>
  );
}

function MemoryCard({
  item,
  onOpen,
}: {
  item: Memory;
  onOpen: (editor: Editor) => void;
}): ReactElement {
  const Icon = item.kind === "time" ? Clock3 : BookOpen;
  const id = useId();
  return (
    <article className={styles.card} aria-labelledby={id}>
      <div className={styles.cardHeader}>
        <span className={styles.kind} data-kind={item.kind}>
          <Icon size={20} />
        </span>
        <strong>{KINDS[item.kind]}</strong>
        <span className={styles.confirmed}>
          <Check size={18} />
          已确认
        </span>
      </div>
      <h4 id={id}>{item.text}</h4>
      <dl>
        <dt>适用范围</dt>
        <dd>{item.goalId ? "仅当前目标" : "全部目标"}</dd>
        <dt>来源</dt>
        <dd>你主动确认</dd>
      </dl>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          aria-haspopup="dialog"
          onClick={(event) => onOpen({ mode: "edit", item, opener: event.currentTarget })}
        >
          <PencilLine size={18} />
          修改
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => onOpen({ mode: "forget", item, opener: event.currentTarget })}
        >
          <Eraser size={18} />
          忘记
        </button>
        <time dateTime={item.updatedAt}>{dateFormat.format(new Date(item.updatedAt))}</time>
      </div>
    </article>
  );
}
