import { z } from "zod";
import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { confirmAgentPlan, confirmAgentSchedule, undoAgentSchedule } from "@/lib/server/agent-plan";
import { persistAssistantCardAction } from "@/lib/server/assistant-card-store";

export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  try {
    const raw = await readSmallJson(request, 40000);
    const wrapper = z.record(z.string(), z.unknown()).parse(raw);
    const conversationId = z.uuid().optional().parse(wrapper.conversationId);
    const cardType = z.enum(["schedule", "plan"]).optional().parse(wrapper.cardType);
    const payload = Object.fromEntries(
      Object.entries(wrapper).filter(([key]) => !["conversationId", "cardType"].includes(key)),
    );
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind === "schedule") confirmAgentSchedule(account.id, payload);
    else if (kind === "undo-schedule") undoAgentSchedule(account.id, payload);
    else confirmAgentPlan(account.id, payload);
    if (conversationId && cardType) {
      const cardId =
        cardType === "schedule"
          ? kind === "undo-schedule"
            ? z.uuid().parse(payload.id)
            : z.uuid().parse((payload.schedule as { id?: unknown } | undefined)?.id)
          : z.uuid().parse((payload.plan as { id?: unknown } | undefined)?.id);
      const selected = z
        .array(z.number().int().min(0).max(6))
        .max(7)
        .optional()
        .parse(payload.selected);
      const moveTo = z
        .strictObject({ start: z.string(), end: z.string() })
        .optional()
        .parse(payload.moveTo);
      const status = kind === "undo-schedule" ? "undone" : "confirmed";
      persistAssistantCardAction(account.id, {
        conversationId,
        cardId,
        type: cardType,
        state: { status, selected, moveTo },
        eventType: status,
        eventText:
          status === "undone"
            ? "已撤销日程提案"
            : `已确认${cardType === "schedule" ? "日程" : "学习计划"}提案`,
        acknowledgement:
          status === "undone"
            ? "已撤销这次日程变更。"
            : cardType === "schedule"
              ? "已保存你勾选的日程，可以在“我的日程”查看。"
              : "已把你勾选的任务加入学习计划。",
      });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "采用失败。" },
      { status: 400 },
    );
  }
}
