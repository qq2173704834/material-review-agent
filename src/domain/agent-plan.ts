import { z } from "zod";
import { planItemSchema } from "./preparation";

export const agentPlanSchema = z
  .object({
    id: z.uuid(),
    goalId: z.uuid(),
    revision: z.number().int().nonnegative(),
    goalUpdatedAt: z.string(),
    reason: z.string().max(260).optional(),
    expires: z.number().int(),
    minutes: z.number().int().min(1).max(720),
    items: z.array(planItemSchema).min(1).max(7),
    mode: z.enum(["mock", "live"]),
  })
  .strict();
export type AgentPlan = z.infer<typeof agentPlanSchema>;
export interface PlanCard {
  plan: AgentPlan;
  signature: string;
}
export interface AgentStep {
  name: string;
  label: string;
  elapsedMs: number;
  kind?: "read" | "proposal" | "interaction";
  parameterSummary?: string;
  summary: string;
  failed: boolean;
}
