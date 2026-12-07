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
export interface PracticeItem extends Omit<PracticeQuestion, "answers" | "explanation" | "quote"> {
  id: string;
}
export interface PracticeGrade {
  correct: boolean;
  points: number;
  reason: string;
  evidence: string;
}
