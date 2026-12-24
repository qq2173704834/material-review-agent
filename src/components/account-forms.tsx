"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Compass, Eye, EyeOff } from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import type { FormEvent, ReactElement } from "react";
import { safeNext } from "@/lib/safe-next";
const field = "mt-1 block w-full rounded-lg border bg-background px-3 py-2";
function subscribeToHydration(): () => void {
  return () => {};
}
export function AccountForm({
  mode,
}: {
  mode: "login" | "register" | "recover" | "account";
}): ReactElement {
  const router = useRouter();
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 3200);
    return () => window.clearTimeout(timer);
  }, [error]);
  const [deletionSummary, setDeletionSummary] = useState<{
    tasks: Array<{ id: string; name: string; materialCount: number }>;
    scope: string;
  } | null>(null);
  const [action, setAction] = useState("profile");
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (values.confirmPassword !== undefined && values.password !== values.confirmPassword) {
      setError({ text: "两次密码输入不一致。" });
      return;
    }
    delete values.confirmPassword;
    setBusy(true);
    setMessage("");
    setError(null);
    try {
      const response = await fetch(`/api/auth/${mode === "account" ? action : mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError({ text: payload.error ?? "操作失败，请重试。" });
        return;
      }
      form
        .querySelectorAll<HTMLInputElement>('input[type="password"], input[data-secret]')
        .forEach((input) => {
          input.value = "";
        });
      if (payload.recoveryCodes) {
        setCodes(payload.recoveryCodes);
        setMessage(payload.message);
        return;
      }
      if (mode === "login") {
        // Authentication changes must discard prefetched anonymous redirects and private route caches.
        const next = safeNext(new URLSearchParams(window.location.search).get("next"));
        if (next === "/") {
          const response = await fetch("/api/goals", { cache: "no-store" });
          const payload = await response.json();
          if (response.ok && Array.isArray(payload.goals) && payload.goals.length === 0) {
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Clear authenticated route caches after the first sign-in.
            window.location.assign("/welcome");
            return;
          }
        }
        window.location.assign(next);
        return;
      }
      if (["logout", "logout-all", "delete"].includes(action)) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Clear all private router state after logout.
        window.location.assign("/login");
        return;
      }
      setMessage("已保存。");
      if (mode === "account" && action === "profile") router.refresh();
    } catch {
      setError({ text: "暂时无法连接，请重试。已填写的非敏感信息保留。" });
    } finally {
      setBusy(false);
    }
  }
  if (codes.length)
    return (
      <section className="space-y-5">
        <h1 className="text-2xl font-semibold">保存你的账号恢复码</h1>
        <p role="status">{message}</p>
        <p>
          恢复码仅在本次显示。请保存到安全位置；忘记密码时凭用户名和任意一条恢复码重设。重设密码会使全部旧恢复码失效。丢失密码和全部恢复码将无法自助找回。
        </p>
        <pre className="overflow-auto rounded-lg border bg-muted p-4">{codes.join("\n")}</pre>
        <button
          className={field}
          onClick={() => {
            const blob = new Blob([codes.join("\n")], { type: "text/plain" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "exam-account-recovery-codes.txt";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
          }}
        >
          下载恢复码
        </button>
        <Link className="block text-primary underline" href="/login">
          我已安全保存，前往登录
        </Link>
      </section>
    );
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">
        {{ login: "登录", register: "注册账号", recover: "重设密码", account: "账号设置" }[mode]}
      </h1>
      {mode === "account" && (
        <label className="block">
          操作
          <select
            className={field}
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              if (event.target.value === "delete")
                void fetch("/api/auth/delete")
                  .then(async (response) => {
                    const payload = await response.json();
                    if (response.ok) setDeletionSummary(payload.deletionSummary);
                    else setError({ text: payload.error });
                  })
                  .catch(() => setError({ text: "无法读取注销清单，请重试。" }));
              setMessage("");
              setError(null);
            }}
          >
            <option value="profile">修改昵称</option>
            <option value="password">修改密码</option>
            <option value="logout">退出当前登录</option>
            <option value="logout-all">退出全部登录</option>
            <option value="delete">注销账号及所属任务</option>
          </select>
        </label>
      )}
      <form
        key={action}
        method="post"
        onSubmit={(event) => void submit(event)}
        className="space-y-4"
      >
        {mode !== "account" && (
          <label className="block">
            用户名
            <input
              name="username"
              className={field}
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              pattern="[a-zA-Z][a-zA-Z0-9_]{2,31}"
            />
          </label>
        )}
        {(mode === "register" || (mode === "account" && action === "profile")) && (
          <label className="block">
            昵称
            <input name="nickname" className={field} maxLength={40} required={mode === "account"} />
          </label>
        )}
        {mode === "recover" && (
          <label className="block">
            恢复码
            <input
              name="recoveryCode"
              className={field}
              required
              data-secret
              autoComplete="off"
              maxLength={32}
            />
          </label>
        )}
        {mode === "account" && action === "password" && (
          <PasswordField name="currentPassword" label="当前密码" current />
        )}
        {(mode !== "account" || ["password", "delete"].includes(action)) && (
          <>
            <PasswordField
              name="password"
              label={mode === "recover" || action === "password" ? "新密码" : "密码"}
              login={mode === "login"}
              current={mode === "login" || action === "delete"}
            />
            {mode !== "login" && action !== "delete" && (
              <>
                <p className="text-xs">至少12位，建议使用独有的长密码。</p>
                <PasswordField name="confirmPassword" label="确认新密码" />
              </>
            )}
          </>
        )}
        {mode === "account" && action === "delete" && (
          <>
            {deletionSummary && (
              <div className="rounded border p-3">
                <p>将删除{deletionSummary.tasks.length}个所属任务：</p>
                <ul>
                  {deletionSummary.tasks.map((task) => (
                    <li key={task.id}>
                      {task.name} · {task.materialCount}份材料
                    </li>
                  ))}
                </ul>
                <p>{deletionSummary.scope}</p>
              </div>
            )}
            <p>
              将删除账号、恢复码、登录会话和自己拥有的任务及材料；不会删除他人拥有的共享任务。操作不可恢复，请先导出需要的报告。
            </p>
            <label className="block">
              输入“注销并删除我的任务”确认
              <input className={field} name="confirmation" required />
            </label>
          </>
        )}
        {error && (
          <div
            role="alert"
            className="pointer-events-none fixed left-1/2 top-6 z-[100] flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-medium text-white shadow-lg"
          >
            <CircleAlert aria-hidden size={18} className="shrink-0" />
            {error.text}
          </div>
        )}
        <p className="empty:hidden" role="status" aria-live="polite">
          {message}
        </p>
        <button
          disabled={busy || !isHydrated}
          className="w-full rounded-lg bg-primary px-4 py-3 text-primary-foreground disabled:opacity-50"
        >
          {busy
            ? "正在处理…"
            : mode === "account"
              ? "确认操作"
              : { login: "登录", register: "创建账号", recover: "重设并生成新恢复码" }[mode]}
        </button>
      </form>
      <nav
        aria-label="账号导航"
        className="flex flex-wrap items-center justify-center gap-2 border-t pt-3 text-sm text-muted-foreground"
      >
        {mode !== "account" ? (
          <div className="flex items-center gap-1">
            <span>{mode === "login" ? "还没有账号？" : "已有账号？"}</span>
            <Link
              className="rounded-lg px-2 py-2 font-semibold text-primary hover:bg-muted"
              href={mode === "login" ? "/register" : "/login"}
            >
              {mode === "login" ? "注册" : "登录"}
            </Link>
          </div>
        ) : (
          <Link
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-2 hover:text-primary"
            href="/exams"
          >
            <Compass size={16} aria-hidden />
            考试中心
          </Link>
        )}
      </nav>
    </section>
  );
}

function PasswordField({
  name,
  label,
  current = false,
  login = false,
}: {
  name: "password" | "currentPassword" | "confirmPassword";
  label: string;
  current?: boolean;
  login?: boolean;
}): ReactElement {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div>
      <div className="flex items-center justify-between">
        <label htmlFor={id}>{label}</label>
        {login && (
          <Link href="/recover" className="text-sm text-primary hover:underline">
            忘记密码
          </Link>
        )}
      </div>
      <div className="relative mt-1">
        <input
          id={id}
          name={name}
          className={field + " pr-12 [&::-ms-reveal]:hidden"}
          required
          type={visible ? "text" : "password"}
          data-secret
          autoComplete={current ? "current-password" : "new-password"}
          minLength={current ? 1 : 12}
          maxLength={128}
          onInput={() => {
            if (login) window.dispatchEvent(new Event("study-password-input"));
          }}
        />
        <button
          type="button"
          aria-label={
            (visible ? "隐藏" : "显示") + (name === "confirmPassword" ? "确认内容" : label)
          }
          aria-controls={id}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-muted-foreground hover:text-primary"
          onClick={() => setVisible(!visible)}
        >
          <Icon size={19} aria-hidden />
        </button>
      </div>
    </div>
  );
}
