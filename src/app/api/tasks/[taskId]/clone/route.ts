import { requestIdentity } from "@/lib/server/access-config";
import { NextResponse } from "next/server";

import { reviewTaskIdSchema } from "@/domain/review-task";
import { getReviewStore } from "@/lib/server/review-store";
import { isUsableRequirementSource } from "@/lib/review-requirement-source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ taskId: string }>;
}

export async function POST(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { taskId } = await context.params;
  if (!reviewTaskIdSchema.safeParse(taskId).success) {
    return NextResponse.json({ error: "任务编号无效。" }, { status: 400 });
  }

  try {
    const store = getReviewStore();
    const sourceTask = store.getTask(taskId);
    if (!sourceTask) return NextResponse.json({ error: "没有找到该任务。" }, { status: 404 });
    // 克隆只复用已确认可用的检查要求；部分/失败解析的识别结果不会被当作要求带入副本。
    const noticeUsable = isUsableRequirementSource(sourceTask.noticeSource);
    const clone = store.createTask({
      ownerId: requestIdentity(_request),
      name: `${sourceTask.name}（副本）`.slice(0, 120),
      description: sourceTask.description,
      background: sourceTask.background,
      noticeText: noticeUsable ? sourceTask.noticeSource.originalText : "",
      sourceParseStatus: noticeUsable ? "text_extracted" : "failed",
      sourceSegments: noticeUsable
        ? sourceTask.noticeSource.segments.map((segment) => ({
            paragraphIndex: segment.paragraphIndex,
            text: segment.text,
            startOffset: segment.startOffset,
            endOffset: segment.endOffset,
            location: segment.location,
          }))
        : [],
    });
    return NextResponse.json(
      { task: clone },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "任务复制失败，请稍后重试。" }, { status: 500 });
  }
}
