import { expect, test } from "@playwright/test";

test("bug-a-02 favicon.ico 返回真实多尺寸透明 ICO 且浏览器可识别", async ({ request, page }) => {
  const response = await request.get("/favicon.ico");
  expect(response.status()).toBe(200);
  const contentType = response.headers()["content-type"] ?? "";
  expect(contentType).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)/u);
  const body = await response.body();
  expect(body.length).toBeGreaterThan(600);
  // ICO 头：保留位 0、类型 1(ICO)、图像数量
  expect(body.readUInt16LE(0)).toBe(0);
  expect(body.readUInt16LE(2)).toBe(1);
  const count = body.readUInt16LE(4);
  expect(count).toBeGreaterThanOrEqual(2);
  const sizes = new Set<number>();
  for (let index = 0; index < count; index += 1) {
    const base = 6 + index * 16;
    sizes.add(body.readUInt8(base));
    const size = body.readUInt32LE(base + 8);
    const offset = body.readUInt32LE(base + 12);
    expect(size).toBeGreaterThan(50);
    expect(offset + size).toBeLessThanOrEqual(body.length);
    // PNG 签名，说明每个尺寸都是有效图片而不是空响应
    expect(body.subarray(offset, offset + 4).toString("hex")).toBe("89504e47");
  }
  expect(sizes.has(16)).toBe(true);
  expect(sizes.has(32)).toBe(true);
  // 透明：PNG IHDR 颜色类型应为 6（RGBA）
  const firstOffset = body.readUInt32LE(6 + 12);
  const colorType = body.readUInt8(firstOffset + 25);
  expect(colorType).toBe(6);

  await page.goto("/login", { waitUntil: "domcontentloaded" });
  const iconLink = page.locator('link[rel~="icon"]');
  await expect(iconLink).toHaveCount(1);
  expect(await iconLink.getAttribute("href")).toContain("/favicon.ico");
  const browserResponse = await page.request.get("/favicon.ico");
  expect(browserResponse.status()).toBe(200);
  expect((await browserResponse.body()).length).toBe(body.length);
});
