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
    items: z
      .array(
        planItemSchema.extend({
          change: z.enum(["update", "remove"]).optional(),
          taskId: z.uuid().optional(),
          previousTitle: z.string().max(200).optional(),
          previousMinutes: z.number().int().min(0).max(720).optional(),
          reason: z.string().trim().min(1).max(300).optional(),
        }),
      )
      .min(1)
      .max(7),
    weekStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    mode: z.enum(["mock", "live"]),
  })
  .strict();
export type AgentPlan = z.infer<typeof agentPlanSchema>;
export interface AgentStepPreviewItem {
  label: string;
  detail?: string;
  status?: "normal" | "conflict" | "proposed" | "unknown";
}
export interface AgentStepPreview {
  heading: string;
  items: AgentStepPreviewItem[];
}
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
  preview?: AgentStepPreview;
}
