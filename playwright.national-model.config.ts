import { defineConfig } from "@playwright/test";
const live = process.env.NATIONAL_EVAL_MODE === "live";
if (live && !["AI_BASE_URL", "AI_API_KEY", "AI_MODEL"].every((k) => process.env[k]?.trim()))
  throw Error("请先配置评测模型。");
const model = live
  ? {
      AI_MODEL: process.env.AI_MODEL!,
      AI_API_KEY: process.env.AI_API_KEY!,
      AI_BASE_URL: process.env.AI_BASE_URL!,
    }
  : {
      AI_MODEL: "controlled-model",
      AI_API_KEY: "synthetic-test-key",
      AI_BASE_URL: "http://127.0.0.1:3310",
    };
export default defineConfig({
  testDir: "./tests/national-model",
  testMatch: live ? "comparison.spec.ts" : ["controlled.spec.ts", "comparison.spec.ts"],
  timeout: live ? 3600000 : 60000,
  workers: 1,
  outputDir: "test-results/national-model",
  use: { baseURL: "http://127.0.0.1:3168" },
  webServer: [
    ...(live
      ? []
      : [
          {
            command: "node tests/mocks/model-server.mjs",
            url: "http://127.0.0.1:3310/health",
            reuseExistingServer: false,
          },
        ]),
    {
      command: "pnpm start --port 3168",
      url: "http://127.0.0.1:3168/api/health",
      reuseExistingServer: false,
      env: {
        ...model,
        AI_MODE: "live",
        AI_MAX_ATTEMPTS: "1",
        ...(live
          ? {}
          : {
              VISION_BASE_URL: model.AI_BASE_URL,
              VISION_MODEL: "controlled-vision",
              VISION_API_KEY: "synthetic-test-key",
            }),
        REVIEW_AUTH_MODE: "accounts",
        REVIEW_DATA_DIR: ".local-data/national-model-e2e",
        EXAM_SCHEDULER: "off",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
