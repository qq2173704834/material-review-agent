import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ASSESSMENT_DIMENSIONS,
  ASSESSMENT_FREE_TEXT_MAX,
  ASSESSMENT_MODE,
  ASSESSMENT_QUESTIONS,
  ASSESSMENT_SAMPLE_LABEL,
  ASSESSMENT_UNEVALUATED_LABEL,
  SELF_DESCRIPTION_PROMPTS,
  buildAssessmentResult,
  createEmptyAssessmentAnswers,
  formatDimensionScore,
  gradeAssessmentQuestion,
  normalizeSelfDescription,
  selectAssessmentSuggestion,
} from "../../src/lib/partner-assessment.ts";
import {
  ASSESSMENT_INTEGRATION_CONTRACT,
  ASSESSMENT_PERSISTENCE_RECOMMENDATION,
  toAssessmentSubmissionPayload,
} from "../../src/lib/partner-assessment-persistence.ts";

const GOAL_ID = "11111111-2222-4333-8444-555555555555";
const SUBMITTED_AT = "2026-12-26T10:30:00.000Z";

function allCorrectAnswers() {
  return Object.fromEntries(
    ASSESSMENT_QUESTIONS.map((question) => [question.id, question.correctOptionId]),
  );
}

function allWrongAnswers() {
  return Object.fromEntries(
    ASSESSMENT_QUESTIONS.map((question) => [
      question.id,
      question.options.find((option) => option.id !== question.correctOptionId)?.id ?? "",
    ]),
  );
}

function build(answers, extra = {}) {
  return buildAssessmentResult({
    goalId: GOAL_ID,
    answers,
    submittedAt: SUBMITTED_AT,
    ...extra,
  });
}

test("固定样题：3–5 题、覆盖词义/转折/阅读定位、逐题有正确答案与理由", () => {
  assert.ok(ASSESSMENT_QUESTIONS.length >= 3 && ASSESSMENT_QUESTIONS.length <= 5);
  assert.equal(ASSESSMENT_SAMPLE_LABEL, "快速摸底 · 固定样题");
  const dimensions = new Set(ASSESSMENT_QUESTIONS.map((question) => question.dimension));
  assert.deepEqual([...dimensions].sort(), ["contrast", "readingLocation", "wordMeaning"]);
  const numbers = ASSESSMENT_QUESTIONS.map((question) => question.number);
  assert.deepEqual(numbers, [1, 2, 3, 4]);
  for (const question of ASSESSMENT_QUESTIONS) {
    assert.ok(question.passage.length > 40);
    assert.ok(question.rationale.length > 20);
    assert.ok(question.options.length >= 3);
    assert.ok(question.options.some((option) => option.id === question.correctOptionId));
    assert.equal(question.sourcePermission, "自有原创");
  }
  // Every passage must be a verbatim excerpt from an existing original CET-6 resource.
  const lessons = JSON.parse(
    readFileSync(new URL("../../src/domain/national-lessons.json", import.meta.url), "utf8"),
  );
  const originals = new Map(
    lessons.entries
      .filter(
        (entry) => entry.content.category === "cet6" && entry.content.permission === "自有原创",
      )
      .map((entry) => [entry.content.title, entry.content.text]),
  );
  for (const question of ASSESSMENT_QUESTIONS) {
    const text = originals.get(question.sourceTitle);
    assert.ok(text, `缺少原创来源：${question.sourceTitle}`);
    assert.ok(text.includes(question.passage), `样题原文与站内原创资料不一致：${question.id}`);
  }
});

test("空题：全部未作答时不误判为正确，听力与语法显示未评估", () => {
  const result = build(createEmptyAssessmentAnswers());
  assert.equal(result.answeredCount, 0);
  assert.equal(result.totalQuestions, 4);
  assert.deepEqual(result.unansweredQuestionNumbers, [1, 2, 3, 4]);
  assert.equal(result.persisted, false);
  assert.equal(result.mode, ASSESSMENT_MODE);
  assert.equal(result.goalId, GOAL_ID);
  assert.equal(result.observation.confidence, "preliminary");
  assert.match(result.observation.note, /少量样本|初步观察/);
  assert.equal(result.dimensions.wordMeaning.correct, 0);
  assert.equal(result.dimensions.wordMeaning.total, 1);
  assert.deepEqual(result.dimensions.wordMeaning.evidenceQuestionNumbers, [1]);
  assert.equal(result.dimensions.contrast.correct, 0);
  assert.equal(result.dimensions.contrast.total, 2);
  assert.deepEqual(result.dimensions.contrast.evidenceQuestionNumbers, [2, 4]);
  assert.equal(result.dimensions.listening.status, "unevaluated");
  assert.equal(result.dimensions.listening.correct, null);
  assert.equal(result.dimensions.listening.total, 0);
  assert.equal(formatDimensionScore(result.dimensions.listening), ASSESSMENT_UNEVALUATED_LABEL);
  assert.match(result.dimensions.listening.note, /不评估听力/);
  assert.equal(result.dimensions.grammar.status, "unevaluated");
  assert.equal(formatDimensionScore(result.dimensions.grammar), ASSESSMENT_UNEVALUATED_LABEL);
  assert.ok(result.questionResults.every((item) => !item.answered && !item.correct));
  assert.ok(result.questionResults.every((item) => item.rationale.length > 0));
});

test("全对：维度正确数与证据题号准确，只给一个建议", () => {
  const result = build(allCorrectAnswers());
  assert.equal(result.answeredCount, 4);
  assert.deepEqual(result.unansweredQuestionNumbers, []);
  assert.equal(result.dimensions.wordMeaning.correct, 1);
  assert.equal(result.dimensions.wordMeaning.total, 1);
  assert.equal(result.dimensions.contrast.correct, 2);
  assert.equal(result.dimensions.contrast.total, 2);
  assert.deepEqual(result.dimensions.contrast.evidenceQuestionNumbers, [2, 4]);
  assert.equal(result.dimensions.readingLocation.correct, 1);
  assert.equal(formatDimensionScore(result.dimensions.contrast), "2 / 2");
  assert.equal(typeof result.observation.suggestion, "string");
  assert.ok(result.observation.suggestion.length > 10);
  assert.ok(result.questionResults.every((item) => item.correct));
  assert.ok(!result.observation.note.includes("总分预测"));
});

test("全错：不因作答而提高维度计数，建议指向最弱维度", () => {
  const result = build(allWrongAnswers());
  assert.equal(result.answeredCount, 4);
  assert.equal(result.dimensions.wordMeaning.correct, 0);
  assert.equal(result.dimensions.contrast.correct, 0);
  assert.equal(result.dimensions.readingLocation.correct, 0);
  assert.ok(result.questionResults.every((item) => item.answered && !item.correct));
  assert.equal(result.observation.suggestion, selectAssessmentSuggestion(result.dimensions));
  assert.match(result.observation.suggestion, /词义/);
});

test("重复作答与非法选项：只接受每题一个有效选项，重复交卷结果一致", () => {
  const first = ASSESSMENT_QUESTIONS[0];
  assert.ok(first);
  assert.equal(gradeAssessmentQuestion(first, first.correctOptionId), true);
  assert.equal(gradeAssessmentQuestion(first, "unknown-option"), false);
  assert.equal(gradeAssessmentQuestion(first, ""), false);
  assert.equal(gradeAssessmentQuestion(first, null), false);
  assert.equal(gradeAssessmentQuestion(first, undefined), false);

  const answers = { ...allCorrectAnswers(), [first.id]: first.options[1]?.id };
  const firstRun = build(answers);
  const secondRun = build(answers);
  assert.deepEqual(firstRun, secondRun);
  assert.equal(firstRun.dimensions.wordMeaning.correct, 0);
  assert.equal(firstRun.answeredCount, 4);
});

test("未测维度：题目子集不含的维度与听力/语法均标未评估", () => {
  const subset = ASSESSMENT_QUESTIONS.filter((question) => question.number === 1);
  const result = build({ "pa-word-1": "a" }, { questions: subset });
  assert.equal(result.totalQuestions, 1);
  assert.equal(result.dimensions.wordMeaning.status, "observed");
  assert.equal(result.dimensions.wordMeaning.total, 1);
  assert.equal(result.dimensions.contrast.status, "unevaluated");
  assert.equal(result.dimensions.contrast.correct, null);
  assert.equal(result.dimensions.contrast.total, 0);
  assert.deepEqual(result.dimensions.contrast.evidenceQuestionNumbers, []);
  assert.equal(result.dimensions.readingLocation.status, "unevaluated");
  assert.equal(result.dimensions.listening.status, "unevaluated");
  assert.equal(result.dimensions.grammar.status, "unevaluated");
  assert.match(result.dimensions.contrast.note, /未覆盖/);
  assert.ok(result.questionResults.every((item) => item.rationale.length > 0));
});

test("自我描述选项式、单列不计分；自由自述清洗且不影响维度结果", () => {
  const scoredWithoutSelf = build(allCorrectAnswers());
  const scoredWithSelf = build(allCorrectAnswers(), {
    selfDescription: {
      selections: {
        focus: ["vocabulary", "turn"],
        habit: ["unknown", "slow"],
        support: ["hint-first"],
      },
      freeText: "  想先练   词义  ",
    },
  });
  assert.equal(scoredWithSelf.selfDescription.isScored, false);
  assert.deepEqual(scoredWithSelf.dimensions, scoredWithoutSelf.dimensions);
  assert.deepEqual(scoredWithSelf.questionResults, scoredWithoutSelf.questionResults);
  assert.equal(scoredWithSelf.observation.suggestion, scoredWithoutSelf.observation.suggestion);
  assert.deepEqual(scoredWithSelf.selfDescription.selections[0].selectedOptionIds, ["vocabulary"]);
  assert.deepEqual(scoredWithSelf.selfDescription.selections[1].selectedOptionIds, ["slow"]);
  assert.equal(scoredWithSelf.selfDescription.freeText, "想先练 词义");
  assert.equal(SELF_DESCRIPTION_PROMPTS.length, 3);
  assert.equal(normalizeSelfDescription().selections.length, 3);
  const longText = "字".repeat(ASSESSMENT_FREE_TEXT_MAX + 30);
  assert.equal(
    normalizeSelfDescription({ freeText: longText }).freeText.length,
    ASSESSMENT_FREE_TEXT_MAX,
  );
});

test("退出与不写正式记录：结果标记未持久化，提交载荷不含分数与自述原文", () => {
  const result = build(allCorrectAnswers(), {
    selfDescription: { selections: { focus: ["vocabulary"] }, freeText: "个人自述内容" },
  });
  assert.equal(result.persisted, false);
  const payload = toAssessmentSubmissionPayload(result);
  assert.equal(payload.goalId, GOAL_ID);
  assert.equal(payload.mode, ASSESSMENT_MODE);
  assert.equal("dimensions" in payload, false);
  assert.equal("correct" in payload, false);
  assert.equal("freeText" in payload, false);
  assert.deepEqual(payload.selfDescriptionOptionIds, { focus: ["vocabulary"] });
  assert.deepEqual(
    Object.keys(payload.answers).sort(),
    ASSESSMENT_QUESTIONS.map((q) => q.id).sort(),
  );
  assert.equal(ASSESSMENT_INTEGRATION_CONTRACT.component, "QuickAssessment");
  assert.match(ASSESSMENT_PERSISTENCE_RECOMMENDATION.writePolicy, /服务端.*重算/);
  assert.match(ASSESSMENT_PERSISTENCE_RECOMMENDATION.readPolicy, /不进入 practice_sessions/);
});

test("目标切换与维度定义：所有 5 个维度有清晰标签，听力与语法恒为未评估", () => {
  assert.deepEqual(
    ASSESSMENT_DIMENSIONS.map((definition) => definition.id),
    ["wordMeaning", "contrast", "readingLocation", "listening", "grammar"],
  );
  const otherGoal = "99999999-8888-4777-8666-555555555555";
  const left = build(allCorrectAnswers(), { goalId: GOAL_ID });
  const right = build(createEmptyAssessmentAnswers(), { goalId: otherGoal });
  assert.equal(left.goalId, GOAL_ID);
  assert.equal(right.goalId, otherGoal);
  assert.notEqual(left.dimensions.wordMeaning.correct, right.dimensions.wordMeaning.correct);
  assert.equal(right.dimensions.listening.status, "unevaluated");
  assert.equal(right.dimensions.grammar.status, "unevaluated");
});
