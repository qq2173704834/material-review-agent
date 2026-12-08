import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { agentPlanSchema, type AgentPlan, type PlanCard } from "@/domain/agent-plan";
import { z } from "zod";
import {
  scheduleProposalSchema,
  type ScheduleProposal,
  type ScheduleCard,
} from "@/domain/agent-schedule";
import { campusState, mutateCampus } from "./campus-store";
import { campusEventSchema, type CampusEvent } from "@/domain/campus";
import { studentGoal } from "./student-goals";
import { adoptProposedTasks } from "./preparation-store";
import { platformDb } from "./platform-db";
import { personalSchedule } from "./personal-schedule";
import { checkScheduleConflicts } from "@/lib/schedule";

// Process-local previews expire across restarts. The confirmation receipt and task adoption commit together.
const keyState = globalThis as typeof globalThis & { agentPlanKey?: Buffer };
function sign(userId: string, plan: AgentPlan | ScheduleProposal): Buffer {
  keyState.agentPlanKey ??= randomBytes(32);
  return createHmac("sha256", keyState.agentPlanKey)
    .update(JSON.stringify([userId, plan]))
    .digest();
}
export function previewPlan(userId: string, value: AgentPlan): PlanCard {
  const plan = agentPlanSchema.parse(value);
  return { plan, signature: sign(userId, plan).toString("hex") };
}
export function previewSchedule(userId: string, value: ScheduleProposal): ScheduleCard {
  const schedule = scheduleProposalSchema.parse(value);
  return { schedule, signature: sign(userId, schedule).toString("hex") };
}
const scheduleConfirmSchema = z.strictObject({
  schedule: scheduleProposalSchema,
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  moveTo: z.strictObject({ start: z.string(), end: z.string() }).optional(),
});
function scheduleReceiptDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS agent_schedule_receipts(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,id TEXT NOT NULL,changes TEXT NOT NULL,undone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,id))",
  );
  return db;
}
interface ScheduleChange {
  before: CampusEvent | null;
  after: CampusEvent;
}
export function confirmAgentSchedule(userId: string, input: unknown): void {
  const { schedule, signature, selected, moveTo } = scheduleConfirmSchema.parse(input);
  if (!timingSafeEqual(sign(userId, schedule), Buffer.from(signature, "hex")))
    throw new Error("提案已失效，请重新生成。");
  const db = scheduleReceiptDb();
  db.transaction(() => {
    if (
      db
        .prepare("SELECT 1 FROM agent_schedule_receipts WHERE user_id=? AND id=?")
        .get(userId, schedule.id)
    )
      return;
    const current = campusState(userId);
    if (
      Date.now() >= schedule.expires ||
      current.revision !== schedule.revision ||
      studentGoal(userId, schedule.goalId)?.updatedAt !== schedule.goalUpdatedAt
    )
      throw new Error("日程或目标已更新，请重新生成。");
    const changes: ScheduleChange[] = [];
    for (const index of new Set(selected)) {
      const item = schedule.items[index];
      if (!item) throw new Error("请核对所选事项。");
      const before = current.events.find((e) => e.id === item.eventId) ?? null;
      if (!!before !== !!item.previousTitle) throw new Error("日程已有变化。");
      let start = item.start;
      let end = item.end;
      if (schedule.move?.itemIndex === index) {
        if (
          !moveTo ||
          !schedule.move.slots.some(
            (slot) => slot.start === moveTo.start && slot.end === moveTo.end,
          )
        )
          throw new Error("请选择本周显示的空闲时段。");
        if (!before || before.sourceId) throw new Error("只能移动个人日程事项。");
        if (
          checkScheduleConflicts(
            { start: moveTo.start, end: moveTo.end },
            personalSchedule(userId).filter((node) => node.event?.id !== before.id),
          ).length
        )
          throw new Error("所选时段已与其他安排冲突，请重新选择。");
        start = moveTo.start;
        end = moveTo.end;
      }
      changes.push({
        before,
        after: campusEventSchema.parse({
          ...before,
          id: item.eventId,
          title: item.title,
          kind: item.kind,
          start,
          end,
        }),
      });
    }
    const saved = mutateCampus(userId, {
      action: "save",
      expectedRevision: current.revision,
      events: changes.map((c) => c.after),
    });
    if (
      changes.some((c) => !saved.events.some((e) => JSON.stringify(e) === JSON.stringify(c.after)))
    )
      throw new Error("日程已包含相同事项，请重新核对。");
    db.prepare("INSERT INTO agent_schedule_receipts(user_id,id,changes) VALUES (?,?,?)").run(
      userId,
      schedule.id,
      JSON.stringify(changes),
    );
  }).immediate();
}
export function undoAgentSchedule(userId: string, raw: unknown): void {
  const { id } = z.strictObject({ id: z.uuid() }).parse(raw);
  const db = scheduleReceiptDb();
  db.transaction(() => {
    const row = db
      .prepare<[string, string], { changes: string; undone: number }>(
        "SELECT changes,undone FROM agent_schedule_receipts WHERE user_id=? AND id=?",
      )
      .get(userId, id);
    if (!row) throw new Error("找不到已采用的提案。");
    if (row.undone) return;
    const changes: ScheduleChange[] = JSON.parse(row.changes);
    let state = campusState(userId);
    for (const change of changes) {
      if (
        JSON.stringify(state.events.find((e) => e.id === change.after.id)) !==
        JSON.stringify(change.after)
      )
        throw new Error("事项已被编辑，请到我的日程核对。");
      state = mutateCampus(
        userId,
        change.before
          ? { action: "save", expectedRevision: state.revision, events: [change.before] }
          : { action: "delete", expectedRevision: state.revision, id: change.after.id },
      );
      if (
        change.before &&
        !state.events.some((e) => JSON.stringify(e) === JSON.stringify(change.before))
      )
        throw new Error("原日程已有重复事项，请手动核对。");
    }
    db.prepare(
      "UPDATE agent_schedule_receipts SET undone=1,changes='[]' WHERE user_id=? AND id=?",
    ).run(userId, id);
  }).immediate();
}
const confirmSchema = z.strictObject({
  plan: agentPlanSchema,
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z.array(z.number().int().min(0).max(6)).min(1).max(7),
});
export function confirmAgentPlan(userId: string, input: unknown): void {
  const { plan, signature, selected } = confirmSchema.parse(input);
  if (!timingSafeEqual(sign(userId, plan), Buffer.from(signature, "hex")))
    throw new Error("提案已失效，请重新生成。");
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS agent_confirmations(user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(user_id,id))",
  );
  db.transaction(() => {
    if (
      db.prepare("SELECT 1 FROM agent_confirmations WHERE user_id=? AND id=?").get(userId, plan.id)
    )
      return;
    if (
      Date.now() >= plan.expires ||
      studentGoal(userId, plan.goalId)?.updatedAt !== plan.goalUpdatedAt
    )
      throw new Error("目标或提案已更新，请重新生成。");
    adoptProposedTasks(userId, plan, selected);
    db.prepare("DELETE FROM agent_confirmations WHERE expires < ?").run(Date.now());
    db.prepare("INSERT INTO agent_confirmations VALUES (?,?,?)").run(userId, plan.id, plan.expires);
  }).immediate();
}
