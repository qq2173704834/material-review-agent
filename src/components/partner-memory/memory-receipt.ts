import type { Change, Memory } from "./memory-api";

export interface MemoryReceipt {
  /** 列表内 role=status 的完整文字回执，说明内容与适用范围。 */
  text: string;
  /** 仅在保存成功后指向变更项，用于置前与键盘焦点提示。 */
  changedId: string | null;
}

function scopeText(goalId: string | null): string {
  return goalId ? "仅当前目标有效" : "适用于全部目标";
}

/** 保存成功才生成回执；明确内容、范围与「保存≠外发授权」边界。 */
export function buildMemoryReceipt(
  change: Change,
  saved: Memory | null,
  partnerName: string,
): MemoryReceipt | null {
  const name = partnerName.trim() || "学习伙伴";
  if (change.method === "DELETE") {
    return {
      text: `已忘记这条偏好「${change.item.text}」，${scopeText(change.item.goalId)}，原始练习记录仍保留。`,
      changedId: null,
    };
  }
  if (!saved) return null;
  const scope = scopeText(saved.goalId);
  const text =
    change.method === "POST"
      ? `${name}记住了这条偏好「${saved.text}」，${scope}；保存不等于向助手发送，需要发给助手时请单独授权。`
      : `已更新这条记忆「${saved.text}」，${scope}；保存不等于向助手发送，需要发给助手时请单独授权。`;
  return { text, changedId: saved.id };
}
