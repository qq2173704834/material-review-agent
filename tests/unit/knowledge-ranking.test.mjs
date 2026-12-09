import test from "node:test";
import assert from "node:assert/strict";
import { rankKnowledge, splitKnowledge } from "../../src/lib/knowledge-ranking.ts";

const documents = [
  {
    id: "cet-listening",
    version: 3,
    title: "CET-6 音频训练",
    text: "通过听对话识别转折与重读词。",
  },
  { id: "reading", version: 1, title: "英文篇章理解", text: "寻找段落论点与支持证据。" },
];

test("混合检索保留关键词、语义和双路命中标记", () => {
  const chunks = documents.flatMap(splitKnowledge);
  const hits = rankKnowledge("听力转折", chunks, [0.1, 0.9], 2);

  assert.equal(hits[0].id, "cet-listening");
  assert.equal(hits[0].method, "关键词＋语义");
  assert.equal(hits[1].method, "语义");
});

test("关键词模式不产生语义命中并保留文档版本和片段偏移", () => {
  const chunks = documents.flatMap(splitKnowledge);
  const hits = rankKnowledge("CET-6 音频训练", chunks, null, 3);

  assert.equal(hits[0].id, "cet-listening");
  assert.equal(hits[0].version, 3);
  assert.equal(hits[0].offset, 0);
  assert.equal(hits[0].method, "关键词");
});

test("长内容按可读边界分块，偏移覆盖原文且没有丢字符", () => {
  const text = ("第一段内容。" + "第二段内容。".repeat(80)).repeat(8);
  const chunks = splitKnowledge({ id: "long", version: 2, title: "长资料", text });
  const ordered = [...chunks].sort((a, b) => a.offset - b.offset);

  assert.ok(ordered.length > 1);
  assert.equal(ordered[0].offset, 0);
  assert.equal(ordered.map((chunk) => chunk.text).join(""), text);
  assert.ok(ordered.every((chunk) => chunk.text.length <= 420));
});
