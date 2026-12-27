import { WhaleEmptyState } from "@/components/whale-empty-state";
import { examTimeline } from "@/lib/exam-timeline";
import { headers } from "next/headers";
import { sessionAccount } from "@/lib/server/account-auth";
import { BrowsePosition } from "@/components/browse-back";
import { normalizeSearchFilters } from "@/lib/search-filters";
import { SearchFilters, type SearchField } from "@/components/search-filters";
import { ExamDirectory } from "@/components/exam-directory";
import { ExamStatus, RegistrationDeadline } from "@/components/registration-deadline";
import { ExamCategoryIcon } from "@/components/exams/exam-category-icon";
import { requestTime } from "@/lib/server/request-time";
import { matchesExamSearch } from "@/lib/exam-discovery";
import { matchesExamDimensions } from "@/lib/exam-dimensions";
import { learningEntries } from "@/lib/server/learning-store";
import { catalogLifecycle } from "@/lib/catalog-lifecycle";
import provincialSources from "@/domain/provincial-exam-sources.json";
import type { ReactElement } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ArrowUpRight, ChevronRight, Compass } from "lucide-react";
import {
  CATEGORY_LABELS,
  EXAM_CATEGORIES,
  EXAM_GROUPS,
  EXAM_REGIONS,
  EXAM_STAGES,
} from "@/domain/exam-catalog";
import {
  listNotices,
  matchesExamCategory,
  sources,
  type ExamSource,
} from "@/lib/server/exam-store";
import styles from "@/components/exams/exam-center.module.css";
export const dynamic = "force-dynamic";
function provinceLink(source: (typeof provincialSources)[number]): string {
  return source.status === "accessible" && source.url.startsWith("https://")
    ? source.url
    : source.referenceUrl;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const filters = normalizeSearchFilters(await searchParams);
  const province = provincialSources.find((source) => source.region === filters.region);
  const now = await requestTime();
  const account = sessionAccount(new Request("http://local", { headers: await headers() }));
  const knowledge = learningEntries();
  const all = listNotices().map((item) =>
    catalogLifecycle(knowledge, item.content.category, item.content.region).blocked &&
    item.content.disposition === "正常"
      ? { ...item, content: { ...item.content, disposition: "待核实" as const } }
      : item,
  );
  const sourceList = sources();
  const results = all.filter(
    (item) =>
      (!filters.q ||
        (item.content.title + item.content.text)
          .toLowerCase()
          .includes(filters.q.slice(0, 100).toLowerCase()) ||
        matchesExamSearch(item.content.category, filters.q.slice(0, 100)) ||
        item.content.categories?.some((id) => matchesExamSearch(id, filters.q!.slice(0, 100)))) &&
      (!filters.category || matchesExamCategory(item.content, filters.category)) &&
      (!filters.group ||
        EXAM_CATEGORIES.some(
          ([id, , group]) => matchesExamCategory(item.content, id) && group === filters.group,
        )) &&
      (!filters.region || item.content.region === filters.region) &&
      (!filters.year || String(item.content.year) === filters.year) &&
      (!filters.stage || item.content.stage === filters.stage) &&
      matchesExamDimensions(item.content, filters),
  );
  const page = Math.max(
    1,
    Math.min(Math.ceil(results.length / 20) || 1, Number.parseInt(filters.page ?? "1") || 1),
  );
  function allRegionsUrl(): string {
    const params = new URLSearchParams(
      Object.entries(filters).filter(
        (entry): entry is [string, string] =>
          entry[1] !== undefined && entry[0] !== "region" && entry[0] !== "page",
      ),
    );
    return params.size ? `/exams?${params}` : "/exams";
  }
  function pageUrl(number: number): string {
    const params = new URLSearchParams(
      Object.entries(filters).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    params.set("page", String(number));
    return `/exams?${params}`;
  }
  const options = (values: readonly string[]): { value: string; label: string }[] =>
    values.map((value) => ({ value, label: value }));
  const common: SearchField[] = [
    { name: "q", label: "关键词" },
    {
      name: "category",
      label: "考试类别",
      options: EXAM_CATEGORIES.map(([value, label]) => ({ value, label })),
    },
    { name: "region", label: "适用地区", options: options(EXAM_REGIONS) },
  ];
  const extra: SearchField[] = [
    { name: "group", label: "考试方向", options: options(EXAM_GROUPS) },
    {
      name: "year",
      label: "年份",
      options: options([...new Set(all.map((item) => String(item.content.year)))].sort().reverse()),
    },
    { name: "stage", label: "公告阶段", options: options(EXAM_STAGES) },
  ];
  for (const [name, label, key] of [
    ["level", "等级", "levels"],
    ["subject", "科目", "subjects"],
    ["language", "语种", "languages"],
    ["examForm", "考试形式", "examForms"],
  ] as const) {
    const values = [
      ...new Set(
        all
          .filter(
            (item) => !filters.category || matchesExamCategory(item.content, filters.category),
          )
          .flatMap((item) => item.content[key] ?? []),
      ),
    ];
    if (values.length || filters[name]) extra.push({ name, label, options: options(values) });
  }
  const returnTo = encodeURIComponent(pageUrl(page));
  const officialSources = sourceList.filter(
    (source) =>
      !provincialSources.some(
        (item) => item.referenceUrl.replace(/\/$/, "") === source.url.replace(/\/$/, ""),
      ) &&
      (!filters.region || source.region === filters.region) &&
      (!filters.category || source.category === filters.category),
  );
  const groupedSources = new Map<string, ExamSource[]>();
  for (const source of officialSources) {
    const group =
      (source.category && CATEGORY_LABELS[source.category]) || source.region || "其他入口";
    const bucket = groupedSources.get(group) ?? [];
    bucket.push(source);
    groupedSources.set(group, bucket);
  }
  return (
    <AppShell activePage="exams">
      <div className={`${styles.page} ${styles.examSearchPage}`}>
        <header className={styles.pageHeader}>
          <div className={styles.titleGroup}>
            <span className={styles.titleMark} aria-hidden="true">
              <Compass size={24} strokeWidth={1.8} />
            </span>
            <h1 className={styles.title}>考试中心</h1>
          </div>
          <p role="status" className={styles.resultCount}>
            找到{results.length}条公告{results.length > 0 && ` · 第${page}页`}
          </p>
        </header>
        {account && <BrowsePosition identity={account.id} />}
        <SearchFilters
          path="/exams"
          filters={filters}
          common={common}
          extra={extra}
          submit="查找考试"
        />
        {!results.length && (
          <WhaleEmptyState message={all.length ? "没有匹配的考试公告" : "考试公告正在整理中"}>
            {province && (
              <div className="mb-3 flex flex-col items-center gap-2">
                <p className={styles.readingSource}>
                  暂未收录符合条件的地方公告。全国公告可能也适用，报名时间请以主办方通知为准。
                </p>
                <Link className="button-secondary" href={allRegionsUrl()}>
                  查看所有地区
                </Link>
                <a
                  className="inline-flex min-h-11 items-center gap-1 underline"
                  href={provinceLink(province)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {province.name}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </div>
            )}
            <Link href={all.length ? "/exams" : "#exam-directory"} className="button-primary">
              {all.length ? "清除筛选" : "浏览考试目录"}
            </Link>
          </WhaleEmptyState>
        )}
        <div className={styles.noticeList}>
          {results.slice((page - 1) * 20, page * 20).map((item) => (
            <article key={item.id} className={styles.noticeRow}>
              <div className={styles.noticeDate}>
                <ExamCategoryIcon category={item.content.category} size={36} />
                <span>
                  <span className={styles.noticeDateLabel}>发布</span>
                  <span className={styles.noticeDateValue}>
                    {item.content.publishedAt || "日期未收录"}
                  </span>
                </span>
              </div>
              <div className={styles.noticeMain}>
                <p className={styles.noticeMeta}>
                  {CATEGORY_LABELS[item.content.category]} · {item.content.region} ·{" "}
                  {item.content.edition} · {item.content.stage}
                </p>
                <h2 className={styles.noticeTitle}>
                  <Link href={`/exams/${item.id}?returnTo=${returnTo}`}>{item.content.title}</Link>
                </h2>
                <p className={styles.noticeSource}>{item.source_name}</p>
              </div>
              <div className={styles.noticeAside}>
                <div className={styles.noticeState}>
                  <ExamStatus
                    title={item.content.title}
                    disposition={item.content.disposition}
                    timeline={examTimeline(item.content)}
                    stage={item.content.stage}
                    initialNow={now}
                  />
                </div>
                <div className={styles.noticeDeadline}>
                  <RegistrationDeadline
                    disposition={item.content.disposition}
                    timeline={examTimeline(item.content)}
                    stage={item.content.stage}
                    initialNow={now}
                  />
                </div>
                <ChevronRight size={18} className={styles.noticeChevron} aria-hidden="true" />
              </div>
            </article>
          ))}
        </div>
        {results.length > 20 && (
          <nav aria-label="公告分页" className={styles.pagination}>
            {page > 1 && <Link href={pageUrl(page - 1)}>上一页</Link>}
            <span>第{page}页</span>
            {page * 20 < results.length && <Link href={pageUrl(page + 1)}>下一页</Link>}
          </nav>
        )}
        <div className={styles.sections}>
          <ExamDirectory
            query={filters.q}
            group={filters.group}
            category={filters.category}
            region={filters.region}
            sourceList={sourceList}
            notices={results}
          />
          <details className={styles.compactSection}>
            <summary className={styles.compactSummary}>各省考试院</summary>
            <ul className={styles.portalList}>
              {provincialSources
                .filter(
                  (source) =>
                    !filters.region ||
                    filters.region === "全国" ||
                    source.region === filters.region,
                )
                .map((source) => (
                  <li key={source.region}>
                    <a
                      className={styles.portalRow}
                      href={provinceLink(source)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className={styles.portalName}>
                        {source.region} · {source.name}
                        <span className={styles.portalRegion}>
                          {source.status === "accessible" ? "历史核验" : "访问状态待确认"} ·{" "}
                          {source.checkedAt.slice(0, 10)}
                        </span>
                      </span>
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </a>
                  </li>
                ))}
            </ul>
          </details>
          <section className={styles.compactSection} aria-label="官方入口">
            <h2 className={styles.sectionHeading}>官方入口</h2>
            {[...groupedSources.entries()].map(([group, entries]) => (
              <details
                key={group}
                className={styles.portalGroup}
                open={!!filters.category || groupedSources.size === 1}
              >
                <summary className={styles.portalGroupSummary}>
                  <span>{group}</span>
                  <span>{entries.length} 个入口</span>
                </summary>
                <ul className={styles.portalList}>
                  {entries.map((source) => (
                    <li key={source.id}>
                      <a
                        className={styles.portalRow}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span className={styles.portalName}>
                          {source.name}
                          <span className={styles.portalRegion}>{source.region}</span>
                        </span>
                        <ArrowUpRight size={18} aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
