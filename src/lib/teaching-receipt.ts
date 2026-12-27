import { z } from "zod";

export type TeachingAction = "coach" | "sentence";

export const teachingReceiptSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("local"),
    requests: z.literal(0),
    reason: z.enum([
      "permission",
      "disabled",
      "consent",
      "mode",
      "limit",
      "unavailable",
      "privacy",
      "cancelled",
    ]),
  }),
  z.strictObject({
    state: z.literal("rejected"),
    requests: z.literal(1),
    reason: z.enum(["permission", "disabled", "timeout", "invalid", "cancelled", "unavailable"]),
    responded: z.boolean(),
  }),
  z.strictObject({ state: z.literal("adopted"), requests: z.literal(1) }),
]);
export type TeachingReceipt = z.infer<typeof teachingReceiptSchema>;

export function consentHeaders(action: TeachingAction, confirmed: boolean): Record<string, string> {
  return confirmed ? { "X-Teaching-Consent": action + "-once" } : {};
}

export function receiptText(receipt: TeachingReceipt): string {
  if (receipt.state === "adopted") return "已外发 · AI 结果已核验并采纳";
  if (receipt.state === "rejected") {
    const detail = {
      permission: "无法复核权限",
      disabled: "外部处理已关闭",
      timeout: "响应超时",
      invalid: "结果未通过核验",
      cancelled: "已取消",
      unavailable: "未取得可用结果",
    };
    return (receipt.responded ? "已外发" : "已尝试外发") + " · 未采纳 · " + detail[receipt.reason];
  }
  return (
    "仅本地 · " +
    {
      permission: "无法确认授权，请在学习页核对并保存 AI 设置",
      disabled: "外部处理已关闭",
      consent: "未授权本次外发",
      mode: "模拟模式或额度不足",
      limit: "暂时达到使用上限",
      unavailable: "服务暂不可用",
      privacy: "内容可能包含隐私信息",
      cancelled: "已取消",
    }[receipt.reason]
  );
}
