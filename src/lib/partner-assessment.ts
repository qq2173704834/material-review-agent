import type {
  AssessmentAnswers,
  AssessmentDimensionDefinition,
  AssessmentDimensionId,
  AssessmentDimensionScore,
  AssessmentMode,
  AssessmentQuestion,
  AssessmentQuestionResult,
  AssessmentResult,
  SelfDescription,
  SelfDescriptionInput,
  SelfDescriptionPrompt,
  SelfDescriptionSelection,
} from "./partner-assessment-types";

export type {
  AssessmentAnswers,
  AssessmentDimensionDefinition,
  AssessmentDimensionId,
  AssessmentDimensionScore,
  AssessmentDimensionStatus,
  AssessmentMode,
  AssessmentObservation,
  AssessmentOption,
  AssessmentQuestion,
  AssessmentQuestionResult,
  AssessmentResult,
  SelfDescription,
  SelfDescriptionInput,
  SelfDescriptionPrompt,
  SelfDescriptionSelection,
} from "./partner-assessment-types";

export const ASSESSMENT_MODE: AssessmentMode = "quick_fixed_sample_v1";
export const ASSESSMENT_SAMPLE_LABEL = "快速摸底 · 固定样题";
export const ASSESSMENT_FREE_TEXT_MAX = 120;
export const ASSESSMENT_UNEVALUATED_LABEL = "未评估";

export const ASSESSMENT_DISCLAIMER = "做 4 道小题，看看哪些地方值得多练。";

export const ASSESSMENT_DIMENSIONS: readonly AssessmentDimensionDefinition[] = [
  {
    id: "wordMeaning",
    label: "词义理解",
    description: "结合上下文验证陌生词含义",
    unevaluatedReason: null,
  },
  {
    id: "contrast",
    label: "转折理解",
    description: "抓住转折后的决定与立场",
    unevaluatedReason: null,
  },
  {
    id: "readingLocation",
    label: "阅读定位",
    description: "按题干条件追到原文句子",
    unevaluatedReason: null,
  },
  {
    id: "listening",
    label: "听力转折",
    description: "语音材料中的转折信息",
    unevaluatedReason: "本次文字样题不评估听力，需使用听力专项练习。",
  },
  {
    id: "grammar",
    label: "语法结构",
    description: "句法与结构分析",
    unevaluatedReason: "本次 4 道文字题未覆盖语法结构。",
  },
];

/**
 * Four original, human-verifiable text items adapted from the project's own
 * `自有原创` CET-6 resources in src/domain/national-lessons.json.
 * Passages are verbatim excerpts; no downloaded question bank and no model generation.
 */
export const ASSESSMENT_QUESTIONS: readonly AssessmentQuestion[] = [
  {
    id: "pa-word-1",
    number: 1,
    dimension: "wordMeaning",
    passage:
      "The route looked feasible on the map. The team could reach every sampling site by bicycle and return before the lab closed. The alternative route crossed a river with no nearby bridge.",
    stem: "结合上下文，feasible 在句中的意思最接近哪一项？",
    options: [
      { id: "a", label: "可行的" },
      { id: "b", label: "风景优美的" },
      { id: "c", label: "昂贵的" },
      { id: "d", label: "已批准的" },
    ],
    correctOptionId: "a",
    rationale:
      "第二句说明骑车能到达每个采样点并在实验室关闭前返回，第三句用「要过河且附近没有桥」的替代路线作对比，因此 feasible 指「可行的」。原文没有描写风景、费用或审批，把「可行的」代回原句也最通顺。",
    sourceTitle: "从上下文验证陌生词的含义",
    sourceKey: "cet6-word-context",
    sourcePermission: "自有原创",
  },
  {
    id: "pa-turn-1",
    number: 2,
    dimension: "contrast",
    passage:
      "Mia: I booked the library room for our survey meeting. Leo: That would be quiet, but the room closes before the volunteers arrive. Mia: In that case, let's keep the time and use the student café upstairs. Leo: Fine. I'll put a sign on the library door.",
    stem: "志愿者最后应该去哪里参加调研会议？",
    options: [
      { id: "a", label: "图书馆房间" },
      { id: "b", label: "楼上的学生咖啡厅" },
      { id: "c", label: "图书馆门口" },
      { id: "d", label: "会议改到另一个时间" },
    ],
    correctOptionId: "b",
    rationale:
      "but 提示图书馆房间虽安静却闭馆太早，In that case 引出最终决定：keep the time and use the student café upstairs。时间未变，地点改为楼上学生咖啡厅；图书馆门口的指示牌只是告知改址，不是开会地点。本题为文字样题，不用于评估听力。",
    sourceTitle: "听出转折之后的决定",
    sourceKey: "cet6-listening-turn",
    sourcePermission: "自有原创",
  },
  {
    id: "pa-locate-1",
    number: 3,
    dimension: "readingLocation",
    passage:
      "The engineering club lent sensors to three classes. Each class logged air temperatures near the entrance for a week. Only the evening class repeated the measurements in the courtyard. Its teacher wanted to see whether the shaded benches stayed cooler after sunset.",
    stem: "Which students collected data in two places?",
    options: [
      { id: "a", label: "The engineering club" },
      { id: "b", label: "All three classes" },
      { id: "c", label: "The evening class" },
      { id: "d", label: "The teacher" },
    ],
    correctOptionId: "c",
    rationale:
      "题干限定 two places。三组都在入口记录了一周，只有晚班（Only the evening class）又在院子重复测量，因此晚班收集了两个地点的数据。工程社团只出借传感器，老师只是想比较阴凉长椅的温度，都不是两处采集者。",
    sourceTitle: "仔细阅读：从题干追到原句",
    sourceKey: "cet6-reading-locate",
    sourcePermission: "自有原创",
  },
  {
    id: "pa-turn-2",
    number: 4,
    dimension: "contrast",
    passage:
      "The supplier calls the new booking system effortless. Students in our pilot group did find empty rooms more quickly. Yet several could not cancel a reservation on their phones. A wider launch would be sensible once cancellation works on smaller screens.",
    stem: "作者对全面推广新预约系统的态度更接近哪一项？",
    options: [
      { id: "a", label: "完全支持，因为供应商称它毫不费力" },
      { id: "b", label: "有条件支持，需先解决小屏取消预约" },
      { id: "c", label: "完全反对，因为试用时没找到空房间" },
      { id: "d", label: "认为手机取消功能已经修好" },
    ],
    correctOptionId: "b",
    rationale:
      "effortless 是供应商的说法，不能直接当作作者立场；did find empty rooms more quickly 是试用中承认的优点。Yet 转折提出小屏无法取消预约，末句 would be sensible once ... 给出推广条件，说明是有条件支持，且并未表示问题已经修复。",
    sourceTitle: "作者态度：区分引述与立场",
    sourceKey: "cet6-reading-attitude",
    sourcePermission: "自有原创",
  },
];

export const SELF_DESCRIPTION_PROMPTS: readonly SelfDescriptionPrompt[] = [
  {
    id: "focus",
    question: "这次最想先提升哪一块？",
    allowMultiple: false,
    options: [
      { id: "vocabulary", label: "词义与搭配" },
      { id: "turn", label: "转折与态度" },
      { id: "location", label: "阅读定位" },
      { id: "unsure", label: "还不确定" },
    ],
  },
  {
    id: "habit",
    question: "做阅读题时更常遇到哪种情况？",
    allowMultiple: false,
    options: [
      { id: "slow", label: "生词多，读得慢" },
      { id: "miss-point", label: "看懂句子但抓不住重点" },
      { id: "rushed", label: "时间紧，容易先看选项" },
      { id: "steady", label: "基本跟得上" },
    ],
  },
  {
    id: "support",
    question: "希望练习时怎么给提示？",
    allowMultiple: false,
    options: [
      { id: "hint-first", label: "先给提示，再讲答案" },
      { id: "direct", label: "直接看答案和依据" },
      { id: "short-passage", label: "多做短段落定位" },
    ],
  },
];

export function createEmptyAssessmentAnswers(
  questions: readonly AssessmentQuestion[] = ASSESSMENT_QUESTIONS,
): AssessmentAnswers {
  const answers: AssessmentAnswers = {};
  for (const question of questions) answers[question.id] = "";
  return answers;
}

export function gradeAssessmentQuestion(
  question: AssessmentQuestion,
  selectedOptionId: string | null | undefined,
): boolean {
  if (!selectedOptionId) return false;
  return question.options.some(
    (option) => option.id === selectedOptionId && selectedOptionId === question.correctOptionId,
  );
}

export function formatDimensionScore(score: AssessmentDimensionScore): string {
  return score.status === "unevaluated" || score.correct === null
    ? ASSESSMENT_UNEVALUATED_LABEL
    : `${score.correct} / ${score.total}`;
}

export function normalizeSelfDescription(input: SelfDescriptionInput = {}): SelfDescription {
  const selections: SelfDescriptionSelection[] = [];
  for (const prompt of SELF_DESCRIPTION_PROMPTS) {
    const rawIds = input.selections?.[prompt.id] ?? [];
    const uniqueIds = [...new Set(rawIds)].filter((id) =>
      prompt.options.some((option) => option.id === id),
    );
    const chosenIds = prompt.allowMultiple ? uniqueIds : uniqueIds.slice(0, 1);
    const labels = chosenIds.map(
      (id) => prompt.options.find((option) => option.id === id)?.label ?? "",
    );
    selections.push({
      promptId: prompt.id,
      question: prompt.question,
      selectedOptionIds: chosenIds,
      selectedLabels: labels,
    });
  }
  const freeText = (input.freeText ?? "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, ASSESSMENT_FREE_TEXT_MAX);
  return { selections, freeText, isScored: false };
}

const SUGGESTION_BY_DIMENSION: Record<AssessmentDimensionId, string> = {
  wordMeaning: "先练「用上下文验证词义」：圈出解释性句子和对比信息，把候选释义代回原句再定答案。",
  contrast: "读转折句时先停一下，标出 but / Yet / In that case 后面的决定或立场，再和前半句对照。",
  readingLocation: "做定位题先拆题干的对象、动作和限制条件，找到路标后多读上下两句确认谁做了什么。",
  listening: "本次没有可靠音频，暂不评估听力；可在有音频材料时单独做听力转折练习。",
  grammar: "本次样题未覆盖语法结构，暂不评估；可后续补充专门的语法观察题。",
};

export function selectAssessmentSuggestion(
  dimensions: Record<AssessmentDimensionId, AssessmentDimensionScore>,
): string {
  const observed = ASSESSMENT_DIMENSIONS.map((definition) => dimensions[definition.id]).filter(
    (score): score is AssessmentDimensionScore =>
      score.status === "observed" && score.total > 0 && score.correct !== null,
  );
  if (observed.length === 0) return "先完成至少一道文字样题，再看按维度的初步观察。";
  let weakest = observed[0]!;
  let weakestRatio = (weakest.correct ?? 0) / weakest.total;
  for (const score of observed.slice(1)) {
    const ratio = (score.correct ?? 0) / score.total;
    if (ratio < weakestRatio) {
      weakest = score;
      weakestRatio = ratio;
    }
  }
  return SUGGESTION_BY_DIMENSION[weakest.dimension];
}

export interface BuildAssessmentResultInput {
  goalId: string;
  answers: AssessmentAnswers;
  selfDescription?: SelfDescriptionInput;
  submittedAt?: string;
  questions?: readonly AssessmentQuestion[];
}

export function buildAssessmentResult(input: BuildAssessmentResultInput): AssessmentResult {
  const questions = input.questions ?? ASSESSMENT_QUESTIONS;
  const submittedAt = input.submittedAt ?? new Date().toISOString();
  const questionResults: AssessmentQuestionResult[] = questions.map((question) => {
    const rawSelection = input.answers[question.id];
    const selectedOptionId =
      rawSelection && question.options.some((option) => option.id === rawSelection)
        ? rawSelection
        : null;
    const answered = selectedOptionId !== null;
    const correct = gradeAssessmentQuestion(question, selectedOptionId);
    return {
      questionId: question.id,
      questionNumber: question.number,
      dimension: question.dimension,
      dimensionLabel:
        ASSESSMENT_DIMENSIONS.find((definition) => definition.id === question.dimension)?.label ??
        question.dimension,
      passage: question.passage,
      stem: question.stem,
      options: question.options,
      selectedOptionId,
      correctOptionId: question.correctOptionId,
      correct,
      answered,
      rationale: question.rationale,
      sourceTitle: question.sourceTitle,
    };
  });

  const dimensions = {} as Record<AssessmentDimensionId, AssessmentDimensionScore>;
  for (const definition of ASSESSMENT_DIMENSIONS) {
    const items = questionResults.filter((result) => result.dimension === definition.id);
    if (items.length === 0) {
      dimensions[definition.id] = {
        dimension: definition.id,
        label: definition.label,
        status: "unevaluated",
        correct: null,
        total: 0,
        evidenceQuestionNumbers: [],
        display: ASSESSMENT_UNEVALUATED_LABEL,
        note:
          definition.unevaluatedReason ??
          `本次 ${questions.length} 道文字样题未覆盖${definition.label}。`,
      };
      continue;
    }
    const correct = items.filter((result) => result.correct).length;
    dimensions[definition.id] = {
      dimension: definition.id,
      label: definition.label,
      status: "observed",
      correct,
      total: items.length,
      evidenceQuestionNumbers: items.map((result) => result.questionNumber),
      display: `${correct} / ${items.length}`,
      note: null,
    };
  }

  return {
    goalId: input.goalId,
    mode: ASSESSMENT_MODE,
    sampleLabel: ASSESSMENT_SAMPLE_LABEL,
    submittedAt,
    persisted: false,
    answeredCount: questionResults.filter((result) => result.answered).length,
    totalQuestions: questions.length,
    unansweredQuestionNumbers: questionResults
      .filter((result) => !result.answered)
      .map((result) => result.questionNumber),
    dimensions,
    questionResults,
    selfDescription: normalizeSelfDescription(input.selfDescription),
    observation: {
      confidence: "preliminary",
      sampleLabel: ASSESSMENT_SAMPLE_LABEL,
      note: `本次答题小结 · 少量样本，仅作初步观察。`,
      suggestion: selectAssessmentSuggestion(dimensions),
    },
  };
}

export function getAssessmentQuestionByNumber(
  questionNumber: number,
  questions: readonly AssessmentQuestion[] = ASSESSMENT_QUESTIONS,
): AssessmentQuestion | undefined {
  return questions.find((question) => question.number === questionNumber);
}
