"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import { displayDateTime } from "@/lib/display-date";
import styles from "./model-connection-test.module.css";

import type { ModelCall } from "@/domain/model-call";
import type { ReactElement } from "react";

export function ModelConnectionTest({ canTest }: { canTest: boolean }): ReactElement {
  const [isTesting, setIsTesting] = useState(false);
  const [message, setMessage] = useState("");
  const [call, setCall] = useState<ModelCall | null>(null);
  const [hasError, setHasError] = useState(false);

  async function testConnection(): Promise<void> {
    setIsTesting(true);
    setMessage("");
    setCall(null);
    setHasError(false);
    try {
      const response = await fetch("/api/model/test", { method: "POST" });
      const payload: unknown = await response.json();
      if (typeof payload !== "object" || payload === null) throw new Error("Invalid response");
      if (response.ok && "message" in payload && typeof payload.message === "string") {
        setMessage(payload.message);
        if ("call" in payload) setCall(payload.call as ModelCall);
      } else {
        setHasError(true);
        setMessage(
          "error" in payload && typeof payload.error === "string"
            ? payload.error
            : "连接测试失败。",
        );
      }
    } catch {
      setHasError(true);
      setMessage("无法连接本地服务，请确认服务仍在运行。");
    } finally {
      setIsTesting(false);
    }
  }

  return (
    <div className={styles.test}>
      <p className={styles.testLabel}>
        <PlugZap aria-hidden="true" />
        连接测试
      </p>
      <button
        type="button"
        disabled={!canTest || isTesting}
        onClick={testConnection}
        className={styles.testButton}
      >
        <PlugZap aria-hidden="true" />
        {isTesting ? "正在连接模型…" : "测试模型连接"}
      </button>
      <p className={styles.hint}>
        测试只发送一条合成请求，不发送你的任务材料；产生的用量按服务商规则计费。此动作仅验证连接，不保存任何配置。
      </p>
      {message ? (
        <p
          role={hasError ? "alert" : "status"}
          className={`${styles.result} ${hasError ? styles.resultError : styles.resultOk}`}
        >
          {hasError ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}
          {message}
        </p>
      ) : null}
      {call ? (
        <p className={styles.callMeta}>
          {call.provider} / {call.model} · {displayDateTime(call.completedAt)} · 输入{" "}
          {call.inputTokens ?? "未报告"} / 输出 {call.outputTokens ?? "未报告"} token ·{" "}
          {call.requestCount} 次请求
        </p>
      ) : null}
    </div>
  );
}
