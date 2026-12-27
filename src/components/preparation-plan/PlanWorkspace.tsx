"use client";

import type { ReactElement, RefObject } from "react";
import { ArrowLeft } from "lucide-react";
import { CATEGORY_LABELS } from "@/domain/exam-catalog";
import type { StudentGoal } from "@/domain/student-goal";
import type { PlanItem, PrepDraft, PrepState } from "@/domain/preparation";
import { DraftReview } from "./DraftReview";
import { PlanSetup } from "./PlanSetup";
import { PlanTools } from "./PlanTools";
import type { SendCommand, SendResult } from "./types";
import styles from "./plan.module.css";

export interface PlanWorkspaceProps {
  goal: StudentGoal;
  today: string;
  state: PrepState;
  busy: boolean;
  generating: boolean;
  genError: string;
  dates: string[];
  onDatesChange: (dates: string[]) => void;
  minutesText: string;
  onMinutesTextChange: (value: string) => void;
  preference: string;
  onPreferenceChange: (value: string) => void;
  activeDraftId: string | null;
  onSelectDraft: (id: string | null) => void;
  onGenerate: () => void;
  onCancelGenerate: () => void;
  onBack: () => void;
  titleRef: RefObject<HTMLHeadingElement | null>;
  send: SendCommand;
  onSaveDraft: (draftId: string, items: PlanItem[]) => Promise<SendResult>;
  onAdopt: (
    draftId: string,
    replace: boolean,
    selected: number[],
    addedCount: number,
  ) => Promise<SendResult>;
  onRegenerate: (draft: PrepDraft) => void;
  onOpenRoadmap: () => void;
  onDraftDirtyChange: (dirty: boolean) => void;
}

export function PlanWorkspace({
  goal,
  today,
  state,
  busy,
  generating,
  genError,
  dates,
  onDatesChange,
  minutesText,
  onMinutesTextChange,
  preference,
  onPreferenceChange,
  activeDraftId,
  onSelectDraft,
  onGenerate,
  onCancelGenerate,
  onBack,
  titleRef,
  send,
  onSaveDraft,
  onAdopt,
  onRegenerate,
  onOpenRoadmap,
  onDraftDirtyChange,
}: PlanWorkspaceProps): ReactElement {
  const draft = activeDraftId
    ? (state.drafts.find((item) => item.id === activeDraftId) ?? null)
    : null;
  const goalName = CATEGORY_LABELS[goal.category] ?? goal.category;
  const goalMeta = [goal.studyStage, goal.subject, goal.region].filter(Boolean).join(" · ");
  return (
    <div className={`${styles.root}${draft ? "" : ` ${styles.withBar} ${styles.withTabletBar}`}`}>
      <div className={styles.titleRow}>
        <h2 className={styles.title} tabIndex={-1} ref={titleRef}>
          {draft ? "核对计划草稿" : "制定学习计划"}
        </h2>
        <button type="button" className={styles.backBtn} onClick={onBack}>
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          返回备考路线
        </button>
      </div>
      {draft ? (
        <div className={`${styles.board} ${styles.reviewBoard}`}>
          <DraftReview
            key={draft.id}
            draft={draft}
            tasks={state.tasks}
            today={today}
            busy={busy}
            onSave={onSaveDraft}
            onAdopt={onAdopt}
            onRegenerate={onRegenerate}
            onOpenRoadmap={onOpenRoadmap}
            onDirtyChange={onDraftDirtyChange}
          />
        </div>
      ) : (
        <PlanSetup
          goalName={goalName}
          goalMeta={goalMeta}
          today={today}
          dates={dates}
          onDatesChange={onDatesChange}
          minutesText={minutesText}
          onMinutesTextChange={onMinutesTextChange}
          preference={preference}
          onPreferenceChange={onPreferenceChange}
          generating={generating}
          genError={genError}
          onGenerate={onGenerate}
          onCancelGenerate={onCancelGenerate}
        />
      )}
      <PlanTools
        drafts={state.drafts}
        history={state.history}
        tasksCount={state.tasks.length}
        busy={busy}
        send={send}
        openDraftId={activeDraftId}
        onOpenDraft={(id) => onSelectDraft(id)}
      />
    </div>
  );
}
