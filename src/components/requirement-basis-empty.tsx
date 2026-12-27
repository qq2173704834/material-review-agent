"use client";

import { FileText } from "lucide-react";

import type { MaterialParseStatus } from "@/domain/review";
import type { ReactElement } from "react";
import {
  REQUIREMENT_MANUAL_EVENT,
  openSupplementSourcesEntry,
  unusableParseReason,
} from "@/lib/review-requirement-source";

interface RequirementBasisEmptyProps {
  parseStatus?: MaterialParseStatus;
  /** 是否说明照片规格自查的范围；在审查要求区展示一次即可。 */
  showScopeNote?: boolean;
}

/**
 * 0 份有效审查依据时的统一空态：不填入原始残片、不展示旧结论，
 * 只提供「补充通知」「手动填写」两个入口，并说明独立文件规格自查的边界。
 */
export function RequirementBasisEmpty({
  parseStatus,
  showScopeNote = false,
}: RequirementBasisEmptyProps): ReactElement {
  const focusClass =
    "inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  return (
    <div
      className="mt-5 rounded-xl border border-dashed border-border bg-muted/20 p-4"
      data-testid="requirement-basis-empty"
    >
      <div className="flex items-start gap-3">
        <FileText className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">还没有可用的检查要求</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {unusableParseReason(parseStatus)}待审材料只用于核验，不会自动成为检查要求或规则依据。
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 pl-[30px]">
        <button
          type="button"
          onClick={openSupplementSourcesEntry}
          className={`${focusClass} border border-border bg-card text-foreground hover:bg-muted`}
        >
          补充通知
        </button>
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(new CustomEvent(REQUIREMENT_MANUAL_EVENT, { detail: {} }))
          }
          className={`${focusClass} bg-primary text-primary-foreground hover:bg-primary/90`}
        >
          手动填写
        </button>
      </div>
      {showScopeNote ? (
        <p className="mt-3 pl-[30px] text-xs leading-5 text-muted-foreground">
          在补充有效通知或手填要求之前，仍可独立使用「报名照片规格自检」核对照片的格式、尺寸与文件大小；该自查只覆盖文件规格，不代表通知要求，也不会生成审查规则。
        </p>
      ) : null}
    </div>
  );
}
