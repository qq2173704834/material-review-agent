import assert from "node:assert/strict";
import test from "node:test";
import {
  mistakeFingerprint,
  rankMistakesByText,
  rankMistakesByVector,
} from "../../src/domain/mistake-search.ts";
import {
  nextReviewDate,
  nextReviewInterval,
  REVIEW_INTERVALS_DAYS,
} from "../../src/domain/spaced-review.ts";

test("本机语义检索按余弦相关度排序并用稳定ID打破平局", () => {
  const records = [
    { id: "b", accountId: "u1", fingerprint: "", vector: [0, 1] },
    { id: "a", accountId: "u1", fingerprint: "", vector: [1, 0] },
  ];
  assert.deepEqual(rankMistakesByVector([1, 0], records), ["a", "b"]);
});

test("关键词回退只返回命中项，指纹在答案变化时更新", () => {
  const items = [
    { id: "q1", stem: "条件概率计算", topic: "概率", answers: ["0.5"], response: ["0.2"] },
    { id: "q2", stem: "英语听力转折", topic: "听力", answers: ["however"], response: ["therefore"] },
  ];
  assert.deepEqual(rankMistakesByText("听力", items), ["q2"]);
  assert.notEqual(mistakeFingerprint(items[0]), mistakeFingerprint({ ...items[0], response: ["0.5"] }));
});

test("复习间隔按 1、2、4、7、15 天延长，答错后回到 1 天", () => {
  assert.deepEqual(REVIEW_INTERVALS_DAYS.map((days) => nextReviewInterval(days, true)), [2, 4, 7, 15, 15]);
  assert.equal(nextReviewInterval(7, false), 1);
  assert.equal(nextReviewDate(0, 4), 4 * 86400000);
  assert.equal(
    new Date(nextReviewDate(Date.parse("2026-01-31T16:00:00.000Z"), 1)).toISOString(),
    "2026-02-01T16:00:00.000Z",
  );
});
