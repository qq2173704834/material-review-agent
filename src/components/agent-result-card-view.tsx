"use client";
import dynamic from "next/dynamic";
import {
  registeredAgentCardSchema,
  type AgentCardState,
  type RegisteredAgentCard,
} from "@/domain/agent-result-card";
import type { ReactElement } from "react";

const AgentScheduleCard = dynamic(() =>
  import("./agent-schedule-card").then((module) => module.AgentScheduleCard),
);
const AgentPlanCard = dynamic(() =>
  import("./agent-plan-card").then((module) => module.AgentPlanCard),
);
const AgentPracticeCard = dynamic(() =>
  import("./agent-practice-card").then((module) => module.AgentPracticeCard),
);
const AgentSentenceCard = dynamic(() =>
  import("./agent-sentence-card").then((module) => module.AgentSentenceCard),
);

interface CardProps {
  card: RegisteredAgentCard;
  cardState?: AgentCardState;
  conversationId?: string | null;
  onAction?: () => void;
}

const resultCardRenderers = {
  sentence: ({ card }: CardProps): ReactElement => <AgentSentenceCard card={card} />,
  schedule: ({ card, ...props }: CardProps): ReactElement => {
    if (card.type !== "schedule") return <></>;
    return <AgentScheduleCard card={card.card} {...props} />;
  },
  plan: ({ card, ...props }: CardProps): ReactElement => {
    if (card.type !== "plan") return <></>;
    return <AgentPlanCard card={card.card} {...props} />;
  },
  practice: ({ card, ...props }: CardProps): ReactElement => {
    if (card.type !== "practice") return <></>;
    return <AgentPracticeCard card={card.card} {...props} />;
  },
} satisfies Record<RegisteredAgentCard["type"], (props: CardProps) => ReactElement>;

export function AgentResultCardView(props: CardProps): ReactElement | null {
  const validated = registeredAgentCardSchema.safeParse(props.card);
  if (!validated.success) return null;
  return resultCardRenderers[validated.data.type]({ ...props, card: validated.data });
}
