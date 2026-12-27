import assert from "node:assert/strict";
import test from "node:test";

import {
  isUsableRequirementSource,
  unusableParseReason,
  usableRequirementSources,
} from "../../src/lib/review-requirement-source.ts";
import {
  GENERAL_ASSESSMENT_DISCLAIMER,
  GENERAL_ASSESSMENT_MOCK_LABEL,
  GENERAL_ASSESSMENT_SAMPLE_LABEL,
  generalAssessmentNextStep,
} from "../../src/lib/partner-assessment-general.ts";

test("bug-a-11 只有完整读取的来源才算可用检查要求", () => {
  assert.equal(isUsableRequirementSource({ parseStatus: "text_extracted" }), true);
  for (const status of ["partial", "failed", "ocr_required"]) {
    assert.equal(isUsableRequirementSource({ parseStatus: status }), false, status);
  }
  assert.equal(isUsableRequirementSource(null), false);
  assert.deepEqual(
    usableRequirementSources([
      { id: "a", parseStatus: "partial" },
      { id: "b", parseStatus: "text_extracted" },
      { id: "c", parseStatus: "failed" },
    ]).map((item) => item.id),
    ["b"],
  );
  assert.match(unusableParseReason("partial"), /部分/);
  assert.match(unusableParseReason("failed"), /未能完整识别/);
  assert.match(unusableParseReason("ocr_required"), /文字识别/);
});

test("bug-a-03 通用快速摸底文案与下一步建议不推算总分", () => {
  assert.match(GENERAL_ASSESSMENT_DISCLAIMER, /不推算总分/);
  assert.match(GENERAL_ASSESSMENT_DISCLAIMER, /不会写入练习记录/);
  assert.match(GENERAL_ASSESSMENT_MOCK_LABEL, /本地合成/);
  assert.notEqual(GENERAL_ASSESSMENT_MOCK_LABEL, GENERAL_ASSESSMENT_SAMPLE_LABEL);

  const none = generalAssessmentNextStep({
    answeredCount: 0,
    correctCount: 0,
    totalQuestions: 3,
    subject: "会计基础",
  });
  assert.match(none, /没有作答/);
  assert.match(none, /不能据此判断/);

  const partial = generalAssessmentNextStep({
    answeredCount: 2,
    correctCount: 1,
    totalQuestions: 3,
    subject: "会计基础",
  });
  assert.match(partial, /答对 1 \/ 3 题/);
  assert.match(partial, /答错 1 题/);
  assert.match(partial, /未作答 1 题/);
  assert.doesNotMatch(partial, /%|分数预测|总分/);

  const perfect = generalAssessmentNextStep({
    answeredCount: 3,
    correctCount: 3,
    totalQuestions: 3,
    subject: "会计基础",
  });
  assert.match(perfect, /全部答对/);
  assert.match(perfect, /不代表考试结果/);
});
