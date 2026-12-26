"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState, type ReactElement } from "react";
import type { TopicProgress } from "@/lib/server/practice-store";
import type { PracticeMistake } from "@/lib/server/practice-store";
import { paginateVoyageTopics } from "@/lib/voyage";
import styles from "./voyage/voyage.module.css";

const KnowledgeStarMap = dynamic(
  () => import("./voyage/knowledge-star-map").then((module) => module.KnowledgeStarMap),
  { ssr: false, loading: () => <div className={styles.loading} aria-label="正在载入知识图谱" /> },
);

function statusFor(topic: TopicProgress): string {
  if (topic.count < 5) return "记录较少";
  const ratio = topic.correct / topic.count;
  if (ratio < 0.6) return "优先练习";
  if (ratio < 0.8) return "继续巩固";
  return "掌握较好";
}

export function TopicProgressList({
  topics,
  mistakes = [],
  goalId,
  defaultView = "list",
}: {
  topics: TopicProgress[];
  mistakes?: PracticeMistake[];
  goalId?: string;
  defaultView?: "list" | "map";
}): ReactElement | null {
  const [view, setView] = useState<"list" | "map">(defaultView);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const { pageCount, pageIndex, visibleTopics } = useMemo(
    () => paginateVoyageTopics(topics, query, page),
    [topics, query, page],
  );
  const active = visibleTopics.find((topic) => topic.topic === selected) ?? visibleTopics[0];
  const relatedMistakes = active
    ? mistakes.filter((mistake) => mistake.topic === active.topic).slice(0, 3)
    : [];
  if (!topics.length) return null;

  return (
    <section className="surface prep-topic-panel space-y-4">
      <div className="prep-topic-head flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">知识点表现</h2>
          <p className="mt-1 text-sm text-muted-foreground">查看近期练习中的优势和薄弱项</p>
        </div>
        <div
          className="prep-view-switch flex rounded-full bg-muted p-1"
          role="group"
          aria-label="知识点展示方式"
        >
          <button
            type="button"
            className={"min-h-11 rounded-full px-3 text-sm " + (view === "list" ? "bg-white" : "")}
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            列表
          </button>
          <button
            type="button"
            className={"min-h-11 rounded-full px-3 text-sm " + (view === "map" ? "bg-white" : "")}
            aria-pressed={view === "map"}
            onClick={() => setView("map")}
          >
            星图
          </button>
        </div>
      </div>
      {view === "map" && visibleTopics.length > 0 && (
        <div className="prep-star-panel overflow-hidden rounded-3xl bg-[#102d4b]">
          <div className="prep-star-panel-head">
            <p>知识点星图</p>
            <span>点按星体查看掌握情况；也可切回列表或使用下方列表选择</span>
          </div>
          <div className="prep-star-stage">
            <span className="prep-star-deco" aria-hidden="true" />
            <KnowledgeStarMap
              topics={visibleTopics}
              selectedTopic={active?.topic ?? ""}
              onSelect={setSelected}
              onFallback={() => setView("list")}
            />
          </div>
          <div className="prep-star-legend" aria-hidden="true">
            <span>
              <i style={{ backgroundColor: "#9baec2" }} /> 记录较少
            </span>
            <span>
              <i style={{ backgroundColor: "#fb7185" }} /> 优先练习
            </span>
            <span>
              <i style={{ backgroundColor: "#f8bb62" }} /> 继续巩固
            </span>
            <span>
              <i style={{ backgroundColor: "#56d3ae" }} /> 掌握较好
            </span>
          </div>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_17rem]">
        <ul className="grid content-start gap-2 sm:grid-cols-2">
          <li className="sm:col-span-2">
            <label className="sr-only" htmlFor="topic-progress-search">
              搜索知识点
            </label>
            <input
              id="topic-progress-search"
              className="min-h-11 w-full rounded-xl border px-3"
              placeholder="搜索知识点"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          </li>
          {visibleTopics.map((topic) => {
            const mastery = topic.count < 5 ? 0 : topic.correct / topic.count;
            const status = statusFor(topic);
            const color =
              topic.count < 5
                ? "bg-slate-400"
                : mastery < 0.6
                  ? "bg-rose-600"
                  : mastery < 0.8
                    ? "bg-amber-500"
                    : "bg-emerald-600";
            return (
              <li key={topic.topic}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left"
                  aria-pressed={active?.topic === topic.topic}
                  onClick={() => setSelected(topic.topic)}
                >
                  <span aria-hidden="true" className={"h-3 w-3 shrink-0 rounded-full " + color} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{topic.topic}</span>
                    <span className="text-xs text-muted-foreground">
                      {topic.correct}/{topic.count} · {status}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {topic.count ? Math.round(mastery * 100) + "%" : "—"}
                  </span>
                </button>
              </li>
            );
          })}
          {!visibleTopics.length && (
            <li className="text-sm text-muted-foreground">没有匹配的知识点</li>
          )}
          {pageCount > 1 && (
            <li className="flex items-center justify-between sm:col-span-2">
              <button
                className="button-secondary min-h-11"
                type="button"
                disabled={pageIndex === 0}
                onClick={() => setPage(pageIndex - 1)}
              >
                上一页
              </button>
              <span className="text-sm text-muted-foreground">
                {pageIndex + 1} / {pageCount}
              </span>
              <button
                className="button-secondary min-h-11"
                type="button"
                disabled={pageIndex + 1 >= pageCount}
                onClick={() => setPage(pageIndex + 1)}
              >
                下一页
              </button>
            </li>
          )}
        </ul>
        {active ? (
          <aside className="rounded-2xl bg-[#f5f3fc] p-4">
            <p className="text-sm text-muted-foreground">当前知识点</p>
            <h3 className="mt-1 font-semibold">{active.topic}</h3>
            <p className="mt-2 text-sm">
              {active.correct}/{active.count} 题答对 · {statusFor(active)}
            </p>
            {relatedMistakes.length > 0 && (
              <div className="mt-4 space-y-2">
                <h3 className="text-sm font-semibold">关联错题</h3>
                {relatedMistakes.map((mistake) => (
                  <div key={mistake.id} className="rounded-xl bg-white/80 p-3 text-sm">
                    <p>{mistake.stem}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      你的答案：{mistake.response.join("、") || "未记录"}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {goalId && (
              <Link
                className="button-primary mt-4 inline-flex min-h-11 items-center"
                href={`/practice?${new URLSearchParams({ goal: goalId, topic: active.topic })}`}
              >
                开始专项练习
              </Link>
            )}
          </aside>
        ) : (
          <aside className="rounded-2xl bg-[#f5f3fc] p-4 text-sm text-muted-foreground">
            选择一个知识点查看表现
          </aside>
        )}
      </div>
    </section>
  );
}
