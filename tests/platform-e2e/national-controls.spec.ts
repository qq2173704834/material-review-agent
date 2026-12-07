import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

for (const width of [390, 1440]) {
  test(`筛选抽屉、空结果与月份键盘操作 ${width}px`, async ({ page }) => {
    const folder = "test-results/national-controls";
    await mkdir(folder, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    await page.screenshot({ path: `${folder}/login-${width}.png` });
    expect((await page.request.post("/api/auth/sample")).ok()).toBeTruthy();
    await page.goto("/learn");
    const trigger = page.getByRole("button", { name: "更多筛选" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "更多筛选" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("只看收藏").check();
    await page.screenshot({ path: `${folder}/filters-${width}.png` });
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.getByRole("button", { name: "查找资料" }).click();
    await expect(page.getByRole("link", { name: "移除只看收藏筛选" })).toBeVisible();
    await page.goto("/learn?q=national-no-result-synthetic");
    await expect(page.locator(".whale-empty")).toContainText("暂时没有匹配资料");
    await page.locator(".whale-empty").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${folder}/empty-${width}.png` });
    await page.goto("/me/schedule");
    await page.getByRole("button", { name: "切换日历" }).click();
    await page.getByRole("button", { name: "选择月份" }).click();
    const months = page.getByRole("dialog", { name: "选择月份" });
    const january = months.getByRole("button", { name: /^\d{4}-01$/ });
    const value = await january.getAttribute("aria-label");
    await january.click();
    await expect(page.locator('input[type="month"]')).toHaveValue(value!);
    await expect(months).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
