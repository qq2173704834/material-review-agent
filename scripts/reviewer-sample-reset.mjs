import Database from "better-sqlite3";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { createFullBackup } from "./lib/full-backup.mjs";

const enabled = process.env.REVIEWER_SAMPLE_RESET_ENABLED === "true";
if (!enabled)
  throw new Error("每日评审示例重置默认关闭；需显式设置 REVIEWER_SAMPLE_RESET_ENABLED=true。");

const username = process.env.REVIEWER_USERNAME?.trim().toLowerCase();
const password = process.env.REVIEWER_PASSWORD;
if (!username || !password) throw new Error("请配置专用评审账号凭据。");

const dataDirectory = resolve(process.env.REVIEW_DATA_DIR || ".local-data");
const backupDirectory = resolve(process.env.REVIEWER_SAMPLE_BACKUP_DIR || "");
if (
  !process.env.REVIEWER_SAMPLE_BACKUP_DIR ||
  backupDirectory === dataDirectory ||
  backupDirectory.startsWith(dataDirectory + sep)
)
  throw new Error("必须配置位于数据目录之外的 REVIEWER_SAMPLE_BACKUP_DIR。");

const database = new Database(resolve(dataDirectory, "platform.sqlite"), {
  fileMustExist: true,
  readonly: true,
});
let reviewer;
try {
  reviewer = database
    .prepare(
      "SELECT a.id FROM accounts a JOIN national_samples s ON s.user_id=a.id WHERE a.username=? AND a.role='user' AND s.kind='reviewer'",
    )
    .get(username);
} finally {
  database.close();
}
if (!reviewer) throw new Error("指定账号不是独立的普通评审示例账号，已拒绝重置。");

const endpoint = new URL(process.env.REVIEWER_LOCAL_URL || "http://127.0.0.1:3000");
if (
  endpoint.protocol !== "http:" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
)
  throw new Error("每日示例重置仅允许访问本机服务。");

const now = new Date();
const beijingDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(now);
const markerDirectory = resolve(dataDirectory, "operations");
const markerPath = resolve(markerDirectory, "reviewer-sample-reset.json");
mkdirSync(markerDirectory, { recursive: true, mode: 0o700 });
let previousDate = "";
try {
  previousDate = JSON.parse(readFileSync(markerPath, "utf8")).lastSuccessDate || "";
} catch {
  // Missing or malformed state causes a safe retry; the server route is idempotent.
}
if (previousDate === beijingDate) {
  console.log(JSON.stringify({ status: "already_reset", date: beijingDate }));
  process.exit(0);
}

const alertsPath = resolve(markerDirectory, `${beijingDate}.jsonl`);
try {
  const backup = createFullBackup(dataDirectory, backupDirectory);
  const login = await fetch(new URL("/api/auth/login", endpoint), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: endpoint.origin },
    body: JSON.stringify({ username, password }),
    redirect: "error",
  });
  if (!login.ok) throw new Error("reviewer_login_failed");
  const cookie = login.headers
    .getSetCookie()
    .map((header) => header.split(";", 1)[0])
    .join("; ");
  try {
    const response = await fetch(new URL("/api/auth/reset-sample", endpoint), {
      method: "POST",
      headers: { cookie, Origin: endpoint.origin },
      redirect: "error",
    });
    if (!response.ok) throw new Error("sample_reset_failed");
  } finally {
    await fetch(new URL("/api/auth/logout", endpoint), {
      method: "POST",
      headers: { cookie, Origin: endpoint.origin },
      redirect: "error",
    }).catch(() => undefined);
  }
  writeFileSync(markerPath, JSON.stringify({ lastSuccessDate: beijingDate }), { mode: 0o600 });
  console.log(JSON.stringify({ status: "reset", date: beijingDate, backup: backup.directory }));
} catch {
  appendFileSync(
    alertsPath,
    JSON.stringify({ date: beijingDate, alert: "reviewer_sample_reset_failed" }) + "\n",
    { mode: 0o600 },
  );
  process.exitCode = 1;
  console.error(
    JSON.stringify({ status: "failed", date: beijingDate, alert: "reviewer_sample_reset_failed" }),
  );
}
