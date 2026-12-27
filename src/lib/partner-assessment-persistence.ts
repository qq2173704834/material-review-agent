import type { AssessmentResult } from "./partner-assessment-types";

/**
 * Integration contract for A. This module contains no database access.
 * B3 first version keeps the quick self-check strictly client-side: no formal
 * practice_sessions row, no mastery update, no score prediction, no model call.
 */

export const ASSESSMENT_INTEGRATION_CONTRACT = {
  component: "QuickAssessment",
  importPath: "@/components/partner-assessment",
  props: ["goalId", "onComplete", "onSkip"] as const,
  resultType: "AssessmentResult",
} as const;

export interface AssessmentPersistenceRecommendation {
  table: string;
  ownerColumns: readonly string[];
  payloadColumns: readonly string[];
  writePolicy: string;
  readPolicy: string;
  reasons: readonly string[];
}

export const ASSESSMENT_PERSISTENCE_RECOMMENDATION: AssessmentPersistenceRecommendation = {
  table: "partner_quick_assessments (建议新增，首版不建表)",
  ownerColumns: [
    "user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE",
    "goal_id TEXT NOT NULL REFERENCES student_goals(id) ON DELETE CASCADE",
  ],
  payloadColumns: [
    "id TEXT PRIMARY KEY",
    "sample_version TEXT NOT NULL  -- 对应 result.mode，例如 quick_fixed_sample_v1",
    "answers_json TEXT NOT NULL    -- 仅题号与选项 ID，不含自述原文",
    "dimensions_json TEXT NOT NULL -- 由服务端从固定样题重算，不信任客户端分数",
    "self_description_json TEXT    -- 仅选项 ID；自由自述需学生显式确认才另存",
    "created_at INTEGER NOT NULL",
  ],
  writePolicy:
    "仅在学生点击交卷时由认证服务端写入；服务端用 sessionAccount 复核目标归属、按固定样题版本重算 correct/total 与证据题号，拒绝客户端传入分数或 mode；按 (user_id, goal_id, sample_version) 可保留最近一次或指定保留次数，重新测产生新提交而非覆盖历史观察。",
  readPolicy:
    "读取必须复核 user_id 与 goal_id 归属，仅作「自我了解」的初步观察展示，不进入 practice_sessions、错题本、掌握度、正式成绩或总分预测，不参与能力达标判定，不自动发送给外部模型。",
  reasons: [
    "前端自测仅 4 道固定文字样题，样本量小且无可靠音频，不能作为可信正式成绩。",
    "image/audio/written 真实能力需由既有客观判分与正式练习流程产生，避免污染画像与复习算法。",
    "自述为自我描述，不计分；自由文本可能含敏感信息，默认只在当前组件内短暂展示。",
  ],
};

/** Strict client-side payload A may pass to a future persistence endpoint. */
export function toAssessmentSubmissionPayload(result: AssessmentResult): {
  goalId: string;
  mode: AssessmentResult["mode"];
  answers: Record<string, string | null>;
  selfDescriptionOptionIds: Record<string, string[]>;
  submittedAt: string;
} {
  return {
    goalId: result.goalId,
    mode: result.mode,
    answers: Object.fromEntries(
      result.questionResults.map((item) => [item.questionId, item.selectedOptionId]),
    ),
    selfDescriptionOptionIds: Object.fromEntries(
      result.selfDescription.selections
        .filter((selection) => selection.selectedOptionIds.length > 0)
        .map((selection) => [selection.promptId, selection.selectedOptionIds]),
    ),
    submittedAt: result.submittedAt,
  };
}
