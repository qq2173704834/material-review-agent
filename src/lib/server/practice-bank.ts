import { extractSpeakerScript } from "@/domain/practice";
import { platformDb } from "./platform-db";

const listening = "听出转折之后的决定";
const reading = "仔细阅读：从题干追到原句";
// 问题、选项、正确选项下标、原文定位
const lessons: Record<string, [string, string[], number, string][]> = {
  [listening]: [
    [
      "Mia 最初预订了哪里？",
      ["楼上的咖啡厅", "图书馆的房间", "志愿者中心"],
      1,
      "booked the library room",
    ],
    [
      "Leo 为什么对原地点有顾虑？",
      ["太吵", "座位太少", "志愿者到达前就会关门"],
      2,
      "the room closes before the volunteers arrive",
    ],
    ["Mia 提议保留原计划的哪一部分？", ["时间", "地点", "两者都保留"], 0, "keep the time"],
    [
      "两人最终决定在哪里开会？",
      ["图书馆门口", "楼上的学生咖啡厅", "教学楼大厅"],
      1,
      "use the student café upstairs",
    ],
    [
      "Leo 接下来准备做什么？",
      ["取消预订", "打电话", "在图书馆门上贴指示牌"],
      2,
      "put a sign on the library door",
    ],
    ["哪句话引出了替代方案？", ["In that case", "That would be quiet", "Fine"], 0, "In that case"],
  ],
  [reading]: [
    [
      "谁借出了传感器？",
      ["晚班老师", "工程社团", "三个班的学生"],
      1,
      "The engineering club lent sensors",
    ],
    ["几个班借到了传感器？", ["三个", "两个", "一个"], 0, "three classes"],
    ["所有班级都在哪里记录了气温？", ["树荫下", "院子里", "入口附近"], 2, "near the entrance"],
    [
      "哪个班在两个地点做了测量？",
      ["全部班级", "只有晚班", "只有早班"],
      1,
      "Only the evening class repeated the measurements in the courtyard",
    ],
    [
      "老师为什么要再次测量？",
      ["判断日落后树荫下的长椅是否仍更凉快", "比较传感器的精度", "记录日落时间"],
      0,
      "whether the shaded benches stayed cooler after sunset",
    ],
    ["各班在入口附近记录了多久？", ["一天", "一个月", "一周"], 2, "for a week"],
  ],
};
type PracticeBank = {
  readingText: string | undefined;
  audioScript: string | undefined;
  items: Array<{
    stem: string;
    options: string[];
    quote: string;
    answers: string[];
    explanation: string;
    kind: string;
    topic: string;
    resourceId: string;
    version: number;
  }>;
};

export function bankFor(r: {
  title: string;
  text: string;
  id: string;
  version: number;
}): PracticeBank | undefined {
  const rows = Object.hasOwn(lessons, r.title) ? lessons[r.title] : undefined;
  if (!rows) return;
  const readingText =
    r.title === reading
      ? r.text.match(/The engineering club lent sensors[^\n]*?after sunset\./u)?.[0]
      : undefined;
  const audioScript = r.title === listening ? extractSpeakerScript(r.text) : undefined;
  const text = readingText || audioScript;
  if (!text || !rows.every((row) => text.includes(row[3]))) return;
  const db = platformDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS practice_bank (topic TEXT PRIMARY KEY, payload TEXT NOT NULL)",
  );
  db.prepare("INSERT OR IGNORE INTO practice_bank(topic,payload) VALUES (?,?)").run(
    r.title + ":v1",
    JSON.stringify(rows),
  );
  const data = db
    .prepare<[string], { payload: string }>("SELECT payload FROM practice_bank WHERE topic=?")
    .get(r.title + ":v1");
  if (!data) return;
  return {
    readingText,
    audioScript,
    items: (JSON.parse(data.payload) as typeof rows).map(([stem, options, index, quote]) => ({
      stem,
      options,
      quote,
      answers: [options[index]!],
      explanation: "原文中对应的表达是「" + quote + "」。",
      kind: "单选",
      topic: r.title,
      resourceId: r.id,
      version: r.version,
    })),
  };
}
