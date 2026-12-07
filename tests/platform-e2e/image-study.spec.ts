import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createCanvas } from "@napi-rs/canvas";
test("拍题文字可编辑后再发送，图片不存盘，讲解进入本人的错题本", async ({ page }) => {
  await page.request.post("/api/auth/sample");
  await page.goto("/");
  await page.getByRole("button", { name: "问备考助手" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("拍题或语音输入", { exact: true }).click();
  const image = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="140"><rect width="100%" height="100%" fill="white"/><text x="20" y="90" font-size="60" fill="black">Study English today</text></svg>',
    ),
  )
    .png()
    .toBuffer();
  await dialog
    .locator('input[type="file"]')
    .setInputFiles({ name: "question.png", mimeType: "image/png", buffer: image });
  await expect(dialog.locator("textarea")).toHaveValue(/Study|English/i, { timeout: 50000 });
  await dialog.locator("textarea").fill("请讲解英语听力的练习方法");
  await dialog.getByRole("button", { name: "发送", exact: true }).click();
  await dialog.getByRole("button", { name: "将拍题讲解加入错题本" }).click();
  await expect(dialog.getByRole("button", { name: "已加入错题本" })).toBeVisible();
  expect(
    (await (await page.request.get("/api/practice")).json()).mistakes.some(
      (m: { topic: string }) => m.topic === "学生上传",
    ),
  ).toBeTruthy();
  const invalid = await page.request.post("/api/study-image", {
    multipart: {
      image: { name: "bad.png", mimeType: "image/png", buffer: Buffer.from(randomUUID()) },
    },
  });
  expect(invalid.status()).toBe(400);
  const canvas = createCanvas(900, 160);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 900, 160);
  ctx.fillStyle = "black";
  ctx.font = '64px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  ctx.fillText("大学英语听力练习", 30, 105);
  const chinese = await page.request.post("/api/study-image", {
    multipart: {
      image: { name: "中文.png", mimeType: "image/png", buffer: canvas.toBuffer("image/png") },
    },
  });
  expect((await chinese.json()).text.replace(/\s/g, "")).toContain("英语");
  const photo = await page.request.post("/api/study-image", {
    multipart: {
      purpose: "photo",
      requirements: "PNG，720x140，白底",
      image: { name: "photo.png", mimeType: "image/png", buffer: image },
    },
  });
  expect(
    (await photo.json()).checks.every((c: { verdict: string }) => c.verdict === "通过"),
  ).toBeTruthy();
});
