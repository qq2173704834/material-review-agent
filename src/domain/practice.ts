import { z } from "zod";
const phrase = z.string().trim().min(1).max(600);
export const practiceQuestionSchema = z
  .strictObject({
    kind: z.enum(["单选", "多选", "判断", "填空", "简答"]),
    stem: phrase,
    options: z.array(phrase).max(8),
    answers: z.array(phrase).min(1).max(8),
    explanation: phrase,
    topic: z.string().trim().min(1).max(90),
    resourceId: z.string().min(1).max(100),
    version: z.number().int().positive(),
    quote: phrase,
    readingText: z.string().trim().min(1).max(2000).optional(),
  audioScript: z.string().trim().min(1).max(2000).optional(),
  })
  .superRefine((question, context) => {
    const options = question.options.map(normalizeAnswer);
    const answers = question.answers.map(normalizeAnswer);
    const invalid = (message: string): void => context.addIssue({ code: "custom", message });
    if (new Set(options).size !== options.length || new Set(answers).size !== answers.length)
      invalid("选项或参考答案重复。");
    if (["单选", "多选", "判断"].includes(question.kind)) {
      if (options.length < 2 || answers.some((answer) => !options.includes(answer)))
        invalid("选项与答案不匹配。");
      if (question.kind !== "多选" && answers.length !== 1) invalid("本题只能有一个答案。");
      if (question.kind === "多选" && answers.length < 2) invalid("多选题须有多个答案。");
      if (
        question.kind === "判断" &&
        (options.length !== 2 || !options.includes("是") || !options.includes("否"))
      )
        invalid("判断题须使用是和否。");
    } else if (options.length) invalid("文字题不提供选项。");
  });
export type PracticeQuestion = z.infer<typeof practiceQuestionSchema>;
export function extractSpeakerScript(text: string): string | undefined {
  for (const line of text.split(/\n/u)) {
    const markers = [...line.matchAll(/(?:^|[\s。！？])((?:[A-Z][A-Za-z]{1,20}|[MW])):\s*/gu)];
    if (markers.length < 2) continue;
    const turns = markers.flatMap((marker, index) => {
      const start = (marker.index ?? 0) + marker[0].length;
      const end = markers[index + 1]?.index ?? line.length;
      let utterance = line.slice(start, end).trim();
      const trailingMatch = utterance.match(/\.\s+(?=[\p{Script=Han}])/u);
      const trailingChinese = trailingMatch?.index === undefined ? -1 : trailingMatch.index + 1;
      if (trailingChinese >= 0) utterance = utterance.slice(0, trailingChinese).trim();
      return utterance ? [`${marker[1]}: ${utterance}`] : [];
    });
    const script = turns.join("\n").trim();
    if (script.length >= 30 && script.length <= 2000) return script;
  }
  return undefined;
}
export function normalizeAnswer(text: string): string {
  return text.normalize("NFKC").trim();
}
export function gradeObjective(question: PracticeQuestion, response: string[]): boolean {
  if (question.kind === "简答") throw new Error("简答题需要按要点评分。");
  const answers = response.map(normalizeAnswer);
  const expected = question.answers.map(normalizeAnswer);
  if (question.kind === "填空") return answers.length === 1 && expected.includes(answers[0]!);
  return (
    answers.length === expected.length &&
    new Set(answers).size === answers.length &&
    answers.every((answer) => expected.includes(answer))
  );
}
export const practiceItemSchema = z.strictObject({
  id: z.string().uuid(),
  kind: z.enum(["单选", "多选", "判断", "填空", "简答"]),
  stem: phrase,
  options: z.array(phrase).max(8),
  topic: z.string().trim().min(1).max(90),
  resourceId: z.string().min(1).max(100),
  version: z.number().int().positive(),
  readingText: z.string().trim().min(1).max(2000).optional(),
  audioScript: z.string().trim().min(1).max(2000).optional(),
});
export type PracticeItem = z.infer<typeof practiceItemSchema>;
export interface PracticeGrade {
  correct: boolean;
  points: number;
  reason: string;
  evidence: string;
}
