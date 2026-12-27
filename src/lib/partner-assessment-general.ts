/**
 * 通用快速摸底（非六级考试目标）的共享类型与文案。
 * 只做 3 道可客观判定的短样本，结果不保存、不推总分、不冒充正式练习。
 */

export const GENERAL_ASSESSMENT_MODE = "quick_general_sample_v1" as const;
export const GENERAL_ASSESSMENT_QUESTION_COUNT = 3;
export const GENERAL_ASSESSMENT_SAMPLE_LABEL = "通用快速摸底 · 本次小样本";
export const GENERAL_ASSESSMENT_MOCK_LABEL = "通用快速摸底 · 本地合成示例题（演示模式）";
export const GENERAL_ASSESSMENT_DISCLAIMER =
  "快速摸底按当前目标的科目、阶段与基础取 3 道客观短题，只反映本次小样本作答，不推算总分或考试分数，也不是正式练习，不会写入练习记录。";

export type GeneralAssessmentIssue = "missing_subject" | "no_source" | "model_failed";

export interface GeneralAssessmentGoalContext {
  goalId: string;
  goalTitle: string;
  subject: string;
  studyStage: string;
  foundation: string;
  progress: string;
}

export interface GeneralAssessmentQuestion {
  id: string;
  number: number;
  kind: "单选" | "多选" | "判断" | "填空";
  stem: string;
  options: string[];
  topic: string;
}

export interface GeneralQuestionResult {
  questionId: string;
  questionNumber: number;
  kind: GeneralAssessmentQuestion["kind"];
  stem: string;
  options: string[];
  topic: string;
  response: string[];
  correct: boolean;
  answered: boolean;
  correctAnswers: string[];
  explanation: string;
}

export interface GeneralAssessmentResult {
  goalId: string;
  mode: "mock" | "live";
  sampleLabel: string;
  submittedAt: string;
  persisted: false;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  unansweredNumbers: number[];
  goal: GeneralAssessmentGoalContext;
  questionResults: GeneralQuestionResult[];
  nextStep: string;
}

export interface GeneralAssessmentError {
  code: GeneralAssessmentIssue | "session_expired" | "error";
  message: string;
  suggestedSubjects?: string[];
  retryable?: boolean;
}

export function generalAssessmentNextStep(input: {
  answeredCount: number;
  correctCount: number;
  totalQuestions: number;
  subject: string;
}): string {
  const wrong = input.answeredCount - input.correctCount;
  const unanswered = input.totalQuestions - input.answeredCount;
  if (input.answeredCount === 0) {
    return "本次没有作答，不能据此判断掌握情况。先看逐题解析，再回到目标资料复习后重新开始一次快速摸底。";
  }
  if (wrong === 0 && unanswered === 0) {
    return `本次 ${input.totalQuestions} 题全部答对。可以前往正式练习继续巩固「${input.subject}」；这只是一次小样本，不代表考试结果。`;
  }
  const parts = [`本次答对 ${input.correctCount} / ${input.totalQuestions} 题`];
  if (wrong > 0) parts.push(`答错 ${wrong} 题`);
  if (unanswered > 0) parts.push(`未作答 ${unanswered} 题`);
  return `${parts.join("，")}。建议先回看逐题解析和对应资料原文，再前往正式练习巩固；本次结果仅作小样本参考。`;
}
