import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { containsPrivateOutput } from "@/lib/study-output";
import { containsInstructionOverride } from "@/lib/instruction-isolation";
import { platformDb } from "./platform-db";
import { portalPreferences, studentGoal } from "./student-goals";

export interface Memory {
  id: string;
  goalId: string | null;
  kind: "teaching" | "time";
  text: string;
  version: number;
  updatedAt: string;
}

export class MemoryError extends Error {
  readonly status: 400 | 404 | 409;
  constructor(status: 400 | 404 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

const uuid = z.uuid().transform((value) => value.toLowerCase());
const text = z.string().trim().min(1).max(80);
const revision = { id: uuid, version: z.int().positive(), confirmed: z.literal(true) };
const create = z.strictObject({
  goalId: uuid.nullable(),
  kind: z.enum(["teaching", "time"]),
  text,
  confirmed: z.literal(true),
});
const edit = z.strictObject({ ...revision, text });
const remove = z.strictObject(revision);

// 只允许学习表达组合。逐位置分词避免重叠词导致正则回溯，不接收任意姓名或材料片段。
const WORDS = `
中 我 希望 想 喜欢 更 偏好 习惯 适合 请 帮 给 让 用 以 的 地 得 时 先 再 然后 后
最后 从 到 和 或 并 也 一次 每次 一步 一步步 一点 一些 一下 道 一道 个 一个 一组 多 少 更加
尽量 不 别 要 不要 直接 只 需要 优先 重点 具体 清楚 清晰 简单 简洁 简短 短 详细 慢 快 慢一点 通俗
易懂 直观 生动 基础 基本 由浅入深 循序渐进 给出 提供 展示 告诉 看 举 做 讲 讲解 解释 说明 分析 练 练习 复习
学习 预习 总结 归纳 拆解 推导 复盘 思考 尝试 自己 独立 引导 提问 问 回答 互动 理解 记忆 记住 结合 对比 列出
安排 规划 提示 思路 解题 答案 解析 例子 举例 例题 举例子 案例 比喻 类比 图 图示 图表 表格 图解 图文 文字 中文
英文 双语 英语 数学 听力 阅读 写作 单词 语法 公式 概念 原理 定义 结论 要点 知识点 过程 步骤 分步 分步骤 分段 分点
分析题 题 题目 习题 真题 错题 错因 难点 易错点 方法 小测 测验 刷题 做题 选择题 计算题 反馈 鼓励 纠错 反例 大白话 短句
简明 逻辑 结构 化 方式 风格 通俗易懂 慢点 快点 讲得 详细点 细 一步一步 答题 要求 先看 提醒 不用 太 长 篇 用时
通勤 晚间 晚自习 傍晚 清晨 每天早上 学 备考 每天能学 每天可学 可 学会 花 大概 至 每天晚上 每天早晨 空闲 空余 通常 一般 固定
每 节 课 段 分钟内 时段 一起 连续 上限 不超过 最好 适当 详细解释 再给出 答错 错了 时再 不急着 公布 最终 正确 参考
标准 解法 解答 逐步 逐句 逐题 展开 分析原因 原因 生活 实际 生活化 举个 问题 出题 等 之后 之前 后再 答 对 完
成 完成 容易 明白 语言 口语 精简 列 点出 核心 考点 框架 从简单到复杂 难 易 到难 再难 从易到难 直白 解释清楚 白话 讲透
深入浅出 总体 细节 详细步骤 先说 说 明确 知识 核心概念 推理 分析过程 讲清楚 分成 小 段落 来 用例子 带着 带 走 遍
一遍 讲完 追问 复述 不跳步 跳步 要先 让我 画 表达 配合 配 举出 适用条件 分解 次 每天 每日 每晚 每周 工作日 平时
周末 周一 周二 周三 周四 周五 周六 周日 早上 早晨 早晚 上午 中午 午休 下午 晚上 夜间 睡前 课后 饭后 在 有
可以 能 大约 约 最多 至少 只有 可用 时间 时长 控制 以内 左右 集中 专注 休息 轮 番茄钟 碎片 分钟 小时 半小时
点 半 分 一 二 两 三 四 五 六 七 八 九 十 二十 三十 四十 五十 六十
`
  .trim()
  .split(/\s+/u);

function checkPreference(kind: Memory["kind"], value: string): void {
  const compact = value
    .replace(/[ ，,。；;、！!]/gu, "")
    .replace(/(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/gu, "$1点$2分")
    .replace(/(?<=分)[-~—](?=\d)/gu, "到");
  const subject =
    kind === "time"
      ? /分钟|小时|[零一二三四五六七八九十两0-9]点|早上|早晨|上午|中午|午休|下午|晚上|每晚|周末|睡前|课后|夜间|番茄钟|工作日|早晚|时间|晚间|通勤|晚自习|傍晚|清晨|时段/
      : /讲|解释|分析|提示|答案|解析|思路|题|例|图|表格|步骤|分步|分点|概念|原理|公式|总结|练习|复习|提问|反馈|类比|比喻|引导|推导|知识点|反例|通俗|简洁|详细|中文|双语|纠错|鼓励|推理|分解|解答|精简|短句|慢点|逐步|跳步|归纳|白话|直观|简短|问答|对比|循序渐进|难点|重点|简明/;
  const tokens = compact.replace(/\d{1,3}(?=分钟|小时|点|分|道题|题|次|个例子|轮|步)/gu, "");
  const ends = new Set([0]);
  for (const start of ends) {
    for (const word of WORDS) if (tokens.startsWith(word, start)) ends.add(start + word.length);
  }
  if (
    containsPrivateOutput(value) ||
    containsInstructionOverride(value) ||
    !subject.test(compact) ||
    !ends.has(tokens.length) ||
    /\d{4}|[一二三四五六七八九十两]{6}/u.test(compact)
  )
    throw new MemoryError(
      400,
      kind === "time"
        ? "请只写学习时间，如“每次专注 25 分钟”。"
        : "请只写讲解偏好，如“先给提示，再讲答案”。",
    );
}

const FIELDS = "id, goal_id AS goalId, kind, text, version, updated_at AS updatedAt";
const initialized = new WeakSet<ReturnType<typeof platformDb>>();
function memoryDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  if (!initialized.has(db)) {
    db.exec(`CREATE TABLE IF NOT EXISTS partner_memories(
 id TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 goal_id TEXT REFERENCES student_goals(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('teaching','time')),
 text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 80),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 updated_at TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'student_confirmed' CHECK(source='student_confirmed')
 );
 CREATE UNIQUE INDEX IF NOT EXISTS partner_memory_content
 ON partner_memories(user_id,ifnull(goal_id,''),replace(text,' ',''));`);
    initialized.add(db);
  }
  return db;
}
function requireGoal(userId: string, goalId: string | null): void {
  if (goalId !== null && !studentGoal(userId, goalId))
    throw new MemoryError(404, "考试目标不存在。");
}
function selectMemories(userId: string, goalId: string | null, limit: number): Memory[] {
  return memoryDb()
    .prepare<[string, string | null, number], Memory>(
      `SELECT ${FIELDS} FROM partner_memories
 WHERE user_id=? AND (goal_id IS NULL OR goal_id=?)
 ORDER BY goal_id IS NULL,updated_at DESC,rowid DESC LIMIT ?`,
    )
    .all(userId, goalId, limit);
}
export function listMemories(userId: string, goalId: string | null): Memory[] {
  const scope = uuid.nullable().parse(goalId);
  return memoryDb().transaction(() => {
    requireGoal(userId, scope);
    return selectMemories(userId, scope, -1);
  })();
}

// 返回用户确认的偏好数据，不能用作政策来源、系统提示或工具授权。
export function getTeachingContext(
  userId: string,
  goalId: string | null | undefined,
  enabled: boolean,
): Memory[] {
  if (enabled !== true) return [];
  const scope = uuid.nullable().safeParse(goalId ?? null);
  if (!scope.success) return [];
  return memoryDb().transaction(() => {
    if (!portalPreferences(userId).personalized || (scope.data && !studentGoal(userId, scope.data)))
      return [];
    const seen = new Set<string>();
    let remaining = 180;
    return selectMemories(userId, scope.data, 3).filter((item) => {
      const key = item.text.replaceAll(" ", "");
      if (seen.has(key) || item.text.length > remaining) return false;
      seen.add(key);
      remaining -= item.text.length;
      return true;
    });
  })();
}

export function changeMemory(
  userId: string,
  method: "POST" | "PATCH" | "DELETE",
  body: unknown,
): { item: Memory } | { ok: true } {
  const input =
    method === "POST"
      ? create.parse(body)
      : method === "PATCH"
        ? edit.parse(body)
        : { ...remove.parse(body), text: undefined };
  const db = memoryDb();
  // 先取得写锁再校验版本和重复项，多个连接不能在检查与写入之间抢写。
  return db
    .transaction(() => {
      const previous =
        "id" in input
          ? db
              .prepare<[string, string], Memory>(
                `SELECT ${FIELDS} FROM partner_memories WHERE user_id=? AND id=?`,
              )
              .get(userId, input.id)
          : undefined;
      if ("id" in input) {
        if (!previous) throw new MemoryError(404, "记忆不存在。");
        requireGoal(userId, previous.goalId);
        if (previous.version !== input.version)
          throw new MemoryError(409, "记忆已更新，请刷新后再操作。");
        if (input.text === undefined) {
          const result = db
            .prepare("DELETE FROM partner_memories WHERE user_id=? AND id=? AND version=?")
            .run(userId, input.id, input.version);
          if (result.changes !== 1) throw new MemoryError(409, "删除未完成，请刷新后重试。");
          return { ok: true } as const;
        }
      } else requireGoal(userId, input.goalId);
      const scope = "kind" in input ? input : previous;
      if (!scope) throw new MemoryError(404, "记忆不存在。");
      const { goalId, kind } = scope;
      checkPreference(kind, input.text);
      const duplicate = db
        .prepare<[string, string, string], Memory>(
          `SELECT ${FIELDS} FROM partner_memories
 WHERE user_id=? AND ifnull(goal_id,'')=? AND replace(text,' ','')=?`,
        )
        .get(userId, goalId ?? "", input.text.replaceAll(" ", ""));
      if (duplicate) {
        if (previous && duplicate.id !== previous.id)
          throw new MemoryError(409, "已有相同记忆，请刷新后查看。");
        return { item: duplicate };
      }
      const item: Memory = {
        id: previous?.id ?? randomUUID(),
        goalId,
        kind,
        text: input.text,
        version: (previous?.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      const result = previous
        ? db
            .prepare(
              "UPDATE partner_memories SET text=?,version=?,updated_at=? WHERE user_id=? AND id=? AND version=?",
            )
            .run(item.text, item.version, item.updatedAt, userId, item.id, previous.version)
        : db
            .prepare(
              "INSERT INTO partner_memories(id,user_id,goal_id,kind,text,updated_at) VALUES(?,?,?,?,?,?)",
            )
            .run(item.id, userId, goalId, kind, item.text, item.updatedAt);
      if (result.changes !== 1) throw new MemoryError(409, "保存未完成，请刷新后重试。");
      return { item };
    })
    .immediate();
}
