export const REVIEW_INTERVALS_DAYS = [1, 2, 4, 7, 15] as const;

export function nextReviewInterval(currentDays: number, correct: boolean): number {
  if (!correct) return REVIEW_INTERVALS_DAYS[0];
  const index = REVIEW_INTERVALS_DAYS.indexOf(
    currentDays as (typeof REVIEW_INTERVALS_DAYS)[number],
  );
  return REVIEW_INTERVALS_DAYS[Math.min(index < 0 ? 0 : index + 1, REVIEW_INTERVALS_DAYS.length - 1)]!;
}

export function nextReviewDate(now: number, intervalDays: number): number {
  return now + intervalDays * 86400000;
}
