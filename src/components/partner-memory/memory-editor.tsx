import { useRef, useState, useEffect, type ReactElement } from "react";
import { Dialog } from "radix-ui";
import { BookOpen, Clock3, X } from "lucide-react";
import {
  KINDS,
  MemoryError,
  TEXT_LIMIT,
  failureMessage,
  readMemories,
  writeMemory,
  type Change,
  type Memory,
} from "./memory-api";
import styles from "./memory-bay.module.css";

export type Editor = { opener: HTMLButtonElement } & (
  { mode: "new"; kind: Memory["kind"] } | { mode: "edit" | "forget"; item: Memory }
);

type EditorProps = {
  editor: Editor;
  goalId: string;
  partnerName: string;
  onClose: () => void;
  restoreFocus: () => void;
  onRefresh: (items: Memory[]) => void;
  onUnavailable: (message: string) => void;
  onSuccess: (change: Change, item: Memory | null) => void;
};

export function MemoryEditor({
  editor,
  goalId,
  partnerName,
  onClose,
  restoreFocus,
  onRefresh,
  onUnavailable,
  onSuccess,
}: EditorProps): ReactElement {
  const isNew = editor.mode === "new";
  const isForgetting = editor.mode === "forget";
  const [current, setCurrent] = useState(isNew ? null : editor.item);
  const [kind, setKind] = useState(isNew ? editor.kind : editor.item.kind);
  const [isGlobal, setGlobal] = useState(!isNew && editor.item.goalId === null);
  const [draft, setDraft] = useState(current?.text ?? "");
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<"reload" | "review" | "missing" | null>(null);
  const active = useRef<AbortController | null>(null);
  const paper = useRef<HTMLTextAreaElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const selected = useRef<HTMLInputElement>(null);
  const text = draft.trim();
  const length = Array.from(text).length;
  const isValid = isForgetting || (length > 0 && length <= TEXT_LIMIT);
  const action = isForgetting ? "忘记" : isNew ? "保存" : "修改";
  const title = isForgetting ? "忘记这条记忆？" : isNew ? "存入一条新记忆" : "修改记忆";

  useEffect(() => () => active.current?.abort(), []);

  // A failed reread can only retry GET. A new write requires the user's confirmation again.
  async function reload(signal: AbortSignal): Promise<void> {
    setConflict("reload");
    try {
      const items = await readMemories(goalId, signal);
      if (signal.aborted) return;
      onRefresh(items);
      if (!current) {
        setConflict(null);
        setError("记忆列表已更新。已保留你的输入，请核对后重试。");
        return;
      }
      const latest = items.find((item) => item.id === current.id);
      if (!latest) {
        setConflict("missing");
        setError("这条记忆已被移除，请关闭窗口查看最新列表。");
        return;
      }
      setCurrent(latest);
      setConflict("review");
      setError("这条记忆已更新。请核对最新内容，再决定是否" + action + "。");
    } catch (reason) {
      if (signal.aborted) return;
      if (reason instanceof MemoryError && [401, 404].includes(reason.status ?? 0)) {
        onUnavailable(reason.message);
        setConflict("missing");
      }
      setError("未能读取最新版本。" + failureMessage(reason));
    }
  }

  async function submit(): Promise<void> {
    if (active.current || conflict === "missing" || (!isValid && conflict !== "reload")) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPending(true);
    setError("");
    try {
      if (conflict === "reload") return await reload(signal);
      const change: Change = current
        ? isForgetting
          ? { method: "DELETE", item: current }
          : { method: "PATCH", item: current, text }
        : { method: "POST", goalId: isGlobal ? null : goalId, kind, text };
      const saved = await writeMemory(goalId, change, signal);
      if (!signal.aborted) onSuccess(change, saved);
    } catch (reason) {
      if (signal.aborted) return;
      if (reason instanceof MemoryError) {
        if (reason.status === 409 || (current && reason.status === 404))
          return await reload(signal);
        if (reason.status === 401 || reason.status === 404) {
          onUnavailable(reason.message);
          setConflict("missing");
        }
      }
      setError(failureMessage(reason));
    } finally {
      active.current = null;
      if (!signal.aborted) setPending(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !active.current) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.dialog}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (isNew ? selected : isForgetting ? cancel : paper).current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            aria-busy={isPending}
          >
            <div className={styles.titleRow}>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Close className={styles.close} disabled={isPending} aria-label="关闭">
                <X size={20} />
              </Dialog.Close>
            </div>
            <Dialog.Description className={styles.description}>
              {isForgetting
                ? "忘记后，这条偏好将不再用于学习建议。原始练习记录仍会保留。"
                : isNew
                  ? `你希望${partnerName}记住什么？选择类型和适用范围再保存；保存不等于向助手发送，需要发给助手时请单独授权。`
                  : "修改只会更新这条记忆的内容，类型和适用范围保持不变；保存不等于向助手发送。"}
            </Dialog.Description>
            {isNew ? (
              <>
                <fieldset disabled={isPending}>
                  <legend>偏好类型</legend>
                  <div className={styles.options}>
                    {(["teaching", "time"] as const).map((value) => {
                      const Icon = value === "teaching" ? BookOpen : Clock3;
                      return (
                        <label key={value}>
                          <input
                            type="radio"
                            name="kind"
                            ref={kind === value ? selected : undefined}
                            value={value}
                            checked={kind === value}
                            onChange={() => setKind(value)}
                          />
                          <span>
                            <Icon size={18} />
                            {KINDS[value]}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <fieldset disabled={isPending}>
                  <legend>适用范围</legend>
                  <div className={styles.options}>
                    <label>
                      <input
                        type="radio"
                        name="scope"
                        checked={!isGlobal}
                        onChange={() => setGlobal(false)}
                      />
                      <span>仅当前目标</span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="scope"
                        checked={isGlobal}
                        onChange={() => setGlobal(true)}
                      />
                      <span>全部目标</span>
                    </label>
                  </div>
                </fieldset>
              </>
            ) : (
              current && (
                <div className={styles.preview}>
                  <strong>
                    {KINDS[current.kind]} · {current.goalId ? "仅当前目标" : "全部目标"}
                  </strong>
                  {(isForgetting || conflict === "review") && (
                    <p>
                      {conflict === "review" ? "最新内容　" : ""}
                      {current.text}
                    </p>
                  )}
                </div>
              )
            )}
            {!isForgetting && (
              <label className={styles.field}>
                <span>
                  {conflict === "review" ? "你的草稿" : "记忆内容"}
                  <small data-invalid={length > TEXT_LIMIT}>
                    {length} / {TEXT_LIMIT}
                  </small>
                </span>
                <textarea
                  ref={paper}
                  value={draft}
                  rows={3}
                  required
                  readOnly={isPending}
                  aria-label="记忆内容"
                  aria-invalid={length > TEXT_LIMIT}
                  placeholder="写下你希望伙伴记住的学习偏好"
                  onChange={(event) => setDraft(event.target.value)}
                />
              </label>
            )}
            {length > TEXT_LIMIT && !isForgetting && (
              <p className={styles.warning} role="alert">
                请将内容缩短至 {TEXT_LIMIT} 个字以内。
              </p>
            )}
            {error && (
              <p className={styles.warning} role="alert">
                {error}
              </p>
            )}
            <div className={styles.dialogActions}>
              <Dialog.Close
                ref={cancel}
                className={styles.secondary}
                disabled={isPending}
                type="button"
              >
                {conflict === "missing" ? "关闭窗口" : "取消"}
              </Dialog.Close>
              {conflict !== "missing" && (
                <button
                  type="submit"
                  className={isForgetting ? styles.danger : styles.primary}
                  disabled={isPending || (!isValid && conflict !== "reload")}
                >
                  {isPending
                    ? "处理中…"
                    : conflict === "reload"
                      ? "重新读取"
                      : conflict === "review"
                        ? "确认" + action + "最新版本"
                        : error
                          ? "重试" + action
                          : "确认" + action}
                </button>
              )}
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
