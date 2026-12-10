import { expect, test } from "@playwright/test";
import sharp from "sharp";

const sentence =
  "Although many students believe that cramming the night before an exam is effective, research that has followed learners over several months suggests that spacing out practice leads to longer-lasting memory.";

test("长难句图片识别后可修改、选句并进入拆解播放", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/learn/sentence");
  await expect(page.getByRole("heading", { name: "长难句拆解" })).toBeVisible();

  const image = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="2200" height="240"><rect width="100%" height="100%" fill="white"/><text x="24" y="140" font-family="Arial" font-size="48" fill="black">Although many students believe that cramming the night before an exam is effective,</text></svg>`,
    ),
  )
    .png()
    .toBuffer();
  await page.locator("#sentence-image").setInputFiles({
    name: "original-sentence.png",
    mimeType: "image/png",
    buffer: image,
  });

  const recognized = page.getByLabel("识别文字（可修改）");
  await expect(recognized).toBeVisible({ timeout: 50_000 });
  await expect(recognized).toHaveValue(/\w/u);
  await recognized.fill(sentence);
  await page.getByRole("button", { name: "使用这句" }).click();
  await expect(page.getByLabel("输入一个英文长句")).toHaveValue(sentence);
  await page.getByRole("button", { name: "开始拆解" }).click();
  await expect(page.getByRole("heading", { name: /第 1 步/ })).toBeVisible();
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByRole("heading", { name: /第 2 步/ })).toBeVisible();
  await page.screenshot({
    path: "docs/national/review/B10/nat26-sentence-image.png",
    fullPage: true,
  });
});
