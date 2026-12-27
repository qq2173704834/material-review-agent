"use client";

import { BookOpen, ChevronDown, MessageCircle, Settings2, Shell } from "lucide-react";
import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from "react";
import type { AssistantAnswer, PreferenceConsent } from "@/domain/assistant";
import styles from "./partner-context.module.css";

interface Preview {
  goalId: string;
  goalUpdatedAt: string;
  available: boolean;
  items: Array<{
    id: string;
    version: number;
    goalId: string | null;
    kind: "teaching" | "time";
    text: string;
  }>;
}
interface Props {
  goalId: string;
  target: string;
  goalUpdatedAt: string;
  mock: boolean;
  receipt?: AssistantAnswer["preferenceReceipt"];
  ref?: Ref<PreferenceConsent | null>;
}

export function PartnerContext({
  goalId,
  target,
  goalUpdatedAt,
  mock,
  receipt,
  ref,
}: Props): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null);
  const contentId = useId();

  // 组件按目标与会话隔离。只向父组件暴露当前勾选的版本引用。
  useImperativeHandle<PreferenceConsent | null, PreferenceConsent | null>(
    ref,
    () =>
      checked && preview && !receipt
        ? {
            goalId,
            goalUpdatedAt: preview.goalUpdatedAt,
            refs: preview.items.map(({ id, version }) => ({ id, version })),
          }
        : null,
    [checked, preview, goalId, receipt],
  );
  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (expanded && (preview || failed))
      trigger.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, [expanded, preview, failed]);

  async function load(): Promise<void> {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setChecked(false);
    setFailed(false);
    setPreview(undefined);
    setExpanded(true);
    try {
      const response = await fetch(
        "/api/assistant?preferenceGoalId=" + encodeURIComponent(goalId),
        {
          cache: "no-store",
          signal: AbortSignal.any([active.signal, AbortSignal.timeout(8000)]),
        },
      );
      if (!response.ok) throw new Error();
      const value: Preview = await response.json();
      if (value.goalId !== goalId || !Array.isArray(value.items)) throw new Error();
      if (!active.signal.aborted) setPreview(value);
    } catch {
      if (!active.signal.aborted) setFailed(true);
    }
  }
  function collapse(): void {
    controller.current?.abort();
    setExpanded(false);
    setChecked(false);
    setPreview(undefined);
    trigger.current?.focus();
  }
  if (receipt === "withheld")
    return (
      <p className={styles.notice} role="status">
        生成结果未通过核验，未采用本次教学回答。
      </p>
    );
  if (receipt === "not-provided" || receipt === "changed")
    return (
      <p className={styles.notice} role="status">
        {receipt === "changed"
          ? "生成期间偏好或目标已变化，旧引用已隐藏。"
          : mock
            ? "模拟模式，本次未使用学习偏好。"
            : "本次未提供学习偏好，已按普通问题回答。"}
      </p>
    );
  const stale =
    receipt &&
    preview &&
    (receipt.goalUpdatedAt !== preview.goalUpdatedAt ||
      receipt.refs.length !== preview.items.length ||
      preview.items.some(
        (item, index) =>
          item.id !== receipt.refs[index]?.id || item.version !== receipt.refs[index]?.version,
      ));
  return (
    <section className={styles.card}>
      <button
        type="button"
        ref={trigger}
        aria-expanded={expanded}
        aria-controls={contentId}
        className={styles.toggle}
        onClick={() => (expanded ? collapse() : void load())}
      >
        {receipt ? <BookOpen size={19} /> : <Settings2 size={19} />}
        <span>{receipt ? "本次提供给助手的偏好" : "本次参考学习偏好"}</span>
        <small>{receipt ? receipt.refs.length + " 条" : checked ? "已勾选" : "默认关闭"}</small>
        <ChevronDown size={18} />
      </button>
      {expanded && (
        <div id={contentId} className={styles.content}>
          <p className={styles.target}>
            <Shell size={18} />
            {target}
          </p>
          {failed ? (
            <div role="alert">
              暂时无法核对偏好。
              <button
                type="button"
                onClick={() => {
                  trigger.current?.focus();
                  void load();
                }}
              >
                重新读取
              </button>
            </div>
          ) : !preview ? (
            <p role="status">正在核对已确认的偏好…</p>
          ) : !receipt && preview.goalUpdatedAt !== goalUpdatedAt ? (
            <p role="status">目标已更新，请重新打开助手后核对。</p>
          ) : stale ? (
            <p role="status">偏好或目标已变化，旧引用已隐藏。</p>
          ) : !preview.available ? (
            <p>个性化或外部处理已关闭，可直接提问。</p>
          ) : !preview.items.length ? (
            <p>暂无已确认的相关偏好，可直接提问。</p>
          ) : (
            <>
              <ul>
                {preview.items.map((item) => (
                  <li key={item.id}>
                    <strong>
                      {item.goalId ? "当前目标" : "全部目标"} ·{" "}
                      {item.kind === "time" ? "学习时间" : "教学偏好"}
                      {receipt && " · v" + item.version}
                    </strong>
                    <p>{item.text}</p>
                  </li>
                ))}
              </ul>
              {receipt ? (
                <p>以上为本轮发送的已确认偏好，不属于考试依据。</p>
              ) : (
                <>
                  <p className={styles.hint}>
                    <MessageCircle size={18} />
                    <span>
                      {mock
                        ? "模拟模式，偏好不会发给外部模型。"
                        : "仅本次学习提问会将偏好发给外部模型。"}
                      仅用于讲解，发送或收起后关闭。
                    </span>
                  </p>
                  <label className={styles.confirm}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => setChecked(event.target.checked)}
                    />
                    本次参考学习偏好
                  </label>
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
