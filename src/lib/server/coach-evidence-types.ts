import { z } from "zod";

/**
 * 协作接口 v1 的 Fact：只承载原始错题记录内可回查的字段。
 * id 为题号（practice_sessions.questions[].id），quote 缺失时为 null，不补造。
 */
export interface Fact {
  id: string;
  stem: string;
  response: string;
  correct: string;
  quote: string | null;
}

/** 协作接口 v1 的 Advice：rule 为纯规则观察，model 为通过校验的进一步分析。 */
export interface Advice {
  title: string;
  detail: string;
  facts: Fact[];
  retryHref: string | null;
  source: "rule" | "model";
}

export const COACH_MAX_FACTS = 2;
export const COACH_QUOTE_MAX_CHARS = 240;
export const COACH_TITLE_MAX_CHARS = 60;
export const COACH_DETAIL_MAX_CHARS = 400;

export const coachFactSchema = z.strictObject({
  id: z.string().trim().min(1).max(100),
  stem: z.string().trim().min(1).max(600),
  response: z.string().trim().min(1).max(600),
  correct: z.string().trim().min(1).max(600),
  quote: z.string().max(COACH_QUOTE_MAX_CHARS).nullable(),
});

export const coachAdviceSchema = z.strictObject({
  title: z.string().trim().min(1).max(COACH_TITLE_MAX_CHARS),
  detail: z.string().trim().min(1).max(COACH_DETAIL_MAX_CHARS),
  facts: z.array(coachFactSchema).min(1).max(COACH_MAX_FACTS),
  retryHref: z.string().max(500).nullable(),
  source: z.enum(["rule", "model"]),
});
