import { WhaleEmptyState } from "@/components/whale-empty-state";
import { SearchFilters, type SearchField } from "@/components/search-filters";
import { BrowsePosition } from "@/components/browse-back";
import { headers } from "next/headers";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { LearningActions, LearningPreferences } from "@/components/learning-actions";
import { sessionAccount } from "@/lib/server/account-auth";
import { learningRecommendations } from "@/lib/server/learning-store";
import { studentGoals, portalPreferences } from "@/lib/server/student-goals";
import { CATEGORY_LABELS, EXAM_CATEGORIES } from "@/domain/exam-catalog";
import type { ReactElement } from "react";
import { ResourceCover } from "@/components/resource-cover";
import { normalizeSearchFilters } from "@/lib/search-filters";
import { ArrowRight, BookOpen } from "lucide-react";
import searchStyles from "@/components/exams/exam-center.module.css";
import cardStyles from "@/components/learning/learning-shelf.module.css";
import styles from "./learn.module.css";
export const dynamic = "force-dynamic";
export default async function Learn({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement | null> {
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  if (!account) return null;
  const filters = normalizeSearchFilters(await searchParams),
    goals = studentGoals(account.id),
    preferences = portalPreferences(account.id);
  const goal = filters.goal ? goals.find((goal) => goal.id === filters.goal) : undefined;
  const invalid = !!filters.goal && !goal;
  const available = invalid
    ? []
    : learningRecommendations(account.id, goal?.id, filters.hidden === "1");
  const categories = new Set(available.map((item) => item.content.category));
  const selectedCategory = EXAM_CATEGORIES.find(([id]) => id === filters.category)?.[0];
  if (selectedCategory) categories.add(selectedCategory);
  const relatedCategory = selectedCategory ?? goal?.category;
  const extra: SearchField[] = [
    { name: "saved", label: "只看收藏", checkbox: true },
    { name: "hidden", label: "包含隐藏资料", checkbox: true },
  ];
  for (const [name, label, key] of [
    ["stage", "备考阶段", "studyStage"],
    ["subject", "科目", "subject"],
  ] as const) {
    const values = [...new Set(available.map((item) => item.content[key]).filter(Boolean))];
    if (values.length || filters[name])
      extra.unshift({ name, label, options: values.map((value) => ({ value, label: value })) });
  }
  const resources = available.filter(
    (item) =>
      (!filters.q ||
        (item.content.title + item.content.text)
          .toLowerCase()
          .includes(filters.q.slice(0, 100).toLowerCase())) &&
      (!filters.category || item.content.category === filters.category) &&
      (!filters.format || item.content.format === filters.format) &&
      (!filters.stage || item.content.studyStage === filters.stage) &&
      (!filters.subject || item.content.subject.includes(filters.subject.slice(0, 120))) &&
      (filters.saved !== "1" || item.saved),
  );
  const page = Math.max(
    1,
    Math.min(Number.parseInt(filters.page ?? "1") || 1, Math.ceil(resources.length / 12) || 1),
  );
  function pageUrl(number: number): string {
    const params = new URLSearchParams(
      Object.entries(filters).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    params.set("page", String(number));
    return `/learn?${params}`;
  }
  const isAllActive = !filters.category && !filters.format && !filters.subject;
  const isPublicBaseActive =
    filters.category === "education-local" && filters.subject !== "竞赛备赛";
  const isCompetitionActive = filters.subject === "竞赛备赛";
  const isPracticeActive = filters.format === "练习";
  return (
    <AppShell activePage="learn">
      <div className={styles.page}>
        <header>
          <div className={styles.pageHeader}>
            <span className={styles.titleMark} aria-hidden="true">
              <BookOpen size={24} strokeWidth={1.8} />
            </span>
            <div>
              <h1 className={styles.pageTitle}>学习资源</h1>
              <p className={styles.pageSubtitle}>为你的考试，找到合适的资料。</p>
            </div>
          </div>
        </header>
        <nav aria-label="学习方向" className={styles.directionTabs}>
          <Link
            className={`${styles.directionTab} ${isAllActive ? styles.directionActive : ""}`}
            href="/learn"
          >
            全部资料
          </Link>
          <Link
            className={`${styles.directionTab} ${isPublicBaseActive ? styles.directionActive : ""}`}
            href="/learn?category=education-local"
          >
            大学公共基础
          </Link>
          <Link
            className={`${styles.directionTab} ${isCompetitionActive ? styles.directionActive : ""}`}
            href="/learn?category=education-local&subject=竞赛备赛"
          >
            竞赛备赛
          </Link>
          <Link
            className={`${styles.directionTab} ${isPracticeActive ? styles.directionActive : ""}`}
            href="/learn?format=练习"
          >
            原创练习
          </Link>
          <Link className={styles.directionTab} href="/learn/sentence">
            长难句拆解
          </Link>
        </nav>
        <BrowsePosition identity={account.id} />
        <div className={`${styles.controls} ${searchStyles.examSearchPage}`}>
          <SearchFilters
            path="/learn"
            filters={filters}
            common={[
              {
                name: "goal",
                label: "考试目标",
                options: goals.map((goal) => ({
                  value: goal.id,
                  label: `${CATEGORY_LABELS[goal.category]} · ${goal.edition}`,
                })),
              },
              { name: "q", label: "资料关键词" },
              {
                name: "category",
                label: "考试 / 方向",
                options: [...categories].map((id) => ({
                  value: id,
                  label: CATEGORY_LABELS[id] || id,
                })),
              },
              {
                name: "format",
                label: "资料形式",
                options: ["考纲", "课程", "资料", "练习", "资讯"].map((value) => ({
                  value,
                  label: value,
                })),
              },
            ]}
            extra={extra}
            submit="查找资料"
          />
          <LearningPreferences {...preferences} />
        </div>
        {invalid && <p role="alert">考试目标不存在，请重新选择。</p>}
        <p role="status" className={styles.resultCount}>
          共{resources.length}条资源{resources.length > 0 && ` · 第${page}页`}
        </p>
        {!resources.length && (
          <WhaleEmptyState
            message={filters.saved === "1" ? "还没有符合条件的收藏" : "暂时没有匹配资料"}
          >
            {!invalid && relatedCategory && (
              <div className="mb-3 flex flex-col items-center gap-2">
                {(goal ||
                  filters.q ||
                  filters.subject ||
                  filters.format ||
                  filters.stage ||
                  filters.saved === "1") && (
                  <Link href={`/learn?category=${relatedCategory}`} className="button-secondary">
                    只按考试类别查找
                  </Link>
                )}
                <Link
                  href={`/exams?category=${relatedCategory}#exam-directory`}
                  className="inline-flex min-h-11 items-center underline"
                >
                  查看{CATEGORY_LABELS[relatedCategory]}报考信息
                </Link>
              </div>
            )}
            <Link href="/learn" className="button-primary">
              清除筛选
            </Link>
          </WhaleEmptyState>
        )}
        <div className={styles.resourceGrid}>
          {resources.slice((page - 1) * 12, page * 12).map((item) => (
            <article key={item.id} className={`resource-card ${cardStyles.card}`}>
              <ResourceCover
                category={item.content.category}
                format={item.content.format}
                label={CATEGORY_LABELS[item.content.category] ?? item.content.category}
                subject={item.content.subject}
                saved={item.saved}
              />
              <div className={cardStyles.cardBody}>
                <p className={cardStyles.cardCategory}>
                  {CATEGORY_LABELS[item.content.category] ?? item.content.category}
                </p>
                <h2 className={cardStyles.cardTitle}>
                  <Link href={`/learn/${item.id}?returnTo=${encodeURIComponent(pageUrl(page))}`}>
                    {item.content.title}
                  </Link>
                </h2>
                <p className={cardStyles.cardSummary}>
                  {item.content.text.startsWith("此条为公开官方入口导航")
                    ? "考试介绍、考纲与官方资料入口。"
                    : !item.content.summary ||
                        /少量|不是NCRE|非完整考纲|不代表已读取/.test(item.content.summary)
                      ? item.content.text.slice(0, 180)
                      : item.content.summary}
                </p>
                <p className={cardStyles.cardMeta}>
                  {item.content.author}
                  {item.content.fee !== "未知" ? ` · ${item.content.fee}` : ""}
                  {item.content.sourceType === "非官方参考" ? " · 第三方参考" : ""}
                  {item.content.disposition !== "现行" ? ` · ${item.content.disposition}` : ""}
                </p>
              </div>
              <div className={cardStyles.cardFooter}>
                <Link
                  className={cardStyles.viewLink}
                  href={`/learn/${item.id}?returnTo=${encodeURIComponent(pageUrl(page))}`}
                >
                  查看资料
                  <ArrowRight size={18} aria-hidden="true" />
                  <span className="sr-only"> →</span>
                </Link>
                <LearningActions
                  id={item.id}
                  saved={item.saved}
                  seen={item.seen}
                  dismissed={item.dismissed}
                />
              </div>
            </article>
          ))}
        </div>
        {resources.length > 12 && (
          <nav aria-label="学习资料分页" className={styles.pagination}>
            {page > 1 && <Link href={pageUrl(page - 1)}>上一页</Link>}
            {page * 12 < resources.length && <Link href={pageUrl(page + 1)}>下一页</Link>}
          </nav>
        )}
      </div>
    </AppShell>
  );
}
