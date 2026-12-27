import type { AgentStep, PlanCard } from "./agent-plan";
import type { ScheduleCard } from "./agent-schedule";
import type { AgentCardState, PracticeCard, RegisteredAgentCard } from "./agent-result-card";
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
export interface PreferenceConsent {
  goalId: string;
  goalUpdatedAt: string;
  refs: Array<{ id: string; version: number }>;
}
export interface AssistantAnswer {
  /** 仅随本次响应返回，不进入会话和后续提示。 */
  preferenceReceipt?: PreferenceConsent | "not-provided" | "changed" | "withheld";
  agentSteps?: AgentStep[];
  planCard?: PlanCard;
  scheduleCard?: ScheduleCard;
  cardState?: AgentCardState;
  cardEvent?: { type: string; cardId: string; text: string };
  resultCards?: RegisteredAgentCard[];
  practiceCard?: PracticeCard;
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
