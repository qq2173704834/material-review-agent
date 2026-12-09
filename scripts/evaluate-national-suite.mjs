import { spawnSync } from "node:child_process";

import { resolve } from "node:path";

const env = {
  ...process.env,
  AI_MODE: "mock",
  AI_API_KEY: "",
  EXAM_SCHEDULER: "off",
  NEXT_TELEMETRY_DISABLED: "1",
};
env.REVIEW_NEXT_DIST_DIR ||= ".next/national-eval";
env.NATIONAL_EVAL_MODE = "controlled";
env.REVIEW_DATA_DIR = resolve(".local-data/national-eval-build");
env.RAG_MODEL_DIR ||= resolve(".local-data/models/bge-small-zh-v1.5");
env.NATIONAL_EVAL_REPORT_PATH = "docs/national/review/B9/质量评测报告.md";
function run(args) {
  const child = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}
if (!process.argv.includes("--use-existing-build"))
  run(["node_modules/next/dist/bin/next", "build", "--webpack"]);
run(["scripts/evaluate-national.mjs", "--mock"]);
run(["scripts/evaluate-knowledge.mjs"]);
run([
  "node_modules/@playwright/test/cli.js",
  "test",
  "--config=playwright.platform.config.ts",
  "agent-evaluation.spec.ts",
  "national-quality.spec.ts",
  "judges.spec.ts",
]);
run([
  "node_modules/@playwright/test/cli.js",
  "test",
  "--config=playwright.national-model.config.ts",
]);
