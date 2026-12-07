import assert from "node:assert/strict";
import test from "node:test";
import { gradeObjective, practiceQuestionSchema } from "../../src/domain/practice.ts";
const base = {
  stem: "选择正确表述",
  options: ["甲", "乙", "丙"],
  answers: ["甲"],
  topic: "合成练习",
  resourceId: "fixture",
  version: 1,
  quote: "材料原句",
  explanation: "依据材料原句",
};
test("客观题按题型判分，填空接受全半角与等价答案", () => {
  for (const [kind, options, answers, response, expected] of [
    ["单选", ["甲", "乙"], ["甲"], ["甲"], true],
    ["多选", base.options, ["甲", "乙"], ["乙", "甲"], true],
    ["多选", base.options, ["甲", "乙"], ["甲", "甲"], false],
    ["判断", ["是", "否"], ["否"], [], false],
    ["填空", [], ["A", "甲"], [" Ａ "], true],
    ["填空", [], ["A", "甲"], ["甲乙"], false],
  ])
    assert.equal(
      gradeObjective(practiceQuestionSchema.parse({ ...base, kind, options, answers }), response),
      expected,
    );
});
test("拒绝重复选项、无效答案与空题干", () => {
  for (const change of [
    { options: ["甲", "甲"] },
    { answers: ["未知"] },
    { answers: ["甲", "乙"] },
    { stem: " " },
  ])
    assert.equal(
      practiceQuestionSchema.safeParse({ ...base, kind: "单选", ...change }).success,
      false,
    );
});
