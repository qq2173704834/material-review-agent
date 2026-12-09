import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { sessionAccount } from "@/lib/server/account-auth";
import { platformDirectory } from "@/lib/server/platform-db";

const revision = "75c43b069aac4d136ba6bc1122f995fedcfd2781";
const files = new Set([
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "onnx/model_quantized.onnx",
]);
const wasmFiles = new Set(["ort-wasm-simd-threaded.jsep.wasm", "ort-wasm-simd-threaded.jsep.mjs"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ asset: string[] }> },
): Promise<Response> {
  if (!sessionAccount(request)) return Response.json({ error: "请先登录。" }, { status: 401 });
  const { asset } = await context.params;
  if (asset.length === 2 && asset[0] === "runtime" && wasmFiles.has(asset[1]!)) {
    try {
      const body = await readFile(
        join(process.cwd(), "node_modules", "@huggingface", "transformers", "dist", asset[1]!),
      );
      return new Response(body, {
        headers: {
          "Content-Type": asset[1]!.endsWith(".wasm") ? "application/wasm" : "text/javascript",
          "Cache-Control": "private, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return Response.json({ error: "本机语义搜索运行时文件不可用。" }, { status: 503 });
    }
  }
  if (
    asset.length < 5 ||
    asset[0] !== "Xenova" ||
    asset[1] !== "bge-small-zh-v1.5" ||
    asset[2] !== "resolve" ||
    asset[3] !== revision
  )
    return new Response(null, { status: 404 });
  const name = asset.slice(4).join("/");
  if (!files.has(name)) return new Response(null, { status: 404 });
  try {
    const directory = process.env.RAG_MODEL_DIR
      ? resolve(process.env.RAG_MODEL_DIR)
      : join(platformDirectory(), "models", "bge-small-zh-v1.5");
    const body = await readFile(join(directory, name));
    return new Response(body, {
      headers: {
        "Content-Type": name.endsWith(".json") ? "application/json" : "application/octet-stream",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "本地语义搜索模型尚未安装。" }, { status: 503 });
  }
}
