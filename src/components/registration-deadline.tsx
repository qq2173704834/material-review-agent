"use client";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { registrationDeadline } from "@/lib/registration-deadline";
import { examCardState, type ExamCardState } from "@/lib/exam-card-state";
import styles from "./exams/exam-center.module.css";

function useCurrentTime(initialNow: number): number {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const update = (): void => setNow(Date.now());
    const timer = setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}

interface ScheduleProps {
  disposition: string;
  timeline: Array<{ label: string; value: string; endValue?: string }>;
  title?: string;
  initialNow: number;
  stage?: string;
}

function badgeClass(state: ExamCardState): string {
  const token =
    state.kind === "registration"
      ? state.label === "报名时刻待确认"
        ? styles.statusUrgent
        : styles.statusRegistration
      : state.kind === "exam"
        ? styles.statusExam
        : state.kind === "upcoming"
          ? styles.statusUpcoming
          : state.kind === "closed"
            ? styles.statusClosed
            : state.kind === "paused"
              ? styles.statusPaused
              : styles.statusUrgent;
  return token ?? "";
}

export function ExamStatus(props: ScheduleProps): ReactElement {
  const now = useCurrentTime(props.initialNow);
  const state = examCardState(props, now);
  return (
    <span
      className={`${styles.statusBadge} ${badgeClass(state)}`}
      title={state.detail}
      aria-label="考试状态"
    >
      <span aria-hidden="true" className={styles.statusDot} />
      {state.label}
    </span>
  );
}

export function RegistrationDeadline({
  disposition,
  timeline,
  initialNow,
  stage,
}: ScheduleProps): ReactElement | null {
  const now = useCurrentTime(initialNow);
  const deadline = registrationDeadline({ disposition, timeline }, now);
  if (stage && stage !== "招考报名" && !timeline.some((point) => point.label === "报名截止"))
    return null;
  return (
    <div className={styles.deadlineBox} aria-label="报名截止提醒">
      <p className={deadline.urgent ? styles.deadlineUrgent : styles.deadlineNormal}>
        {deadline.label}
      </p>
      {deadline.date && <p className={styles.deadlineDate}>截止：{deadline.date}</p>}
    </div>
  );
}
