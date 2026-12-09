import { platformDb } from "@/lib/server/platform-db";
import { isLegacyTestMode } from "@/lib/server/access-config";
import { NextResponse } from "next/server";

import { getRuntimeStatus } from "@/lib/server/runtime-status";
import { getReviewStore } from "@/lib/server/review-store";
import { retrievalMode } from "@/lib/server/knowledge-index";
import { visionAvailable } from "@/lib/server/vision";
import { modelBudgetStatus } from "@/lib/server/model-budget";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  if (!isLegacyTestMode()) {
    try {
      platformDb().prepare("SELECT 1 FROM accounts LIMIT 1").all();
      getReviewStore().isReady();
      const database = platformDb();
      const retrievalIndex = database
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='knowledge_chunks'")
        .get()
        ? "ready"
        : "not_initialized";
      const budget = modelBudgetStatus();
      return NextResponse.json(
        {
          status: "ok",
          application: "material-review-agent",
          checks: {
            database: "ok",
            reviewStore: "ok",
            retrieval: retrievalMode(),
            retrievalIndex,
            vision: visionAvailable() ? "configured" : "not_configured",
            speech: "browser_native",
            modelBudget: budget,
          },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return NextResponse.json(
        { status: "unavailable", application: "material-review-agent" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  getReviewStore().listTasks();
  const runtimeStatus = getRuntimeStatus(true);
  const isConfiguredCorrectly = runtimeStatus.mode !== "invalid";

  return NextResponse.json(
    {
      status: isConfiguredCorrectly ? "ok" : "configuration_error",
      application: "material-review-agent",
      runtime: runtimeStatus,
    },
    { status: isConfiguredCorrectly ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
