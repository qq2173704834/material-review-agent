import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

test("错题可本机语义检索；模型交付需登录，复习节奏按自评更新", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(180000);
  const credentials = {
    username: `local_search_${randomUUID().slice(0, 8)}`,
    password: "Local-search-2026!",
  };
  expect((await request.post("/api/auth/register", { data: credentials })).status()).toBe(201);
  await request.post("/api/auth/login", { data: credentials });
  const goalResponse = await request.post("/api/goals", {
    data: { goal: { category: "cet6", region: "全国", minutesPerDay: 45 } },
  });
  const { goal } = await goalResponse.json();
  const sessionResponse = await request.post("/api/practice?action=start", {
    data: { goalId: goal.id, count: 5, topic: "听力转折" },
  });
  const session = await sessionResponse.json();
  expect(session.items.length).toBeGreaterThan(0);
  await request.post("/api/practice?action=submit", {
    data: { id: session.id, responses: session.items.map(() => ["合成错误答案"]) },
  });
  const history = await (await request.get("/api/practice?goal=" + goal.id)).json();
  const mistake = history.mistakes[0];
  expect(mistake).toBeTruthy();
  expect(mistake.intervalDays).toBe(1);
  expect(mistake.nextReviewAt).toBeGreaterThan(mistake.submittedAt);

  await page.context().addCookies((await request.storageState()).cookies);
  const diagnostics: string[] = [];
  const externalOrigins = new Set<string>();
  const siteOrigin = new URL(baseURL ?? "http://127.0.0.1:3130").origin;
  page.on("request", (requestEvent) => {
    const url = new URL(requestEvent.url());
    if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== siteOrigin)
      externalOrigins.add(url.origin);
  });
  page.on("console", (message) => {
    if (message.type() === "error") diagnostics.push(message.text());
  });
  page.on("requestfailed", (requestEvent) => {
    if (requestEvent.url().includes("embedding-model"))
      diagnostics.push(`${requestEvent.url()} ${requestEvent.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (response.url().includes("embedding-model") && !response.ok())
      diagnostics.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(`/practice?goal=${goal.id}`);
  await expect(page.getByText("启用本机语义搜索（约 47 MB）")).toBeVisible();
  const anonymousModel = await page
    .context()
    .request.get(
      "/api/embedding-model/Xenova/bge-small-zh-v1.5/resolve/75c43b069aac4d136ba6bc1122f995fedcfd2781/config.json",
      { headers: { Cookie: "" } },
    );
  expect(anonymousModel.status()).toBe(401);
  const authenticatedModel = await request.get(
    "/api/embedding-model/Xenova/bge-small-zh-v1.5/resolve/75c43b069aac4d136ba6bc1122f995fedcfd2781/config.json",
  );
  expect(authenticatedModel.status()).toBe(200);

  await page.getByRole("button", { name: /启用本机语义搜索/ }).click();
  const searchStatus = page.getByTestId("mistake-search-status");
  await expect(searchStatus).toContainText(/模型已准备|模型无法加载/, {
    timeout: 60000,
  });
  expect(await searchStatus.innerText(), diagnostics.join("\n")).toBe(
    "模型已准备，本机语义搜索已启用",
  );
  await page.getByLabel("搜索错题").fill("听力转折之后的决定");
  await expect(page.getByText(/本机语义搜索 · 内容未发送到服务器/)).toBeVisible({ timeout: 60000 });
  expect([...externalOrigins], "端侧搜索只能请求本站域名").toEqual([]);
  const screenshots = resolve("docs/national/review/B8");
  await mkdir(screenshots, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: resolve(screenshots, "mistake-search-1440.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: resolve(screenshots, "mistake-search-390.png"), fullPage: true });

  const correct = await request.post("/api/practice?action=review", {
    data: { id: mistake.id, correct: true },
  });
  expect(correct.ok()).toBeTruthy();
  const afterCorrect = await (await request.get("/api/practice?goal=" + goal.id)).json();
  expect(
    afterCorrect.mistakes.find((item: { id: string }) => item.id === mistake.id).intervalDays,
  ).toBe(2);
  await request.post("/api/practice?action=review", { data: { id: mistake.id, correct: false } });
  const afterWrong = await (await request.get("/api/practice?goal=" + goal.id)).json();
  expect(
    afterWrong.mistakes.find((item: { id: string }) => item.id === mistake.id).intervalDays,
  ).toBe(1);
});
