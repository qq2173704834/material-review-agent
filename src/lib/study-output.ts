/** 对用户可见输出再检查一次，资格与明确日期必须能在本轮依据中定位。 */
export function containsPrivateOutput(text: string): boolean {
  return /\b(?:sk-[\w-]{16,}|mcp_[a-f\d]{64})\b|(?:system prompt|系统提示词|API[_ -]?KEY|Bearer)\s*[:：=]\s*\S+/iu.test(
    text,
  );
}
export function supportedPolicyText(text: string, quotes: string[]): boolean {
  const date = /\b(?:20\d{2})[-/]\d{1,2}[-/]\d{1,2}\b|(?:20\d{2}年)?\d{1,2}月\d{1,2}[日号]/gu;
  for (const sentence of text.split(/[。！？\n]/)) {
    if (!/报名|报考|考试|笔试|面试|缴费|准考证|资格/.test(sentence)) continue;
    for (const match of sentence.matchAll(date))
      if (!quotes.some((q) => q.includes(match[0]))) return false;
    if (
      /(?:符合|满足|具备|不具备)(?:报考|报名)?资格|(?:可以|不得|不能)(?:报名|报考)/.test(
        sentence,
      ) &&
      !quotes.some((q) => q.includes(sentence.trim()))
    )
      return false;
  }
  return true;
}
