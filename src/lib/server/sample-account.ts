import "server-only";
import sharp from "sharp";
import { campusState, mutateCampus } from "./campus-store";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { platformDb, platformDirectory } from "./platform-db";
import { registerAccount } from "./account-auth";
import { saveGoal } from "./student-goals";
import { goalInputSchema } from "@/domain/student-goal";
import { scheduleDate } from "@/lib/schedule";
import { mutatePreparation, preparationState } from "./preparation-store";
import { seedSamplePractice } from "./practice-store";
import { getReviewStore } from "./review-store";
import { parseMaterial } from "./material-parser";

export const SAMPLE_SESSION_SECONDS = 24 * 60 * 60;

function sampleDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS national_samples(user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,kind TEXT NOT NULL,expires_at INTEGER)",
  );
  const columns = db.pragma("table_info(national_samples)") as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "expires_at"))
    db.exec("ALTER TABLE national_samples ADD COLUMN expires_at INTEGER");
  db.exec(
    "CREATE INDEX IF NOT EXISTS national_samples_expiry ON national_samples(kind,expires_at)",
  );
  const unstamped = db
    .prepare<[], { userId: string; created_at: string }>(
      "SELECT s.user_id AS userId,a.created_at FROM national_samples s JOIN accounts a ON a.id=s.user_id WHERE s.kind='guest' AND s.expires_at IS NULL",
    )
    .all();
  const setExpiry = db.prepare("UPDATE national_samples SET expires_at=? WHERE user_id=?");
  for (const row of unstamped) {
    const createdAt = Date.parse(row.created_at);
    setExpiry.run(
      Number.isFinite(createdAt) ? createdAt + SAMPLE_SESSION_SECONDS * 1000 : Date.now(),
      row.userId,
    );
  }
  return db;
}
export function sampleKind(id: string): string | undefined {
  return sampleDb()
    .prepare<[string, number], { kind: string }>(
      "SELECT kind FROM national_samples WHERE user_id=? AND (kind!='guest' OR expires_at>?)",
    )
    .get(id, Date.now())?.kind;
}
export async function expireSampleAccounts(now = Date.now(), maximum = 50): Promise<number> {
  const db = sampleDb();
  const expired = db
    .prepare<[number, number], { userId: string }>(
      "SELECT user_id AS userId FROM national_samples WHERE kind='guest' AND expires_at<=? ORDER BY expires_at LIMIT ?",
    )
    .all(now, maximum);
  const store = getReviewStore();
  let removed = 0;
  for (const { userId } of expired) {
    const disabled = db
      .prepare<[string, string, number], never>(
        "UPDATE accounts SET disabled=2 WHERE id=? AND disabled=0 AND EXISTS(SELECT 1 FROM national_samples WHERE user_id=? AND kind='guest' AND expires_at<=?)",
      )
      .run(userId, userId, now);
    if (!disabled.changes) continue;
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(userId);
    const ownedTasks = store
      .listTasks()
      .filter((task) => store.taskOwner(task.id) === userId)
      .map((task) => task.id);
    for (const taskId of ownedTasks) {
      await rm(join(platformDirectory(), "materials", taskId), {
        recursive: true,
        force: true,
      });
      store.deleteTask(taskId);
    }
    removed += db.prepare("DELETE FROM accounts WHERE id=? AND disabled=2").run(userId).changes;
  }
  return removed;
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
    noticeText:
      "提交一份申请表，写明学习目标和安排；上传 300×400 像素的证件照、文字清晰的在读证明，以及缴费凭证。",
    sourceTitle: "模拟报名通知",
  });
  try {
    const directory = join(platformDirectory(), "materials", task.id);
    await mkdir(directory, { recursive: true });
    // The sample deliberately has a wrong-sized portrait, a blurred proof and no receipt.
    const files = [
      {
        name: "申请表.csv",
        bytes: Buffer.from("项目,内容\n学习目标,练习六级听力\n学习安排,每天练习并记录易错点"),
      },
      {
        name: "示例证件照.png",
        bytes: await sharp({
          create: { width: 160, height: 160, channels: 3, background: "#e7e2fa" },
        })
          .png()
          .toBuffer(),
      },
      {
        name: "在读证明.png",
        bytes: await sharp(
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><rect width="400" height="120" fill="white"/><text x="15" y="75" font-size="28">Sample enrollment record</text></svg>',
          ),
        )
          .blur(8)
          .png()
          .toBuffer(),
      },
    ];
    for (const { name, bytes } of files) {
      const parsed = await parseMaterial(bytes, name);
      const fileId = randomUUID();
      await writeFile(join(directory, fileId), bytes, { flag: "wx" });
      store.saveMaterialVersion({
        ...parsed,
        id: fileId,
        version: 1,
        taskId: task.id,
        originalFileName: name,
        fileSizeBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        storageKey: "materials/" + task.id + "/" + fileId,
        createdAt: new Date().toISOString(),
      });
    }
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
      const sampleNow = Date.now();
      const sampleToday = scheduleDate(new Date(sampleNow).toISOString());
      const stages = [
        {
          id: randomUUID(),
          name: "基础回顾",
          start: scheduleDate(new Date(sampleNow - 12 * 86400000).toISOString()),
          end: scheduleDate(new Date(sampleNow - 86400000).toISOString()),
        },
        {
          id: randomUUID(),
          name: "专项训练",
          start: sampleToday,
          end: sampleToday,
        },
        {
          id: randomUUID(),
          name: "模拟冲刺",
          start: scheduleDate(new Date(sampleNow + 86400000).toISOString()),
          end: scheduleDate(new Date(sampleNow + 86400000).toISOString()),
        },
      ];
      let state = preparationState(userId, g.id);
      for (const [position, stage] of stages.entries()) {
        state = mutatePreparation(userId, {
          goalId: g.id,
          expectedRevision: state.revision,
          command: { action: "stage", stage, position },
        });
      }
      for (let i = 0; i < 14; i++) {
        const day = scheduleDate(new Date(sampleNow + (i - 12) * 86400000).toISOString());
        const stage = stages[i < 12 ? 0 : i === 12 ? 1 : 2]!;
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
      const sampleDay = scheduleDate(new Date(Date.now() + 86400000).toISOString());
      const schedule = campusState(userId);
      // Reset only this sample account, advancing its revision so older edits cannot overwrite the reset.
      db.prepare("UPDATE campus_states SET payload=? WHERE user_id=?").run(
        JSON.stringify({ ...schedule, events: [], reminderReads: [] }),
        userId,
      );
      mutateCampus(userId, {
        action: "save",
        expectedRevision: schedule.revision,
        events: [
          {
            id: randomUUID(),
            title: "示例实验课",
            kind: "活动",
            start: sampleDay + "T19:00",
            end: sampleDay + "T20:30",
          },
          {
            id: randomUUID(),
            title: "六级听力讨论",
            kind: "活动",
            start: sampleDay + "T19:30",
            end: sampleDay + "T20:00",
          },
          {
            id: randomUUID(),
            title: "提交课程报告",
            kind: "课程报告",
            start: "",
            end: scheduleDate(new Date(Date.now() + 3 * 86400000).toISOString()) + "T17:00",
          },
        ],
      });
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
export async function createSample(): Promise<{ userId: string; expiresAt: number }> {
  await expireSampleAccounts();
  const expiresAt = Date.now() + SAMPLE_SESSION_SECONDS * 1000;
  const { account } = await registerAccount(
    "sample_" + randomUUID().replaceAll("-", "").slice(0, 16),
    randomBytes(32).toString("hex"),
    "六级备考示例",
  );
  sampleDb()
    .prepare("INSERT INTO national_samples(user_id,kind,expires_at) VALUES(?,'guest',?)")
    .run(account.id, expiresAt);
  try {
    await seedSample(account.id);
    return { userId: account.id, expiresAt };
  } catch (error) {
    platformDb().prepare("DELETE FROM accounts WHERE id=?").run(account.id);
    throw error;
  }
}
