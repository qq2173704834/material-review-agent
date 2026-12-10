import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PUBLIC_BASE_URL?.trim();
if (!baseURL) throw new Error("请设置 PUBLIC_BASE_URL，例如 https://example.com。");

const username = process.env.PUBLIC_HTTP_USERNAME;
const password = process.env.PUBLIC_HTTP_PASSWORD;
if ((username && !password) || (!username && password))
  throw new Error("入口验证需同时设置 PUBLIC_HTTP_USERNAME 和 PUBLIC_HTTP_PASSWORD。");

export default defineConfig({
  testDir: "./tests/public-smoke",
  outputDir: "test-results/public-smoke",
  workers: 1,
  timeout: 180_000,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    httpCredentials: username && password ? { username, password } : undefined,
    trace: "retain-on-failure",
  },
});
