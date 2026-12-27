import type { PartnerJourney, PartnerMilestone, PartnerNextTask } from "@/lib/partner-timeline";
import type { AssessmentResult } from "@/lib/partner-assessment-types";

/** 本页四个一级标签；标签文案与原型一致，顺序固定。 */
export const PARTNER_TABS = [
  { id: "home", label: "伙伴主页" },
  { id: "portrait", label: "学习画像" },
  { id: "memory", label: "记忆海湾" },
  { id: "log", label: "成长日志" },
] as const;

export type PartnerTabId = (typeof PARTNER_TABS)[number]["id"];
export type PartnerTone = "温暖陪伴" | "专业导师" | "简洁高效";

export const PARTNER_TONES: readonly PartnerTone[] = ["温暖陪伴", "专业导师", "简洁高效"];
export const DEFAULT_PARTNER_NAME = "小鲸鱼";
export const PARTNER_NAME_MAX_CHARS = 8;
export const PARTNER_SHANGHAI_OFFSET_MS = 8 * 3600_000;

/** 项目时区（Asia/Shanghai）下的小时，避免服务端与浏览器本地时区不一致。 */
export function partnerShanghaiHour(nowMs: number): number {
  if (!Number.isFinite(nowMs) || nowMs <= 0) return 12;
  return new Date(nowMs + PARTNER_SHANGHAI_OFFSET_MS).getUTCHours();
}

export function partnerTimeGreeting(nowMs: number): string {
  const hour = partnerShanghaiHour(nowMs);
  if (hour >= 5 && hour < 11) return "早上好";
  if (hour >= 11 && hour < 14) return "中午好";
  if (hour >= 14 && hour < 18) return "下午好";
  return "晚上好";
}

/** 语气只影响本次会话内的问候与陪伴文案，不改变已有 AI 助手行为。 */
export function partnerGreeting(
  nowMs: number,
  partnerName: string,
  tone: PartnerTone,
  hasFollowup: boolean,
): string {
  const greeting = partnerTimeGreeting(nowMs);
  const tail = hasFollowup
    ? {
        温暖陪伴: "我们一起复习上次做错的题吧。",
        专业导师: "先回想上次的解题思路，再试一次。",
        简洁高效: "今天先复习一道错题。",
      }[tone]
    : {
        温暖陪伴: "今天想从哪里开始？我陪你一起看看。",
        专业导师: "可以先做一次快速摸底，或回看已交卷的练习记录。",
        简洁高效: "选一项，马上开始。",
      }[tone];
  return `${greeting}，我是${partnerName}！${tail}`;
}

export interface PartnerNameValidation {
  valid: boolean;
  value: string;
  error: string | null;
}

/** 伙伴名字限 1–8 个字符（按 Unicode 码点计数）。 */
export function validatePartnerName(raw: string): PartnerNameValidation {
  const value = Array.from(raw)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127;
    })
    .join("")
    .trim();
  const chars = Array.from(value);
  if (chars.length === 0)
    return { valid: false, value: "", error: "请输入 1–8 个字符的伙伴名字。" };
  if (chars.length > PARTNER_NAME_MAX_CHARS)
    return { valid: false, value: "", error: "伙伴名字最多 8 个字符。" };
  return { valid: true, value, error: null };
}

/**
 * 只有服务端校验过的本人 /practice 换题链接才允许点击；
 * 拒绝外部域名、协议相对链接、javascript: 以及不属于当前目标的链接。
 */
export function isSafePartnerHref(href: string | null, goalId: string): boolean {
  if (!href || !goalId || !href.startsWith("/practice?")) return false;
  if (/[\\\s]/.test(href) || href.includes("//")) return false;
  try {
    const parsed = new URL(href, "http://partner.local");
    if (parsed.origin !== "http://partner.local" || parsed.pathname !== "/practice") return false;
    if (parsed.searchParams.get("goal") !== goalId) return false;
    const retry = parsed.searchParams.get("retry");
    return !!retry && /^[A-Za-z0-9_-]{6,100}$/.test(retry);
  } catch {
    return false;
  }
}

export function partnerIsSyntheticTitle(title: string): boolean {
  return title.startsWith("合成示例 ·");
}

/**
 * 伙伴主页唯一主行动：只有服务端校验过的换题链接才给「再练一道」；
 * 有跟进但缺链接时只给「查看依据」；无跟进时六级摸底、其他目标看画像。
 */
export type PartnerHomeAction =
  | { kind: "retry"; label: "再练一道"; href: string }
  | { kind: "basis"; label: "查看依据" }
  | { kind: "assessment"; label: "开始摸底" }
  | { kind: "portrait"; label: "查看画像" };

export function resolvePartnerHomeAction(
  next: PartnerNextTask | null,
  isSafeHref: boolean,
  isCet6: boolean,
): PartnerHomeAction {
  if (next) {
    return isSafeHref && next.href
      ? { kind: "retry", label: "再练一道", href: next.href }
      : { kind: "basis", label: "查看依据" };
  }
  return isCet6
    ? { kind: "assessment", label: "开始摸底" }
    : { kind: "portrait", label: "查看画像" };
}

/** 仅真实已交卷批次可作为「最近一次练习」展示；合成示例与无提交不计入。 */
export function partnerLatestRealMilestone(
  milestones: readonly PartnerMilestone[],
  totalSubmittedAnswers: number,
): PartnerMilestone | null {
  if (!Number.isFinite(totalSubmittedAnswers) || totalSubmittedAnswers <= 0) return null;
  return milestones.find((milestone) => !partnerIsSyntheticTitle(milestone.title)) ?? null;
}

export function partnerPercent(correct: number, count: number): number | null {
  if (!Number.isFinite(correct) || !Number.isFinite(count) || count <= 0) return null;
  return Math.round((correct / count) * 100);
}

/** 组件槽契约：由 A 最终在 client 组合层导入 C4 / P1 的真实组件，本轮不实现也不跨目录引用。 */
export interface PartnerHarborSlotProps {
  partnerName: string;
  onTalk: () => void;
  onSettings: () => void;
  onMemory: () => void;
}

export interface MemoryBaySlotProps {
  goalId: string;
  partnerName: string;
}

export interface PartnerHubProps {
  journey: PartnerJourney;
  /** 稳定登录账户标识；切换账户时卸载记忆海湾，防止沿用旧学生列表。 */
  accountKey?: string;
  goalId: string;
  goalTitle: string;
  goalEdition: string;
  isCet6: boolean;
  nowMs: number;
  topicProgress: Array<{ topic: string; correct: number; count: number }>;
  totalSubmittedAnswers: number;
}

export interface PartnerAssessmentSummary {
  result: AssessmentResult;
  goalId: string;
}
