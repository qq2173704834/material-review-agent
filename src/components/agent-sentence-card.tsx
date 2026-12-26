import Link from "next/link";
import { Languages } from "lucide-react";
import type { ReactElement } from "react";
import type { RegisteredAgentCard } from "@/domain/agent-result-card";

export function AgentSentenceCard({ card }: { card: RegisteredAgentCard }): ReactElement | null {
  if (card.type !== "sentence") return null;
  return (
    <section className="assistant-card my-3 overflow-hidden rounded-[20px] border bg-card">
      <header className="assistant-card-head">
        <Languages size={20} strokeWidth={1.8} aria-hidden="true" />
        <span>{card.card.title}</span>
      </header>
      <div className="assistant-card-body">
        <p className="my-2 text-sm text-muted-foreground">{card.card.description}</p>
        <Link href={card.card.href} className="button-primary min-h-11">
          打开长难句拆解
        </Link>
      </div>
    </section>
  );
}
