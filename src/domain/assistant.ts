import type { AgentStep, PlanCard } from "./agent-plan";
import type { ScheduleCard } from "./agent-schedule";
import type { ModelCall } from "./model-call";
export interface AssistantCitation {
  id: string;
  version: number;
  title: string;
  url: string;
  quote: string;
  checkedAt: string;
  scope: string;
  sourceType?: "官方来源" | "非官方参考" | "未分类";
}
export interface AssistantSafetyChecks {
  input: {
    instructionOverrideDetected: boolean;
    withinExamStudyScope: boolean;
    sourceInstructionDetected: boolean;
  };
  output: {
    citationsVerified: boolean;
    citationCount: number;
    datesSupported: boolean;
    dateClaimCount: number;
    pendingProposal: boolean;
  };
}
export interface AssistantAnswer {
  agentSteps?: AgentStep[];
  planCard?: PlanCard;
  scheduleCard?: ScheduleCard;
  actionLink?: { href: string; label: string; proposalId?: string };
  answer: string;
  kind: "考试信息" | "学习建议" | "需补充信息";
  mode: "mock" | "live" | "retrieval";
  citations: AssistantCitation[];
  conversationId: string | null;
  warning: string;
  safetyChecks?: AssistantSafetyChecks;
  usage?: { modelCall: ModelCall | null; cost: null };
}
