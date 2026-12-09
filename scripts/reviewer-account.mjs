import Database from "better-sqlite3";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { resolve } from "node:path";
const username = process.env.REVIEWER_USERNAME?.trim().toLowerCase(),
  password = process.env.REVIEWER_PASSWORD;
if (
  !username ||
  !/^[a-z][a-z0-9_]{2,31}$/.test(username) ||
  !password ||
  password.length < 12 ||
  password.length > 128
)
  throw Error(
    "请在环境变量 REVIEWER_USERNAME 和 REVIEWER_PASSWORD 中设置独立评审账号与至少 12 位密码。",
  );
const db = new Database(resolve(process.env.REVIEW_DATA_DIR || ".local-data", "platform.sqlite"), {
  fileMustExist: true,
});
try {
  db.pragma("foreign_keys=ON");
  db.transaction(() => {
    db.exec(
      "CREATE TABLE IF NOT EXISTS national_samples(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,kind TEXT NOT NULL)",
    );
    const existing = db
      .prepare(
        "SELECT a.id,a.role,s.kind FROM accounts a LEFT JOIN national_samples s ON s.user_id=a.id WHERE username=?",
      )
      .get(username);
    if (existing && (existing.kind !== "reviewer" || existing.role !== "user"))
      throw Error("用户名已被其他账号使用。");
    const salt = randomBytes(16).toString("hex"),
      hash =
        "scrypt-v1$" +
        salt +
        "$" +
        scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString(
          "hex",
        );
    const id = existing?.id || randomUUID();
    if (!existing) {
      db.prepare(
        "INSERT INTO accounts(id,username,nickname,password_hash,created_at,role) VALUES(?,?,?, ?,?,'user')",
      ).run(id, username, "评审体验", hash, new Date().toISOString());
      db.prepare(
        "INSERT INTO national_samples(user_id,kind,expires_at) VALUES(?,'reviewer',NULL)",
      ).run(id);
    } else {
      db.prepare("UPDATE accounts SET password_hash=? WHERE id=?").run(hash, id);
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(id);
    }
  }).immediate();
  console.log("普通评审账号已就绪。登录后点击首页的「重置示例数据」即可载入六级体验。");
} finally {
  db.close();
}
