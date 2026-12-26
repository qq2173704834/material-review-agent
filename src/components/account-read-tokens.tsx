"use client";
import styles from "./account-read-tokens.module.css";
import { useState, type ReactElement } from "react";
import { useRouter } from "next/navigation";
export function AccountReadTokens({
  tokens,
}: {
  tokens: { id: string; created_at: string; last_used: string | null }[];
}): ReactElement {
  const router = useRouter();
  const [token, show] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function act(id?: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError("");
    show("");
    try {
      const response = await fetch("/api/account/read-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { action: "revoke", id } : { action: "issue" }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      show(value.token || "");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "请稍后重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={styles.tokens}>
      <summary className="min-h-11">外部助手只读访问</summary>
      <p>授权后，持有令牌的助手可读取你的目标、日程、错题和公开资料。</p>
      <button disabled={busy} onClick={() => void act()}>
        生成只读令牌
      </button>
      {token && (
        <label className={styles.tokenField}>
          请复制保存，本次仅显示一次
          <input readOnly value={token} onFocus={(e) => e.target.select()} />
        </label>
      )}
      {tokens.map((t) => (
        <div key={t.id} className={styles.tokenRow}>
          <span>
            创建于 {t.created_at.slice(0, 10)} · 最近使用 {t.last_used || "尚未使用"}
          </span>
          <button className={styles.revokeButton} disabled={busy} onClick={() => void act(t.id)}>
            撤销
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className={styles.tokenError}>
          {error}
        </p>
      )}
    </details>
  );
}
