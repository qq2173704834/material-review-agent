import assert from "node:assert/strict";
import test from "node:test";
import { hasExactEvidence } from "../../src/lib/evidence-verification.ts";
test("显示核验标识须匹配材料、版本、段落和连续原文", () => {
  const item = { materialId: "m", materialVersion: 2, segmentIndex: 4, quotedText: "活动地点" };
  const preview = {
    id: "m",
    version: 2,
    segments: [{ segmentIndex: 4, text: "活动地点是图书馆" }],
  };
  assert.ok(hasExactEvidence(item, preview));
  for (const changes of [
    { materialId: "other" },
    { materialVersion: 1 },
    { segmentIndex: 5 },
    { segmentIndex: undefined },
    { quotedText: " " },
    { quotedText: "活动时间" },
  ])
    assert.equal(hasExactEvidence({ ...item, ...changes }, preview), false);
});
