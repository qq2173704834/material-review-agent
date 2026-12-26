"use client";
import { ShieldCheck } from "lucide-react";
import styles from "./access-page.module.css";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReactElement, FormEvent } from "react";
export default function AccessPage(): ReactElement {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  async function login(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.ok) {
        setToken("");
        router.push("/");
        router.refresh();
      } else setMessage((await response.json()).error);
    } catch {
      setMessage("本地服务连接失败。");
    }
  }
  return (
    <main className={`${styles.accessShell} mx-auto p-8`}>
      <div className={styles.titleRow}>
        <span className={styles.titleIcon} aria-hidden="true">
          <ShieldCheck />
        </span>
        <h1 className="text-xl font-semibold">本地访问身份</h1>
      </div>
      <p className={styles.description}>输入本机管理员分配的访问凭据。凭据不进入聊天或项目仓库。</p>
      <form onSubmit={login}>
        <label>
          访问凭据
          <input
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
        </label>
        <button className={styles.submitButton}>登录</button>
      </form>
      <p role="status">{message}</p>
      <button
        className={styles.logoutButton}
        onClick={async () => {
          await fetch("/api/access", { method: "DELETE" });
          setMessage("已退出当前身份。");
        }}
      >
        退出当前身份
      </button>
    </main>
  );
}
