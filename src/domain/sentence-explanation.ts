import { z } from "zod";

export const SENTENCE_DEMO =
  "Although many students believe that cramming the night before an exam is effective, research that has followed learners over several months suggests that spacing out practice leads to longer-lasting memory.";

export const sentenceInputSchema = z.strictObject({
  sentence: z.string().trim().min(1).max(1000),
});

export const sentenceRoleSchema = z.enum([
  "主干",
  "让步状语从句",
  "定语从句",
  "宾语从句",
  "其他修饰",
  "待分析",
]);

export const sentenceExplanationSchema = z.strictObject({
  tokens: z.array(z.string().min(1).max(80)).min(8).max(80),
  components: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9_-]{1,32}$/u),
        label: sentenceRoleSchema,
        start: z.number().int().min(0).max(79),
        end: z.number().int().min(0).max(79),
        modifies: z.number().int().min(0).max(79).optional(),
      }),
    )
    .min(1)
    .max(40),
  steps: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(80),
        componentIds: z.array(z.string().regex(/^[a-z0-9_-]{1,32}$/u)).max(40),
        narration: z.string().trim().min(1).max(600),
      }),
    )
    .min(3)
    .max(6),
  translation: z.string().trim().min(1).max(800),
});

export type SentenceExplanation = z.infer<typeof sentenceExplanationSchema>;

export function validateSentenceExplanation(sentence: string, value: SentenceExplanation): boolean {
  const words = sentence.trim().split(/\s+/u);
  if (words.length < 8 || words.length > 80 || value.tokens.length !== words.length) return false;
  if (!value.tokens.every((token, index) => token === words[index])) return false;

  const occupied = new Array(words.length).fill(false) as boolean[];
  const ids = new Set<string>();
  for (const component of value.components) {
    if (ids.has(component.id) || component.start > component.end || component.end >= words.length)
      return false;
    ids.add(component.id);
    for (let index = component.start; index <= component.end; index++) {
      if (occupied[index]) return false;
      occupied[index] = true;
    }
    if (component.modifies !== undefined && component.modifies >= words.length) return false;
  }
  if (!occupied.every(Boolean)) return false;
  return value.steps.every((step) => step.componentIds.every((id) => ids.has(id)));
}

export function mockSentenceExplanation(sentence: string): SentenceExplanation {
  const tokens = sentence.trim().split(/\s+/u);
  if (sentence.trim() === SENTENCE_DEMO) {
    const componentRanges: Array<
      [string, SentenceExplanation["components"][number]["label"], number, number]
    > = [
      ["concession", "让步状语从句", 0, 12],
      ["subject", "主干", 13, 13],
      ["relative", "定语从句", 14, 20],
      ["predicate", "主干", 21, 21],
      ["object", "宾语从句", 22, tokens.length - 1],
    ];
    const components = componentRanges.map(([id, label, start, end]) => ({
      id,
      label,
      start,
      end,
      ...(id === "relative" ? { modifies: 13 } : {}),
    }));
    return {
      tokens,
      components,
      steps: [
        {
          title: "先找主干",
          componentIds: ["subject", "predicate"],
          narration: "先找出主语 research 和谓语 suggests，句子的核心是“研究表明”。",
        },
        {
          title: "看让步部分",
          componentIds: ["concession"],
          narration: "Although 引出让步内容，说明一些学生认为考前突击有效。",
        },
        {
          title: "补上修饰语",
          componentIds: ["relative"],
          narration:
            "that has followed learners over several months 修饰 research，补充研究持续跟踪数月。",
        },
        {
          title: "读出研究结论",
          componentIds: ["object"],
          narration: "suggests 后面的 that 从句给出结论：分散练习能让记忆保持更久。",
        },
        {
          title: "合起来理解",
          componentIds: ["concession", "subject", "relative", "predicate", "object"],
          narration: "把让步、主干和结论连起来，注意作者真正强调的是分散练习的长期效果。",
        },
      ],
      translation:
        "虽然许多学生认为考前一晚突击复习有效，但一项跟踪学习者数月的研究表明，分散练习能让记忆保持得更久。",
    };
  }
  const components = [
    { id: "pending", label: "待分析" as const, start: 0, end: tokens.length - 1 },
  ];
  return {
    tokens,
    components,
    steps: [
      {
        title: "查看整句",
        componentIds: ["pending"],
        narration: "模拟模式会演示分步播放。当前句子的成分和译文需要连接 AI 服务后分析。",
      },
      {
        title: "确认词序",
        componentIds: ["pending"],
        narration: "先按原句顺序阅读各词，确认标点和分句位置。",
      },
      {
        title: "准备完整理解",
        componentIds: ["pending"],
        narration: "连接 AI 服务后可生成这句话的句法拆解和译文。",
      },
    ],
    translation: "连接 AI 服务后生成译文。",
  };
}
