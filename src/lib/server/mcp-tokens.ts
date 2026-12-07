import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { digest } from "./account-auth";
import { platformDb } from "./platform-db";

function tokenDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS mcp_tokens(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,digest TEXT NOT NULL UNIQUE,last_used TEXT,created_at TEXT NOT NULL)",
  );
  return db;
}
export function listReadTokens(
  userId: string,
): { id: string; created_at: string; last_used: string | null }[] {
  return tokenDb()
    .prepare<[string], { id: string; created_at: string; last_used: string | null }>(
      "SELECT id,created_at,last_used FROM mcp_tokens WHERE user_id=? ORDER BY created_at DESC",
    )
    .all(userId);
}
export function issueReadToken(userId: string): string {
  const db = tokenDb(),
    token = "mcp_" + randomBytes(32).toString("hex");
  db.transaction(() => {
    if (listReadTokens(userId).length >= 5) throw new Error("最多保留五个只读令牌。");
    db.prepare("INSERT INTO mcp_tokens(id,user_id,digest,created_at) VALUES(?,?,?,?)").run(
      randomUUID(),
      userId,
      digest(token),
      new Date().toISOString(),
    );
  }).immediate();
  return token;
}
export function revokeReadToken(userId: string, id: string): void {
  tokenDb().prepare("DELETE FROM mcp_tokens WHERE user_id=? AND id=?").run(userId, id);
}
export function readTokenOwner(header: string | null): { id: string; user_id: string } | undefined {
  const token = header?.match(/^Bearer (mcp_[a-f0-9]{64})$/i)?.[1];
  if (!token) return undefined;
  const db = tokenDb();
  const row = db
    .prepare<[string], { id: string; user_id: string }>(
      "SELECT t.id,t.user_id FROM mcp_tokens t JOIN accounts a ON a.id=t.user_id WHERE t.digest=? AND a.disabled=0",
    )
    .get(digest(token));
  if (row)
    db.prepare("UPDATE mcp_tokens SET last_used=? WHERE id=?").run(
      new Date().toISOString(),
      row.id,
    );
  return row;
}
