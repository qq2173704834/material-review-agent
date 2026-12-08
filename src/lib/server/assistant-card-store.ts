import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { platformDb } from "./platform-db";
import { agentCardStateSchema, type AgentCardState } from "@/domain/agent-result-card";

const cardType = z.enum(["schedule", "plan", "practice"]);
const actionSchema = z.strictObject({
  conversationId: z.uuid(),
  cardId: z.uuid(),
  type: cardType,
  state: agentCardStateSchema,
  eventType: z.string().trim().min(1).max(80),
  eventText: z.string().trim().min(1).max(500),
  acknowledgement: z.string().trim().min(1).max(500),
});

function ensureTables(): void {
  platformDb().exec(`
    CREATE TABLE IF NOT EXISTS assistant_card_states (
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
      card_id TEXT NOT NULL,
      card_type TEXT NOT NULL,
      state TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id,conversation_id,card_id)
    );
    CREATE TABLE IF NOT EXISTS assistant_card_events (
      user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
      card_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(user_id,conversation_id,card_id,event_type)
    );
  `);
}

export function persistAssistantCardAction(userId: string, raw: unknown): void {
  const action = actionSchema.parse(raw);
  const db = platformDb();
  ensureTables();
  db.transaction(() => {
    if (
      !db
        .prepare("SELECT 1 FROM assistant_conversations WHERE id=? AND user_id=?")
        .get(action.conversationId, userId)
    )
      throw new Error("会话不存在。");
    db.prepare(
      `INSERT INTO assistant_card_states(user_id,conversation_id,card_id,card_type,state,updated_at)
       VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,conversation_id,card_id)
       DO UPDATE SET card_type=excluded.card_type,state=excluded.state,updated_at=excluded.updated_at`,
    ).run(
      userId,
      action.conversationId,
      action.cardId,
      action.type,
      JSON.stringify(action.state),
      new Date().toISOString(),
    );
    const inserted = db
      .prepare(
        "INSERT OR IGNORE INTO assistant_card_events(user_id,conversation_id,card_id,event_type,created_at) VALUES(?,?,?,?,?)",
      )
      .run(
        userId,
        action.conversationId,
        action.cardId,
        action.eventType,
        new Date().toISOString(),
      ).changes;
    if (inserted) {
      for (const [role, payload] of [
        [
          "user",
          { cardEvent: { type: action.type, cardId: action.cardId, text: action.eventText } },
        ],
        [
          "assistant",
          {
            answer: action.acknowledgement,
            kind: "学习建议",
            mode: "retrieval",
            citations: [],
            conversationId: action.conversationId,
            warning: "",
          },
        ],
      ] as const) {
        db.prepare(
          "INSERT INTO assistant_messages(id,conversation_id,role,payload,created_at) VALUES(?,?,?,?,?)",
        ).run(
          randomUUID(),
          action.conversationId,
          role,
          JSON.stringify(payload),
          new Date().toISOString(),
        );
      }
    }
  }).immediate();
}

export function assistantCardStates(
  userId: string,
  conversationId: string,
): Record<string, { type: string; state: AgentCardState }> {
  ensureTables();
  const rows = platformDb()
    .prepare<[string, string], { card_id: string; card_type: string; state: string }>(
      "SELECT card_id,card_type,state FROM assistant_card_states WHERE user_id=? AND conversation_id=?",
    )
    .all(userId, conversationId);
  return Object.fromEntries(
    rows.flatMap((row) => {
      const state = agentCardStateSchema.safeParse(JSON.parse(row.state));
      return state.success ? [[row.card_id, { type: row.card_type, state: state.data }]] : [];
    }),
  );
}
