import test from "node:test";
import assert from "node:assert/strict";
import {
  SENTENCE_DEMO,
  mockSentenceExplanation,
  sentenceExplanationSchema,
  validateSentenceExplanation,
} from "../../src/domain/sentence-explanation.ts";

test("原创示例剧本覆盖每个词且每步仅引用已定义成分", () => {
  const value = sentenceExplanationSchema.parse(mockSentenceExplanation(SENTENCE_DEMO));

  assert.equal(validateSentenceExplanation(SENTENCE_DEMO, value), true);
  assert.equal(value.steps.length, 5);
  assert.match(value.translation, /虽然/);
});

test("用户自定义句子的模拟结果明确待分析，不伪造句法结论", () => {
  const sentence =
    "Students who plan their time carefully can review difficult topics before the final exam.";
  const value = mockSentenceExplanation(sentence);

  assert.equal(validateSentenceExplanation(sentence, value), true);
  assert.deepEqual(
    value.components.map((item) => item.label),
    ["待分析"],
  );
  assert.match(value.translation, /连接 AI 服务/);
});

test("剧本拒绝漏词、错序、重叠区间和无效步骤引用", () => {
  const value = mockSentenceExplanation(SENTENCE_DEMO);
  const skipped = structuredClone(value);
  skipped.tokens[0] = "A different token";
  assert.equal(validateSentenceExplanation(SENTENCE_DEMO, skipped), false);

  const overlap = structuredClone(value);
  overlap.components[1].start = overlap.components[0].end;
  assert.equal(validateSentenceExplanation(SENTENCE_DEMO, overlap), false);

  const missingComponent = structuredClone(value);
  missingComponent.steps[0].componentIds.push("missing");
  assert.equal(validateSentenceExplanation(SENTENCE_DEMO, missingComponent), false);
});
