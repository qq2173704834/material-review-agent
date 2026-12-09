import "server-only";

import { z } from "zod";
import { getAiMode, getModelConfiguration } from "@/lib/server/model-client";
import { retrievalMode } from "@/lib/server/knowledge-index";
import { visionAvailable } from "@/lib/server/vision";
import { modelBudgetStatus } from "@/lib/server/model-budget";

const runtimeEnvironmentSchema = z.object({
  AI_MODE: z.enum(["mock", "live"]).default("mock"),
});

export interface RuntimeStatus {
  mode: "mock" | "live" | "invalid";
  hasModelConfiguration: boolean;
  modelName: string | null;
  modelIntegration: "implemented";
  storage: "not_initialized" | "local_sqlite";
  retrieval: string;
  vision: "configured" | "not_configured";
  speech: "browser_native";
  budget: ReturnType<typeof modelBudgetStatus>;
}

/** 只返回白名单状态；此函数不连接模型，也不返回密钥或服务地址。 */
export function getRuntimeStatus(hasLocalStorage = false): RuntimeStatus {
  const validation = runtimeEnvironmentSchema.safeParse({ AI_MODE: process.env.AI_MODE });
  let hasModelConfiguration = false;
  let modelName: string | null = null;
  let mode: RuntimeStatus["mode"] = validation.success ? validation.data.AI_MODE : "invalid";
  let budget: RuntimeStatus["budget"] = {
    usedTokens: 0,
    limit: 0,
    percent: 0,
    exhausted: false,
  };
  try {
    modelName = getModelConfiguration().model;
    hasModelConfiguration = true;
  } catch {
    /* 只返回配置状态，不返回原始配置或密钥。 */
  }
  try {
    if (validation.success) mode = getAiMode();
    budget = modelBudgetStatus();
  } catch {
    mode = "invalid";
  }

  return {
    mode,
    hasModelConfiguration,
    modelName,
    modelIntegration: "implemented",
    storage: hasLocalStorage ? "local_sqlite" : "not_initialized",
    retrieval: retrievalMode(),
    vision: visionAvailable() ? "configured" : "not_configured",
    speech: "browser_native",
    budget,
  };
}
