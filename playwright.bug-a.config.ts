import { defineConfig } from "@playwright/test";

/** BugFix A 专用验证配置：只跑 bug-a-* 用例，连接隔离副本 3311 端口。 */
export default defineConfig({
  testDir: "./tests/platform-e2e",
  testMatch: /bug-a-.*\.spec\.ts/u,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BUG_A_BASE_URL ?? "http://127.0.0.1:3311",
    headless: true,
    trace: "off",
    screenshot: "only-on-failure",
    locale: "zh-CN",
  },
});
