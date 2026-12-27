import test from "node:test";
import assert from "node:assert/strict";
import { SENTENCE_DEMO, mockSentenceExplanation } from "../../src/domain/sentence-explanation.ts";

import {
  DEMO_QUESTIONS,
  TRANSFER,
  quote,
  wordRanges,
  respond,
  EMPTY_ATTEMPT,
  outcome,
  linkedQuestion,
} from "../../src/lib/sentence-lab.ts";
import { reviewLesson } from "../../src/lib/sentence-lab-review.ts";

test("D07 示例的定语从句始于 that，修饰 research，保持零基闭区间", () => {
  const demo = mockSentenceExplanation(SENTENCE_DEMO);
  const clause = demo.components.find((component) => component.id === "relative");
  assert.deepEqual([clause.modifies, clause.start, clause.end], [13, 14, 20]);
  const ranges = Array.from(SENTENCE_DEMO.matchAll(/\S+/gu));
  assert.equal(ranges[clause.modifies][0], "research");
  assert.equal(ranges[clause.start][0], "that");
  assert.equal(ranges[clause.end][0], "months");
});

test("题目指向真实词位，保留标点和每一处空白", () => {
  const choices = DEMO_QUESTIONS.map((q) =>
    q.options.map(({ index }) => q.meanings?.[index] ?? quote(q.source, index)),
  );
  assert.deepEqual(choices[0], ["believe", "is", "has", "suggests"]);
  assert.deepEqual(choices[1], ["students", "exam", "research", "learners"]);
  assert.deepEqual(choices[3], ["disagree,", "was", "shows", "improve"]);
  assert.equal(quote(TRANSFER, 11), "shows");
  assert.equal(quote(SENTENCE_DEMO, 15, 16), "has followed");
  assert.deepEqual(
    DEMO_QUESTIONS.map((q) => q.answer),
    [21, 13, 1, 11],
  );
  const source = "  Echo,  echo  echo.  ";
  assert.equal(quote(source, 0, 2), "Echo,  echo  echo.");
  assert.deepEqual(wordRanges(source), [
    { start: 2, end: 7 },
    { start: 9, end: 13 },
    { start: 15, end: 20 },
  ]);
});

test("每个干扰项可纠正，同一步的首次、尝试和两级提示不能被重试洗掉", () => {
  for (const q of DEMO_QUESTIONS) {
    assert.equal(outcome(respond(q, EMPTY_ATTEMPT, q.answer)), "首次答对");
    for (const { index, reason } of q.options) {
      if (index === q.answer) continue;
      assert.ok(reason.length > 10);
      const wrong = respond(q, EMPTY_ATTEMPT, index);
      const retry = respond(q, wrong, "retry");
      assert.equal(retry.selected, null);
      assert.equal(outcome(respond(q, retry, q.answer)), "重试后答对");
      const helped = ["hint", "hint", "hint", q.answer].reduce(
        (state, action) => respond(q, state, action),
        retry,
      );
      assert.deepEqual(helped, {
        first: index,
        count: 2,
        hints: 2,
        selected: q.answer,
        done: true,
      });
      assert.equal(outcome(helped), "看过提示后答对");
      assert.equal(respond(q, helped, index), helped);
    }
    assert.equal(
      outcome(respond(q, respond(q, EMPTY_ATTEMPT, "hint"), q.answer)),
      "看过提示后答对",
    );
    assert.equal(respond(q, EMPTY_ATTEMPT, -1), EMPTY_ATTEMPT);
  }
});

test("仅从明确的跨区间修饰指针出定位题，重复词按原位置比较", () => {
  const s = "  The  book that you bought  explains the book well.  ";
  const value = {
    ...mockSentenceExplanation(s),
    components: [
      { id: "a", label: "主干", start: 0, end: 1 },
      { id: "b", label: "定语从句", start: 2, end: 4, modifies: 1 },
      { id: "c", label: "主干", start: 5, end: 8 },
    ],
    steps: ["a", "b", "c"].map((id) => ({ title: id, componentIds: [id], narration: id })),
  };
  const q = linkedQuestion(s, value);
  assert.equal(q.answer, 1);
  assert.equal(q.source, s);
  assert.equal(q.clause, "that you bought");
  assert.equal(respond(q, EMPTY_ATTEMPT, 7).done, false);
  assert.equal(respond(q, EMPTY_ATTEMPT, 1).done, true);
  assert.equal(linkedQuestion(s, mockSentenceExplanation(s)), null);
  assert.equal(linkedQuestion(s.replace("you", "we"), value), null);
  for (const patch of [
    { modifies: 2 },
    { modifies: 7 },
    { modifies: undefined },
    { start: 1 },
    { end: 90 },
    { label: "其他修饰" },
  ]) {
    const invalid = structuredClone(value);
    Object.assign(invalid.components[1], patch);
    assert.equal(linkedQuestion(s, invalid), null);
  }
  assert.equal(linkedQuestion(s, {}), null);
});

test("自查只承认明确关系，原例反例、倒置、否定、疑问和仅列词均不能被判为已提到", () => {
  const valid = "research 是主句主语，主句谓语是 suggests。中间的定语从句修饰 research。";
  const checks = reviewLesson(valid);
  assert.deepEqual(
    checks.map((point) => point.finding),
    Array(3).fill("已提到"),
  );
  assert.deepEqual(
    checks.map((p) => quote(SENTENCE_DEMO, p.start, p.end)),
    ["research", "suggests", "that has followed learners over several months"],
  );
  for (const negative of [
    "has 是主句谓语，suggests 不是",
    "主句谓语是 has followed。suggests 是主句谓语。",
    "research suggests that has followed",
    "suggests 不是主句谓语",
    "主句谓语是 suggests？",
    "定语从句修饰 learners。",
    "主句谓语是 is",
    "主句谓语是 suggests，但 has 才是主句谓语",
    "suggests is not the predicate",
    valid + "这句话不对。",
  ]) {
    assert.ok(
      reviewLesson(negative).every((point) => point.finding !== "已提到"),
      negative,
    );
  }
  assert.equal(reviewLesson("has 是主句谓语，suggests 不是")[1].finding, "再核对");
  assert.equal(reviewLesson("我无法解释")[2].finding, "无法判断");
  assert.deepEqual(reviewLesson("  "), []);
  assert.deepEqual(reviewLesson("鲸".repeat(301)), []);
  assert.equal(reviewLesson("🐳".repeat(300)).length, 3);
});
