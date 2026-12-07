import type { ReactElement } from "react";
import type { TopicProgress } from "@/lib/server/practice-store";

export function TopicProgressList({ topics }: { topics: TopicProgress[] }): ReactElement | null {
  if (!topics.length) return null;
  return (
    <section className="surface space-y-3">
      <h2 className="font-semibold">知识点表现</h2>
      <p className="text-sm">
        每项取最近 20 题，按正确率从低到高排列。圆点从左到右为由早到晚的作答。
      </p>
      <ul className="space-y-3">
        {topics.map((t) => (
          <li key={t.topic}>
            <div>
              {t.topic} · {t.correct}/{t.count} ·{" "}
              {t.count < 5 ? "样本不足" : Math.round((t.correct * 100) / t.count) + "%"}
            </div>
            <div
              className="flex flex-wrap gap-1"
              aria-label={t.recent.map((hit) => (hit ? "答对" : "答错")).join("、")}
            >
              {t.recent.map((hit, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={hit ? "text-emerald-700" : "text-amber-700"}
                >
                  {hit ? "●" : "○"}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
