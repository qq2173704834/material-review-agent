import { z } from "zod";
import { agentPlanSchema } from "./agent-plan";
import { scheduleProposalSchema } from "./agent-schedule";
import { practiceItemSchema } from "./practice";

export const agentCardStateSchema = z.strictObject({
  status: z.enum(["pending", "confirmed", "dismissed", "undone", "expired", "answered"]),
  selected: z.array(z.number().int().min(0).max(9)).max(10).optional(),
  moveTo: z.strictObject({ start: z.string(), end: z.string() }).optional(),
  answers: z
    .record(
      z.string().uuid(),
      z
        .object({
          response: z.array(z.string().max(1500)).max(8),
          expected: z.array(z.string().max(600)).max(8),
          correct: z.boolean(),
          reason: z.string().max(600),
          evidence: z.string().max(600),
        })
        .strict(),
    )
    .optional(),
  message: z.string().max(240).optional(),
});
export type AgentCardState = z.infer<typeof agentCardStateSchema>;

const signature = z.string().regex(/^[a-f0-9]{64}$/u);
export const practiceCardSchema = z.strictObject({
  id: z.uuid(),
  sessionId: z.uuid(),
  goalId: z.uuid(),
  mode: z.enum(["mock", "live"]),
  topic: z.string().max(90),
  items: z.array(practiceItemSchema).min(1).max(10),
});
export type PracticeCard = z.infer<typeof practiceCardSchema>;

export const registeredAgentCardSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("sentence"),
    id: z.uuid(),
    card: z.strictObject({
      href: z.literal("/learn/sentence"),
      title: z.string().max(80),
      description: z.string().max(240),
    }),
  }),
  z.strictObject({
    type: z.literal("schedule"),
    id: z.uuid(),
    card: z.strictObject({ schedule: scheduleProposalSchema, signature }),
  }),
  z.strictObject({
    type: z.literal("plan"),
    id: z.uuid(),
    card: z.strictObject({ plan: agentPlanSchema, signature }),
  }),
  z.strictObject({ type: z.literal("practice"), id: z.uuid(), card: practiceCardSchema }),
]);
export type RegisteredAgentCard = z.infer<typeof registeredAgentCardSchema>;

export const AGENT_RESULT_CARD_TYPES = ["sentence", "schedule", "plan", "practice"] as const;
export type AgentResultCardType = (typeof AGENT_RESULT_CARD_TYPES)[number];
