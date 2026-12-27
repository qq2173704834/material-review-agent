import type { MaterialParseStatus, RequirementSourceVersion } from "@/domain/review";

/**
 * 任务专属判断：只有完整读取（text_extracted）的来源文本，或用户明确手填/确认的文本，
 * 才能作为检查要求与规则依据；部分解析、失败解析的原文只是“识别结果”，不是要求。
 */
export const REQUIREMENT_MANUAL_EVENT = "task-requirement:manual";
export const REQUIREMENT_ADOPT_EVENT = "task-requirement:adopt";

export const MANUAL_REQUIREMENT_LOCATION = "手动填写";
export const CONFIRMED_RECOGNITION_LOCATION = "人工确认识别结果";

export type RequirementSourceLike = Pick<RequirementSourceVersion, "parseStatus">;

export function isUsableRequirementSource(source: RequirementSourceLike | null | undefined): boolean {
  return source?.parseStatus === "text_extracted";
}

export function usableRequirementSources<T extends RequirementSourceLike>(
  sources: readonly T[],
): T[] {
  return sources.filter(isUsableRequirementSource);
}

export function unusableParseReason(status: MaterialParseStatus | undefined): string {
  switch (status) {
    case "partial":
      return "文件只识别出部分内容，识别结果还需要人工核对。";
    case "failed":
      return "文件未能完整识别，尚不能作为检查要求。";
    case "ocr_required":
      return "文件需要文字识别，尚未得到可确认的要求。";
    default:
      return "当前通知来源还没有可确认的要求。";
  }
}

/** 打开“补充要求 / 来源附件”折叠区并把焦点移到上传入口。 */
export function openSupplementSourcesEntry(): void {
  const panel = document.getElementById("supplement-sources");
  if (panel instanceof HTMLDetailsElement) panel.open = true;
  panel?.scrollIntoView({ behavior: "smooth", block: "center" });
  window.setTimeout(() => {
    const target = panel?.querySelector<HTMLElement>("input, button, summary");
    target?.focus({ preventScroll: true });
  }, 80);
}
