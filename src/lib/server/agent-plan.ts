import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { agentPlanSchema, type AgentPlan, type PlanCard } from "@/domain/agent-plan";
import { z } from "zod";
import { studentGoal } from "./student-goals";
import { adoptProposedTasks } from "./preparation-store";
import { platformDb } from "./platform-db";

// Process-local previews expire across restarts. The confirmation receipt and task adoption commit together.
const keyState = globalThis as typeof globalThis & { agentPlanKey?: Buffer };
function sign(userId: string, plan: AgentPlan): Buffer {
  keyState.agentPlanKey ??= randomBytes(32);
  return createHmac("sha256", keyState.agentPlanKey)
    .update(JSON.stringify([userId, plan]))
    .digest();
}
export function previewPlan(userId: string, value: AgentPlan): PlanCard {
  const plan = agentPlanSchema.parse(value);
  return { plan, signature: sign(userId, plan).toString("hex") };
}
const confirmSchema = z.strictObject({
  plan: agentPlanSchema,
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z.array(z.number().int().min(0).max(6)).min(1).max(7),
});
export function confirmAgentPlan(userId: string, input: unknown): void {
  const { plan, signature, selected } = confirmSchema.parse(input);
  if (!timingSafeEqual(sign(userId, plan), Buffer.from(signature, "hex")))
    throw new Error("提案已失效，请重新生成。");
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS agent_confirmations(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(user_id,id))",
  );
  db.transaction(() => {
    if (
      db.prepare("SELECT 1 FROM agent_confirmations WHERE user_id=? AND id=?").get(userId, plan.id)
    )
      return;
    if (
      Date.now() >= plan.expires ||
      studentGoal(userId, plan.goalId)?.updatedAt !== plan.goalUpdatedAt
    )
      throw new Error("目标或提案已更新，请重新生成。");
    adoptProposedTasks(userId, plan, selected);
    db.prepare("DELETE FROM agent_confirmations WHERE expires < ?").run(Date.now());
    db.prepare("INSERT INTO agent_confirmations VALUES (?,?,?)").run(userId, plan.id, plan.expires);
  }).immediate();
}
