import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { rankKnowledge, splitKnowledge } from "../src/lib/knowledge-ranking.ts";
const { documents, queries } = JSON.parse(
  await readFile(
    new URL("../tests/fixtures/eval/knowledge-retrieval.json", import.meta.url),
    "utf8",
  ),
);
const chunks = documents.flatMap(splitKnowledge);
let encode, vectors;
try {
  const { pipeline } = await import("@huggingface/transformers");
  const directory = resolve(
    process.env.RAG_MODEL_DIR ||
      join(process.env.REVIEW_DATA_DIR || ".local-data", "models", "bge-small-zh-v1.5"),
  );
  const pipe = await pipeline("feature-extraction", directory, {
    device: "cpu",
    dtype: "q8",
    local_files_only: true,
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
  encode = async (texts) => (await pipe(texts, { pooling: "cls", normalize: true })).tolist();
  vectors = await encode(chunks.map((c) => c.title + " " + c.text));
} catch (error) {
  console.error("本地语义评测未运行：" + error.name);
}
const details = [];
for (const test of queries) {
  const vector = vectors
    ? (await encode(["为这个句子生成表示以用于检索相关文章：" + test.question]))[0]
    : null;
  const scores = vector
    ? vectors.map((row) => row.reduce((sum, x, j) => sum + x * vector[j], 0))
    : null;
  for (const mode of ["关键词", ...(scores ? ["混合"] : [])]) {
    const hits = rankKnowledge(test.question, chunks, mode === "混合" ? scores : null, 10).map(
      (c) => c.id,
    );
    const first = hits.findIndex((id) => test.relevant.includes(id));
    details.push({
      ...test,
      mode,
      hits,
      recall:
        test.relevant.filter((id) => hits.slice(0, 5).includes(id)).length / test.relevant.length,
      rr: first < 0 ? 0 : 1 / (first + 1),
    });
  }
}
const lines = [
  "# 中文知识检索评测",
  "",
  "10 份合成资料、30 个固定问题，其中 10 个使用同义改写。每题预先指定相关资料。该集合用于本地回归，人工复核标注另记。",
  "",
  "|方法|题量|Recall@5|MRR|",
  "|---|---:|---:|---:|",
];
for (const mode of ["关键词", "混合"]) {
  const subset = details.filter((d) => d.mode === mode);
  if (!subset.length) {
    lines.push("|混合|0|待测|待测|");
    continue;
  }
  lines.push(
    "|" +
      [
        mode,
        subset.length,
        ...["recall", "rr"].map((k) =>
          (subset.reduce((s, d) => s + d[k], 0) / subset.length).toFixed(3),
        ),
      ].join("|") +
      "|",
  );
}
lines.push(
  "",
  "模型使用 Xenova/bge-small-zh-v1.5 的量化 ONNX 权重，固定版本 75c43b069aac4d136ba6bc1122f995fedcfd2781；按 CLS 池化并归一化，使用倒数排名融合。",
  "该转换基于 BAAI/bge-small-zh-v1.5，原模型卡标注 MIT 许可；模型权重摘要由 scripts/fetch-embedding-model.mjs 校验。来源：[原模型卡](https://huggingface.co/BAAI/bge-small-zh-v1.5)、[固定版本转换模型卡](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781)。",
  "默认采用关键词，配置 RAG_MODE=hybrid 后启用本地向量；加载失败自动回退。",
  "结果来自项目合成资料和固定问题，不代表线上用户查询表现。",
  "",
);
await mkdir("test-results/national-eval", { recursive: true });
await writeFile("test-results/national-eval/knowledge.json", JSON.stringify(details, null, 2));
await writeFile("docs/national-knowledge-evaluation.md", lines.join("\n"));
console.log(lines.join("\n"));
