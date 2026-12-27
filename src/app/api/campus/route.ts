import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { sessionAccount } from "@/lib/server/account-auth";
import { readSmallJson } from "@/lib/server/request-json";
import { campusState, campusNotices, mutateCampus } from "@/lib/server/campus-store";
import { ALL_CAMPUS_SOURCES } from "@/domain/campus-schools";
import { collectCampusSource } from "@/lib/server/campus-collector";
export const runtime = "nodejs";
export async function GET(request: Request): Promise<Response> {
  const user = sessionAccount(request);
  if (!user) return NextResponse.json({ error: "请登录。" }, { status: 401 });
  const state = campusState(user.id);
  let refreshError: string | null = null;
  const refresh = new URL(request.url).searchParams.get("refreshSources") === "1";
  if (refresh) {
    const sources = ALL_CAMPUS_SOURCES.filter(
      (source) => source.schoolId === state.preferences.schoolId,
    );
    if (sources.length) {
      const failures: string[] = [];
      let succeeded = false;
      for (const source of sources) {
        try {
          await collectCampusSource(source.id);
          succeeded = true;
        } catch {
          failures.push(source.department);
        }
      }
      if (!succeeded) refreshError = "暂时无法更新，已保留上次缓存。";
      else if (failures.length)
        refreshError = `部分来源暂时无法更新（${failures.join("、")}），已保留缓存。`;
    }
  }
  const notices = campusNotices(state.preferences.schoolId);
  const updatedAt = notices.reduce((latest, notice) => {
    const value = safeDate(notice.updatedAt);
    return value > latest ? value : latest;
  }, "");
  return NextResponse.json(
    { state, notices, refreshError, updatedAt },
    { headers: { "Cache-Control": "no-store" } },
  );
}
function safeDate(value: string): string {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : "";
}
export async function POST(request: Request): Promise<Response> {
  const user = sessionAccount(request);
  if (!user) return NextResponse.json({ error: "请登录。" }, { status: 401 });
  try {
    const state = mutateCampus(user.id, await readSmallJson(request, 200000));
    return NextResponse.json({ state, notices: campusNotices(state.preferences.schoolId) });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof ZodError
            ? "请核对必填项、日期及时间顺序。"
            : error instanceof Error
              ? error.message
              : "保存失败。",
      },
      { status: 400 },
    );
  }
}
