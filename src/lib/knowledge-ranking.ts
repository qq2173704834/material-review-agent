export interface KnowledgeDocument {
  id: string;
  version: number;
  title: string;
  text: string;
}
export interface KnowledgeChunk extends KnowledgeDocument {
  offset: number;
}
export interface KnowledgeHit extends KnowledgeChunk {
  method: "关键词" | "语义" | "关键词＋语义";
  score: number;
}

export function splitKnowledge(document: KnowledgeDocument): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  for (let offset = 0; offset < document.text.length;) {
    const window = document.text.slice(offset, offset + 420);
    const end =
      window.length === 420
        ? Math.max(window.lastIndexOf("。") + 1, window.lastIndexOf("\n") + 1)
        : window.length;
    const length = end >= 100 ? end : window.length;
    const text = window.slice(0, length);
    if (text.trim()) chunks.push({ ...document, text, offset });
    offset += length;
  }
  return chunks;
}
export function rankKnowledge(
  query: string,
  chunks: KnowledgeChunk[],
  semantic: number[] | null,
  limit: number,
): KnowledgeHit[] {
  const terms = new Set<string>();
  for (const token of query
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{Script=Han}]+|[a-z0-9]+/gu) || []) {
    terms.add(token);
    if (/[\p{Script=Han}]/u.test(token))
      for (let i = 1; i < token.length; i++) terms.add(token.slice(i - 1, i + 1));
  }
  const ranks = new Map<number, KnowledgeHit>();
  function add(scores: number[], method: "关键词" | "语义"): void {
    const ranked = scores
      .map((score, index) => ({ score, index }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score);
    ranked.slice(0, Math.max(20, limit * 3)).forEach(({ index }, rank) => {
      const weight = 1 / (60 + rank + 1),
        prior = ranks.get(index);
      if (prior) {
        prior.method = "关键词＋语义";
        prior.score += weight;
      } else ranks.set(index, { ...chunks[index]!, method, score: weight });
    });
  }
  add(
    chunks.map((c) => {
      const title = c.title.normalize("NFKC").toLowerCase(),
        body = c.text.normalize("NFKC").toLowerCase();
      let score = 0;
      for (const term of terms)
        score += Number(title.includes(term)) * 2 + Number(body.includes(term));
      return score;
    }),
    "关键词",
  );
  if (semantic) add(semantic, "语义");
  return [...ranks.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
