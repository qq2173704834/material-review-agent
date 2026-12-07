import "server-only";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { platformDb, platformDirectory } from "./platform-db";
import { registerAccount } from "./account-auth";
import { saveGoal } from "./student-goals";
import { goalInputSchema } from "@/domain/student-goal";
import { scheduleDate } from "@/lib/schedule";
import { mutatePreparation } from "./preparation-store";
import { seedSamplePractice } from "./practice-store";
import { getAiMode } from "./model-client";
import { getReviewStore } from "./review-store";
import { parseMaterial } from "./material-parser";

function sampleDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS national_samples(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,kind TEXT NOT NULL)",
  );
  return db;
}
export function sampleKind(id: string): string | undefined {
  return sampleDb()
    .prepare<[string], { kind: string }>("SELECT kind FROM national_samples WHERE user_id=?")
    .get(id)?.kind;
}
export async function seedSample(userId: string): Promise<void> {
  // 示例内容均在本地构造，初始化评审账号无需模型调用。
  if (!sampleKind(userId)) throw new Error("请选择示例账号。");
  const db = sampleDb(),
    store = getReviewStore();
  let prior: { task_id: string | null }[] = [];
  const task = store.createTask({
    ownerId: userId,
    description: "示例账号的合成报名材料",
    background: { collaborationScope: "individual", projectStage: "", projectType: "" },
    name: "示例报名材料自检",
    noticeText: "提交一份申请表。申请表中须说明学习目标和学习安排。",
    sourceTitle: "模拟报名通知",
  });
  try {
    const bytes = Buffer.from("项目,内容\n学习目标,练习六级听力\n学习安排,每天练习并记录易错点");
    const parsed = await parseMaterial(bytes, "申请表.csv");
    const directory = join(platformDirectory(), "materials", task.id),
      fileId = randomUUID();
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, fileId), bytes, { flag: "wx" });
    store.saveMaterialVersion({
      ...parsed,
      id: fileId,
      version: 1,
      taskId: task.id,
      originalFileName: "申请表.csv",
      fileSizeBytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      storageKey: "materials/" + task.id + "/" + fileId,
      createdAt: new Date().toISOString(),
    });
    db.transaction(() => {
      prior = db
        .prepare<[string], { task_id: string | null }>(
          "SELECT task_id FROM student_goals WHERE user_id=?",
        )
        .all(userId);
      if (
        db
          .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='practice_sessions'")
          .get()
      )
        db.prepare("DELETE FROM practice_sessions WHERE user_id=?").run(userId);
      db.prepare("DELETE FROM student_goals WHERE user_id=?").run(userId);
      const g = saveGoal(
        userId,
        goalInputSchema.parse({ category: "cet6", region: "全国", minutesPerDay: 45 }),
      );
      db.prepare("UPDATE student_goals SET task_id=? WHERE id=? AND user_id=?").run(
        task.id,
        g.id,
        userId,
      );
      const stage = { id: randomUUID(), name: "六级专项复习", start: "", end: "" };
      let state = mutatePreparation(userId, {
        goalId: g.id,
        expectedRevision: 0,
        command: { action: "stage", stage, position: 0 },
      });
      for (let i = 0; i < 14; i++) {
        const day = scheduleDate(new Date(Date.now() + (i - 12) * 86400000).toISOString());
        state = mutatePreparation(userId, {
          goalId: g.id,
          expectedRevision: state.revision,
          command: {
            action: "task",
            task: {
              id: randomUUID(),
              stageId: stage.id,
              title: i % 2 ? "阅读练习" : "听力训练",
              date: day,
              minutes: 15,
              actualMinutes: i < 12 ? 15 : null,
              doneOn: i < 12 ? day : "",
              locked: false,
              resourceId: "",
            },
          },
        });
      }
      seedSamplePractice(userId, g.id);
    }).immediate();
  } catch (error) {
    store.deleteTask(task.id);
    await rm(join(platformDirectory(), "materials", task.id), { recursive: true, force: true });
    throw error;
  }
  for (const row of prior)
    if (row.task_id && store.taskOwner(row.task_id) === userId) {
      store.deleteTask(row.task_id);
      await rm(join(platformDirectory(), "materials", row.task_id), {
        recursive: true,
        force: true,
      });
    }
}
export async function createSample(): Promise<string> {
  if (getAiMode() !== "mock") throw new Error("此环境的示例体验未开启。");
  const { account } = await registerAccount(
    "sample_" + randomUUID().replaceAll("-", "").slice(0, 16),
    randomBytes(32).toString("hex"),
    "六级备考示例",
  );
  sampleDb().prepare("INSERT INTO national_samples VALUES(?,'guest')").run(account.id);
  try {
    await seedSample(account.id);
    return account.id;
  } catch (error) {
    platformDb().prepare("DELETE FROM accounts WHERE id=?").run(account.id);
    throw error;
  }
}
