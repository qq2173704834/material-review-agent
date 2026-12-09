export interface SearchableMistake {
  id: string;
  stem: string;
  topic: string;
  answers: string[];
  response: string[];
}

export interface MistakeVectorRecord {
  id: string;
  accountId: string;
  fingerprint: string;
  vector: number[];
}

export function mistakeFingerprint(item: SearchableMistake): string {
  return [item.stem, item.topic, ...item.answers, ...item.response].join("\u001f");
}

export function rankMistakesByVector(
  query: number[],
  records: MistakeVectorRecord[],
): string[] {
  const norm = Math.sqrt(query.reduce((sum, value) => sum + value * value, 0)) || 1;
  return records
    .map((record) => {
      const length = Math.min(query.length, record.vector.length);
      const dot = query.slice(0, length).reduce((sum, value, index) => {
        return sum + value * record.vector[index]!;
      }, 0);
      return { id: record.id, score: dot / norm };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((item) => item.id);
}

export function rankMistakesByText(query: string, items: SearchableMistake[]): string[] {
  const words = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return items
    .map((item) => {
      const text = [item.stem, item.topic, ...item.answers, ...item.response]
        .join(" ")
        .toLocaleLowerCase();
      const score = words.reduce((total, word) => total + Number(text.includes(word)), 0);
      return { id: item.id, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((item) => item.id);
}

export const EMBEDDING_MODEL_BYTES =
  24_010_842 + 439_125 + 716 + 367 + 125 + 21_596_019 + 44_484;
