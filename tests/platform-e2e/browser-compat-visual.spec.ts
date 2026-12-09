import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

test("NAT-27 六个页面桌面与手机截图", async ({ page }) => {
  const output = resolve("docs/national/review/B1b");
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /登录/u })).toBeVisible();

  const sample = await page.request.post("/api/auth/sample");
  expect(sample.ok()).toBeTruthy();

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto("/login");
    await page.screenshot({ path: resolve(output, `login-${width}.png`), fullPage: true });

    for (const [name, route] of [
      ["home", "/"],
      ["exams", "/exams"],
      ["learn", "/learn"],
      ["judges", "/about/judges"],
    ] as const) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: resolve(output, `${name}-${width}.png`), fullPage: true });
      if (name === "home") {
        await page.getByRole("button", { name: "打开考试学习AI助手" }).click();
        await expect(page.getByRole("dialog", { name: "考试学习AI助手" })).toBeVisible();
        await page.screenshot({
          path: resolve(output, `assistant-${width}.png`),
          fullPage: true,
        });
      }
    }
  }
});
