import Link from "next/link";
import type { ReactElement } from "react";
import type { RegisteredAgentCard } from "@/domain/agent-result-card";

export function AgentSentenceCard({ card }: { card: RegisteredAgentCard }): ReactElement | null {
  if (card.type !== "sentence") return null;
  return (
    <section className="my-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{card.card.title}</h3>
      <p className="my-2 text-sm text-muted-foreground">{card.card.description}</p>
      <Link href={card.card.href} className="button-primary">
        打开长难句拆解
      </Link>
    </section>
  );
}
