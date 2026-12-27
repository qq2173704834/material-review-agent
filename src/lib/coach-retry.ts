/**
 * 错题换题验证的共享类型与纯函数。
 * 只放客户端与服务端都可使用的内容，不读取会话或数据库。
 */
export interface CoachRetryTarget {
  goalId: string;
  /** 原错题题号（practice_sessions.questions[].id，与错题本 mistake.id 精确相等）。 */
  factId: string;
  resourceId: string;
  topic: string;
  resourceTitle: string;
  /** 只含目标 ID 与错题 ID 的只读确认页地址，不携带题干、作答或答案。 */
  href: string;
}

/** 只携带目标与错题标识；由页面服务端重新校验归属、状态与资料。 */
export function buildCoachRetryHref(goalId: string, factId: string): string {
  return "/practice?" + new URLSearchParams({ goal: goalId, retry: factId }).toString();
}

/**
 * 比较题干是否重复时使用：统一全半角并去掉所有空白差异。
 * 用于 retry 分支排除原题及同批候选中的重复题干。
 */
export function normalizeRetryStem(stem: string): string {
  return stem.normalize("NFKC").replace(/[\s\u200b-\u200d\ufeff]+/gu, "");
}
