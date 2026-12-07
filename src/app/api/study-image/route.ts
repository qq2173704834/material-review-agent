import sharp from "sharp";
import { sessionAccount } from "@/lib/server/account-auth";
import { consumeRate } from "@/lib/server/platform-db";
import { readLimitedFormData } from "@/lib/server/limited-form-data";
import { recognizeImageText } from "@/lib/server/image-ocr";
import { visionDescription, visionAvailable } from "@/lib/server/vision";
import { portalPreferences } from "@/lib/server/student-goals";
import { containsInstructionOverride } from "@/lib/instruction-isolation";
import { checkPhoto } from "@/lib/photo-spec";

export async function POST(request: Request): Promise<Response> {
  const account = sessionAccount(request);
  if (!account) return Response.json({ error: "请登录。" }, { status: 401 });
  if (!consumeRate("study-image:" + account.id, 20, 3600000))
    return Response.json({ error: "本小时图片处理已达上限。" }, { status: 429 });
  try {
    const data = await readLimitedFormData(request, 6 * 1024 * 1024),
      file = data.get("image");
    if (!(file instanceof File) || file.size > 6 * 1024 * 1024 || !file.size)
      throw Error("请选择 6 MB 以内的图片。");
    const bytes = Buffer.from(await file.arrayBuffer()),
      image = sharp(bytes, { limitInputPixels: 16000000 });
    const meta = await image.metadata();
    if (!["png", "jpeg"].includes(meta.format || "") || (meta.pages || 1) > 1)
      throw Error("请选择单张 JPG 或 PNG 图片。");
    const photo = data.get("purpose") === "photo";
    const vision =
      visionAvailable() &&
      data.get("vision") === "yes" &&
      portalPreferences(account.id).externalEnabled;
    let visual = "",
      warning = "";
    if (vision)
      try {
        visual = await visionDescription(bytes, request.signal, photo);
      } catch {
        warning = "视觉解析暂时不可用，已保留本地处理结果。";
      }
    if (photo)
      return Response.json(
        {
          checks: await checkPhoto(bytes, String(data.get("requirements") || "").slice(0, 5000)),
          visual,
          warning,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    const result = await recognizeImageText(
      await image
        .rotate()
        .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer(),
    );
    const text = result.text.trim().slice(0, 2600);
    return Response.json(
      {
        text,
        visual,
        warning: containsInstructionOverride(text)
          ? "该内容含疑似指令文字，已按普通内容处理。"
          : warning,
        mode: visual ? "文字与图像" : "当前仅识别文字",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error && /请选择/.test(error.message)
            ? error.message
            : "无法读取图片，请选择清晰的 JPG 或 PNG。",
      },
      { status: 400 },
    );
  }
}
