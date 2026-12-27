/** Types for the CET-6 fixed-sample quick self-check. No formal score or DB record. */

export type AssessmentDimensionId =
  "wordMeaning" | "contrast" | "readingLocation" | "listening" | "grammar";

export type AssessmentDimensionStatus = "observed" | "unevaluated";

export type AssessmentMode = "quick_fixed_sample_v1";

export interface AssessmentDimensionDefinition {
  id: AssessmentDimensionId;
  label: string;
  description: string;
  unevaluatedReason: string | null;
}

export interface AssessmentOption {
  id: string;
  label: string;
}

export interface AssessmentQuestion {
  id: string;
  number: number;
  dimension: AssessmentDimensionId;
  passage: string;
  stem: string;
  options: readonly AssessmentOption[];
  correctOptionId: string;
  rationale: string;
  sourceTitle: string;
  sourceKey: string;
  sourcePermission: "自有原创";
}

export interface AssessmentQuestionResult {
  questionId: string;
  questionNumber: number;
  dimension: AssessmentDimensionId;
  dimensionLabel: string;
  passage: string;
  stem: string;
  options: readonly AssessmentOption[];
  selectedOptionId: string | null;
  correctOptionId: string;
  correct: boolean;
  answered: boolean;
  rationale: string;
  sourceTitle: string;
}

export interface AssessmentDimensionScore {
  dimension: AssessmentDimensionId;
  label: string;
  status: AssessmentDimensionStatus;
  correct: number | null;
  total: number;
  evidenceQuestionNumbers: number[];
  display: string;
  note: string | null;
}

export interface SelfDescriptionPrompt {
  id: string;
  question: string;
  allowMultiple: boolean;
  options: readonly AssessmentOption[];
}

export interface SelfDescriptionSelection {
  promptId: string;
  question: string;
  selectedOptionIds: string[];
  selectedLabels: string[];
}

export interface SelfDescription {
  selections: SelfDescriptionSelection[];
  freeText: string;
  isScored: false;
}

export interface SelfDescriptionInput {
  selections?: Record<string, readonly string[]>;
  freeText?: string;
}

export type AssessmentAnswers = Record<string, string>;

export interface AssessmentObservation {
  confidence: "preliminary";
  sampleLabel: string;
  note: string;
  suggestion: string;
}

export interface AssessmentResult {
  goalId: string;
  mode: AssessmentMode;
  sampleLabel: string;
  submittedAt: string;
  persisted: false;
  answeredCount: number;
  totalQuestions: number;
  unansweredQuestionNumbers: number[];
  dimensions: Record<AssessmentDimensionId, AssessmentDimensionScore>;
  questionResults: AssessmentQuestionResult[];
  selfDescription: SelfDescription;
  observation: AssessmentObservation;
}
