export async function register(): Promise<void> {
  // Next also compiles this entry for Edge. Keep Node imports inside its
  // statically eliminated branch rather than after an early return.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.REVIEW_AUTH_MODE === "legacy-test" || process.env.EXAM_SCHEDULER === "off")
      return;
    const { goalReviewTick } = await import("@/lib/server/goal-review");
    const { collectorTick } = await import("@/lib/server/exam-collector");
    const state = globalThis as typeof globalThis & { __examTimer?: ReturnType<typeof setInterval> };
    if (!state.__examTimer) {
      void collectorTick().catch(() => undefined);
      void goalReviewTick().catch(() => undefined);
      state.__examTimer = setInterval(() => {
        void collectorTick().catch(() => undefined);
        void goalReviewTick().catch(() => undefined);
      }, 60000);
      state.__examTimer.unref();
    }
  }
}
