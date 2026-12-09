import { expect, test } from "@playwright/test";

test("过旧 Chrome 显示可关闭的浏览器提示", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/85.0.4183.121 Safari/537.36",
  });
  const page = await context.newPage();
  try {
    await page.goto("/login");
    const notice = page.locator("#legacy-browser-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("当前浏览器版本较旧，部分功能可能无法使用");
    await notice.getByRole("button", { name: "关闭浏览器版本提示" }).click();
    await expect(notice).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("目标内 Chrome 不显示旧浏览器提示", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await expect(page.locator("#legacy-browser-notice")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
