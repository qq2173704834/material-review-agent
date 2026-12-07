import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
const revision = "75c43b069aac4d136ba6bc1122f995fedcfd2781";
const directory = resolve(
  process.env.RAG_MODEL_DIR ||
    join(process.env.REVIEW_DATA_DIR || ".local-data", "models", "bge-small-zh-v1.5"),
);
const host = process.argv.includes("--mirror") ? "https://hf-mirror.com" : "https://huggingface.co";
const assets = {
  "config.json": "d590a6643f5dcdd0cfb0477e3c291488c16fc2d7",
  "tokenizer.json": "cdb3043fc938fc918c06e66cf704c2ba58f88747",
  "tokenizer_config.json": "3a59388f0fd1bd22dec2ce7902c1be8e1fb84107",
  "special_tokens_map.json": "a8b3208c2884c4efb86e49300fdd3dc877220cdf",
  "onnx/model_quantized.onnx": "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc",
};
await mkdir(join(directory, "onnx"), { recursive: true });
for (const [name, expected] of Object.entries(assets)) {
  const path = join(directory, name);
  const checksum = (bytes) =>
    expected.length === 64
      ? createHash("sha256").update(bytes).digest("hex")
      : createHash("sha1")
          .update("blob " + bytes.length + "\0")
          .update(bytes)
          .digest("hex");
  const existing = await readFile(path).catch(() => null);
  if (existing && checksum(existing) === expected) continue;
  const response = await fetch(
    host + "/Xenova/bge-small-zh-v1.5/resolve/" + revision + "/" + name,
    { signal: AbortSignal.timeout(180000) },
  );
  if (!response.ok) throw Error("下载失败 " + name + ": " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (checksum(bytes) !== expected) throw Error("文件摘要不符 " + name);
  const temporary = path + "." + process.pid + ".part";
  await writeFile(temporary, bytes);
  await rename(temporary, path);
}
console.log("中文向量模型文件已核验：" + directory);
