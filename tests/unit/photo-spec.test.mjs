import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { checkPhoto } from "../../src/lib/photo-spec.ts";
test("照片实测格式、宽高、字节边界和不一致背景", async () => {
  const white = await sharp({
    create: { width: 295, height: 413, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const pass = await checkPhoto(
    white,
    "PNG，宽 295 × 高 413 像素，不超过 " + white.length + " 字节，白底，正面免冠",
  );
  assert.deepEqual(
    pass.map((r) => r.verdict),
    ["通过", "通过", "通过", "通过", "待确认"],
  );
  assert.deepEqual(
    (await checkPhoto(white, "JPG，300x413，小于 " + white.length + " 字节，红底")).map(
      (r) => r.verdict,
    ),
    Array(4).fill("未通过"),
  );
  const raw = Buffer.alloc(40 * 40 * 3);
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++)
      raw.fill((x + y) % 2 ? 255 : 0, (y * 40 + x) * 3, (y * 40 + x) * 3 + 3);
  const noisy = await sharp(raw, { raw: { width: 40, height: 40, channels: 3 } })
    .png()
    .toBuffer();
  assert.equal((await checkPhoto(noisy, "白底"))[0].verdict, "待确认");
});
