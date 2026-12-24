"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactElement } from "react";
export function SampleButton({
  reset = false,
  redirectTo = "/",
  label = "直接体验（无需注册）",
  variant = "secondary",
}: {
  reset?: boolean;
  redirectTo?: string;
  label?: string;
  variant?: "primary" | "secondary";
}): ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div>
      <button
        className={`${reset ? "button-secondary" : variant === "primary" ? "button-primary" : "button-secondary"} min-h-11`}
        disabled={busy}
        onClick={async () => {
          if (reset && !window.confirm("将此示例账号的目标和练习恢复为初始数据？")) return;
          setBusy(true);
          setError("");
          try {
            const response = await fetch("/api/auth/" + (reset ? "reset-sample" : "sample"), {
              method: "POST",
            });
            if (!response.ok) throw Error((await response.json()).error || "请稍后重试。");
            if (!reset) {
              // Re-read the new session even when the visitor starts and finishes on the homepage.
              window.location.replace(new URL(redirectTo, window.location.origin).href);
              return;
            }
            router.replace(redirectTo);
            router.refresh();
            setBusy(false);
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "请稍后重试。");
            setBusy(false);
          }
        }}
      >
        {busy ? "正在准备…" : reset ? "重置示例数据" : label}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
