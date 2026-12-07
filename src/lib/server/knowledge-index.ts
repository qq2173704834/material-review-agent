import "server-only";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { existsSync } from "node:fs";

import {
  rankKnowledge,
  splitKnowledge,
  type KnowledgeDocument,
  type KnowledgeHit,
} from "@/lib/knowledge-ranking";
import { containsInstructionOverride } from "@/lib/instruction-isolation";
import { platformDb, platformDirectory } from "./platform-db";

const modelRevision = "75c43b069aac4d136ba6bc1122f995fedcfd2781";
type Encode = (texts: string[]) => Promise<number[][]>;
let encoder: Promise<Encode | null> | undefined;
let modelStatus = "关键词";
export function retrievalMode(): string {
  return process.env.RAG_MODE === "hybrid" ? modelStatus : "关键词";
}
async function loadEncoder(): Promise<Encode | null> {
  const folder =
    process.env.RAG_MODEL_DIR || join(platformDirectory(), "models", "bge-small-zh-v1.5");
  if (!existsSync(join(folder, "onnx", "model_quantized.onnx"))) return null;
  try {
    const runtime = await import("@huggingface/transformers");
    const pipe = await runtime.pipeline("feature-extraction", folder, {
      dtype: "q8",
      device: "cpu",
      local_files_only: true,
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    });
    modelStatus = "混合检索（本地 BGE）";
    return async (texts) =>
      (await pipe(texts, { pooling: "cls", normalize: true })).tolist() as number[][];
  } catch {
    modelStatus = "关键词（本地模型加载失败）";
    return null;
  }
}
/** 材料向量仅在当前请求内使用。排序保留全部原候选，覆盖范围和引用坐标不变。 */
export async function rankPrivateEvidence<T extends { text: string }>(
  query: string,
  snippets: T[],
): Promise<T[]> {
  if (process.env.RAG_MATERIAL_MODE !== "hybrid" || snippets.length < 2) return snippets;
  const encode = await (encoder ??= loadEncoder());
  if (!encode) return snippets;
  try {
    const [q] = await encode(["为这个句子生成表示以用于检索相关文章：" + query]);
    const scores: number[] = [];
    for (let i = 0; i < snippets.length; i += 8) {
      const rows = await encode(snippets.slice(i, i + 8).map((s) => s.text));
      scores.push(...rows.map((row) => row.reduce((n, value, index) => n + value * q![index]!, 0)));
    }
    const indices = scores.map((_, i) => i).sort((a, b) => scores[b]! - scores[a]!);
    const fused = indices.map((original, rank) => ({
      original,
      score: 1 / (61 + original) + 1 / (61 + rank),
    }));
    return fused
      .sort((a, b) => b.score - a.score || a.original - b.original)
      .map((item) => snippets[item.original]!);
  } catch {
    return snippets;
  }
}
interface SavedChunk {
  offset: number;
  body: string;
  vector: Buffer | null;
}
function indexDb(): ReturnType<typeof platformDb> {
  const db = platformDb();
  db.exec(
    `CREATE TABLE IF NOT EXISTS knowledge_chunks(source_id TEXT NOT NULL,digest TEXT NOT NULL,offset INTEGER NOT NULL,body TEXT NOT NULL,vector BLOB,PRIMARY KEY(source_id,offset));
    CREATE TRIGGER IF NOT EXISTS knowledge_learning_update AFTER UPDATE OF status,published_version ON portal_content BEGIN DELETE FROM knowledge_chunks WHERE source_id=NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS knowledge_exam_update AFTER UPDATE OF status,published_version ON exam_notices BEGIN DELETE FROM knowledge_chunks WHERE source_id IN (NEW.id,'dates:' || NEW.id); END;`,
  );
  return db;
}
/** 调用方先按公开状态、权限和考期选定文档。索引只用于这些文档，历史向量不能扩大查询范围。 */
export async function retrieveKnowledge(
  query: string,
  documents: KnowledgeDocument[],
  limit = 8,
): Promise<KnowledgeHit[]> {
  const db = indexDb();
  const read = db.prepare<[string, string], SavedChunk>(
    "SELECT offset,body,vector FROM knowledge_chunks WHERE source_id=? AND digest=? ORDER BY offset",
  );
  const write = db.prepare(
    "INSERT INTO knowledge_chunks(source_id,digest,offset,body) VALUES(?,?,?,?)",
  );
  const chunks = documents.flatMap((doc) => {
    const digest = createHash("sha256")
      .update(JSON.stringify([doc.version, doc.title, doc.text, modelRevision]))
      .digest("hex");
    let rows = read.all(doc.id, digest);
    if (!rows.length) {
      db.transaction(() => {
        db.prepare("DELETE FROM knowledge_chunks WHERE source_id=?").run(doc.id);
        for (const c of splitKnowledge(doc)) write.run(doc.id, digest, c.offset, c.text);
      })();
      rows = read.all(doc.id, digest);
    }
    return rows
      .filter((r) => !containsInstructionOverride(doc.title + " " + r.body))
      .map((row) => ({ ...doc, text: row.body, offset: row.offset, vector: row.vector, digest }));
  });
  let scores: number[] | null = null;
  if (chunks.length && process.env.RAG_MODE === "hybrid") {
    const encode = await (encoder ??= loadEncoder());
    if (encode)
      try {
        const pending = chunks.filter((c) => !c.vector);
        const save = db.prepare(
          "UPDATE knowledge_chunks SET vector=? WHERE source_id=? AND digest=? AND offset=?",
        );
        for (let i = 0; i < pending.length; i += 16) {
          const batch = pending.slice(i, i + 16);
          const vectors = await encode(batch.map((c) => c.title + " " + c.text));
          for (const [index, c] of batch.entries()) {
            c.vector = Buffer.from(new Float32Array(vectors[index]!).buffer);
            save.run(c.vector, c.id, c.digest, c.offset);
          }
        }
        const [q] = await encode(["为这个句子生成表示以用于检索相关文章：" + query]);
        if (q)
          scores = chunks.map((c) =>
            q.reduce((sum, x, j) => sum + x * c.vector!.readFloatLE(j * 4), 0),
          );
      } catch {
        modelStatus = "关键词（本次语义检索失败）";
      }
  }
  return rankKnowledge(query, chunks, scores, limit).map(
    ({ id, version, title, text, offset, method, score }) => ({
      id,
      version,
      title,
      text,
      offset,
      method,
      score,
    }),
  );
}
