import { expect, test } from "@playwright/test";

test("BUG-078 新账号选择六级和天津后可完成首次设置并保存目标", async ({ page }) => {
  const username = `Bug078${Date.now()}`;
  const password = "Bug078-Onboarding-2026!";
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const location = message.location().url;
    if (location.endsWith("/favicon.ico")) return;
    consoleErrors.push(`${message.text()} @ ${location}`);
  });

  await page.goto("/register");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("昵称").fill("BUG-078合成账号");
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByLabel("确认新密码").fill(password);
  await page.getByRole("button", { name: "创建账号" }).click();
  await expect(page.getByRole("heading", { name: "保存你的账号恢复码" })).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page).toHaveURL(/\/welcome$/);

  const exam = page.getByLabel("考试");
  const region = page.getByLabel("地区");
  await exam.selectOption({ label: "大学英语六级" });
  await region.selectOption("天津");
  await expect(exam).toHaveValue("cet6");
  await expect(region).toHaveValue("天津");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("每周大约能学多久？")).toBeVisible();

  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("你最想先补哪一部分？")).toBeVisible();
  await page.getByLabel("听力", { exact: true }).check();
  await page.getByRole("button", { name: "生成我的备考计划" }).click();
  await expect(page).toHaveURL("/");

  const goalsResponse = await page.request.get("/api/goals");
  expect(goalsResponse.ok()).toBeTruthy();
  const { goals } = (await goalsResponse.json()) as {
    goals: Array<{ category: string; region: string; foundation: string }>;
  };
  expect(goals).toHaveLength(1);
  expect(goals[0]).toMatchObject({
    category: "cet6",
    region: "天津",
    foundation: "自评薄弱项：听力",
  });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
