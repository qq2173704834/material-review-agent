import sharp from "sharp";
export interface PhotoCheck {
  requirement: string;
  actual: string;
  verdict: "通过" | "未通过" | "待确认";
}
const colors = { 白底: [255, 255, 255], 蓝底: [50, 135, 210], 红底: [200, 45, 50] } as const;
export async function checkPhoto(bytes: Buffer, requirements: string): Promise<PhotoCheck[]> {
  const source = sharp(bytes, { limitInputPixels: 16000000, failOn: "error" });
  const meta = await source.metadata();
  if (
    !["jpeg", "png"].includes(meta.format || "") ||
    !meta.width ||
    !meta.height ||
    (meta.pages || 1) > 1
  )
    throw Error("请选择单张 JPG 或 PNG 图片。");
  const entries: PhotoCheck[] = [];
  const add = (requirement: string, actual: string, ok: boolean | null): void => {
    entries.push({ requirement, actual, verdict: ok === null ? "待确认" : ok ? "通过" : "未通过" });
  };
  const text = requirements
    .normalize("NFKC")
    .replace(/白色背景|白色底色/g, "白底")
    .replace(/蓝色背景|蓝色底色/g, "蓝底")
    .replace(/红色背景|红色底色/g, "红底");
  const formats = [
    ...new Set(
      [...text.matchAll(/\b(jpe?g|png)\b/gi)].map((m) =>
        m[1]!.toLowerCase().replace("jpg", "jpeg"),
      ),
    ),
  ];
  if (formats.length)
    add("格式 " + formats.join(" / "), meta.format!, formats.includes(meta.format!));
  const dims = text.match(
    /(?:宽\s*)?(\d{2,5})\s*(?:像素\s*)?(?:[x×*]\s*(?:高\s*)?|[,、，]?\s*高\s*)(\d{2,5})\s*(?:px|像素)?/iu,
  );
  const oriented = meta.autoOrient || { width: meta.width, height: meta.height };
  if (dims)
    add(
      "宽 " + dims[1] + " × 高 " + dims[2],
      oriented.width + " × " + oriented.height,
      oriented.width === Number(dims[1]) && oriented.height === Number(dims[2]),
    );
  const sizes = text.matchAll(
    /(不超过|不大于|最多|小于|低于|不低于|不少于|至少|大于)?\s*(\d+(?:\.\d+)?)\s*(KB|KiB|MB|MiB|字节)\s*(以内|以下|以上)?/gi,
  );
  for (const size of sizes) {
    const limit =
      Number(size[2]) *
      { kb: 1000, kib: 1024, mb: 1000000, mib: 1048576, 字节: 1 }[size[3]!.toLowerCase()]!;
    const cmp = size[1] || size[4];
    const ok =
      cmp === "大于"
        ? bytes.length > limit
        : ["小于", "低于"].includes(cmp || "")
          ? bytes.length < limit
          : ["不少于", "至少", "不低于", "以上"].includes(cmp || "")
            ? bytes.length >= limit
            : cmp
              ? bytes.length <= limit
              : null;
    add(size[0].trim(), bytes.length + " 字节", ok);
  }
  const wanted = (Object.keys(colors) as (keyof typeof colors)[]).filter((c) => text.includes(c));
  if (wanted.length) {
    const { data, info } = await source
      .clone()
      .rotate()
      .resize(40, 40, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const votes = { 白底: 0, 蓝底: 0, 红底: 0 };
    let total = 0;
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 40; x++) {
        if (x > 1 && x < 38 && y > 1 && y < 38) continue;
        total++;
        const i = (y * 40 + x) * info.channels;
        if (data[i + 3]! < 240) continue;
        const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
        if (Math.min(r!, g!, b!) >= 218 && Math.max(r!, g!, b!) - Math.min(r!, g!, b!) < 36)
          votes.白底++;
        else if (b! > 100 && b! - r! > 45 && b! - g! > 12) votes.蓝底++;
        else if (r! > 130 && r! - g! > 65 && r! - b! > 60) votes.红底++;
      }
    const label = (Object.keys(votes) as (keyof typeof votes)[]).sort(
      (a, b) => votes[b] - votes[a],
    )[0]!;
    const fraction = votes[label] / total;
    add(
      "背景 " + wanted.join(" 或 "),
      fraction >= 0.8
        ? label + "，边缘一致率 " + Math.round(fraction * 100) + "%"
        : "边缘颜色分散，需核对背景",
      fraction >= 0.8 ? wanted.includes(label) : null,
    );
  }
  if (/免冠|正面/.test(text)) add("正面或免冠", "请核对本人照片的拍摄姿态", null);
  if (!entries.length) add("照片要求", "尚未识别出格式、像素尺寸、大小或背景要求", null);
  return entries;
}
